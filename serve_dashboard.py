"""
Permit Review Dashboard - local server.

Each staff member runs this on their OWN computer. It serves the dashboard
page and proxies the report request, so the browser only ever talks to
localhost - no CORS, no hosting, no admin rights, nothing to install
beyond Python itself.

  Browser  ->  http://localhost:8765/            (dashboard HTML)
  Browser  ->  http://localhost:8765/ssrs.xml    (proxied report data)
  Server   ->  https://entreports...             (real report, via PowerShell)

The report server uses Windows-Integrated Authentication (NTLM/Kerberos),
which Python's urllib cannot negotiate. We shell out to PowerShell's
Invoke-WebRequest -UseDefaultCredentials, which authenticates as whoever
is logged in - so each person sees the data their own account can see.

Standard library only. No pip installs. No administrator rights.
Windows + PowerShell required.

Normal use: staff open the desktop app (Permit_Dashboard.pyw, which starts
this server; docs/DESKTOP_APP.md). The older console launcher
(Start_Dashboard.bat) runs:
    python serve_dashboard.py

Other options:
    python serve_dashboard.py --no-browser   don't auto-open a browser
    python serve_dashboard.py --service      unattended: no browser, log to file
    python serve_dashboard.py --print-port   print the port and exit

Binds to 127.0.0.1 only: reachable from this computer, invisible to the
network. That is deliberate - it needs no firewall rule and therefore no
administrator approval.
"""

import argparse
import base64
import collections
import hashlib
import http.client
import http.server
import io
import json
import logging
import logging.handlers
import os
import re
import socket
import socketserver
import subprocess
import sys
import threading
import time
import urllib.parse
import webbrowser
import xml.etree.ElementTree as ET
from xml.sax.saxutils import quoteattr as xml_quoteattr

# Shipped beside this file in every release (VERSION_FILES): the SQL and
# PowerShell text this server runs, and the error-page reason parser.
import report_scripts
# Also shipped beside it (6.54): source contracts, typed request parameters
# and page cursors for the database views.
import source_requests
# And (6.61) the PowerShells kept running for the database queries, and the
# short cache in front of each report.
import sql_workers
import report_cache
import email_drafts
# And (6.65) the Inspections section's arrival engine, model-pack reader and
# derived answer (docs/PLAN_INSPECTION_ARRIVALS.md). The page shows nothing
# from them until a verified route source exists.
import arrival_accuracy
import arrival_model
import arrival_service


# ----------------------------------------------------------------------------
# Configuration  (the only things an administrator should ever need to change)
# ----------------------------------------------------------------------------

# Version of this server. Bump when you deploy a change; check /version from
# any browser to confirm which build a machine is running.
VERSION = "7.12"

# The oldest Python the program supports (AGENTS.md hard rule 9). The
# desktop app and installer refuse older ones with a dialog that says what to
# do (launch_app.MIN_PYTHON must match; a test checks) instead of failing
# later on a language feature the old Python lacks.
MIN_PYTHON = (3, 14)

# Port the server listens on. 8765 is a high port, which any normal user
# account can bind - no administrator rights needed. Do not change this to
# 80 or any port below 1024: those require elevation, which staff don't
# have. If 8765 is ever busy on someone's machine, any number between 1024
# and 65535 works (e.g. 8766) - or set the PERMIT_DASH_PORT environment
# variable instead of editing this file.
DEFAULT_PORT = 8765


def _port_from_env(default=DEFAULT_PORT):
    """Read PERMIT_DASH_PORT, or exit with a message that says what to do.

    A typo such as "PERMIT_DASH_PORT=abc" used to end in a Python traceback
    that means nothing to staff. Ports below 1024 need administrator rights
    (see the note above), so they are refused here rather than failing later
    with a vaguer "permission denied".
    """
    raw = os.environ.get("PERMIT_DASH_PORT", "").strip()
    if not raw:
        return default
    try:
        port = int(raw)
    except ValueError:
        port = 0
    if not 1024 <= port <= 65535:
        sys.stderr.write(
            "ERROR: PERMIT_DASH_PORT is not a usable port.\n"
            "       Use a whole number from 1024 to 65535 (for example 8766),\n"
            "       or remove the setting to use the default, %d.\n"
            % default)
        sys.exit(1)
    return port


PORT = _port_from_env()

# Network interface to listen on. 127.0.0.1 means "this computer only":
# nothing else on the network can connect, so Windows Firewall never
# prompts and no firewall rule is needed. Since every user runs their own
# copy, nobody needs to reach anyone else's.
BIND_HOST = "127.0.0.1"

# The report's XML render URL. This is THE setting to update if the report
# is ever moved or renamed. It must stay in sync with REPORT_XML_URL in
# Permit_Review_Dashboard.html (used by the manual-download fallback).
# Spaces in the path are encoded as "+".
SSRS_URL = (
    "https://entreports.cityofmadison.com/ReportServer"
    "?/Prod/Local/Building+Inspection/Permits/Permit_Active_Workflow"
    "&rs:Format=XML&rs:Command=Render"
)

# The second report: permits with an active Landmark / Local Historic review
# task. It feeds the dashboard's Historic view and is fetched the same way as
# the main report, through its own endpoint (HISTORIC_PROXY_PATH). Must stay
# in sync with CONFIG.HISTORIC_XML_URL in the dashboard source. If this one
# cannot be fetched the rest of the dashboard still works.
HISTORIC_URL = (
    "https://entreports.cityofmadison.com/ReportServer"
    "?/Prod/Local/Building+Inspection/Permits/ActiveLandmarkHistoricReviewPermits"
    "&rs:Format=XML&rs:Command=Render"
)

# The third report: Land Use Active Workflow Tasks, one row per active task on
# a land use record (LNDUSE / LNDMAP / LNDMAC / LNDSPR). It feeds the Site Plan
# Review section (called Land Use Review before 5.60). Must stay in sync with
# CONFIG.LAND_USE_XML_URL in the dashboard source. On "auto" the database is
# read first (LAND_USE_SOURCE); this report is the fallback, and an exported
# XML file can still be loaded by hand.
LAND_USE_URL = (
    "https://entreports.cityofmadison.com/ReportServer"
    "?/Prod/Local/Building+Inspection/Permits/Land+Use+Active+Workflow+Tasks"
    "&rs:Format=XML&rs:Command=Render"
)

# Where Site Plan Review's data comes from: the report's own query run
# against its database, as the person using the dashboard (Windows sign-in,
# the way SSMS and the report's embedded connection do), or the "Land Use
# Active Workflow Tasks" report at LAND_USE_URL (not published yet).
#   "auto"     - the database first; the report server if that fails or its
#                answer is unusable. The same rule as the other two sources
#                since 5.68 (roadmap A5). Before, auto meant the report first
#                and the database only while the report was unpublished, so
#                publishing the report would have switched the source by
#                itself, and a report error never tried a working database.
#   "report"   - the report only.
#   "database" - the database only.
# A computer chooses with land_use_source in settings.ini (launch_app.py) or
# PERMIT_DASH_LAND_USE_SOURCE, like the other two (SOURCE_SETTINGS).
# Since 6.14 "the database" means live Accela data first (LAND_USE_LIVE_SQL,
# through ERDBPROD), then the daily copy (LAND_USE_SQL, the PL_* reporting
# views) if the live query fails or its answer is unusable: an account that
# cannot use the link still gets yesterday's data, labelled as not live.
LAND_USE_SOURCE = "auto"
LAND_USE_SQL_SERVER = "sqlelam"
LAND_USE_SQL_DATABASE = "AccelaReporting"
LAND_USE_SQL_TIMEOUT = 120
LAND_USE_LIVE_SQL_TIMEOUT = 60

# The queries: see report_scripts.py (shipped with every release, never read
# from the shared drive).
LAND_USE_SQL = report_scripts.LAND_USE_SQL
LAND_USE_LIVE_SQL = report_scripts.LAND_USE_LIVE_SQL

# Where Building Code Review's data (the active workflow report) comes from.
# Direct-SQL migration, Phase 2 (December 2026): the report is a plain SELECT
# of one view on the same database server as the Site Plan fallback, so
# reading that view directly returns the same permits without the report
# server in between.
#   "report"   - the report server only (the only source before 5.62).
#   "database" - the view directly, as the signed-in user; the report server
#                is not used.
#   "auto"     - the view first; the report server if the database fails.
#                The default since 5.64 (migration Phase 4): anyone whose
#                account cannot read the database still gets the report.
# Not edited here: a computer chooses with active_workflow_source in
# settings.ini (launch_app.py), or PERMIT_DASH_ACTIVE_SOURCE for the console
# server, so testing it never means editing an installed file.
DATA_SOURCES = ("report", "database", "auto")
ACTIVE_WORKFLOW_SOURCE = "auto"
ACTIVE_WORKFLOW_SQL_TIMEOUT = 60
ACTIVE_WORKFLOW_SQL = report_scripts.ACTIVE_WORKFLOW_SQL

# Where the Historic view's data comes from, with the same three choices
# (historic_source in settings.ini, PERMIT_DASH_HISTORIC_SOURCE). "database"
# reads LIVE Accela data through the ERDBPROD linked server (see
# report_scripts.HISTORIC_SQL), as the person using the dashboard; their
# account must be allowed to use that link. Phase 3 of the migration.
HISTORIC_SOURCE = "auto"
HISTORIC_SQL_TIMEOUT = 60
HISTORIC_SQL = report_scripts.HISTORIC_SQL

# The live workflow-task list (report_scripts.TASKS_SQL), the first view read
# only from the database (DATABASE_VIEWS below). Like Historic it reaches live
# Accela data through the ERDBPROD linked server.
TASKS_SQL_TIMEOUT = 60
TASKS_SQL = report_scripts.TASKS_SQL

# The permit-issuance queue (report_scripts.ISSUANCE_SQL, roadmap C1): permits
# at Permit Issuance with their balance, un-invoiced fees, holds and other
# open tasks, live through ERDBPROD. A database view like the task list.
ISSUANCE_SQL_TIMEOUT = 60
ISSUANCE_SQL = report_scripts.ISSUANCE_SQL

# Issued-permit summary (report_scripts.ISSUED_SQL, roadmap S1, 6.10 trial):
# permits issued in the last three years (1,097 days; 730 in 6.38-6.39) and not yet
# closed, live through ERDBPROD (6.39: their inspection summary is its own
# companion query, ISSUED_INSPECTIONS_SQL, below).
# 6.38 (staff request): up to 120 seconds for the wider list; 6.44: 150 (the
# three-year list timed out in the app, where its contacts and inspection
# summary run at the same time). The page waits longer than this plus the
# server's 30-second margin (CONFIG.ISSUED_REPORT_TIMEOUT_MS).
ISSUED_SQL_TIMEOUT = 150
ISSUED_SQL = report_scripts.ISSUED_SQL
# A hard bound, never a silent cut: an answer over it is refused in full.
# 6.38: 90 days held about 5,400 permits (December 2026), so two years could
# pass the old 20,000; 60,000 leaves room (the page was timed at that size).
# 6.39 on a city PC (sql_dev check --live, December 10, 2026): 28,755 permits
# in 62 s; their inspection summary 21 s; their 54,839 contacts 58 s.
# 6.43 (three years): about half again as many, so 90,000 rows of room.
# Measured (sql_dev check --live, December 10, 2026): 36,821 permits in 82 s;
# their inspection summary 27 s; their 70,137 contacts 80 s.
ISSUED_PAYLOAD_BUDGET = {"max_rows": 90000, "max_bytes": 64 * 1024 * 1024, "max_value_chars": 8192}

# The contacts on those permits (report_scripts.ISSUED_CONTACTS_SQL, 6.33):
# loaded with the Issued permits view. Usually one or two per permit.
ISSUED_CONTACTS_SQL_TIMEOUT = 150
ISSUED_CONTACTS_SQL = report_scripts.ISSUED_CONTACTS_SQL
ISSUED_CONTACTS_PAYLOAD_BUDGET = {"max_rows": 300000, "max_bytes": 64 * 1024 * 1024, "max_value_chars": 4000}

# Their inspection summary (report_scripts.ISSUED_INSPECTIONS_SQL, 6.39): one
# row per issued permit, loaded with the view like the contacts. The four
# Issued permits queues read it; the list itself does not wait for it.
ISSUED_INSPECTIONS_SQL_TIMEOUT = 150
ISSUED_INSPECTIONS_SQL = report_scripts.ISSUED_INSPECTIONS_SQL
ISSUED_INSPECTIONS_PAYLOAD_BUDGET = {"max_rows": 90000, "max_bytes": 32 * 1024 * 1024, "max_value_chars": 400}

# Online intake (report_scripts.INTAKE_SQL, 6.50 trial): every BLD record left
# at an open Intake task, with its applicant and professional, live through
# ERDBPROD. About 1,600 records (December 2026); loaded only while the queue
# is open. 20,000 leaves room without letting a broken query flood the page.
INTAKE_SQL_TIMEOUT = 90
INTAKE_SQL = report_scripts.INTAKE_SQL
INTAKE_PAYLOAD_BUDGET = {"max_rows": 20000, "max_bytes": 32 * 1024 * 1024, "max_value_chars": 8192}

# Completed inspections on ONE permit (report_scripts.INSPECTIONS_SQL, 6.33):
# asked for when Full details opens on an issued permit. The most on one
# permit in December 2026 was 315; the query returns at most 501 rows so an
# answer over 500 is refused whole, never cut short.
INSPECTIONS_SQL_TIMEOUT = 30
INSPECTIONS_SQL = report_scripts.INSPECTIONS_SQL
INSPECTIONS_PAYLOAD_BUDGET = {"max_rows": 500, "max_bytes": 2 * 1024 * 1024, "max_value_chars": 4000}

# One day's inspection routes (report_scripts.ROUTE_DAY_SQL, IA1 6.70): read
# by the server for the Inspections section (arrival_service). The busiest
# route in four weeks had 27 stops and a day about 90; 2,000 rows is far
# above that, and an answer over it is refused whole (R-RD-8).
ROUTE_DAY_SQL_TIMEOUT = 60
ROUTE_DAY_SQL = report_scripts.ROUTE_DAY_SQL
ROUTE_DAY_PAYLOAD_BUDGET = {"max_rows": 2000, "max_bytes": 2 * 1024 * 1024, "max_value_chars": 400}

# One day's completed inspections (report_scripts.INSPECTION_ACTUALS_SQL,
# 6.72): the actual times the arrival model is trained and scored on. Read by
# the server only. About 120 a day; over 3,000 the answer is refused whole.
INSPECTION_ACTUALS_SQL_TIMEOUT = 120
INSPECTION_ACTUALS_SQL = report_scripts.INSPECTION_ACTUALS_SQL
INSPECTION_ACTUALS_PAYLOAD_BUDGET = {"max_rows": 3000, "max_bytes": 3 * 1024 * 1024, "max_value_chars": 400}

# Review history for the Metrics panel (report_scripts.HISTORY_SQL, roadmap
# D1): fetched only when someone opens Metrics. Up to 180 days of statuses,
# so it may take longer than the queues.
HISTORY_SQL_TIMEOUT = 90
HISTORY_SQL = report_scripts.HISTORY_SQL

# Each source setting: its module variable, settings.ini key and environment
# variable. launch_app.py applies the settings.ini keys.
SOURCE_SETTINGS = {
    "active_workflow": ("ACTIVE_WORKFLOW_SOURCE", "active_workflow_source", "PERMIT_DASH_ACTIVE_SOURCE"),
    "historic": ("HISTORIC_SOURCE", "historic_source", "PERMIT_DASH_HISTORIC_SOURCE"),
    "land_use": ("LAND_USE_SOURCE", "land_use_source", "PERMIT_DASH_LAND_USE_SOURCE"),
}


def set_data_source(report, value):
    """Choose where `report` (a SOURCE_SETTINGS key) is read from. Returns
    False (and changes nothing) for a value not in DATA_SOURCES; blank keeps
    the current choice."""
    choice = str(value or "").strip().lower()
    if not choice:
        return True
    if choice not in DATA_SOURCES:
        return False
    globals()[SOURCE_SETTINGS[report][0]] = choice
    return True


# A typo here is reported when the server starts (main), not at import.
_SOURCE_ENV_PROBLEMS = [env for report, (_var, _key, env) in sorted(SOURCE_SETTINGS.items())
                        if not set_data_source(report, os.environ.get(env, ""))]

# Hostnames this server will answer to (the Host header, port ignored).
# Binding to 127.0.0.1 keeps other computers out, but a web page the user is
# visiting could still point its own hostname at 127.0.0.1 ("DNS rebinding")
# and ask THIS server for /ssrs.xml as if it were that page's own site,
# reading the report with the user's credentials. Such a request carries the
# attacker's hostname in its Host header, so refusing every name other than
# this computer's own loopback names closes that route.
LOCAL_HOSTNAMES = frozenset(("localhost", "127.0.0.1", "::1"))

# Accela record links opened in the user's own browser (6.35).
# The desktop app's window uses a private browser profile (launch_app.py).
# From it, Issued and Issuance record links showed a blank page, while the
# same links pasted into the user's everyday Edge opened the record (staff
# report, December 2026). In that window the page asks this server to hand
# the link to the default browser instead, where staff are signed in.
# Only the classic record page on this host is ever opened, rebuilt from
# checked parts; ACCELA_HOST must match CONFIG.ACCELA.HOST in the HTML
# (a test checks). The request must carry ACCELA_OPEN_HEADER: a custom
# header makes a browser ask first before another web site may send it, and
# this server never agrees, so only the dashboard page itself can use it.
ACCELA_HOST = "madison-prod-av.accela.com"
ACCELA_RECORD_PATH = "/portlets/cap/capsummary/CapTabSummary.do"
ACCELA_LINK_PARAMS = ("mode", "module", "serviceProviderCode", "ID1", "ID2", "ID3", "clearForm")
ACCELA_OPEN_HEADER = "X-Permit-Dashboard"

# "Report a problem" (6.57): who the page's problem-report draft is addressed
# to. Set once for the office as support_email in launcher_settings.ini (or
# per computer in settings.ini, or PERMIT_DASH_SUPPORT_EMAIL for the console
# launchers). Blank: the draft opens with no recipient and the person adds
# it. Only a plain address is accepted, so the setting cannot add other
# mail headers to the draft.
SUPPORT_EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$")


def set_support_email(value):
    """Use `value` as the problem-report address. Returns False (and changes
    nothing) when it is not one plain email address; blank clears it."""
    global SUPPORT_EMAIL
    value = str(value or "").strip().strip('"')
    if value and not SUPPORT_EMAIL_RE.match(value):
        return False
    SUPPORT_EMAIL = value
    return True


SUPPORT_EMAIL = ""
_SUPPORT_ENV_PROBLEM = not set_support_email(os.environ.get("PERMIT_DASH_SUPPORT_EMAIL", ""))

# 6.94: how this server was started, for the problem report ("desktop app",
# "console" or "service"; launch_app.py and main() set it). The report says
# which, because a fault in the desktop window and one in a plain browser
# tab are found in different places.
RUNNING_AS = "unknown"
_SERVER_STARTED = time.monotonic()

# 6.94: the server's own recent warnings and errors, kept in memory for the
# problem report (/support_log.json). Until then a report said "the database
# failed" and the reason (which source, which code, the fallback taken) sat in
# the log file on that computer, which nobody could read without visiting.
# Each line is scrubbed when it is logged, so what is kept never held a path,
# address, user or computer name, or quoted text; only the last lines are kept.
SUPPORT_LOG_LINES = 20
SUPPORT_LOG_TEXT = 200

# Inspections section (6.65, in development; plan sections 8 and 11).
#   The model pack: arrival_model_source in launcher_settings.ini (or
#   PERMIT_DASH_ARRIVAL_MODEL_SOURCE), else the update folder's
#   arrival_model subfolder; validated packs are kept per user as the
#   last-good copy (launch_app passes its folder). No folder anywhere: the
#   answer is route order only.
#   The routes: live Accela (ROUTE_DAY_SQL, the route_day database view,
#   6.70) where arrival_routes = live (or PERMIT_DASH_ARRIVAL_ROUTES=live).
#   The release's launcher_settings.ini ships it live (the maintainer's
#   choice, 2026-12-13), so the desktop app turns it on; a computer's own
#   settings.ini can say off. Blank here (the server run on its own, tests)
#   stays off: the route source is "not_verified" and the page shows no
#   Inspections section.
#   PERMIT_DASH_ARRIVAL_FIXTURE (developers only) points at a synthetic route
#   file instead, labelled synthetic on the page; it wins over the setting.
#   The times: arrival_times = on (or PERMIT_DASH_ARRIVAL_TIMES=on) lets a
#   usable model project arrival times (6.70, plan IA1 step 4). Anything
#   else, blank included, is route order only, so a model published to the
#   shared folder never turns times on by itself where this is off. The
#   release's launcher_settings.ini ships it on (the maintainer's choice,
#   2026-12-13); blank here (the server alone, tests) stays off.
ARRIVAL_FIXTURE_ENV = "PERMIT_DASH_ARRIVAL_FIXTURE"
ARRIVAL_ROUTES_ENV = "PERMIT_DASH_ARRIVAL_ROUTES"
ARRIVAL_ROUTE_CHOICES = ("off", "live")
ARRIVAL_TIMES_ENV = "PERMIT_DASH_ARRIVAL_TIMES"
ARRIVAL_TIMES_CHOICES = ("off", "on")
ARRIVAL_MODEL_ENV = "PERMIT_DASH_ARRIVAL_MODEL_SOURCE"
ARRIVAL_MODEL_FOLDER = "arrival_model"
ARRIVAL_HISTORY_FOLDER = "arrival_history"
ARRIVAL_FIXTURE_BYTES = 2 * 1024 * 1024


def _arrival_route_source(routes=""):
    path = os.environ.get(ARRIVAL_FIXTURE_ENV, "").strip()
    if not path:
        choice = str(os.environ.get(ARRIVAL_ROUTES_ENV, "") or routes or "off").strip().lower()
        if choice not in ARRIVAL_ROUTE_CHOICES:
            log.warning("arrival_routes is not one of %s; inspections stay off", "/".join(ARRIVAL_ROUTE_CHOICES))
            choice = "off"
        if choice == "live":
            return arrival_service.LiveRouteSource(_live_route_rows, _live_actual_rows)
        return arrival_service.UnverifiedRouteSource()
    try:
        with open(path, "rb") as fh:
            data = fh.read(ARRIVAL_FIXTURE_BYTES + 1)
        if len(data) > ARRIVAL_FIXTURE_BYTES:
            raise arrival_service.RouteError("too_large", "the synthetic route file is too large")
        return arrival_service.FixtureRouteSource(data)
    except (OSError, arrival_service.RouteError) as exc:
        log.warning("%s could not be used (%s); inspections stay off",
                    ARRIVAL_FIXTURE_ENV, getattr(exc, "category", type(exc).__name__))
        return arrival_service.UnverifiedRouteSource()


def _view_rows(view, date):
    """One day's rows of a date-keyed database view, through its cache,
    budget and answer checks. Failures become a RouteError category."""
    try:
        request = parse_view_request(view, urllib.parse.urlencode([("date", date)]))
        data, cache = fetch_database_view_with_cache(view, request)
    except ParameterError:
        raise arrival_service.RouteError("date", "the requested date is not a valid YYYY-MM-DD date") from None
    except SSRSError as exc:
        category = "too_large" if exc.http_code == 413 else "unavailable"
        raise arrival_service.RouteError(category, "the inspection answer could not be read") from None
    rows = []
    try:
        for _event, el in ET.iterparse(io.BytesIO(data), events=("end",)):
            if el.tag.rsplit("}", 1)[-1] == "Details":
                rows.append(dict(el.attrib))
                el.clear()
    except ET.ParseError:
        raise arrival_service.RouteError("invalid", "the inspection answer is not readable") from None
    return rows, data, cache


def _live_actual_rows(date):
    """6.78: one day's completed inspections so far (the inspection_actuals
    view the trainer reads) for live progress and the accuracy scores."""
    return _view_rows("inspection_actuals", date)[0]


def _live_route_rows(date):
    """One day's live routes for arrival_service.LiveRouteSource: the
    route_day database view (its cache, budget and answer checks) read into
    rows. Failures become a RouteError category; no upstream text passes."""
    rows, data, cache = _view_rows("route_day", date)
    at = cache.fetched_at_for(data)
    meta = {"schema": DATABASE_VIEWS["route_day"]["schema"],
            "query_hash": hashlib.sha256(ROUTE_DAY_SQL.encode("utf-8")).hexdigest()[:16],
            "freshness": "live",
            "fetched_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(at if at is not None else time.time()))}
    return rows, meta


ARRIVALS = arrival_service.ArrivalRuntime(None, arrival_service.UnverifiedRouteSource())


def _arrival_times_on(times=""):
    choice = str(os.environ.get(ARRIVAL_TIMES_ENV, "") or times or "off").strip().lower()
    if choice not in ARRIVAL_TIMES_CHOICES:
        log.warning("arrival_times is not one of %s; times stay off", "/".join(ARRIVAL_TIMES_CHOICES))
        return False
    return choice == "on"


def set_arrival_sources(model_source="", update_source="", last_good_folder=None, routes="", times="",
                        history_folder=None):
    """Choose the model folder and the per-user last-good folder, and read
    the route-source and times choices. Blank model_source: the update
    folder's arrival_model subfolder; neither: no model (route order only).
    ``routes``: the arrival_routes setting ("off" or "live"; blank = off).
    ``times``: the arrival_times setting ("off" or "on"; blank = off).
    ``history_folder`` (6.78): this person's folder for the times shown each
    day (arrival_accuracy); None keeps none."""
    global ARRIVALS
    folder = str(os.environ.get(ARRIVAL_MODEL_ENV, "") or model_source or "").strip().strip('"')
    if not folder and str(update_source or "").strip():
        folder = os.path.join(str(update_source).strip().strip('"'), ARRIVAL_MODEL_FOLDER)
    pack_source = arrival_model.PackSource(folder, last_good_folder) if (folder or last_good_folder) else None
    history = arrival_accuracy.SnapshotStore(history_folder) if history_folder else None
    ARRIVALS = arrival_service.ArrivalRuntime(pack_source, _arrival_route_source(routes),
                                              times=_arrival_times_on(times), history=history)
    return ARRIVALS
# The page's connection checks (/diagnostics.json) are the --diagnose report
# without the database counts. They download each report once, so one answer
# is shared for a while, and the request must carry ACCELA_OPEN_HEADER: a
# web page elsewhere cannot send that header to this server, so it cannot
# start the checks.
# SUP1 (6.67): the answer says whether it is fresh or an earlier run ("state"
# and "age_seconds"), and a request that arrives while a run is under way is
# told so at once ("busy") instead of waiting minutes on the lock. The page
# stops waiting after its own deadline; a run it gave up on still finishes
# here and is kept, so trying again picks it up. Five minutes covers that.
DIAGNOSTICS_CACHE_SECONDS = 300
_diagnostics_lock = threading.Lock()
_diagnostics_cache = {"at": None, "report": None}
# Which configured source each report check belongs to, so the page does not
# call the dashboard broken when only an unused backup is down. "ssrs" and
# "ssrs_historic" always ask the report server; "ssrs_land_use" follows
# LAND_USE_SOURCE, so it checks whatever Site Plan actually reads.
_DIAGNOSTIC_SOURCE_OF = {"ssrs": "ACTIVE_WORKFLOW_SOURCE", "ssrs_historic": "HISTORIC_SOURCE"}

# The dashboard HTML that lives next to this script.
DASHBOARD_FILENAME = "Permit_Review_Dashboard.html"
# 6.87 (maintainer): the staff user manual, built into every release beside
# the dashboard (tools/make_release.py BUILT_FILES) and opened by the page's
# "Manual" header button. Served the same way, from this folder, so the
# manual a person reads always matches the version they run.
MANUAL_FILENAME = "Permit_Dashboard_User_Manual.html"
MANUAL_PATH = "/manual.html"

# Seconds to wait for SSRS to respond. The report is large; be generous.
SSRS_TIMEOUT = 120
# The automatic Land Use source can spend one process budget on SSRS and
# another on SQL. Its client and single-flight wait must cover both stages.
LAND_USE_FETCH_BUDGET_SECONDS = SSRS_TIMEOUT + 30 + LAND_USE_LIVE_SQL_TIMEOUT + 30 + LAND_USE_SQL_TIMEOUT + 30
# The same for the active workflow on "auto": the database, then the report.
# The page's CONFIG.ACTIVE_REPORT_TIMEOUT_MS must cover it (a test checks).
ACTIVE_WORKFLOW_FETCH_BUDGET_SECONDS = ACTIVE_WORKFLOW_SQL_TIMEOUT + 30 + SSRS_TIMEOUT + 30
# And for Historic (CONFIG.HISTORIC_REPORT_TIMEOUT_MS).
HISTORIC_FETCH_BUDGET_SECONDS = HISTORIC_SQL_TIMEOUT + 30 + SSRS_TIMEOUT + 30

# The proxy endpoints the dashboard fetches from: the main report, the
# Historic report (see HISTORIC_URL) and the Land Use report (LAND_USE_URL).
PROXY_PATH = "/ssrs.xml"
HISTORIC_PROXY_PATH = "/historic.xml"
LAND_USE_PROXY_PATH = "/landuse.xml"

# Each report endpoint and the NAME of the function that fetches it. The name
# is looked up when a request arrives (not bound here), so a test that
# replaces fetch_ssrs_xml still takes effect. A new report for a new view is
# one line here plus its URL, cache and fetch function (see "ADDING A REPORT"
# in src/js/55-historic.js).
REPORT_ENDPOINTS = {
    PROXY_PATH: "fetch_ssrs_xml",
    HISTORIC_PROXY_PATH: "fetch_historic_xml",
    LAND_USE_PROXY_PATH: "fetch_land_use_xml",
}

# How fresh each endpoint's data is, and the cache that knows when it was
# fetched (roadmap A4). Sent with each answer as X-Dashboard-Freshness and
# X-Dashboard-Fetched-At, so the page can say "Updated 9:58 · live data"
# instead of calling every successful refresh "Current".
#   live       - read from live Accela data at fetch time: the active workflow
#                view (measured live against the daily copy, December 2026;
#                the report reads the same view) and Historic (ERDBPROD, or a
#                report on /AccelaProd1).
#   unknown    - not verified: Site Plan's fallback reads the PL_* views,
#                which follow the AccelaReporting daily copy, but no load
#                watermark has been confirmed with the DBA. Never call it live
#                or "yesterday's data" until one is. Since 6.14 a Site Plan
#                answer from LAND_USE_LIVE_SQL is sent as live instead
#                (_land_use_answer).
#   daily copy - reserved for a source whose daily-copy schedule is confirmed.
REPORT_PROVENANCE = {
    PROXY_PATH: ("_cache", "live"),
    HISTORIC_PROXY_PATH: ("_historic_cache", "live"),
    LAND_USE_PROXY_PATH: ("_land_use_cache", "unknown"),
}

# The answer format each report endpoint serves (foundation F3), sent as
# X-Dashboard-Schema. Bump it, together with the page's REPORT_SOURCES
# contract.schema, whenever a column the page reads is renamed, removed or
# changes meaning: a page that only understands an older format then refuses
# the answer with an "update the dashboard" message instead of misreading it.
# Database-only views carry theirs in DATABASE_VIEWS ("schema").
# There is deliberately no source-as-of (load watermark) header yet: no
# source's watermark has been confirmed with the DBA, and the fetch time is
# not one. The page reads X-Dashboard-Source-As-Of if a later release sends it.
REPORT_SCHEMA = {
    PROXY_PATH: 1,
    HISTORIC_PROXY_PATH: 1,
    LAND_USE_PROXY_PATH: 1,
}

# Refactoring plan R5 (7.12): the database queries each report endpoint can
# answer from, in the order "auto" tries them, and the longest the endpoint
# can take to answer (every stage of that order, each with its PowerShell
# margin). source_definition() reports both; the page's wait for the
# endpoint must be longer (tests/js/source-manifest.test.js).
REPORT_QUERIES = {
    PROXY_PATH: ("active_workflow",),
    HISTORIC_PROXY_PATH: ("historic",),
    LAND_USE_PROXY_PATH: ("land_use_live", "land_use"),
}
REPORT_FETCH_BUDGETS = {
    PROXY_PATH: ACTIVE_WORKFLOW_FETCH_BUDGET_SECONDS,
    HISTORIC_PROXY_PATH: HISTORIC_FETCH_BUDGET_SECONDS,
    LAND_USE_PROXY_PATH: LAND_USE_FETCH_BUDGET_SECONDS + 5,
}

# Views read ONLY from the database (roadmap B1): one entry per view, and the
# endpoint, its cache, its provenance headers and its answer checks all come
# from here, so a new view needs a fixed query in report_scripts.py, an
# _SQL_REPORTS entry, one line here and the page's descriptor - no copied
# request handler or cache plumbing. This is registration of trusted code:
# the page can only name an id listed here (any other /db/ path is 404), and
# nothing reads a query from anywhere but the release.
#   report    - the _SQL_REPORTS entry to run
#   freshness - live / daily copy / unknown (REPORT_PROVENANCE)
#   required  - the row KEY: attributes EVERY row must carry, non-empty,
#               checked row by row before the answer is cached (roadmap R8,
#               5.78: a union of names across rows let one row hold the
#               record id and another the task, with no usable row at all)
#   columns   - optional, nullable columns the page reads: the serializer
#               leaves out NULLs, so they may be missing from any one row,
#               but at least one row must carry each (a renamed column is an
#               error, a NULL is not)
#   need_rows - an empty answer is an error (False: an empty queue is real)
#   schema    - the answer format version (X-Dashboard-Schema; REPORT_SCHEMA)
# Every answer must also be the view's own document: a <Report> root in the
# _SQL_REPORTS namespace with its Name (an unrelated or empty XML document
# used to pass because zero rows are allowed).
# There is no report-server fallback: these have no report.
# Foundation F3: each view also declares its row grain and what its answer
# covers (scope), matching the page's REPORT_SOURCES contract, so a reader
# knows what an empty answer can and cannot mean. Fixed text, never a query.
# Per-answer history budgets. The SQL returns one extra row to detect an
# overflow; no over-budget or partial answer may enter a cache or browser.
HISTORY_PAYLOAD_BUDGET = {"max_rows": 100000, "max_bytes": 32 * 1024 * 1024, "max_value_chars": 8192}
HISTORY_LIMIT_HINT = ("Review history exceeds the dashboard's safe load limit; this answer was not used. "
                      "An earlier copy, if available, remains visible with its age. Use Accela for additional "
                      "history and ask the dashboard maintainer to review the history scope with the DBA.")


def _limit_hint(label=None):
    """What a 413 says: the review history keeps its own advice; any other
    source names itself (6.64: an over-budget Issued permits answer used to
    say "Review history exceeds...")."""
    if label is None or label == _SQL_REPORTS["history"]["label"]:
        return HISTORY_LIMIT_HINT
    return ("The %s data exceeds the dashboard's safe load limit; this answer was not used. "
            "An earlier copy, if available, remains visible with its age. Ask the dashboard "
            "maintainer to review this source's load limit with the DBA." % label)

# Roadmap Q1 (6.00): each view also says what it contributes (role), when the
# page loads it (load), which --diagnose --database probe checks it (probe)
# and which acceptance item covers it (acceptance); parameters and paging
# default to none. SOURCE_CONTRACT below checks every entry; the recipe is
# docs/SQL_SOURCE_RECIPE.md.
DATABASE_VIEWS = {
    "tasks": {"report": "tasks", "freshness": "live", "need_rows": False, "schema": 2,
              "role": "enrichment", "load": "with section", "probe": "db_tasks_live",
              "acceptance": "SA04 current assignment (accepted 2026-12-08)",
              "required": ("RecordID", "ProcessId", "StepId", "Task"),
              "grain": "one row per active workflow task",
              "scope": "active Plan, Zoning, Landmark and Local Historic Review tasks not explicitly complete (6.26); missing completion remains unverified; cannot show that a review was never required"},
    "issuance": {"report": "issuance", "freshness": "live", "need_rows": False, "schema": 3,
                 "role": "records", "load": "with section", "probe": "db_issuance_live",
                 "acceptance": "SA09 issuance (accepted); no-review population SA17 (trial)",
                 "required": ("RecordID", "Task", "RecordGroup", "RecordType", "Active", "Complete"),
                 "columns": ("FeeNew", "Holds", "OtherOpenCount"),
                 "grain": "one row per active Permit Issuance task",
                 "scope": "Permitting/Building and Permitting/Zoning permits with an explicitly active, unfinished Permit Issuance task; includes reviewed and no-review workflows; says nothing about other record types or stages"},
    "issued": {"report": "issued", "freshness": "live", "need_rows": False, "schema": 3,
               "role": "records", "load": "on demand", "probe": "db_issued_live",
               "acceptance": "S1 maintainer source acceptance recorded 2026-12-09 on 6.13; trial pending second account and DBA date confirmation",
               "required": ("RecordID", "IssuedDate", "RecordGroup", "RecordType"),
               "columns": ("Status", "StatusDate", "RecordSubType", "RecordCategory", "Address",
                           "Description", "Balance", "AccelaID1", "AccelaID2", "AccelaID3",
                           "AssignedStaff"),
               "grain": "one row per issued permit",
               "scope": "Permitting/Building and Permitting/Zoning permits issued in the last 1097 days (Permit Issuance task completed as Issued) and not closed, excluding void; says nothing about older, closed or unissued permits",
               "payload": ISSUED_PAYLOAD_BUDGET},
    "issued_contacts": {"report": "issued_contacts", "freshness": "live", "need_rows": False, "schema": 1,
                        "role": "enrichment", "load": "on demand", "probe": "db_issued_contacts_live",
                        "acceptance": "none yet (6.33 trial: maintainer spot-check against Accela pending)",
                        "required": ("RecordID", "Kind", "SortOrder"),
                        "columns": ("ContactType", "Name", "Business", "Phone", "Email"),
                        "grain": "one row per contact on an issued permit",
                        "scope": "licensed professionals, active record contacts and the application contact on the permits the issued-permit summary lists; says nothing about other permits",
                        "covers": {"view": "issued", "every": False},
                        "payload": ISSUED_CONTACTS_PAYLOAD_BUDGET},
    "issued_inspections": {"report": "issued_inspections", "freshness": "live", "need_rows": False, "schema": 1,
                           "role": "enrichment", "load": "on demand", "probe": "db_issued_inspections_live",
                           "acceptance": "none yet (6.39 trial: queue spot-check against Accela pending)",
                           "required": ("RecordID", "InspectionsDone", "InspectionsPending"),
                           "columns": ("NextInspectionDate", "LastInspectionDate", "LastInspectionType",
                                       "LastInspectionResult", "LastInspectionId"),
                           "grain": "one row per issued permit",
                           "scope": "the inspection counts, latest completed inspection and next scheduled date of each permit the issued-permit summary lists; says nothing about other permits",
                           "covers": {"view": "issued", "every": True},
                           "payload": ISSUED_INSPECTIONS_PAYLOAD_BUDGET},
    "intake": {"report": "intake", "freshness": "live", "need_rows": False, "schema": 1,
               "role": "records", "load": "on demand", "probe": "db_intake_live",
               "acceptance": "none yet (6.50 trial: maintainer spot-check against Accela pending)",
               "required": ("RecordID", "FiledDate", "RecordType"),
               "columns": ("RecordStatus", "RecordStatusDate", "RecordGroup", "RecordSubType",
                           "RecordCategory", "Address", "Description", "Balance", "IntakeStatus",
                           "IntakeStatusDate", "IntakeComment", "AssignedTo", "AssignedDate", "AccelaID1", "AccelaID2", "AccelaID3",
                           "ApplicantName", "ApplicantBusiness", "ApplicantPhone", "ApplicantEmail",
                           "ProfType", "ProfName", "ProfBusiness", "ProfPhone", "ProfEmail",
                           "AppContactName", "AppContactPhone", "AppContactEmail"),
               "grain": "one row per BLD record with an open Intake task",
               "scope": "records numbered BLD with an active, unfinished Intake workflow task, whatever the record status; says nothing about other record types or records past Intake",
               "payload": INTAKE_PAYLOAD_BUDGET},
    "inspections": {"report": "inspections", "freshness": "live", "need_rows": False, "schema": 1,
                    "role": "detail", "load": "per record", "probe": "db_inspections_live",
                    "acceptance": "none yet (6.33 trial: BLDNRC-2025-11725 should show its 10 results)",
                    "required": ("RecordID", "InspectionId", "ResultType"),
                    "columns": ("InspectionType", "InspectionDate", "Inspector", "Result", "ResultComment"),
                    "grain": "one row per completed inspection on one permit",
                    "scope": "inspections with a recorded result (approved or denied) on the requested permit, newest first; leaves out cancelled, rescheduled and not yet resulted inspections",
                    "params": ({"name": "record", "type": "record", "required": True, "max_len": 30},),
                    "payload": INSPECTIONS_PAYLOAD_BUDGET},
    "route_day": {"report": "route_day", "freshness": "live", "need_rows": False, "schema": 1,
                  "role": "records", "load": "on demand", "probe": "db_route_day_live",
                  "acceptance": "none yet (IA1 6.70: 20-stop comparison with Accela's Inspections screen pending, Q-7)",
                  "required": ("Agency", "AccelaID1", "AccelaID2", "AccelaID3", "InspectionId",
                               "RecordID", "ScheduledDate"),
                  "columns": ("InspectorId", "InspectorFirst", "InspectorLast", "RouteOrder", "Address",
                              "InspectionType", "InspectionCategory", "Status", "ResultType",
                              # 6.71: Accela's address coordinates (feet on
                              # its grid); the engine measures legs with them.
                              "X", "Y"),
                  "grain": "one row per routed inspection",
                  "scope": "inspections on Building records scheduled on the requested day that an inspector has given a route order, whatever their status, and (6.85) the day's resulted ones whose order Accela cleared when the result was saved; says nothing about other unrouted inspections or other record types",
                  "params": ({"name": "date", "type": "date", "required": True},),
                  "reader": "server",
                  "payload": ROUTE_DAY_PAYLOAD_BUDGET},
    "inspection_actuals": {"report": "inspection_actuals", "freshness": "live", "need_rows": False, "schema": 1,
                           "role": "records", "load": "on demand", "probe": "db_inspection_actuals_live",
                           "acceptance": "none yet (6.72: city-PC check pending)",
                           "required": ("Agency", "AccelaID1", "AccelaID2", "AccelaID3", "InspectionId",
                                        "RecordID", "CompletedDate"),
                           "columns": ("CompletedClock", "CompletedAmPm", "InspectorId", "InspectorFirst",
                                       "InspectorLast", "InspectionType",
                                       "RecordType", "InspectionCategory", "Status", "ResultType",
                                       "ScheduledDate", "RouteOrder", "Address", "X", "Y",
                                       # 6.84: the inspector's result note (300 characters at most).
                                       "ResultComment"),
                           "grain": "one row per completed inspection",
                           "scope": "inspections on Building and Zoning records completed on the requested day, except Rescheduled and Scheduled ones (the maintainer's Actual Results report); the arrival model's training and scoring data",
                           "params": ({"name": "date", "type": "date", "required": True},),
                           "reader": "server",
                           "payload": INSPECTION_ACTUALS_PAYLOAD_BUDGET},
    "history": {"report": "history", "freshness": "live", "need_rows": False, "schema": 1,
                "role": "history", "load": "on demand", "probe": "db_history_live",
                "acceptance": "SA14 review history (accepted 2026-12-08)",
                "required": ("RecordID", "ProcessId", "StepId", "Task", "Status", "StatusDate", "Seq"),
                "grain": "one row per workflow status change",
                "scope": "Plan and Zoning review task instances with a status in the last 180 days",
                # 5.87 (roadmap F7): hard bounds, never a silent cut; rows
                # carry Bounded / Truncated when one is reached.
                "bounds": {"tasks": 40000, "statuses_per_task": 100},
                "payload": HISTORY_PAYLOAD_BUDGET},
}
DATABASE_VIEW_PREFIX = "/db/"
DATABASE_VIEW_PATHS = {DATABASE_VIEW_PREFIX + view_id + ".xml": view_id for view_id in DATABASE_VIEWS}

# -- Source contracts, typed request parameters and page cursors ------------
# (roadmap Q1/Q2/Q5) live in source_requests.py since 6.54; the error type
# SSRSError too, because they raise it.
# Re-exported so callers and tests keep using serve_dashboard.<name>.
CURSOR_MAX_CHARS = source_requests.CURSOR_MAX_CHARS
ParameterError = source_requests.ParameterError
QUERY_PARAMETERS_MAX = source_requests.QUERY_PARAMETERS_MAX
QUERY_PARAMETER_FIELDS = source_requests.QUERY_PARAMETER_FIELDS
QUERY_PARAMETER_TYPES = source_requests.QUERY_PARAMETER_TYPES
QUERY_STRING_MAX_CHARS = source_requests.QUERY_STRING_MAX_CHARS
SOURCE_CONTRACT = source_requests.SOURCE_CONTRACT
SOURCE_FRESHNESS = source_requests.SOURCE_FRESHNESS
SOURCE_LOADS = source_requests.SOURCE_LOADS
SOURCE_ROLES = source_requests.SOURCE_ROLES
SSRSError = source_requests.SSRSError
ViewRequest = source_requests.ViewRequest
_CONTROL_CHARS = source_requests._CONTROL_CHARS
_CURSOR_SECRET = source_requests._CURSOR_SECRET
_DATE_VALUE = source_requests._DATE_VALUE
_INT_VALUE = source_requests._INT_VALUE
_PARAM_NAME = source_requests._PARAM_NAME
_RECORD_VALUE = source_requests._RECORD_VALUE
_REMOTE_EXEC = source_requests._REMOTE_EXEC
_REMOTE_TEXT = source_requests._REMOTE_TEXT
_cursor_digest = source_requests._cursor_digest
_is_column = source_requests._is_column
_normalize_param = source_requests._normalize_param
_param_defs = source_requests._param_defs
_utf16_length = source_requests._utf16_length
binding_problems = source_requests.binding_problems
bound_parameter_names = source_requests.bound_parameter_names
make_cursor = source_requests.make_cursor
parse_view_request = source_requests.parse_view_request
query_parameter_problems = source_requests.query_parameter_problems
source_contract_problems = source_requests.source_contract_problems

# Short server-side cache for the SSRS response. When several staff click
# Refresh within a few seconds of each other, we serve them all from one
# upstream fetch instead of hammering SSRS with identical requests. This is
# invisible to users: the dashboard still re-fetches every time, it just may
# get a copy that's up to a few seconds old. Set to 0 to disable caching.
CACHE_TTL_SECONDS = 20

# Short cache for SSRS *failures*. Without this, an SSRS outage means every
# Refresh click spawns its own PowerShell process that hangs for up to
# SSRS_TIMEOUT seconds - a process storm exactly when the machine is already
# having a bad day. With it, one failed fetch is shared for a few seconds.
# Set to 0 to disable.
ERROR_CACHE_TTL_SECONDS = 5

# Most requests this server will handle at once. One thread is created per
# accepted connection, so without a ceiling a local flood - or a browser
# opening many tabs against a slow upstream - can create threads and sockets
# without limit. Beyond this, connections are refused immediately with 503
# rather than queued invisibly. 24 is far above what one person's browser
# opens and low enough to be harmless.
MAX_CONCURRENT_REQUESTS = 24

# Longest a proxy request will wait for an in-progress SSRS fetch to finish
# before giving up. Without a bound, every waiting request sits for the whole
# upstream fetch; with one, a stalled upstream costs one slow request instead
# of every request at once.
PROXY_WAIT_SECONDS = 30

# Where to write the rotating log file. Defaults to a "logs" folder next to
# this script. Each file is capped; a few old files are kept for history.
LOG_DIR = "logs"
LOG_FILENAME = "permit_dashboard.log"
LOG_MAX_BYTES = 2 * 1024 * 1024     # 2 MB per file
LOG_BACKUP_COUNT = 5                # keep 5 rotated files (~10 MB total)


log = logging.getLogger("permit_dashboard")


def _support_identity_words():
    """This computer's user, domain and machine names, longest first, so a
    log line that names them can have them taken out (6.94)."""
    words = []
    for env in ("USERNAME", "USER", "LOGNAME", "USERDOMAIN", "COMPUTERNAME", "HOSTNAME"):
        value = os.environ.get(env, "").strip()
        if len(value) >= 3 and value.lower() not in [w.lower() for w in words]:
            words.append(value)
    try:
        host = socket.gethostname().split(".")[0]
    except OSError:
        host = ""
    if len(host) >= 3 and host.lower() not in [w.lower() for w in words]:
        words.append(host)
    return sorted(words, key=len, reverse=True)


_SCRUB_PATTERNS = (
    (re.compile(r"\b[A-Za-z][A-Za-z0-9+.-]*://\S+"), "<address>"),
    # Windows paths can have spaces even if the logger did not quote
    # them. Suppress through the next clause, not just the first word.
    (re.compile(r"(?:\\\\|\b[A-Za-z]:[\\/])[^;]*;?"), "<path>"),
    (re.compile(r"(?<![\w.>])/(?:[\w.~-]+/)+[\w.~-]*"), "<path>"),
    (re.compile(r"[\w.%+-]+@[\w-]+(?:\.[\w-]+)+"), "<email>"),
    (re.compile(r"'[^']*'|\"[^\"]*\""), "<text>"),
)


def scrub_support_text(text, identity=None):
    """One log message made safe to send in a problem report: the first line
    only, printable ASCII, no addresses, paths, email addresses, quoted text
    (a host name or value from a request), or this computer's user and
    machine names; at most SUPPORT_LOG_TEXT characters."""
    text = re.split(r"[\r\n]", str(text or ""), maxsplit=1)[0]
    for pattern, mark in _SCRUB_PATTERNS:
        text = pattern.sub(mark, text)
    for word in (_support_identity_words() if identity is None else identity):
        text = re.sub(r"(?<![A-Za-z0-9])" + re.escape(word) + r"(?![A-Za-z0-9])", "<name>", text, flags=re.IGNORECASE)
    text = re.sub(r"[^\x20-\x7e]", " ", text)
    text = re.sub(r" {2,}", " ", text).strip()
    return text[:SUPPORT_LOG_TEXT]


class _RecentProblems(logging.Handler):
    """Keeps the last SUPPORT_LOG_LINES warnings and errors, scrubbed."""

    def __init__(self):
        super().__init__(logging.WARNING)
        self.lines = collections.deque(maxlen=SUPPORT_LOG_LINES)
        self.count = 0
        self.identity = _support_identity_words()

    def emit(self, record):
        try:
            try:
                text = record.getMessage()
            except Exception:
                text = "a message that could not be written"
            line = {"at": record.created, "level": record.levelname if record.levelname in ("WARNING", "ERROR", "CRITICAL") else "WARNING",
                    "text": scrub_support_text(text, self.identity)}
            with self.lock:
                self.lines.append(line)
                self.count += 1
        except Exception:
            pass                        # the log must never break what it records

    def snapshot(self, now=None):
        now = time.time() if now is None else now
        with self.lock:
            lines, count = list(self.lines), self.count
        return {"count": count, "lines": [
            {"minutes_ago": max(0, int((now - line["at"]) // 60)), "level": line["level"], "text": line["text"]}
            for line in lines]}


RECENT_PROBLEMS = _RecentProblems()
log.addHandler(RECENT_PROBLEMS)


def support_info():
    """/support.json: the version, the problem-report address, and how this
    server runs (6.94): started by the desktop app or a console, for how long,
    on which Python, and the data-source choices in effect. Fixed words and
    numbers only."""
    return {"version": VERSION, "support_email": SUPPORT_EMAIL,
            "app": RUNNING_AS if RUNNING_AS in ("desktop app", "console", "service") else "unknown",
            "server_minutes": int((time.monotonic() - _SERVER_STARTED) // 60),
            "python": "%d.%d" % sys.version_info[:2],
            "sources": {"main": ACTIVE_WORKFLOW_SOURCE, "historic": HISTORIC_SOURCE, "land_use": LAND_USE_SOURCE}}


# The Inspections sources need the log (a bad developer fixture is logged);
# launch_app calls set_arrival_sources again with this person's settings.
set_arrival_sources()

# The dashboard page sends a tiny request to /ping every few seconds while it
# is open. The desktop launcher uses it only as a FALLBACK way to notice that
# the window has gone (when it cannot watch the browser process itself); see
# launch_app.py. Nothing about the report is involved.
_last_ping = time.monotonic()
_ping_count = 0


def note_ping():
    """A page heartbeat arrived."""
    global _last_ping, _ping_count
    _last_ping = time.monotonic()
    _ping_count += 1


def reset_ping_clock():
    """Start the 'time since last ping' clock now, without counting a ping."""
    global _last_ping
    _last_ping = time.monotonic()


def ping_count():
    return _ping_count


def seconds_since_ping():
    """Seconds since the page was last heard from. A request still being
    answered counts as hearing from it (6.46): while the window waits on
    slow reports, the browser can hold every connection it allows to this
    server, so its pings queue behind them and arrive late."""
    if requests_in_flight():
        return 0.0
    return time.monotonic() - _last_ping


_in_flight = [0]
_in_flight_lock = threading.Lock()


def requests_in_flight():
    """How many requests the server is answering right now."""
    with _in_flight_lock:
        return _in_flight[0]


def _request_began():
    with _in_flight_lock:
        _in_flight[0] += 1


def _request_ended():
    with _in_flight_lock:
        _in_flight[0] = max(0, _in_flight[0] - 1)


# ----------------------------------------------------------------------------
# SSRS fetch via PowerShell (handles NTLM/Kerberos transparently)
# ----------------------------------------------------------------------------

# The PowerShell that fetches a report as the signed-in user: see
# report_scripts.py for what it writes back and why.
_PS_FETCH_SCRIPT = report_scripts.PS_FETCH_SCRIPT


def host_is_local(host_header):
    """True if an HTTP Host header names this computer's loopback address.

    Accepts "localhost", "127.0.0.1" and "[::1]", with or without a port and
    in any letter case. A missing header is accepted: browsers always send
    one, so only simple non-browser tools (and old HTTP/1.0 probes) omit it.
    """
    if not host_header:
        return True
    host = host_header.strip().lower()
    if host.startswith("["):                       # bracketed IPv6 literal
        end = host.find("]")
        name = host[1:end] if end > 0 else host
    else:
        name = host.rsplit(":", 1)[0] if ":" in host else host
    return name.rstrip(".") in LOCAL_HOSTNAMES


def accela_record_url(raw):
    """The Accela record link to open, rebuilt from checked parts, or None.

    Accepts only https://ACCELA_HOST + ACCELA_RECORD_PATH with the known
    parameters (each once, ID1-ID3 required) and plain values, so this
    route can never open any other page or program.
    """
    if not isinstance(raw, str) or len(raw) > 1000:
        return None
    try:
        parts = urllib.parse.urlsplit(raw)
        if (parts.scheme != "https" or parts.netloc.lower() != ACCELA_HOST
                or parts.path != ACCELA_RECORD_PATH or parts.fragment):
            return None
        pairs = urllib.parse.parse_qsl(parts.query, keep_blank_values=True,
                                       strict_parsing=True)
    except ValueError:
        return None
    names = [k for k, _ in pairs]
    if len(set(names)) != len(names) or not set(names) <= set(ACCELA_LINK_PARAMS):
        return None
    if not {"ID1", "ID2", "ID3"} <= set(names):
        return None
    if not all(re.fullmatch(r"[A-Za-z0-9_.-]{1,40}", v) for _, v in pairs):
        return None
    return "https://%s%s?%s" % (ACCELA_HOST, ACCELA_RECORD_PATH,
                                urllib.parse.urlencode(pairs))


def open_in_default_browser(url):
    """Open a checked Accela link in the user's default browser (a new tab)."""
    return webbrowser.open(url, new=2)


def _hint_for_code(code, url=None):
    """Friendly, actionable guidance appended to an SSRS HTTP error."""
    url = url or SSRS_URL
    if code == 401:
        return (
            "\n\nHTTP 401 means Windows authentication wasn't accepted.\n"
            "  - Confirm your account can open the report in the report portal.\n"
            "  - If it can, the report server may not be treated as a trusted\n"
            "    intranet site for this account.\n"
            "  - Try the report URL directly in a browser:\n"
            "    " + url
        )
    if code == 403:
        return ("\n\nYour account does not have permission to read this report.\n"
                "Ask the report administrator for access.")
    if code == 404:
        return ("\n\nThe report has moved, been renamed or is not published "
                "yet. SSRS_URL (or HISTORIC_URL / LAND_USE_URL) near the top "
                "of serve_dashboard.py needs updating (and REPORT_XML_URL / "
                "HISTORIC_XML_URL / LAND_USE_XML_URL in the dashboard to match).")
    if code == 500:
        return ("\n\nThe report server hit an internal error. Open the URL in a "
                "browser to see the underlying message.")
    return ""


# When the dashboard runs as a desktop app there is no console window at all
# (see launch_app.py). A child console program started from such a process
# gets a NEW visible console window - one black flash per Refresh - unless it
# is started with CREATE_NO_WINDOW. Harmless when a console already exists,
# and 0 (no flag) on every other platform.
_NO_WINDOW = sql_workers.NO_WINDOW

POWERSHELL_MISSING = ("powershell.exe was not found. This server requires PowerShell, "
                      "which ships with every supported version of Windows.")


def _run_powershell(script, env, timeout, timed_out, missing=POWERSHELL_MISSING):
    """Run one PowerShell script with no window and return the finished
    process (stdout and stderr as bytes). Raises SSRSError(500, missing) when
    PowerShell is not installed, and the given timed_out SSRSError when it
    runs past timeout seconds. Every one-shot PowerShell the server starts
    goes through here (6.61), so the window flag and the two failures that
    tell staff what to do are written once."""
    try:
        return subprocess.run(
            ["powershell.exe", "-NoProfile", "-NonInteractive",
             "-ExecutionPolicy", "Bypass", "-Command", script],
            capture_output=True,
            timeout=timeout,
            env=env,
            creationflags=_NO_WINDOW,
        )
    except FileNotFoundError:
        raise SSRSError(500, missing)
    except subprocess.TimeoutExpired:
        raise timed_out


def _error_line(text):
    """(code, message) from a script's "ERR:<code>:<message>" answer (text
    after "ERR:"). A missing or unreadable code is 0: the server could not be
    reached. Split once: messages contain colons."""
    parts = text.split(":", 1)
    try:
        code = int(parts[0])
    except (ValueError, IndexError):
        code = 0
    return code, (parts[1] if len(parts) > 1 else "(no message)")


def _run_powershell_fetch(url=None):
    """Invoke PowerShell once and return raw bytes, or raise SSRSError.

    url is the report to fetch; the main report when omitted.
    """
    url = url or SSRS_URL
    env = os.environ.copy()
    env["SSRS_URL"] = url
    env["SSRS_TIMEOUT_SEC"] = str(SSRS_TIMEOUT)

    result = _run_powershell(
        _PS_FETCH_SCRIPT, env, SSRS_TIMEOUT + 30,
        SSRSError(504, "PowerShell did not return within %d seconds while fetching SSRS."
                  % (SSRS_TIMEOUT + 30)))

    stdout = result.stdout.decode("utf-8", errors="replace").strip()
    stderr = result.stderr.decode("utf-8", errors="replace").strip()

    if stdout.startswith("OK:"):
        try:
            return base64.b64decode(stdout[3:])
        except Exception as exc:  # pylint: disable=broad-except
            raise SSRSError(500, "Could not decode the PowerShell response (%s)." % exc)

    if stdout.startswith("ERR:"):
        code, message = _error_line(stdout[4:])
        reason = ""
        if "\nBODY64:" in message:
            message, body64 = message.rsplit("\nBODY64:", 1)
            try:
                reason = report_server_reason(base64.b64decode(body64))
            except Exception:  # pylint: disable=broad-except
                reason = ""          # an unreadable page must never hide the error
        if code == 0:
            raise SSRSError(
                502,
                "Could not reach the SSRS server.\n\nURL: %s\n\nReason: %s\n\n"
                "Most common causes:\n"
                "  - This machine is off the city network or VPN.\n"
                "  - The report server is down or unreachable.\n"
                "  - DNS can't resolve the report server's name.\n"
                "  - A TLS/certificate problem (the report server is HTTPS;\n"
                "    very old PowerShell versions can fail the handshake)."
                % (url, message),
            )
        # The reason goes FIRST: the dashboard's header line shows only the
        # first line of an error, and the reason is what tells staff (and
        # the report's owner) what actually went wrong.
        raise SSRSError(
            code,
            "%sThe report server returned HTTP %d.\n\nURL: %s\n\nMessage: %s%s"
            % (("Report server: %s\n\n" % reason) if reason else "",
               code, url, message, _hint_for_code(code, url)),
        )

    if result.returncode != 0:
        raise SSRSError(
            500,
            "PowerShell exited with code %d.\n\nstderr:\n%s"
            % (result.returncode, stderr or "(empty)"),
        )
    raise SSRSError(
        500,
        "Unexpected PowerShell output.\n\nstdout (first 400 chars):\n%s\n\nstderr:\n%s"
        % (stdout[:400], stderr or "(empty)"),
    )


# ----------------------------------------------------------------------------
# Reports straight from the database (LAND_USE_SOURCE, ACTIVE_WORKFLOW_SOURCE)
# ----------------------------------------------------------------------------

# The PowerShell that runs a report's query and writes report-shaped XML: see
# report_scripts.py.
_PS_SQL_SCRIPT = report_scripts.PS_SQL_SCRIPT
_PS_SQL_WORKER_SCRIPT = report_scripts.PS_SQL_WORKER_SCRIPT


def _land_use_connection_string():
    return ("Data Source=%s;Initial Catalog=%s;Integrated Security=SSPI;"
            "Application Name=Permit Review Dashboard;Connect Timeout=15"
            % (LAND_USE_SQL_SERVER, LAND_USE_SQL_DATABASE))


# What differs between the reports read straight from the database: the
# query, how long it may run, how its XML must look so the page reads it like
# the report's own export (see PS_SQL_SCRIPT), and what to tell staff.
# "linked" names the linked server a query runs AT (its remote text then binds
# request parameters with ? markers; binding_problems, roadmap Q2).
# "key" (6.89) names the result columns that identify one row of the query's
# grain: the developer kit counts rows that repeat it (tools/sql_dev.py audit)
# and tests hold it to the page's REPORT_SOURCES keys. A query whose rows have
# no natural identity (issued_contacts: every person contact is SortOrder 3)
# names every identifying column, so only a truly repeated row counts.
_SQL_REPORTS = {
    "land_use": {
        "sql": "LAND_USE_SQL", "timeout": "LAND_USE_SQL_TIMEOUT",
        "ns": "Land_x0020_Use_x0020_Active_x0020_Workflow_x0020_Tasks",
        "name": "Land Use Active Workflow Tasks", "tablix": "TaskTablix",
        "prefix": "Det_", "omit_null": False,
        "label": "Site Plan", "query_name": "LAND_USE_SQL", "key": ("RecordId", "TID4", "TID5"),
        "why": ("Site Plan Review reads the database directly, which needs your own read access "
                "(its report, \"Land Use Active Workflow Tasks\", is not published on the report "
                "server yet). Ask for read access to that database; you can also load an exported "
                "XML file."),
    },
    "land_use_live": {
        "sql": "LAND_USE_LIVE_SQL", "timeout": "LAND_USE_LIVE_SQL_TIMEOUT",
        "linked": "ERDBPROD",
        "ns": "Land_x0020_Use_x0020_Active_x0020_Workflow_x0020_Tasks",
        "name": "Land Use Active Workflow Tasks", "tablix": "TaskTablix",
        "prefix": "Det_", "omit_null": False,
        "label": "Site Plan (live)", "query_name": "LAND_USE_LIVE_SQL", "key": ("RecordId", "TID4", "TID5"),
        "where": "live Accela data for Site Plan Review",
        "why": ("Site Plan Review reads live Accela data through the reporting database's link "
                "to it, which your own account must be allowed to use. Until it is, the "
                "dashboard uses the daily copy (a day behind). Ask the database administrator "
                "for that access."),
    },
    "historic": {
        "sql": "HISTORIC_SQL", "timeout": "HISTORIC_SQL_TIMEOUT",
        "linked": "ERDBPROD",
        "ns": "ActiveLandmarkHistoricReviewPermits", "name": "ActiveLandmarkHistoricReviewPermits",
        "tablix": "Tablix1", "prefix": "", "omit_null": True,
        "label": "Historic", "query_name": "HISTORIC_SQL", "key": ("RecordID",),
        "where": "live Accela data for the Historic view",
        "why": ("This computer is set to read the Historic data straight from the database "
                "(historic_source in settings.ini). It reads live Accela data through the "
                "reporting database's link to it, which your own account must be allowed to use. "
                "Ask the database administrator for that access, or set historic_source = report "
                "to use the report server again."),
    },
    "tasks": {
        "sql": "TASKS_SQL", "timeout": "TASKS_SQL_TIMEOUT",
        "linked": "ERDBPROD",
        "ns": "DashboardWorkflowTasks", "name": "DashboardWorkflowTasks", "tablix": "Tasks",
        "prefix": "", "omit_null": True,
        "label": "workflow task", "query_name": "TASKS_SQL", "key": ("RecordID", "ProcessId", "StepId"),
        "where": "live Accela data for the workflow task list",
        "why": ("The workflow task list (who each review is assigned to now, and the other "
                "reviews on each permit) is read only from live Accela data, through the "
                "reporting database's link to it, which your own account must be allowed to "
                "use. Ask the database administrator for that access. The rest of the "
                "dashboard keeps working without it."),
    },
    "history": {
        "sql": "HISTORY_SQL", "timeout": "HISTORY_SQL_TIMEOUT",
        "linked": "ERDBPROD",
        "ns": "DashboardReviewHistory", "name": "DashboardReviewHistory", "tablix": "History",
        "prefix": "", "omit_null": True,
        "label": "review history", "query_name": "HISTORY_SQL", "key": ("RecordID", "ProcessId", "StepId", "Seq"),
        "where": "live Accela data for the review history",
        "why": ("The review history behind the Metrics panel's turnaround figures is read only "
                "from live Accela data, through the reporting database's link to it, which your "
                "own account must be allowed to use. Ask the database administrator for that "
                "access. The rest of the dashboard keeps working without it."),
    },
    "issuance": {
        "sql": "ISSUANCE_SQL", "timeout": "ISSUANCE_SQL_TIMEOUT",
        "linked": "ERDBPROD",
        "ns": "DashboardPermitIssuance", "name": "DashboardPermitIssuance", "tablix": "Issuance",
        "prefix": "", "omit_null": True,
        "label": "permit issuance", "query_name": "ISSUANCE_SQL", "key": ("RecordID", "ProcessId", "StepId"),
        "where": "live Accela data for the issuance queue",
        "why": ("The issuance queue (permits at Permit Issuance, with their balance, fees not "
                "yet invoiced and holds) is read only from live Accela data, through the "
                "reporting database's link to it, which your own account must be allowed to "
                "use. Ask the database administrator for that access. The rest of the "
                "dashboard keeps working without it."),
    },
    "issued": {
        "sql": "ISSUED_SQL", "timeout": "ISSUED_SQL_TIMEOUT",
        "linked": "ERDBPROD",
        "ns": "DashboardIssuedPermits", "name": "DashboardIssuedPermits", "tablix": "Issued",
        "prefix": "", "omit_null": True,
        "label": "issued permits", "query_name": "ISSUED_SQL", "key": ("RecordID",),
        "where": "live Accela data for the issued-permit summary",
        "why": ("The issued-permit summary is read only from live Accela data, through the "
                "reporting database's link to it, which your own account must be allowed to "
                "use. Ask the database administrator for that access. The rest of the "
                "dashboard keeps working without it."),
    },
    "issued_contacts": {
        "sql": "ISSUED_CONTACTS_SQL", "timeout": "ISSUED_CONTACTS_SQL_TIMEOUT",
        "linked": "ERDBPROD",
        "ns": "DashboardIssuedContacts", "name": "DashboardIssuedContacts", "tablix": "Contacts",
        "prefix": "", "omit_null": True,
        "label": "issued-permit contacts", "query_name": "ISSUED_CONTACTS_SQL", "key": ("RecordID", "Kind", "ContactType", "Name", "Business", "Phone", "Email"),
        "where": "live Accela data for the issued-permit contacts",
        "why": ("The contacts on issued permits are read only from live Accela data, through the "
                "reporting database's link to it, which your own account must be allowed to "
                "use. Ask the database administrator for that access. The rest of the "
                "dashboard keeps working without it."),
    },
    "issued_inspections": {
        "sql": "ISSUED_INSPECTIONS_SQL", "timeout": "ISSUED_INSPECTIONS_SQL_TIMEOUT",
        "linked": "ERDBPROD",
        "ns": "DashboardIssuedInspections", "name": "DashboardIssuedInspections", "tablix": "Inspections",
        "prefix": "", "omit_null": True,
        "label": "issued-permit inspection summary", "query_name": "ISSUED_INSPECTIONS_SQL", "key": ("RecordID",),
        "where": "live Accela data for the issued permits' inspection summary",
        "why": ("The inspection summary of issued permits is read only from live Accela data, "
                "through the reporting database's link to it, which your own account must be "
                "allowed to use. Ask the database administrator for that access. The rest of the "
                "dashboard keeps working without it."),
    },
    "intake": {
        "sql": "INTAKE_SQL", "timeout": "INTAKE_SQL_TIMEOUT",
        "linked": "ERDBPROD",
        "ns": "DashboardOnlineIntake", "name": "DashboardOnlineIntake", "tablix": "Intake",
        "prefix": "", "omit_null": True,
        "label": "online intake", "query_name": "INTAKE_SQL", "key": ("RecordID",),
        "where": "live Accela data for the online intake queue",
        "why": ("The online intake queue (records left at an open Intake task) is read only "
                "from live Accela data, through the reporting database's link to it, which "
                "your own account must be allowed to use. Ask the database administrator for "
                "that access. The rest of the dashboard keeps working without it."),
    },
    "inspections": {
        "sql": "INSPECTIONS_SQL", "timeout": "INSPECTIONS_SQL_TIMEOUT",
        "linked": "ERDBPROD",
        "ns": "DashboardInspections", "name": "DashboardInspections", "tablix": "Inspections",
        "prefix": "", "omit_null": True,
        "label": "inspections", "query_name": "INSPECTIONS_SQL", "key": ("RecordID", "InspectionId"),
        "where": "live Accela data for inspections",
        "why": ("A permit's inspections are read only from live Accela data, through the "
                "reporting database's link to it, which your own account must be allowed to "
                "use. Ask the database administrator for that access. The rest of the "
                "dashboard keeps working without it."),
    },
    "route_day": {
        "sql": "ROUTE_DAY_SQL", "timeout": "ROUTE_DAY_SQL_TIMEOUT",
        "linked": "ERDBPROD",
        "ns": "DashboardRouteDay", "name": "DashboardRouteDay", "tablix": "RouteDay",
        "prefix": "", "omit_null": False,
        "label": "inspection routes", "query_name": "ROUTE_DAY_SQL", "key": ("Agency", "InspectionId"),
        "where": "live Accela data for today's inspection routes",
        "why": ("Today's inspection routes are read only from live Accela data, through the "
                "reporting database's link to it, which your own account must be allowed to "
                "use. Ask the database administrator for that access. The rest of the "
                "dashboard keeps working without it."),
    },
    "inspection_actuals": {
        "sql": "INSPECTION_ACTUALS_SQL", "timeout": "INSPECTION_ACTUALS_SQL_TIMEOUT",
        "linked": "ERDBPROD",
        "ns": "DashboardInspectionActuals", "name": "DashboardInspectionActuals", "tablix": "Actuals",
        "prefix": "", "omit_null": False,
        "label": "completed inspections", "query_name": "INSPECTION_ACTUALS_SQL", "key": ("Agency", "InspectionId"),
        "where": "live Accela data for completed inspections",
        "why": ("Completed inspections are read only from live Accela data, through the "
                "reporting database's link to it, which your own account must be allowed to "
                "use. Ask the database administrator for that access. The rest of the "
                "dashboard keeps working without it."),
    },
    "active_workflow": {
        "sql": "ACTIVE_WORKFLOW_SQL", "timeout": "ACTIVE_WORKFLOW_SQL_TIMEOUT",
        "ns": "Permit_Active_Workflow", "name": "Permit_Active_Workflow", "tablix": "Tablix1",
        "prefix": "", "omit_null": True,
        "label": "active workflow", "query_name": "ACTIVE_WORKFLOW_SQL", "key": ("RECORD_ID",),
        "why": ("This computer is set to read the active workflow data straight from the database "
                "(active_workflow_source in settings.ini), which needs your own read access. Ask "
                "for read access to that database, or set active_workflow_source = report to use "
                "the report server again."),
    },
}
source_requests.use_registries(DATABASE_VIEWS, _SQL_REPORTS, globals())


# -- Running PowerShells for the database queries (6.56) ----------------------
# Every database query used to start its own powershell.exe, which then
# compiled the C# row writer (6.44) before reading a single row: seconds of
# CPU per query, paid again by each of the several queries a Refresh runs.
# The server now keeps a few PowerShells running (PS_SQL_WORKER_SCRIPT); each
# answers one query at a time, compiles the writer once, and is reused. A
# query that finds none waiting starts one, so queries still run side by
# side. The first is started (and the writer compiled, on the self-test
# table) as the server starts. Anything unexpected from a running one ends
# that PowerShell and the query is run the old way, in its own process.
# Off until start_sql_workers() (the server and desktop app call it), so the
# tests' mocked subprocess.run still sees every query.
SQL_WORKERS_KEPT = 2            # PowerShells kept waiting between queries; 0 = off
SQL_WORKER_IDLE_SECONDS = 900   # one unused this long is ended (memory)
_sql_workers = None


# The processes themselves: sql_workers.py (6.61). Re-exported under their
# old names so callers and tests keep using serve_dashboard.<name>.
_WorkerFailed = sql_workers.WorkerFailed
_WorkerTimedOut = sql_workers.WorkerTimedOut
_WorkerClosed = sql_workers.WorkerClosed


def _SqlWorker():
    """One worker running this server's worker script."""
    return sql_workers.SqlWorker(_PS_SQL_WORKER_SCRIPT)


def _SqlWorkerPool(kept):
    """A pool running this server's worker script (sql_workers.SqlWorkerPool)."""
    return sql_workers.SqlWorkerPool(kept, _PS_SQL_WORKER_SCRIPT, SQL_WORKER_IDLE_SECONDS)


def start_sql_workers():
    """Keep PowerShells running for the database queries (Windows only),
    and warm the first one up in the background: it compiles the row writer
    on the self-test table, so the first real query does not wait for it."""
    global _sql_workers
    if _sql_workers is not None or os.name != "nt" or SQL_WORKERS_KEPT <= 0:
        return _sql_workers
    _sql_workers = _SqlWorkerPool(SQL_WORKERS_KEPT)

    pool = _sql_workers

    def warm():
        if _sql_workers is not pool:        # already stopped
            return
        try:
            _run_sql_report("land_use", selftest=True, worker_pool=pool)
        except Exception as exc:  # warming is an optimisation; queries still work
            log.info("Database query PowerShell was not warmed up (%s)", type(exc).__name__)

    threading.Thread(target=warm, daemon=True, name="sql-worker-warm").start()
    return _sql_workers


# Queries a failed worker handed to a PowerShell of their own (PERF2,
# 6.68), since the server started. Counted here because the pool only knows
# that its worker failed, not that the query then ran elsewhere.
_sql_fallbacks = {"count": 0}
_sql_fallbacks_lock = threading.Lock()


def sql_worker_stats():
    """Counts only, for the connection checks (information; never a check):
    whether the PowerShells are kept running, the pool's counts and the
    fallbacks to one-process queries."""
    pool = _sql_workers
    with _sql_fallbacks_lock:
        fallbacks = _sql_fallbacks["count"]
    out = {"running": pool is not None, "fallbacks": fallbacks}
    if pool is not None:
        out.update(pool.stats())
    return out


def stop_sql_workers():
    global _sql_workers
    pool, _sql_workers = _sql_workers, None
    if pool is not None:
        pool.close()


def _payload_budget(report):
    """Release-controlled budgets only; other current lists stay full scope."""
    return next((view.get("payload", {}) for view in DATABASE_VIEWS.values()
                 if view["report"] == report), {})


def _sql_report_env(spec, sql, timeout, budget, request, selftest, profile=False):
    """The REPORT_* settings PS_SQL_SCRIPT (and a worker) reads for one query,
    on a copy of this process's environment."""
    env = os.environ.copy()
    env["REPORT_SQL_B64"] = base64.b64encode(sql.encode("utf-8")).decode("ascii")
    env["REPORT_SQL_CONNECTION"] = _land_use_connection_string()
    env["REPORT_SQL_TIMEOUT_SEC"] = str(timeout)
    env["REPORT_XML_NS"] = spec["ns"]
    env["REPORT_XML_NAME"] = spec["name"]
    env["REPORT_XML_TABLIX"] = spec["tablix"]
    env["REPORT_XML_PREFIX"] = spec["prefix"]
    env["REPORT_XML_OMIT_NULL"] = "1" if spec["omit_null"] else "0"
    env.pop("REPORT_SQL_PARAMS_B64", None)
    if request is not None and request.bound():
        env["REPORT_SQL_PARAMS_B64"] = base64.b64encode(
            json.dumps(request.bound(), separators=(",", ":"), ensure_ascii=True).encode("ascii")).decode("ascii")
    env["REPORT_MAX_ROWS"] = str(budget.get("max_rows", 0))
    env["REPORT_MAX_BYTES"] = str(budget.get("max_bytes", 0))
    env["REPORT_MAX_VALUE_CHARS"] = str(budget.get("max_value_chars", 0))
    env.pop("REPORT_SQL_SELFTEST", None)
    if selftest:
        env["REPORT_SQL_SELFTEST"] = "1"
    # 6.89: column types and separate timings, for the developer kit only.
    env.pop("REPORT_SQL_PROFILE", None)
    if profile:
        env["REPORT_SQL_PROFILE"] = "1"
    return env


def _sql_worker_answer(env, timeout, timed_out, label, worker_pool=None):
    """The answer line from a running worker (6.56), or None when there is no
    pool or the worker failed (the caller then runs the query on its own)."""
    pool = worker_pool if worker_pool is not None else _sql_workers
    if pool is None:
        return None
    try:
        return pool.run({k: v for k, v in env.items() if k.startswith("REPORT_")}, timeout).strip()
    except _WorkerTimedOut:
        raise timed_out
    except _WorkerClosed:
        raise SSRSError(503, "The dashboard is shutting down. Reopen the dashboard and try Refresh data again.")
    except (_WorkerFailed, OSError) as exc:
        log.info("Database query PowerShell failed (%s); running the %s query on its own",
                 type(exc).__name__, label)
        with _sql_fallbacks_lock:
            _sql_fallbacks["count"] += 1
        return None


def _sql_report_data(raw, budget, label=None):
    """The XML bytes of an "OK:<base64>" answer, held to its byte budget."""
    limit = budget.get("max_bytes", 0)
    if limit and len(raw) - 3 > 4 * ((limit + 2) // 3):
        raise SSRSError(413, _limit_hint(label))
    try:
        data = base64.b64decode(raw[3:], validate=True)
    except (ValueError, TypeError) as exc:
        raise SSRSError(500, "Could not decode the database response (%s)." % exc)
    if limit and len(data) > limit:
        raise SSRSError(413, _limit_hint(label))
    return data


def _sql_report_error(text, request, spec, label, where, redact):
    """The SSRSError for an "ERR:" answer (text after "ERR:"), with where the
    query failed (SQL#<number>@<line>) kept apart from the message."""
    code, detail = _error_line(text)
    sql_number = sql_line = None
    where_failed = _SQL_ERROR_PLACE.match(detail)
    if where_failed:
        sql_number, sql_line = int(where_failed.group(1)), int(where_failed.group(2))
        detail = detail[where_failed.end():] or "(no message)"
    failure = _sql_failure(code, redact(detail), request, spec, label, where)
    failure.sql_number, failure.sql_line = sql_number, sql_line
    return failure


def _run_sql_report(report, selftest=False, request=None, budget=None, worker_pool=None, profile=False):
    """Run one report's query (_SQL_REPORTS) with the user's Windows sign-in
    and return the rows as that report's XML (bytes), or raise SSRSError with
    what to do. `request` (a ViewRequest) supplies typed, bound parameters;
    its values are removed from any error text. `budget` overrides the
    report's payload budget (a parameterized view's own). Warmup supplies its
    captured worker_pool so concurrent shutdown cannot turn it into a
    one-shot query after clearing the global pool. `profile` (the developer
    kit's audit, 6.89) adds column types and timings to the answer
    (PS_SQL_SCRIPT, REPORT_SQL_PROFILE)."""
    spec = _SQL_REPORTS[report]
    sql = globals()[spec["sql"]]            # looked up now, so tests can replace it
    timeout = globals()[spec["timeout"]]
    budget = budget if budget is not None else _payload_budget(report)
    env = _sql_report_env(spec, sql, timeout, budget, request, selftest, profile)
    redact = request.redact if request is not None else (lambda text: text)
    label = spec["label"]
    where = spec.get("where") or "the %s data in the %s database" % (label, LAND_USE_SQL_DATABASE)
    timed_out = SSRSError(504, "Database: the %s query did not finish within %d seconds. "
                               "Try Refresh data again later." % (label, timeout + 30))
    raw = _sql_worker_answer(env, timeout + 30, timed_out, label, worker_pool)
    stderr_bytes = b""
    if raw is None:
        result = _run_powershell(_PS_SQL_SCRIPT, env, timeout + 30, timed_out)
        raw, stderr_bytes = result.stdout.strip(), result.stderr
    if raw.startswith(b"OK:"):
        return _sql_report_data(raw, budget, label)
    stdout = raw.decode("utf-8", errors="replace")
    if stdout.startswith("ERR:"):
        raise _sql_report_error(stdout[4:], request, spec, label, where, redact)
    stderr = stderr_bytes.decode("utf-8", errors="replace").strip()
    if request is not None:
        raise SSRSError(500, "The data query returned an unexpected answer. Retry or ask the maintainer to check this source.")
    raise SSRSError(500, "Unexpected PowerShell output from the %s query.\n\n"
                         "stdout (first 400 chars):\n%s\n\nstderr:\n%s"
                    % (label, redact(stdout[:400]), redact(stderr) or "(empty)"))


# "SQL#<number>@<line>:" ahead of a database error message (PS_SQL_SCRIPT).
_SQL_ERROR_PLACE = re.compile(r"SQL#(-?\d{1,9})@(\d{1,9}):")


def _sql_failure(code, detail, request, spec, label, where):
    """The staff-facing SSRSError for one failed database query (to raise)."""
    if request is not None:
        # Driver messages can contain host/logins and transformed input
        # that exact-value replacement cannot reliably remove.
        messages = {
            403: (403, "Your Windows account cannot read this data source. Ask the maintainer to check access."),
            504: (504, "This data query timed out. Narrow the request or retry later."),
            0: (502, "The data source could not be reached. Check the city network or VPN and retry."),
            413: (413, "This data answer exceeds its safe load limit. Narrow the request or ask the maintainer to review its budget."),
        }
        status, hint = messages.get(code, (500, "This data query failed. Ask the maintainer to check the source contract."))
        return SSRSError(status, hint)
    if code == 413:
        return SSRSError(413, _limit_hint(label))
    if code == 403:
        return SSRSError(403, "Database: your Windows account cannot read %s.\n\n%s\n\nDetail: %s"
                        % (where, spec["why"], detail))
    if code == 504:
        return SSRSError(504, "Database: the %s query timed out. Try Refresh data again "
                             "later.\n\nDetail: %s" % (label, detail))
    if code == 0:
        return SSRSError(502, "Database: could not reach the database server for the %s "
                             "data. Check the city network or VPN.\n\nDetail: %s" % (label, detail))
    return SSRSError(500, "Database: the %s query failed. The query in report_scripts.py "
                         "(%s) may no longer match the database.\n\nDetail: %s"
                    % (label, spec["query_name"], detail))


def _run_powershell_sql(selftest=False):
    """The Site Plan (Land Use) rows from the database, as the report's XML."""
    return _run_sql_report("land_use", selftest)


def _run_powershell_land_use_live_sql(selftest=False):
    """The Site Plan rows from live Accela data (6.14), as the report's XML."""
    return _run_sql_report("land_use_live", selftest)


def _run_powershell_active_sql(selftest=False):
    """The active workflow rows from the database, as the report's XML."""
    return _run_sql_report("active_workflow", selftest)


def _run_powershell_historic_sql(selftest=False):
    """The Historic rows from live Accela data, as the report's XML."""
    return _run_sql_report("historic", selftest)


# ----------------------------------------------------------------------------
# Direct database access check (--diagnose --database; migration Phase 1)
# ----------------------------------------------------------------------------

# The read-only probes and the PowerShell that runs them: see report_scripts.py.
DB_PROBES = report_scripts.DB_PROBES
_PS_DB_PROBE_SCRIPT = report_scripts.PS_DB_PROBE_SCRIPT
# Seconds each probe may run. Counting the active workflow view takes as long
# as the view itself; the live Historic probe goes to the Accela-hosted
# database and back. 6.38: 120 (staff request), for the two-year issued counts.
DB_PROBE_TIMEOUT = 120
# The base tables are a daily copy. A weekend plus a Monday holiday leaves the
# newest workflow change about 3.5 days old on a Tuesday morning, so only an
# age beyond that means the copy has stopped.
DB_COPY_MAX_AGE_HOURS = 96
# 6.39: each answer may end with "@<milliseconds>", how long it took.
_DB_PROBE_LINE = re.compile(r"^(db_[a-z_]{1,40})=(-?[0-9]{1,12}|![0-9]{1,3})(?:@([0-9]{1,9}))?$")


class _ProbeAnswers(dict):
    """{name: int or "!code"}, plus .ms {name: milliseconds} when reported."""
    def __init__(self):
        dict.__init__(self)
        self.ms = {}


def _run_powershell_db_probes(selftest=False):
    """Run DB_PROBES with the user's Windows sign-in on the Site Plan database
    server. Returns {name: int} for answers and {name: "!code"} for failures;
    raises SSRSError when PowerShell itself could not run. Only numbers and
    codes cross back: never rows, names or error text."""
    env = os.environ.copy()
    env["DB_PROBE_CONNECTION"] = _land_use_connection_string()
    env["DB_PROBE_TIMEOUT_SEC"] = str(DB_PROBE_TIMEOUT)
    env["DB_PROBE_COUNT"] = str(len(DB_PROBES))
    for i, (name, sql) in enumerate(DB_PROBES, 1):
        env["DB_PROBE_%d_NAME" % i] = name
        env["DB_PROBE_%d_SQL_B64" % i] = base64.b64encode(sql.encode("utf-8")).decode("ascii")
    if selftest:
        env["DB_PROBE_SELFTEST"] = "1"
    result = _run_powershell(_PS_DB_PROBE_SCRIPT, env, DB_PROBE_TIMEOUT * len(DB_PROBES) + 30,
                             SSRSError(504, "The database checks did not finish in time."),
                             missing="powershell.exe was not found.")
    answers = _ProbeAnswers()
    for line in result.stdout.decode("ascii", errors="replace").splitlines():
        match = _DB_PROBE_LINE.match(line.strip())
        if match:
            value = match.group(2)
            answers[match.group(1)] = value if value.startswith("!") else int(value)
            if match.group(3) is not None:
                answers.ms[match.group(1)] = int(match.group(3))
    return answers


# What each probe is called in support output, and what passing means.
_DB_PROBE_LABELS = {
    "db_active_workflow": "the active workflow view",
    "db_copy_age_hours": "the daily copy of Accela",
    "db_site_plan": "the Site Plan tables",  # counted as LAND_USE_SQL lists them
    "db_site_plan_live": "live Accela data for Site Plan Review",
    "db_site_plan_repeats": "the Site Plan task keys",
    "db_historic_live": "live Accela data for Historic",
    "db_tasks_live": "live Accela data for the workflow task list",
    "db_issuance_live": "live Accela data for the issuance queue",
    "db_issuance_fees_new": "the issuance queue's fee status",
    "db_issuance_no_review": "the no-review permits at Permit Issuance",
    "db_issued_live": "live Accela data for the issued-permit summary",
    "db_issued_one_year": "issued permits over 1 year",
    "db_issued_two_years": "issued permits over 2 years",
    "db_issued_five_years": "issued permits over 5 years",
    "db_issued_assigned": "the issued permits' Assigned to Staff",
    "db_issued_assigned_named": "the staff names for that Assigned to Staff",
    "db_issued_contacts_live": "live Accela data for the issued-permit contacts",
    "db_inspections_live": "live Accela data for inspections",
    "db_issued_inspections_live": "live Accela data for the issued permits' inspection summary",
    "db_issued_old_form": "the issued permits found the 6.38 way (timing comparison)",
    "db_history_live": "live Accela data for the review history",
    "db_intake_live": "live Accela data for the online intake queue",
    "db_intake_queue_intake": "the Intake queue",
    "db_intake_queue_needinfo": "the Needs Information queue",
    "db_intake_queue_other": "the Left at Intake queue",
    "db_route_day_live": "live Accela data for today's inspection routes",
    "db_inspection_actuals_live": "live Accela data for yesterday's completed inspections",
}


def _sentence(text):
    """First letter up, the rest as written (str.capitalize() lowercased
    "Site Plan" and "Accela" in 5.61)."""
    return text[:1].upper() + text[1:]


def _db_probe_failure(name, code):
    label = _DB_PROBE_LABELS[name]
    if code == "!403":
        return "This Windows account cannot read %s. Ask the database administrator for read access." % label
    if code == "!404":
        if name in ("db_historic_live", "db_tasks_live", "db_issuance_live", "db_issuance_fees_new",
                    "db_issuance_no_review", "db_issued_live", "db_history_live", "db_site_plan_live",
                    "db_issued_contacts_live", "db_inspections_live",
                    "db_issued_assigned", "db_issued_assigned_named",
                    "db_issued_one_year", "db_issued_two_years", "db_issued_five_years",
                    "db_issued_inspections_live", "db_issued_old_form", "db_intake_live",
                    "db_intake_queue_intake", "db_intake_queue_needinfo", "db_intake_queue_other",
                    "db_route_day_live", "db_inspection_actuals_live"):
            return ("Live Accela data could not be reached through the reporting database. "
                    "Ask the database administrator whether the dashboard may use that connection.")
        return "%s was not found in the reporting database. Ask the dashboard maintainer to check it." % _sentence(label)
    if code == "!504":
        return "%s did not answer within %d seconds. Try again later." % (_sentence(label), DB_PROBE_TIMEOUT)
    if code == "!0":
        return "The reporting database could not be reached. Check the city network or VPN and try again."
    return "%s could not be read. Ask the dashboard maintainer for help." % _sentence(label)


def _db_probe_success(name, value):
    if name == "db_copy_age_hours":
        hours = max(value, 0)
        if hours > DB_COPY_MAX_AGE_HOURS:
            return "fail", ("The newest workflow activity in the daily copy of Accela was recorded %d hours ago. "
                            "Ask the database administrator whether the nightly copy is still running." % hours)
        # Roadmap A4: MAX(REC_DATE) is the latest recorded activity, not the
        # time the copy last ran (a quiet weekend makes a healthy copy look
        # old). Say what was measured until the DBA gives a load watermark.
        return "pass", ("The newest workflow activity in the daily copy of Accela was recorded about "
                        "%d hours ago (latest recorded activity; the copy's own load time is not "
                        "reported)." % hours)
    if name == "db_active_workflow" and value <= 0:
        return "fail", ("The active workflow view returned no rows. Ask the dashboard maintainer "
                        "to compare it with the report.")
    if name == "db_site_plan_repeats":
        # Information for the maintainer (roadmap B2), never a failure: it
        # says whether repeated Site Plan task names occur today.
        return "pass", ("The Site Plan task keys can be read (%d repeated task names on one "
                        "record; each is kept as its own task)." % value)
    counted = {"db_active_workflow": "%d rows", "db_site_plan": "%d active tasks",
               "db_historic_live": "%d active review tasks",
               "db_tasks_live": "%d active tasks",
               "db_issuance_live": "%d permits at Permit Issuance",
               "db_issuance_fees_new": "%d fee items marked NEW (assessed, not invoiced) on them",
               "db_issuance_no_review": "%d with no Plan/Zoning Review tasks or every reported review Not Required",
               "db_issued_live": "%d permits issued in the last 1097 days and not closed",
               "db_issued_one_year": "%d issued in the last year and not closed",
               "db_issued_two_years": "%d issued in the last 2 years and not closed",
               "db_issued_five_years": "%d issued in the last 5 years and not closed",
               "db_issued_assigned": "%d of them have an Assigned to Staff",
               "db_issued_assigned_named": "%d of those find a name in the staff table",
               "db_issued_contacts_live": "%d professionals and contacts on them",
               "db_inspections_live": "%d completed inspections on them",
               "db_issued_inspections_live": "%d of the issued permits have a completed inspection",
               "db_issued_old_form": "%d permits, which should equal the issued-permit count",
               "db_history_live": "%d review statuses in the last 180 days",
               "db_intake_live": "%d BLD records at an open Intake task",
               "db_intake_queue_intake": "%d new online submittals",
               "db_intake_queue_needinfo": "%d waiting on the applicant",
               "db_intake_queue_other": "%d records that moved on with Intake still open",
               "db_site_plan_live": "%d Site Plan tasks",
               "db_route_day_live": "%d inspections on today's routes",
               "db_inspection_actuals_live": "%d inspections completed yesterday"}[name] % value
    return "pass", "%s can be read (%s)." % (_sentence(_DB_PROBE_LABELS[name]), counted)


def _diagnostic_database():
    """One check per DB_PROBES entry: [(check, status, message)]."""
    try:
        answers = _run_powershell_db_probes()
    except Exception:  # PowerShell/OS details must not enter support output
        answers = {}
    results = []
    for name, _sql in DB_PROBES:
        value = answers.get(name)
        if value is None:
            status, message = "fail", "The database check could not complete. Ask the dashboard maintainer for help."
        elif isinstance(value, str):
            status, message = "fail", _db_probe_failure(name, value)
        else:
            status, message = _db_probe_success(name, value)
        # 6.39: how long each check took, so a slow query can be found.
        ms = getattr(answers, "ms", {}).get(name)
        if value is not None and ms is not None:
            message += " Took %.1f seconds." % (ms / 1000.0)
        results.append((name, status, message))
    return results


def _report_not_published(exc):
    """Did the report server say the report does not exist (as opposed to
    failing to run it)? SSRS answers rsItemNotFound with HTTP 500 or 404."""
    return exc.http_code == 404 or "rsItemNotFound" in (exc.message or "")


# Which Site Plan answer was live (6.14): the database step tries live Accela
# data first and the daily copy second, so the freshness header depends on
# which one answered. Holds (answer bytes, freshness) of the last success;
# _provenance_headers matches it against the body it serves.
_land_use_answer = (None, "unknown")


def _land_use_from_database():
    """Site Plan rows from the database: live Accela data (LAND_USE_LIVE_SQL)
    first, then the daily copy (LAND_USE_SQL) if the live query fails or its
    answer breaks the source contract. Raise SSRSError when both fail (the
    daily copy's error, which says what to do; the live one is logged)."""
    global _land_use_answer
    try:
        data = _run_powershell_land_use_live_sql()
        problem = _database_answer_problem(data, False, ("Det_RecordId",), "land_use_live")
        if not problem:
            _land_use_answer = (data, "live")
            return data
        log.warning("Site Plan from live Accela data %s; using the daily copy", problem)
    except SSRSError as exc:
        log.warning("Site Plan from live Accela data failed (%s); using the daily copy", exc.http_code)
    data = _run_powershell_sql()
    _land_use_answer = (data, "unknown")
    return data


def fetch_land_use_upstream():
    """The Site Plan XML from the database (live, then the daily copy) or the
    report server (LAND_USE_SOURCE), with the same rule as the other sources.
    Raise SSRSError on failure."""
    return _from_source(LAND_USE_SOURCE, lambda: _land_use_from_database(),
                        lambda: _run_powershell_fetch(LAND_USE_URL), "Site Plan",
                        required=("Det_RecordId",), report="land_use")


def _report_rows(data, required=(), budget=None, label=None):
    """What report-shaped XML holds: (rows, names, root, bad_rows, foreign_rows). rows counts
    <Details> elements by name in any namespace; names is every attribute name
    seen on them; root is (namespace, local name, Name attribute) of the
    document element; bad_rows counts rows missing any `required` attribute or
    carrying it empty; foreign_rows counts Details outside the root namespace.
    None when it is not XML at all.

    A substring test is not enough: the database serializer always writes a
    <Details_Collection> wrapper, even around zero rows, and "<Details" matches
    it (independent review 2026-12-07, finding 1; roadmap A1)."""
    budget = budget or {}
    if budget.get("max_bytes") and len(data) > budget["max_bytes"]:
        raise SSRSError(413, _limit_hint(label))
    rows = bad = foreign = 0
    names = set()
    root = None
    try:
        for event, el in ET.iterparse(io.BytesIO(data), events=("start", "end")):
            if event == "start":
                if root is None:
                    root = (_tag_namespace(el.tag), el.tag.rsplit("}", 1)[-1], el.get("Name", ""))
                continue
            if el.tag.rsplit("}", 1)[-1] != "Details":
                continue
            rows += 1
            _hold_row_to_budget(el, rows, budget, label)
            if _tag_namespace(el.tag) != root[0]:
                foreign += 1
            names.update(el.attrib)
            if any(not (el.get(k) or "").strip() for k in required):
                bad += 1
            el.clear()
    except ET.ParseError:
        return None
    return rows, names, root, bad, foreign


def _tag_namespace(tag):
    """The namespace of an ElementTree tag ("{ns}name"), or ""."""
    return tag[1:].split("}", 1)[0] if tag.startswith("{") else ""


def _hold_row_to_budget(el, rows, budget, label=None):
    """Refuse the whole answer (413) once a row is past the view's row budget
    or carries a value longer than its value budget (UTF-16 units, as the
    browser and SqlClient count them)."""
    if budget.get("max_rows") and rows > budget["max_rows"]:
        raise SSRSError(413, _limit_hint(label))
    limit = budget.get("max_value_chars")
    if limit and any(len(v) > limit or (not v.isascii() and len(v.encode("utf-16-le")) > 2 * limit)
                     for v in el.attrib.values()):
        raise SSRSError(413, _limit_hint(label))


def _database_answer_problem(data, need_rows, required, report=None, columns=(), budget=None):
    """Why a database answer must not be used, or "" when it is fine.
    A small schema contract only (roadmap R8): is it XML, is it this view's
    own document (report: the _SQL_REPORTS id whose namespace and Name the
    root must carry), does it hold rows when the source is never legitimately
    empty, does EVERY row carry its key (`required`, non-empty), and is each
    optional column present on at least one row. Business rules stay in the
    page; NULL optional values are legitimate."""
    seen = _report_rows(data, required, budget, _SQL_REPORTS[report]["label"] if report else None)
    if seen is None:
        return "was not readable XML"
    rows, names, root, bad, foreign = seen
    if report is not None:
        spec = _SQL_REPORTS[report]
        if root is None or root[1] != "Report" or (root[0] != spec["ns"] or root[2] != spec["name"]):
            return "was not the %s document (wrong root or namespace)" % spec["label"]
    if foreign:
        return "had rows outside the report namespace"
    if need_rows and not rows:
        return "had no rows"
    if rows and required and not set(required) <= names:
        return "was missing %s" % ", ".join(sorted(set(required) - names))
    if bad:
        return "had %d row%s without %s" % (bad, "" if bad == 1 else "s", ", ".join(required))
    if rows and columns and not set(columns) <= names:
        return "was missing %s" % ", ".join(sorted(set(columns) - names))
    return ""


def _from_source(source, from_database, from_report, label, need_rows=False,
                 required=(), report=None):
    """The shared rule behind every source setting: "database" only, "auto"
    the database then the report server, otherwise the report server.

    On "auto", a database answer that breaks the source's contract counts as a
    failure too, and the report server is tried once:
    need_rows: no rows at all (the active workflow is never empty; an empty
        answer means the view or the query is wrong). Historic can be empty.
    required: attribute names EVERY row must carry (the page's key column).
    report: the _SQL_REPORTS id whose root the database answer must have.
    "database" returns whatever the database said; the page reports it.
    """
    if source == "database":
        return from_database()
    if source != "auto":
        return from_report()
    try:
        data = from_database()
        problem = _database_answer_problem(data, need_rows, required, report)
        if not problem:
            return data
        log.warning("%s from the database %s; using the report server", label, problem)
        db_failure = SSRSError(502, "The answer from the database %s." % problem)
    except SSRSError as exc:
        log.warning("%s from the database failed (%s); using the report server",
                    label, exc.http_code)
        db_failure = exc
    try:
        return from_report()
    except SSRSError as exc:
        raise _both_sources_failed(label, db_failure, exc)


def _both_sources_failed(label, db_failure, report_failure):
    """One error naming both tries, so recovery help can say which source
    failed and why (roadmap A5). An unpublished report (Site Plan) is not the
    interesting failure: the database's code and advice come first then."""
    lead = db_failure if _report_not_published(report_failure) else report_failure
    message = ("%s could not be loaded from the database or from the report server.\n\n"
               "Database: %s\n\nReport server: %s"
               % (label, db_failure.message.strip(), report_failure.message.strip()))
    return SSRSError(lead.http_code, message)


def fetch_active_workflow_upstream():
    """The active workflow XML from the report server or the database
    (ACTIVE_WORKFLOW_SOURCE). Raise SSRSError on failure."""
    # Looked up by name at call time, so tests can replace either function.
    return _from_source(ACTIVE_WORKFLOW_SOURCE, lambda: _run_powershell_active_sql(),
                        lambda: _run_powershell_fetch(), "Active workflow",
                        need_rows=True, required=("RECORD_ID",), report="active_workflow")


def fetch_historic_upstream():
    """The Historic XML from the report server or live Accela data
    (HISTORIC_SOURCE). Raise SSRSError on failure."""
    return _from_source(HISTORIC_SOURCE, lambda: _run_powershell_historic_sql(),
                        lambda: _run_powershell_fetch(HISTORIC_URL), "Historic",
                        required=("RecordID",), report="historic")


# Reading the reason out of a report-server error page lives in
# report_scripts.py; this name keeps the server's callers and tests unchanged.
report_server_reason = report_scripts.report_server_reason


# -- Short response cache, with single-flight de-duplication -----------------

class _SSRSCache(report_cache.ReportCache):
    """The report cache (report_cache.py) fetching this server's way: a
    callable (DATABASE_VIEWS), a module function named `fetcher` (looked up
    by name at call time, so tests can replace it), or the report at `url`
    (the main report when None)."""

    def __init__(self, ttl, error_ttl, wait_timeout, url=None, fetcher=None, func=None):
        report_cache.ReportCache.__init__(self, ttl, error_ttl, wait_timeout, func)
        self.url = url
        self.fetcher = fetcher

    def _fetch(self):
        if self.func is not None:
            return self.func()
        if self.fetcher:
            return globals()[self.fetcher]()
        return _run_powershell_fetch() if self.url is None else _run_powershell_fetch(self.url)


_cache = _SSRSCache(CACHE_TTL_SECONDS, ERROR_CACHE_TTL_SECONDS, PROXY_WAIT_SECONDS,
                    fetcher="fetch_active_workflow_upstream")
# The Historic report has its own cache, so one report's failure or slowness
# never holds the other back.
_historic_cache = _SSRSCache(CACHE_TTL_SECONDS, ERROR_CACHE_TTL_SECONDS,
                             PROXY_WAIT_SECONDS, url=HISTORIC_URL,
                             fetcher="fetch_historic_upstream")
_land_use_cache = _SSRSCache(CACHE_TTL_SECONDS, ERROR_CACHE_TTL_SECONDS,
                             LAND_USE_FETCH_BUDGET_SECONDS + 5, url=LAND_USE_URL,
                             fetcher="fetch_land_use_upstream")


def _fetch_database_view(view_id, request=None):
    """Run one DATABASE_VIEWS query and check its answer before it is cached.
    A parameterized request's answer also carries its scope (and, when paged,
    the next page's position). Raise SSRSError on failure."""
    spec = DATABASE_VIEWS[view_id]
    budget = spec.get("payload") if spec.get("params") else None
    if request is None:
        data = _run_sql_report(spec["report"])
    else:
        data = _run_sql_report(spec["report"], request=request, budget=budget)
    problem = _database_answer_problem(data, spec["need_rows"], spec["required"],
                                       spec["report"], spec.get("columns", ()), spec.get("payload"))
    if problem:
        raise SSRSError(502, "Database: the %s answer %s, so it was not used. Ask the "
                             "dashboard maintainer to check %s in report_scripts.py."
                        % (_SQL_REPORTS[spec["report"]]["label"], problem,
                           _SQL_REPORTS[spec["report"]]["query_name"]))
    if request is not None and spec.get("params"):
        data = _scope_answer(data, request)
        if len(data) > spec["payload"]["max_bytes"]:
            raise SSRSError(413, "The scoped answer exceeds this source's byte limit, so it was not used. Narrow the request or ask the maintainer to review its budget.")
    return data


_ROOT_START = re.compile(rb"<Report\b[^>]*?(?=/?>)")
_DETAILS_START = re.compile(rb"<Details[\s/>]")


def _scope_answer(data, request):
    """Mark a parameterized answer with what it answers (DashboardScope on
    the root) and, for a paged view, cut it to one page: the query returns up
    to limit + 1 rows in key order, and the extra row only proves there is a
    next page (DashboardNextCursor, the position after the last row kept)."""
    spec = DATABASE_VIEWS[request.view_id]
    paging = spec.get("paging")
    attrs = [("DashboardScope", request.scope), ("DashboardSchema", str(spec["schema"]))]
    if paging:
        limit = int(dict(request.values)[paging["limit"]] or 0)
        keys = []
        count = 0
        for _event, el in ET.iterparse(io.BytesIO(data), events=("end",)):
            if el.tag.rsplit("}", 1)[-1] == "Details":
                count += 1
                if count == limit:
                    keys = [el.get(k) or "" for k in paging["keys"]]
                el.clear()
        if count > limit + 1:
            raise SSRSError(502, "Database: the %s answer had more rows than one page, so it was "
                                 "not used. Ask the dashboard maintainer to check %s in "
                                 "report_scripts.py." % (_SQL_REPORTS[spec["report"]]["label"],
                                                         _SQL_REPORTS[spec["report"]]["query_name"]))
        if count == limit + 1:
            starts = [m.start() for m in _DETAILS_START.finditer(data)]
            end = data.rindex(b"</Details_Collection>") if b"</Details_Collection>" in data else -1
            if not starts or end < starts[-1]:
                raise SSRSError(502, "Database: a paged answer could not be cut to one page.")
            data = data[:starts[-1]] + data[end:]
            attrs.append(("DashboardNextCursor", make_cursor(request, keys)))
    root = _ROOT_START.search(data)
    if root is None:
        raise SSRSError(502, "Database: a scoped answer had no report root.")
    extra = b"".join(b" %s=%s" % (name.encode("ascii"), xml_quoteattr(value).encode("utf-8"))
                     for name, value in attrs)
    return data[:root.end()] + extra + data[root.end():]


def answer_next_cursor(data):
    """The DashboardNextCursor a scoped answer carries, or None."""
    root = _ROOT_START.search(data or b"")
    if root is None:
        return None
    m = re.search(rb'\sDashboardNextCursor="([A-Za-z0-9_-]+)"', root.group(0))
    return m.group(1).decode("ascii") if m else None


# Database view registration (roadmap Q1, 6.00). Every view, shipped or added
# by a test, is installed the same way: its contract is checked, it gets its
# /db/<id>.xml path and a single-flight cache whose wait covers the query and
# its PowerShell start-up. A shipped view with an incomplete contract stops
# the server at start (and fails the tests) rather than serving half a view.
_database_view_caches = {}
DATABASE_VIEW_PATHS.clear()


def _new_view_cache(view_id, request=None):
    spec = DATABASE_VIEWS[view_id]
    return _SSRSCache(CACHE_TTL_SECONDS, ERROR_CACHE_TTL_SECONDS,
                      globals()[_SQL_REPORTS[spec["report"]]["timeout"]] + 30 + 5,
                      func=(lambda: _fetch_database_view(view_id, request)))


def _report_reference_problems(spec):
    """The names a view's report gives for its query and deadline must exist
    before anything is published. A missing timeout setting used to raise
    KeyError while the cache was built, after the view's path was already
    registered, so a corrected retry in the same process was refused as a
    duplicate (maintenance plan R1)."""
    report = _SQL_REPORTS.get(spec.get("report"))
    if not isinstance(report, dict):
        return ["report %r is not a registered SQL report" % (spec.get("report"),)]
    problems = []
    sql = globals().get(report.get("sql")) if isinstance(report.get("sql"), str) else None
    if not isinstance(sql, str) or not sql.strip():
        problems.append("sql %r does not name fixed query text" % (report.get("sql"),))
    timeout = globals().get(report.get("timeout")) if isinstance(report.get("timeout"), str) else None
    if isinstance(timeout, bool) or not isinstance(timeout, (int, float)) or timeout <= 0:
        problems.append("timeout %r does not name a positive number of seconds" % (report.get("timeout"),))
    return problems


def _install_database_view(view_id):
    spec = DATABASE_VIEWS[view_id]
    problems = source_contract_problems(view_id, spec) or _report_reference_problems(spec)
    if problems:
        raise ValueError("Database view %s is not registered correctly: %s" % (view_id, "; ".join(problems)))
    # Build everything first, then publish: a failure here leaves no path
    # without a cache.
    cache = _new_view_cache(view_id)
    DATABASE_VIEW_PATHS[DATABASE_VIEW_PREFIX + view_id + ".xml"] = view_id
    _database_view_caches[view_id] = cache


def register_database_view(view_id, spec, sql_report=None):
    """Register one more database view (a test-only or future dataset) through
    the same checks, path, cache and request handling as the shipped ones.
    `sql_report` adds its _SQL_REPORTS entry (named by spec["report"]).
    Returns a function that removes it again. Raise ValueError when the
    contract is incomplete; nothing is left registered then."""
    if view_id in DATABASE_VIEWS or (sql_report is not None and spec.get("report") in _SQL_REPORTS):
        raise ValueError("Database view %s (or its report) is already registered" % view_id)
    path = DATABASE_VIEW_PREFIX + view_id + ".xml"
    if path in DATABASE_VIEW_PATHS or view_id in _database_view_caches:
        raise ValueError("Database view %s is already registered" % view_id)
    if sql_report is not None:
        _SQL_REPORTS[spec["report"]] = sql_report
    DATABASE_VIEWS[view_id] = spec
    try:
        _install_database_view(view_id)
    except BaseException:
        # Remove only what this attempt added (checked absent above), so a
        # corrected retry works without restarting.
        DATABASE_VIEWS.pop(view_id, None)
        DATABASE_VIEW_PATHS.pop(path, None)
        _database_view_caches.pop(view_id, None)
        if sql_report is not None:
            _SQL_REPORTS.pop(spec["report"], None)
        raise

    def unregister():
        DATABASE_VIEWS.pop(view_id, None)
        DATABASE_VIEW_PATHS.pop(DATABASE_VIEW_PREFIX + view_id + ".xml", None)
        _database_view_caches.pop(view_id, None)
        _scoped_caches.drop_view(view_id)
        if sql_report is not None:
            _SQL_REPORTS.pop(spec["report"], None)
    return unregister


# -- One definition per source (refactoring plan R5, 7.12) ------------------
# Everything the release says about one data source, gathered from the
# registries above into one answer: its fixed query (or, for a report
# endpoint, the queries "auto" tries), the fields and key every row must
# carry, what may be missing, how long it may take, when the page loads it,
# what it fills in, its answer limits and the --diagnose check that covers
# it. docs/SOURCE_MANIFEST.json is these definitions written out, and the
# page's REPORT_SOURCES descriptors are checked against them
# (tests/js/source-manifest.test.js), so the two sides cannot drift.
def _query_definition(report_id):
    report = _SQL_REPORTS[report_id]
    return {"id": report_id, "query": report["query_name"], "linked": report.get("linked"),
            "namespace": report["ns"], "name": report["name"], "key": tuple(report.get("key", ())),
            "timeout_s": globals()[report["timeout"]]}


def source_definition(source):
    """One source's definition: a DATABASE_VIEWS id or a REPORT_ENDPOINTS
    path. Raise KeyError for anything else."""
    if source in REPORT_ENDPOINTS:
        return {"kind": "report", "path": source, "schema": REPORT_SCHEMA[source],
                "freshness": REPORT_PROVENANCE[source][1], "load": "with section",
                "queries": tuple(_query_definition(q) for q in REPORT_QUERIES[source]),
                "report_server_timeout_s": SSRS_TIMEOUT,
                "answer_budget_s": REPORT_FETCH_BUDGETS[source]}
    spec = DATABASE_VIEWS[source]
    query = _query_definition(spec["report"])
    return {"kind": "database view", "id": source, "path": DATABASE_VIEW_PREFIX + source + ".xml",
            "schema": spec["schema"], "freshness": spec["freshness"], "role": spec["role"],
            "load": spec["load"], "reader": spec.get("reader", "page"),
            "grain": spec["grain"], "scope": spec["scope"],
            "queries": (query,), "key": query["key"], "required": tuple(spec["required"]),
            "optional": tuple(spec.get("columns", ())), "need_rows": spec["need_rows"],
            "params": tuple(spec.get("params", ())), "paging": spec.get("paging"),
            "payload": spec.get("payload"), "bounds": spec.get("bounds"), "covers": spec.get("covers"),
            # The query's own limit, its PowerShell margin, and the wait for
            # a request that arrives while another is fetching (_new_view_cache).
            "answer_budget_s": query["timeout_s"] + 30 + 5,
            "probe": spec["probe"], "acceptance": spec["acceptance"], "deprecated": spec.get("deprecated")}


def source_definition_problems(source):
    """What is inconsistent in one source's definition, as sentences."""
    d = source_definition(source)
    problems = []
    probes = [p[0] if isinstance(p, tuple) else p for p in DB_PROBES]
    for q in d["queries"]:
        if not q["key"]:
            problems.append("query %s declares no row key" % q["id"])
    if d["kind"] == "database view":
        if d["probe"] is not None and d["probe"] not in probes:
            problems.append("probe %s is not a --diagnose --database check" % d["probe"])
        if not set(d["key"]) & set(d["required"]):
            problems.append("its row key %s shares nothing with the fields every row must carry" % (d["key"],))
        if set(d["required"]) & set(d["optional"]):
            problems.append("a field cannot be both required and optional")
        if d["covers"] and d["covers"]["view"] not in DATABASE_VIEWS:
            problems.append("it covers %s, which is not a database view" % d["covers"]["view"])
    else:
        keys = set(q["key"] for q in d["queries"])
        names = set((q["namespace"], q["name"]) for q in d["queries"])
        if len(keys) > 1 or len(names) > 1:
            problems.append("its queries disagree on the row key or answer format")
    return problems


class _ScopedCaches:
    """One single-flight cache per distinct request of a parameterized view
    (roadmap Q5): the same scope shares one query and one copy; a different
    scope never sees another's answer. Bounded by entries and by bytes held;
    the least recently used scope is dropped first."""

    def __init__(self, max_entries, max_bytes):
        self.max_entries = max_entries
        self.max_bytes = max_bytes
        self._lock = threading.Lock()
        self._caches = collections.OrderedDict()
        self._active = {}

    def get(self, request):
        key = request.key
        with self._lock:
            cache = self._caches.get(key)
            if cache is None:
                self._trim_locked(self.max_entries - 1)
                if len(self._caches) >= self.max_entries:
                    raise SSRSError(503, "All scoped request slots are busy. Wait a moment and retry.")
                cache = self._caches[key] = _new_view_cache(request.view_id, request)
            self._caches.move_to_end(key)
            self._active[key] = self._active.get(key, 0) + 1
        try:
            data, from_cache = cache.get()
            return data, from_cache, cache
        finally:
            with self._lock:
                self._active[key] -= 1
                if not self._active[key]:
                    del self._active[key]
                self._trim_locked()

    def _trim_locked(self, target=None):
        target = self.max_entries if target is None else target
        held = sum(len(c._data or b"") for c in self._caches.values())
        for key in list(self._caches):
            if len(self._caches) <= target and held <= self.max_bytes:
                break
            if self._active.get(key):
                continue   # retain in-flight single flight, even under pressure
            dropped = self._caches.pop(key)
            held -= len(dropped._data or b"")

    def drop_view(self, view_id):
        with self._lock:
            for key in [k for k in self._caches if k[0] == view_id]:
                del self._caches[key]

    def __len__(self):
        with self._lock:
            return len(self._caches)


SCOPED_CACHE_ENTRIES = 64
SCOPED_CACHE_BYTES = 64 * 1024 * 1024
_scoped_caches = _ScopedCaches(SCOPED_CACHE_ENTRIES, SCOPED_CACHE_BYTES)

for _view_id in list(DATABASE_VIEWS):
    _install_database_view(_view_id)


def fetch_database_view_with_cache(view_id, request=None):
    """A DATABASE_VIEWS view's XML (cached, single-flight) and the cache that
    produced it (the cache gives provenance). Raise SSRSError. A parameterized
    view needs its validated request (parse_view_request)."""
    if DATABASE_VIEWS[view_id].get("params"):
        data, from_cache, cache = _scoped_caches.get(request)
    else:
        cache = _database_view_caches[view_id]
        data, from_cache = cache.get()
    log.info("Database view %s -> %d bytes (%s)", view_id, len(data),
             "cache" if from_cache else "live")
    return data, cache


def fetch_ssrs_xml():
    """Return SSRS XML bytes (cached/de-duplicated). Raise SSRSError on failure."""
    data, from_cache = _cache.get()
    log.info("SSRS fetch -> %d bytes (%s)",
             len(data), "cache" if from_cache else "live")
    return data


def fetch_historic_xml():
    """Return the Historic report's XML bytes. Raise SSRSError on failure."""
    data, from_cache = _historic_cache.get()
    log.info("SSRS historic fetch -> %d bytes (%s)",
             len(data), "cache" if from_cache else "live")
    return data


def fetch_land_use_xml():
    """Return the Land Use report's XML bytes. Raise SSRSError on failure."""
    data, from_cache = _land_use_cache.get()
    log.info("SSRS land use fetch -> %d bytes (%s)",
             len(data), "cache" if from_cache else "live")
    return data


# ----------------------------------------------------------------------------
# Request handler
# ----------------------------------------------------------------------------

class DashboardHandler(http.server.BaseHTTPRequestHandler):
    """Serves the dashboard HTML and a fixed set of endpoints: the report
    proxies (REPORT_ENDPOINTS), the database views (/db/<id>.xml), /health,
    /version, /ping, /support.json, /diagnostics.json and POST /open-accela and /email-draft.

    Deliberately does NOT inherit SimpleHTTPRequestHandler's directory serving -
    the server folder (which holds the source code and logs) must not be
    browsable over the network. Everything not listed is 404.
    """

    server_version = "PermitDashboard/" + VERSION

    # Drop connections that go silent so a stalled client can't pin a worker
    # thread indefinitely.
    timeout = 60

    def handle(self):
        _request_began()
        try:
            http.server.BaseHTTPRequestHandler.handle(self)
        finally:
            _request_ended()

    def _host_allowed(self):
        """Refuse requests not addressed to this computer (see LOCAL_HOSTNAMES)."""
        host = self.headers.get("Host")
        if host_is_local(host):
            return True
        log.warning("Refused a request addressed to host %r", host)
        self._send_text(403, "This dashboard only answers requests addressed "
                             "to localhost. Open http://localhost:%d/ instead."
                             % PORT)
        return False

    def do_GET(self):
        if not self._host_allowed():
            return
        path = self.path.split("?", 1)[0]
        if path in REPORT_ENDPOINTS:
            self._serve_proxy(globals()[REPORT_ENDPOINTS[path]], path)
        elif path in DATABASE_VIEW_PATHS:
            self._serve_database_view(DATABASE_VIEW_PATHS[path], path)
        elif path in ("/", "", "/" + DASHBOARD_FILENAME):
            self._serve_dashboard()
        elif path == MANUAL_PATH:
            self._serve_manual()
        elif path == "/health":
            # Tiny health endpoint for monitoring / quick "is it up?" checks.
            self._send_bytes(200, "text/plain; charset=utf-8", b"ok")
        elif path == "/version":
            # Lets you confirm from any browser which build is deployed.
            self._send_bytes(200, "text/plain; charset=utf-8",
                             VERSION.encode("utf-8"))
        elif path == "/ping":
            note_ping()
            self._send_bytes(200, "text/plain; charset=utf-8", b"ok")
        elif path == "/support.json":
            # 6.57: where "Report a problem" sends its draft.
            # 6.94: also how this server runs (support_info).
            self._send_bytes(200, "application/json", json.dumps(support_info()).encode("ascii"))
        elif path == "/support_log.json":
            # 6.94: the recent warnings, scrubbed when logged. Asked for with
            # the same header as the checks, so another web page cannot read it.
            if self.headers.get(ACCELA_OPEN_HEADER) != "diagnose":
                self._send_text(403, "This request was refused.")
            else:
                self._send_bytes(200, "application/json", json.dumps(RECENT_PROBLEMS.snapshot()).encode("ascii"))
        elif path == "/diagnostics.json":
            self._serve_diagnostics()
        elif path == "/arrival_status.json":
            self._send_bytes(*self._arrival_answer(lambda runtime: runtime.status()))
        elif path == "/arrival_predictions.json":
            self._send_bytes(*self._arrival_answer(self._arrival_predictions))
        elif path == "/arrival_accuracy.json":
            self._send_bytes(*self._arrival_answer(lambda runtime: runtime.accuracy()))
        elif path == "/arrival_review.json":
            self._send_bytes(*self._arrival_answer(self._arrival_review))
        else:
            self.send_error(404, "Not found")

    def _arrival_predictions(self, runtime):
        query = self.path.split("?", 1)[1] if "?" in self.path else ""
        try:
            pairs = urllib.parse.parse_qsl(query, keep_blank_values=True, strict_parsing=bool(query))
        except ValueError:
            pairs = None
        if pairs is None or any(name != "date" for name, _ in pairs) or len(pairs) > 1:
            return 400, b'{"error": "request", "message": "Only a date may be asked for."}'
        return runtime.predictions(pairs[0][1] if pairs else None)

    def _arrival_date(self):
        """The one optional ?date= of an Inspections request, or False."""
        query = self.path.split("?", 1)[1] if "?" in self.path else ""
        try:
            pairs = urllib.parse.parse_qsl(query, keep_blank_values=True, strict_parsing=bool(query))
        except ValueError:
            return False
        if any(name != "date" for name, _ in pairs) or len(pairs) > 1:
            return False
        return pairs[0][1] if pairs else None

    def _arrival_review(self, runtime):
        date = self._arrival_date()
        if date is False:
            return 400, b'{"error": "request", "message": "Only a date may be asked for."}'
        return runtime.review(date)

    def _arrival_answer(self, answer):
        """(status, content type, body) for an Inspections endpoint. A
        failure inside is logged by category and never shows its text."""
        try:
            code, body = answer(ARRIVALS)
        except Exception as exc:  # pylint: disable=broad-except
            log.warning("Inspections answer failed (%s)", type(exc).__name__)
            code, body = 500, b'{"error": "internal", "message": "The inspections answer could not be built."}'
        return code, "application/json", body

    def _serve_diagnostics(self):
        """The --diagnose report (no database counts) for "Report a problem".
        It names no paths, users, machines, addresses or raw errors."""
        if self.headers.get(ACCELA_OPEN_HEADER) != "diagnose":
            self._send_text(403, "This request was refused.")
            return
        if not _diagnostics_lock.acquire(blocking=False):     # one run at a time
            self._send_bytes(200, "application/json", json.dumps(
                {"schema_version": 1, "state": "busy"}).encode("ascii"))
            return
        try:
            state = "cached"
            if _diagnostics_cache["at"] is None or time.monotonic() - _diagnostics_cache["at"] > DIAGNOSTICS_CACHE_SECONDS:
                _diagnostics_cache["report"] = collect_diagnostics()
                _diagnostics_cache["at"] = time.monotonic()
                state = "fresh"
            report = page_diagnostics(_diagnostics_cache["report"], state,
                                      time.monotonic() - _diagnostics_cache["at"])
        finally:
            _diagnostics_lock.release()
        self._send_bytes(200, "application/json", json.dumps(report, ensure_ascii=True).encode("ascii"))

    def do_POST(self):
        if not self._host_allowed():
            return
        if self.path == "/email-draft":
            return self._email_draft()
        if self.path.split("?", 1)[0] != "/open-accela":
            self.send_error(404, "Not found")
            return
        self._open_accela()

    def _email_draft(self):
        """Accept only same-origin, user-initiated draft requests. Never log the content."""
        action = self.headers.get("X-Permit-Dashboard")
        if (action not in ("draft-open", "draft-download")
                or self.headers.get("Origin") != "http://" + self.headers.get("Host", "")
                or self.headers.get_content_type() != "application/json"
                or self.headers.get("Transfer-Encoding")):
            return self._send_text(403, "Open the dashboard on this computer and try again.")
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= email_drafts.MAX_BYTES:
                raise ValueError()
            content = email_drafts.message_bytes(json.loads(self.rfile.read(size).decode("utf-8")))
        except (ValueError, RecursionError):
            return self._send_text(400, "Check the addresses and complete all message fields.")
        if action == "draft-download":
            return self._send_bytes(200, "message/rfc822", content,
                                    [("Content-Disposition", 'attachment; filename="Permit-draft.eml"'),
                                     ("X-Content-Type-Options", "nosniff")])
        if RUNNING_AS != "desktop app" or os.name != "nt":
            return self._send_text(409, "Download the draft and open it in Outlook.")
        try:
            email_drafts.open_draft(content)
        except (OSError, RuntimeError, NotImplementedError):
            return self._send_text(503, "Check your Outlook file association or download the draft.")
        self._send_text(200, "ok")

    def _open_accela(self):
        """Open an Accela record link in the default browser (see ACCELA_HOST)."""
        origin = self.headers.get("Origin")
        if self.headers.get(ACCELA_OPEN_HEADER) != "open" or (
                origin and not host_is_local(urllib.parse.urlsplit(origin).netloc)):
            self._send_text(403, "This request was refused.")
            return
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = -1
        if not 0 < length <= 2000:
            self._send_text(400, "This request was refused.")
            return
        try:
            url = accela_record_url(json.loads(self.rfile.read(length).decode("utf-8")).get("url"))
        except (ValueError, AttributeError):
            url = None
        if not url:
            self._send_text(400, "That is not an Accela record link.")
            return
        try:
            opened = open_in_default_browser(url)
        except Exception as exc:  # pylint: disable=broad-except
            log.warning("Could not open the default browser (%s)", type(exc).__name__)
            opened = False
        if not opened:
            self._send_text(502, "The default browser could not be opened.")
            return
        self._send_bytes(200, "text/plain; charset=utf-8", b"ok")

    def do_HEAD(self):
        # Monitoring tools often probe with HEAD; answer cheaply instead of 501.
        if not self._host_allowed():
            return
        path = self.path.split("?", 1)[0]
        if path in REPORT_ENDPOINTS or path in DATABASE_VIEW_PATHS or path in ("/", "", "/" + DASHBOARD_FILENAME,
                                                "/health", "/version", "/ping"):
            self.send_response(200)
            self.end_headers()
        elif path == MANUAL_PATH:
            # As GET answers: 200 only when this copy has its manual.
            self.send_response(200 if os.path.isfile(MANUAL_FILENAME) else 404)
            self.end_headers()
        else:
            self.send_error(404, "Not found")

    def _serve_dashboard(self):
        # Re-read from disk on every request, on purpose: overwriting the HTML
        # file is the zero-downtime way to deploy dashboard changes.
        try:
            with open(DASHBOARD_FILENAME, "rb") as fh:
                body = fh.read()
        except OSError as exc:
            log.error("Could not read %s: %s", DASHBOARD_FILENAME, exc)
            self._send_text(500, "Could not read %s: %s" % (DASHBOARD_FILENAME, exc))
            return
        self._send_bytes(200, "text/html; charset=utf-8", body)

    def _serve_manual(self):
        # Re-read per request like the dashboard. A developer's checkout has
        # no built manual (it is made with each release), so say how to get one.
        try:
            with open(MANUAL_FILENAME, "rb") as fh:
                body = fh.read()
        except OSError:
            self._send_text(404, "The user manual is not in this copy of the dashboard. "
                                 "Install the latest release, or run python tools/build_manual.py "
                                 "--out %s beside serve_dashboard.py." % MANUAL_FILENAME)
            return
        self._send_bytes(200, "text/html; charset=utf-8", body)

    def _serve_database_view(self, view_id, path):
        """A registered database view. Its parameters (roadmap Q2) are checked
        before anything runs; a refusal names the parameter, never its value."""
        query = self.path.split("?", 1)[1] if "?" in self.path else ""
        try:
            request = parse_view_request(view_id, query)
        except ParameterError as exc:
            self._send_text(400, "This request was refused: %s." % exc)
            return
        holder = {}

        def fetch():
            data, cache = fetch_database_view_with_cache(view_id, request)
            holder["cache"] = cache
            return data
        self._serve_proxy(fetch, path, holder, request)

    def _serve_proxy(self, fetch, path=None, holder=None, request=None):
        # `fetch` is looked up by the caller at request time (not bound at
        # import), so tests that replace fetch_ssrs_xml still take effect.
        try:
            body = fetch()
        except SSRSError as exc:
            # The message can include arbitrary upstream text. The shared
            # support log needs only the operation and status.
            log.warning("Report request failed (HTTP %d)", exc.http_code)
            self._send_text(exc.http_code, exc.message)
            return
        except Exception as exc:  # pylint: disable=broad-except
            if request is not None and DATABASE_VIEWS[request.view_id].get("params"):
                log.error("Unexpected failure in scoped database request (%s)", type(exc).__name__)
                self._send_text(500, "The scoped database request failed. Retry or ask the maintainer to check this source.")
            else:
                log.exception("Unexpected error proxying SSRS")
                self._send_text(500, "Unexpected error proxying SSRS: %s" % exc)
            return
        cache = (holder or {}).get("cache")
        headers = _provenance_headers(path, body, cache, request)
        # Opt in only for whole-list reads. Always fetch and validate first:
        # the token says nothing about access, source age or SQL changes.
        # No shared browser cache and no token in URLs or diagnostics.
        previous = self.headers.get("X-Dashboard-Snapshot")
        if previous and (request is None or not DATABASE_VIEWS[request.view_id].get("params")):
            digest = hashlib.sha256()
            digest.update((path + "\n" + str(dict(headers).get("X-Dashboard-Schema")) + "\n").encode("utf-8"))
            digest.update(body)
            token = digest.hexdigest()
            headers.append(("X-Dashboard-Snapshot", token))
            if previous == token:
                self._send_bytes(204, "application/xml; charset=utf-8", b"", headers)
                return
        self._send_bytes(200, "application/xml; charset=utf-8", body, headers)

    # -- low-level response helpers -----------------------------------------

    def _send_bytes(self, code, content_type, body, extra_headers=()):
        try:
            self.send_response(code)
            self.send_header("Content-Type", content_type)
            for name, value in extra_headers:
                self.send_header(name, value)
            if code != 204:
                self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
            self.send_header("Pragma", "no-cache")
            self.end_headers()
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            # Browser closed the connection mid-response. Harmless.
            pass
        except TimeoutError:
            # The browser stopped reading for `timeout` seconds part-way
            # through a large answer (6.46: logged; it used to vanish).
            log.warning("The browser stopped reading a %d-byte answer; the "
                        "connection was closed", len(body))

    def _send_text(self, code, message):
        self._send_bytes(code, "text/plain; charset=utf-8", message.encode("utf-8"))

    # Route handler log lines through our rotating file logger.
    def log_message(self, fmt, *args):
        # The page pings every few seconds; that would drown the real entries.
        if args and isinstance(args[0], str) and len(args[0].split(" ")) > 1 and args[0].split(" ")[1].partition("?")[0] == "/ping":
            return
        # Roadmap Q2: request parameters can be permit numbers or names, so
        # the log keeps the path and drops the query string.
        args = tuple(re.sub(r"\?\S*", "?[parameters]", a) if isinstance(a, str) else a for a in args)
        log.info("%s - %s", self.address_string(), fmt % args)


def _provenance_headers(path, body, cache=None, request=None):
    """X-Dashboard-Freshness / X-Dashboard-Fetched-At for a report answer
    (REPORT_PROVENANCE). No fetch time when the cache did not produce `body`
    (a test that replaces the fetch function), so the page uses its own.
    A parameterized view's answer also says what it answers (X-Dashboard-Scope)
    and where the next page starts (X-Dashboard-Next-Cursor)."""
    extra = []
    if path in DATABASE_VIEW_PATHS:
        view_id = DATABASE_VIEW_PATHS[path]
        freshness = DATABASE_VIEWS[view_id]["freshness"]
        cache = cache if cache is not None else _database_view_caches.get(view_id)
        schema = DATABASE_VIEWS[view_id].get("schema")
        if request is not None and DATABASE_VIEWS[view_id].get("params"):
            extra.append(("X-Dashboard-Scope", request.scope))
            cursor = answer_next_cursor(body)
            if cursor:
                extra.append(("X-Dashboard-Next-Cursor", cursor))
    else:
        cache_name, freshness = REPORT_PROVENANCE.get(path, (None, "unknown"))
        cache = globals().get(cache_name) if cache_name else None
        schema = REPORT_SCHEMA.get(path)
        if path == LAND_USE_PROXY_PATH and _land_use_answer[0] is not None and body is _land_use_answer[0]:
            freshness = _land_use_answer[1]          # live, or the daily copy (6.14)
    headers = [("X-Dashboard-Freshness", freshness)]
    if schema is not None:
        headers.append(("X-Dashboard-Schema", str(schema)))
    at = cache.fetched_at_for(body) if cache is not None else None
    if at is not None:
        headers.append(("X-Dashboard-Fetched-At",
                        time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(at))))
    # Roadmap D2: a duration only, never content, so support details can say
    # whether the source or the page is slow.
    ms = cache.fetch_ms_for(body) if cache is not None else None
    if ms is not None:
        headers.append(("X-Dashboard-Fetch-Ms", str(ms)))
    return headers + extra


class ThreadingHTTPServer(socketserver.ThreadingTCPServer):
    """Threaded so simultaneous requests don't block one another - but only
    so many at a time.

    ThreadingTCPServer on its own starts a thread per accepted connection and
    never says no. Combined with a proxy endpoint that can wait on a slow
    upstream, that means a burst of requests turns into a matching burst of
    threads and sockets, all idle, all holding memory. The semaphore caps how
    many are alive at once; anything past the cap gets an immediate 503,
    which is a far better answer than a connection that hangs.
    """

    # SO_REUSEADDR means "I may restart straight after stopping" on Linux, but
    # on Windows it ALSO lets a second program bind a port that another is
    # already listening on: a second copy would start serving on the same
    # port instead of failing with "already running". Windows servers do not
    # need the flag to restart, so it is simply not set there.
    allow_reuse_address = sys.platform != "win32"
    daemon_threads = True

    _BUSY_BODY = b"The dashboard server is busy. Wait a moment and try again.\r\n"
    # Content-Length comes from the body, so editing the message can't leave
    # a stale hard-coded length that truncates it or hangs the browser.
    _BUSY_RESPONSE = (
        b"HTTP/1.1 503 Service Unavailable\r\n"
        b"Content-Type: text/plain; charset=utf-8\r\n"
        b"Content-Length: " + str(len(_BUSY_BODY)).encode("ascii") + b"\r\n"
        b"Connection: close\r\n"
        b"\r\n" + _BUSY_BODY
    )

    def __init__(self, *args, **kwargs):
        self._slots = threading.BoundedSemaphore(MAX_CONCURRENT_REQUESTS)
        socketserver.ThreadingTCPServer.__init__(self, *args, **kwargs)

    def _refuse_busy(self, request):
        """Send the 503, then close without provoking a connection reset.

        Closing a socket that still holds unread request bytes makes Windows
        send a TCP RST, which can destroy the 503 before the browser reads
        it (WinError 10053 / 10054). So: send, half-close our side, read and
        discard the request (briefly), then close.
        """
        try:
            request.sendall(self._BUSY_RESPONSE)
            request.shutdown(socket.SHUT_WR)
            request.settimeout(0.5)
            request.recv(65536)
        except OSError:
            pass
        self.shutdown_request(request)

    def process_request(self, request, client_address):
        if not self._slots.acquire(blocking=False):
            log.warning("Refused a connection from %s: %d requests already "
                        "in flight", client_address[0], MAX_CONCURRENT_REQUESTS)
            self._refuse_busy(request)
            return
        try:
            socketserver.ThreadingTCPServer.process_request(
                self, request, client_address)
        except Exception:
            # The worker thread never started, so nothing else will release.
            self._slots.release()
            raise

    def handle_error(self, request, client_address):
        """An unexpected failure while answering a request. socketserver's own
        handler prints it to the console, which the desktop app does not have
        (pythonw: sys.stderr is None), so it vanished and the page saw only a
        closed connection ("Failed to fetch"). 6.46: it goes to the log, by
        type and place only (no request content)."""
        exc = sys.exc_info()[1]
        tb = sys.exc_info()[2]
        where = ""
        while tb is not None:
            where = "%s:%d" % (os.path.basename(tb.tb_frame.f_code.co_filename), tb.tb_lineno)
            tb = tb.tb_next
        log.error("A request failed before it was answered (%s at %s); the "
                  "connection was closed", type(exc).__name__ if exc else "unknown", where or "?")

    def process_request_thread(self, request, client_address):
        try:
            socketserver.ThreadingTCPServer.process_request_thread(
                self, request, client_address)
        finally:
            self._slots.release()


# ----------------------------------------------------------------------------
# Logging setup
# ----------------------------------------------------------------------------

def setup_logging(to_console):
    log.setLevel(logging.INFO)
    if RECENT_PROBLEMS not in log.handlers:     # 6.94: kept for the problem report
        log.addHandler(RECENT_PROBLEMS)
    fmt = logging.Formatter("%(asctime)s %(levelname)-7s %(message)s",
                            datefmt="%Y-%m-%d %H:%M:%S")

    script_dir = os.path.dirname(os.path.abspath(__file__))
    # PERMIT_DASH_LOG_DIR lets the desktop app keep one log folder that
    # survives updates; otherwise logs sit next to this script as before.
    log_dir = os.environ.get("PERMIT_DASH_LOG_DIR") or os.path.join(script_dir, LOG_DIR)
    try:
        os.makedirs(log_dir, exist_ok=True)
        fileh = logging.handlers.RotatingFileHandler(
            os.path.join(log_dir, LOG_FILENAME),
            maxBytes=LOG_MAX_BYTES, backupCount=LOG_BACKUP_COUNT,
            encoding="utf-8",
        )
        fileh.setFormatter(fmt)
        log.addHandler(fileh)
    except OSError as exc:
        # If the log file can't be opened (permissions, disk), keep running -
        # logging is important but not worth refusing to serve over.
        sys.stderr.write("WARNING: could not open log file: %s\n" % exc)

    if to_console:
        conh = logging.StreamHandler(sys.stderr)
        conh.setFormatter(fmt)
        log.addHandler(conh)


# ----------------------------------------------------------------------------
# Bootstrap
# ----------------------------------------------------------------------------

def _diagnostic_local_probe(path, expected):
    """Probe loopback directly, without proxies, redirects or response logging."""
    connection = http.client.HTTPConnection("127.0.0.1", PORT, timeout=3)
    try:
        connection.request("GET", path)
        response = connection.getresponse()
        return response.status == 200 and response.read(128) == expected
    except (OSError, http.client.HTTPException):
        return False
    finally:
        connection.close()


def _diagnostic_powershell():
    """Read only a validated version; never expose subprocess output/errors."""
    try:
        result = subprocess.run(
            ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command",
             "[Console]::Out.Write($PSVersionTable.PSVersion.ToString())"],
            capture_output=True, timeout=10, creationflags=_NO_WINDOW,
        )
        version = result.stdout.decode("ascii", errors="replace").strip()
        if result.returncode or not re.fullmatch(r"[0-9]{1,3}(?:\.[0-9]{1,10}){1,3}", version):
            return False
        parts = tuple(int(part) for part in version.split("."))
        return parts >= (5, 1)
    except (OSError, subprocess.SubprocessError):
        return False


# The XML root each report starts with ({namespace}Report). The Historic
# report was renamed once, so both of its spellings are accepted.
_MAIN_REPORT_ROOTS = ("{Permit_Active_Workflow}Report",)
_HISTORIC_REPORT_ROOTS = ("{ActiveLandmarkHistoricReviewPermits}Report",
                          "{Active_x0020_Landmark_x0020_Historic_x0020_Review_x0020_Permits}Report")
# SSRS names the XML after the published report; a name with spaces is
# encoded (_x0020_), so both spellings are accepted.
_LAND_USE_REPORT_ROOTS = ("{Land_x0020_Use_x0020_Active_x0020_Workflow_x0020_Tasks}Report",
                          "{LandUseActiveWorkflowTasks}Report",
                          "{Land_Use_Active_Workflow_Tasks}Report")


def _diagnostic_report(fetch, roots, label):
    """Fetch one report with integrated authentication and say whether it was
    recognized, retaining no report or error text (support output must not
    carry report data, URLs or raw errors)."""
    try:
        data = fetch()
        parser = ET.XMLPullParser(events=("start",))
        parser.feed(data[:8192])
        for _event, root in parser.read_events():
            if root.tag in roots:
                return "pass", "The %s was reached and recognized." % label
            break
        return "fail", "The response was not recognized as the %s. Download it from the report portal to check its format." % label
    except SSRSError as exc:
        messages = {
            401: "Windows authentication was refused. Confirm this account can open the report in the portal.",
            403: "Report access was refused. Ask the report administrator to check your access.",
            404: "The report was not found. Ask the dashboard maintainer to check the configured report address.",
            # What the Historic report did in November 2026 (rsProcessingAborted):
            # the server was reached and the report itself failed to run.
            500: "The report server could not run the %s (a problem inside the report or its database). "
                 "Open it in the report portal to confirm, and ask the report's owner to check it." % label,
            504: "The report request timed out. Check city network or VPN access and retry later.",
        }
        return "fail", messages.get(exc.http_code, "The report could not be retrieved. Check city network or VPN access and try the report portal.")
    except Exception:  # report/parser/OS details must not enter support output
        return "fail", "The report check could not complete. Ask the dashboard maintainer for help."


def _diagnostic_ssrs():
    """The main (active workflow) report."""
    return _diagnostic_report(lambda: _run_powershell_fetch(), _MAIN_REPORT_ROOTS,
                              "active workflow report")


def _diagnostic_historic():
    """The Historic report (only the Historic view depends on it)."""
    return _diagnostic_report(lambda: _run_powershell_fetch(HISTORIC_URL), _HISTORIC_REPORT_ROOTS,
                              "Historic report")


def _diagnostic_land_use():
    """The Site Plan report (only the Site Plan Review section depends on it).
    On "auto" the page reads the database first (LAND_USE_SOURCE); this checks
    the report server fallback."""
    return _diagnostic_report(fetch_land_use_upstream, _LAND_USE_REPORT_ROOTS,
                              "Site Plan report")


def _upstream_checks(skip, database):
    """The report and (with database) database checks, each "skipped" when
    this computer cannot run them (not Windows, no PowerShell, --skip-ssrs)."""
    checks = []
    reports = (("ssrs", _diagnostic_ssrs,
                "SSRS was not checked. Run on Windows with PowerShell and omit --skip-ssrs to verify report access."),
               ("ssrs_historic", _diagnostic_historic, "The Historic report was not checked, for the same reason."),
               ("ssrs_land_use", _diagnostic_land_use, "The Site Plan report was not checked, for the same reason."))
    for name, probe, skipped in reports:
        status, message = ("skipped", skipped) if skip else probe()
        checks.append({"check": name, "status": status, "message": message})
    if not database:
        return checks
    if skip:
        return checks + [{"check": name, "status": "skipped",
                          "message": "The database was not checked, for the same reason."}
                         for name, _sql in DB_PROBES]
    return checks + [{"check": name, "status": status, "message": message}
                     for name, status, message in _diagnostic_database()]


def collect_diagnostics(skip_ssrs=False, database=False):
    """Build an allowlisted report without env, paths, bodies or raw errors.

    Runs before server logging/browser startup. Only loopback health/version
    and, on Windows, the configured SSRS fetch are probed (with database=True,
    also the read-only DB_PROBES). Nothing is uploaded or cached; upstream
    bytes are used in memory only.
    """
    checks = []

    def check(name, ok, passed, failed):
        checks.append({"check": name, "status": "pass" if ok else "fail",
                       "message": passed if ok else failed})

    check("python", sys.version_info >= MIN_PYTHON, "Python meets the minimum requirement.",
          "Install Python %d.%d or newer and run the command again." % MIN_PYTHON)
    windows = os.name == "nt"
    check("windows", windows, "Running on Windows.",
          "Run this diagnostic on the staff Windows PC for integrated-authentication checks.")
    dashboard = os.path.isfile(os.path.join(os.path.dirname(os.path.abspath(__file__)), DASHBOARD_FILENAME))
    check("dashboard_file", dashboard, "Dashboard file is present.",
          "Extract the complete staff ZIP into one folder and try again.")
    powershell = _diagnostic_powershell() if windows else False
    check("powershell", powershell, "PowerShell 5.1 or newer runs.",
          "Windows PowerShell could not be verified. Run on Windows and ask support to check PowerShell 5.1 or newer.")
    if not windows:
        checks[-1]["status"] = "skipped"      # PowerShell is only expected on Windows
    health = _diagnostic_local_probe("/health", b"ok")
    check("local_health", health, "The local dashboard answers health checks.",
          "Start the dashboard on this PC and rerun. If already running, check the configured port with the maintainer.")
    version = _diagnostic_local_probe("/version", VERSION.encode("ascii")) if health else False
    check("local_version", version, "The running dashboard matches this release.",
          "The running release could not be verified. Restart the dashboard from this release folder and rerun.")
    checks.extend(_upstream_checks(skip_ssrs or not windows or not powershell, database))
    statuses = {item["status"] for item in checks}
    result = "fail" if "fail" in statuses else "incomplete" if "skipped" in statuses else "pass"
    return {"schema_version": 1, "dashboard_version": VERSION,
            "python_version": "%d.%d.%d" % tuple(sys.version_info[:3]),
            "result": result, "checks": checks, "arrivals": _arrival_diagnostics(),
            "sql_workers": sql_worker_stats()}


def page_diagnostics(report, state, age_seconds):
    """The --diagnose report as the page's connection checks see it: a copy
    with how old it is and, per report check, the role of what was checked
    for this computer's source setting (SUP1):
      primary   the dashboard reads this (source "report", or a check that
                follows the source);
      backup    used only when the database fails (source "auto");
      unused    never read here (source "database").
    The report's own result is left as --diagnose computed it; the page
    weighs a failed backup against what it actually loaded."""
    out = dict(report)
    out["state"] = state
    out["age_seconds"] = max(0, int(age_seconds))
    checks = []
    for item in report.get("checks", []):
        item = dict(item)
        setting = _DIAGNOSTIC_SOURCE_OF.get(item.get("check"))
        if setting:
            source = globals()[setting]
            item["role"] = {"report": "primary", "auto": "backup", "database": "unused"}.get(source, "primary")
        elif item.get("check") == "ssrs_land_use":
            item["role"] = "primary"
        checks.append(item)
    out["checks"] = checks
    return out


_DIAG_TOKEN = re.compile(r"^[A-Za-z0-9._-]{1,40}$")


def _arrival_diagnostics():
    """The Inspections state for the diagnostics report (plan R-SV-3):
    which route source runs and whether a projection model is usable, from
    where and how old, whether times are switched on, and how the latest
    route read went. Informational: it never changes the report's result.
    Fixed codes, counts and
    model identity only, each checked against a plain-token pattern; never a
    folder, file name or error text. --diagnose run by itself sees only the
    environment variables, not launcher_settings.ini."""
    def token(value):
        return value if isinstance(value, str) and _DIAG_TOKEN.match(value) else None
    try:
        status = json.loads(ARRIVALS.status()[1])
        read = ARRIVALS.last_read_summary() or {}
    except Exception as exc:  # pylint: disable=broad-except
        log.warning("Inspections diagnostics failed (%s)", type(exc).__name__)
        return {"route_source": None, "model_available": False, "model_category": "error"}
    # 6.70: the latest route read on this server (plan IA1 step 5): its
    # outcome code, stop count and age in whole minutes; None when there has
    # been no read since the app started.
    def count(value):
        return value if isinstance(value, int) and not isinstance(value, bool) else None
    legs = read.get("legs")
    model = status.get("model") or {}
    return {"route_source": token(status.get("route_source")),
            "route_read": token(read.get("outcome")),
            "route_stops": count(read.get("stops")),
            "route_read_minutes_ago": count(read.get("minutes_ago")),
            # How today's projected legs measured distance (geocode, house
            # number, neither): the model pack's geocode coverage in use.
            "route_legs": (dict((m, count(legs.get(m))) for m in arrival_service.LEG_METHODS)
                           if isinstance(legs, dict) else None),
            # 6.80: whether today's read also read completed inspections
            # for live progress ("read", "unavailable"; None when not asked).
            "route_progress": token(read.get("progress")),
            "times": token(status.get("times")),
            "model_available": status.get("available") is True,
            "model_origin": token(status.get("origin")),
            "model_category": token(status.get("category")),
            "model_version": token(model.get("model_version")),
            "model_short_hash": token(model.get("short_hash")),
            "calibrated_through": token(model.get("calibrated_through")),
            "model_stale": status.get("stale") if isinstance(status.get("stale"), bool) else None}


def run_diagnostics(skip_ssrs=False, output=None, database=False):
    report = collect_diagnostics(skip_ssrs=skip_ssrs, database=database)
    text = json.dumps(report, indent=2, ensure_ascii=True) + "\n"
    print(text, end="")
    if output:
        try:
            # Never overwrite a source file or an earlier acceptance report.
            with open(output, "x", encoding="utf-8") as fh:
                fh.write(text)
        except OSError:
            sys.stderr.write("Could not save diagnostics. Choose a new filename in a writable folder; the report is still printed above.\n")
            return 2
    return {"pass": 0, "fail": 1, "incomplete": 2}[report["result"]]


def create_server():
    """Bind the dashboard server on loopback; raises OSError if the port is taken.

    main() and the desktop launcher (launch_app.py) both build the server here,
    so the one place that names the bind address and handler stays this file.
    """
    return ThreadingHTTPServer((BIND_HOST, PORT), DashboardHandler)


def _url_for(host):
    return "http://%s/" % host if PORT == 80 else "http://%s:%d/" % (host, PORT)


def _argument_parser():
    parser = argparse.ArgumentParser(description="Permit Review Dashboard server")
    parser.add_argument("--service", action="store_true",
                        help="Run unattended: no browser launch, log to file only.")
    parser.add_argument("--no-browser", action="store_true",
                        help="Don't auto-open a browser (interactive mode).")
    parser.add_argument("--print-port", action="store_true",
                        help="Print the configured port and exit. Useful in "
                             "scripts that need to know which port this "
                             "machine is set to before opening a browser.")
    parser.add_argument("--diagnose", action="store_true",
                        help="Print privacy-safe Windows/local-server/SSRS diagnostics and exit. Authenticated checks may include sequential SSRS and Site Plan SQL timeouts (up to %s seconds for Site Plan)." % LAND_USE_FETCH_BUDGET_SECONDS)
    parser.add_argument("--skip-ssrs", action="store_true",
                        help="With --diagnose, skip the authenticated report check.")
    parser.add_argument("--database", action="store_true",
                        help="With --diagnose, also check read access to the databases the dashboard may "
                             "read directly, and how current the daily copy is (up to %d seconds)."
                             % (DB_PROBE_TIMEOUT * len(DB_PROBES) + 30))
    parser.add_argument("--diagnostics-output", metavar="NEW_FILE",
                        help="With --diagnose, also save to a new file (never overwrite).")
    return parser


def _exit_with_error(msg, service_mode, *advice):
    """Log a start-up failure, show it on the console when there is one, exit 1."""
    log.error(msg)
    if not service_mode:
        print("ERROR: " + msg)
        for line in advice:
            print("       " + line)
    sys.exit(1)


def _bind_or_exit(service_mode):
    """Create the server, or exit with advice that says what to do next."""
    try:
        return create_server()
    except PermissionError:
        _exit_with_error(
            "Could not bind to port %d - Windows refused permission. "
            "Ports below 1024 need Administrator; %d should not. "
            "Try a different port by setting the PERMIT_DASH_PORT "
            "environment variable (e.g. 8766)." % (PORT, PORT), service_mode)
    except OSError as exc:
        _exit_with_error(
            "Could not bind to port %d: %s.\n\n"
            "Most likely the dashboard is ALREADY RUNNING on this "
            "computer - look for another Command Prompt window, or just "
            "open http://localhost:%d/ in your browser.\n"
            "If that's not it, another program is using the port; set "
            "PERMIT_DASH_PORT to a different number (e.g. 8766)."
            % (PORT, exc, PORT), service_mode)


def _print_banner(opens_browser=True):
    line = "=" * 62
    # --no-browser (the developer preview, 6.19) opens no tab, so it must not
    # promise one.
    browser = ((" A browser tab should open automatically.",
                " If it doesn't, copy the address above into your browser.")
               if opens_browser else (" Open the address above in your browser.",))
    for text in (line, " Permit Review Dashboard   v%s" % VERSION, line, "",
                 "   Your dashboard:  %s" % _url_for("localhost"), "",
                 ) + browser + ("",
                 " LEAVE THIS WINDOW OPEN while you use the dashboard.",
                 " Closing it (or pressing Ctrl+C) shuts the dashboard down.", "",
                 line, ""):
        print(text)


def _open_browser_soon():
    """Open the dashboard once the server is accepting connections."""
    def _open():
        time.sleep(0.5)
        try:
            webbrowser.open(_url_for("localhost"))
        except Exception:  # pylint: disable=broad-except
            pass
    threading.Thread(target=_open, daemon=True).start()


def _log_startup():
    """The log lines that say which release started, from which sources, and
    which environment settings were ignored."""
    log.info("Permit Dashboard server v%s starting on port %d (host %s)",
             VERSION, PORT, socket.gethostname())
    for env in _SOURCE_ENV_PROBLEMS:
        log.warning("%s is not one of %s; it was ignored", env, ", ".join(DATA_SOURCES))
    if _SUPPORT_ENV_PROBLEM:
        log.warning("PERMIT_DASH_SUPPORT_EMAIL is not one email address; it was ignored")
    log.info("Data sources: active workflow %s, Historic %s, Site Plan %s",
             ACTIVE_WORKFLOW_SOURCE, HISTORIC_SOURCE, LAND_USE_SOURCE)


def main():
    parser = _argument_parser()
    args = parser.parse_args()
    if (args.skip_ssrs or args.diagnostics_output or args.database) and not args.diagnose:
        parser.error("--skip-ssrs, --database and --diagnostics-output require --diagnose")
    if args.diagnose:
        if args.service or args.no_browser or args.print_port:
            parser.error("--diagnose cannot be combined with server-start or --print-port options")
        sys.exit(run_diagnostics(args.skip_ssrs, args.diagnostics_output, args.database))

    if args.print_port:
        print(PORT)
        return

    service_mode = args.service
    global RUNNING_AS
    RUNNING_AS = "service" if service_mode else "console"
    setup_logging(to_console=not service_mode)

    script_dir = os.path.dirname(os.path.abspath(__file__))
    os.chdir(script_dir)
    if not os.path.exists(DASHBOARD_FILENAME):
        _exit_with_error("%s was not found in %s" % (DASHBOARD_FILENAME, script_dir), service_mode,
                         "Put the dashboard HTML next to this script and try again.")

    server = _bind_or_exit(service_mode)
    _log_startup()
    if not service_mode:
        _print_banner(not args.no_browser)
        if not args.no_browser:
            _open_browser_soon()

    start_sql_workers()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        if not service_mode:
            print("\nShutting down.")
        log.info("Shutting down (keyboard interrupt).")
    finally:
        server.shutdown()
        server.server_close()
        stop_sql_workers()
        log.info("Server stopped.")


if __name__ == "__main__":
    main()
