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

Normal use (staff double-click Start_Dashboard.bat, which runs this):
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
import binascii
import collections
import datetime
import hashlib
import hmac
import secrets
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
import unicodedata
import urllib.parse
import webbrowser
import xml.etree.ElementTree as ET
from xml.sax.saxutils import quoteattr as xml_quoteattr

# Shipped beside this file in every release (VERSION_FILES): the SQL and
# PowerShell text this server runs, and the error-page reason parser.
import report_scripts


# ----------------------------------------------------------------------------
# Configuration  (the only things an administrator should ever need to change)
# ----------------------------------------------------------------------------

# Version of this server. Bump when you deploy a change; check /version from
# any browser to confirm which build a machine is running.
VERSION = "6.53"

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
# a land use record (LNDUSE / LNDMAP / LNDMAC / LNDSPR). It feeds the Land Use
# Review section. Must stay in sync with CONFIG.LAND_USE_XML_URL in the
# dashboard source. Until the report is published at this address the Land
# Use section says the report is unavailable and can still be loaded from an
# exported XML file; Building Code Review is unaffected either way.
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

# The dashboard HTML that lives next to this script.
DASHBOARD_FILENAME = "Permit_Review_Dashboard.html"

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
                        "payload": ISSUED_CONTACTS_PAYLOAD_BUDGET},
    "issued_inspections": {"report": "issued_inspections", "freshness": "live", "need_rows": False, "schema": 1,
                           "role": "enrichment", "load": "on demand", "probe": "db_issued_inspections_live",
                           "acceptance": "none yet (6.39 trial: queue spot-check against Accela pending)",
                           "required": ("RecordID", "InspectionsDone", "InspectionsPending"),
                           "columns": ("NextInspectionDate", "LastInspectionDate", "LastInspectionType",
                                       "LastInspectionResult"),
                           "grain": "one row per issued permit",
                           "scope": "the inspection counts, latest completed inspection and next scheduled date of each permit the issued-permit summary lists; says nothing about other permits",
                           "payload": ISSUED_INSPECTIONS_PAYLOAD_BUDGET},
    "intake": {"report": "intake", "freshness": "live", "need_rows": False, "schema": 1,
               "role": "records", "load": "on demand", "probe": "db_intake_live",
               "acceptance": "none yet (6.50 trial: maintainer spot-check against Accela pending)",
               "required": ("RecordID", "FiledDate", "RecordType"),
               "columns": ("RecordStatus", "RecordStatusDate", "RecordGroup", "RecordSubType",
                           "RecordCategory", "Address", "Description", "Balance", "IntakeStatus",
                           "IntakeStatusDate", "IntakeComment", "AccelaID1", "AccelaID2", "AccelaID3",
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

# -- Source contracts (roadmap Q1, 6.00) -------------------------------------
# One place says what every database view's registration must hold, so a new
# dataset is added by registering a query, a contract and the page's
# descriptor, and nothing generic needs a branch for its id. Each fact has
# ONE owner (docs/SQL_SOURCE_RECIPE.md): the query in report_scripts.py, its
# execution and XML shape in _SQL_REPORTS, its contract here, the page's
# parsing in its REPORT_SOURCES descriptor. Facts both sides need (schema,
# grain, scope, keys, parameters, URL, namespace) are generated into
# docs/SOURCE_MANIFEST.json (tools/source_manifest.py) and checked against the
# page by tests on both sides, so they cannot drift.
#   role        records    - the source adds records to a list
#               enrichment - adds facts to records other sources list
#               history    - events about records, loaded on demand
#               detail     - one record's (or one scope's) facts, per request
#   load        with section / on demand / per record
#   params      declared request parameters (roadmap Q2; QUERY_PARAMETER_TYPES)
#   paging      None, or {"keys": (row attributes in order), "cursor": name,
#               "limit": name}: keyset paging over a stable order (Q5)
#   payload     row / byte / value budget; required for parameterized views
#   probe       the DB_PROBES entry --diagnose --database checks it with
#               (None only for a test-only view)
#   acceptance  the staff acceptance item covering its meaning, or "none yet"
#   deprecated  None, or what replaces it
SOURCE_ROLES = ("records", "enrichment", "history", "detail")
SOURCE_LOADS = ("with section", "on demand", "per record")
SOURCE_FRESHNESS = ("live", "daily copy", "unknown")
SOURCE_CONTRACT = {
    # field: (required, check, what it must be)
    "report": (True, lambda v: v in _SQL_REPORTS, "an _SQL_REPORTS id"),
    "freshness": (True, lambda v: v in SOURCE_FRESHNESS, "one of %s" % ", ".join(SOURCE_FRESHNESS)),
    "need_rows": (True, lambda v: isinstance(v, bool), "True or False"),
    "schema": (True, lambda v: isinstance(v, int) and not isinstance(v, bool) and v >= 1, "a whole number from 1"),
    "role": (True, lambda v: v in SOURCE_ROLES, "one of %s" % ", ".join(SOURCE_ROLES)),
    "load": (True, lambda v: v in SOURCE_LOADS, "one of %s" % ", ".join(SOURCE_LOADS)),
    "required": (True, lambda v: isinstance(v, tuple) and bool(v) and all(_is_column(c) for c in v),
                 "a non-empty tuple of column names (the row key)"),
    "grain": (True, lambda v: isinstance(v, str) and bool(v.strip()), "a sentence: what one row is"),
    "scope": (True, lambda v: isinstance(v, str) and bool(v.strip()), "a sentence: what an answer covers"),
    "probe": (True, lambda v: v is None or (isinstance(v, str) and v.startswith("db_")), "a DB_PROBES name"),
    "acceptance": (True, lambda v: isinstance(v, str) and bool(v.strip()), "an acceptance item, or \"none yet\""),
    "columns": (False, lambda v: isinstance(v, tuple) and all(_is_column(c) for c in v), "a tuple of column names"),
    "params": (False, lambda v: isinstance(v, tuple), "a tuple of parameter definitions"),
    "paging": (False, lambda v: v is None or isinstance(v, dict), "None or a paging definition"),
    "payload": (False, lambda v: isinstance(v, dict) and set(v) <= {"max_rows", "max_bytes", "max_value_chars"}
                and all(isinstance(n, int) and not isinstance(n, bool) and n > 0 for n in v.values()), "a row/byte/value budget"),
    "bounds": (False, lambda v: isinstance(v, dict), "the query's own hard bounds"),
    "deprecated": (False, lambda v: v is None or isinstance(v, str), "None or what replaces it"),
    "test_only": (False, lambda v: v is True, "True (registered by a test, never shipped)"),
}


def _is_column(name):
    return isinstance(name, str) and re.match(r"^[A-Za-z][A-Za-z0-9_]{0,63}$", name) is not None


def source_contract_problems(view_id, spec):
    """Everything wrong with one database view's registration, as sentences
    (an empty list when it is complete). Parameter, paging and binding rules
    are checked too (query_parameter_problems)."""
    problems = []
    if not isinstance(view_id, str) or not re.match(r"^[a-z][a-z0-9_]{0,40}$", view_id):
        problems.append("the view id must be lower-case letters, digits and _")
    for field, (needed, check, what) in SOURCE_CONTRACT.items():
        if field not in spec:
            if needed:
                problems.append("%s is missing (%s)" % (field, what))
            continue
        try:
            ok = check(spec[field])
        except Exception:  # pylint: disable=broad-except
            ok = False
        if not ok:
            problems.append("%s must be %s" % (field, what))
    for field in spec:
        if field not in SOURCE_CONTRACT:
            problems.append("%s is not a contract field" % field)
    if spec.get("probe") is None and not spec.get("test_only"):
        problems.append("probe is required: --diagnose --database must be able to check this view")
    if not problems:
        problems.extend(query_parameter_problems(view_id, spec))
    return problems


# -- Typed, bound request parameters (roadmap Q2, 6.00) ----------------------
# A view may declare parameters; the page then asks for /db/<id>.xml?name=value.
# Only declared names are accepted, each once; every value is checked and
# normalized HERE, before PowerShell starts, and reaches SQL Server only as a
# typed SqlClient parameter (@p_<name>, explicit SqlDbType and length). Values
# never become SQL text: on a linked server the remote text keeps "?" markers
# and EXEC (@q, @p_a, @p_b) AT <server> passes the bound values on, which is
# SQL Server's own parameter route through a linked server (the remote hop is
# bound too; concatenating values into @q would fail binding_problems). Names,
# types and limits are release code, so a request can choose WHICH declared
# value, never which column, table, server or sort expression: a sort order is
# an "enum" naming one of the query's own fixed variants.
#   type      record  a permit/record number: letters, digits and "-", upper-cased
#             text    literal text (search): NFC, trimmed, no control characters.
#                     The query must compare it literally (CHARINDEX), not as a
#                     LIKE pattern, so "%" and "_" are just characters.
#             enum    one of "values"
#             date    a calendar date YYYY-MM-DD (no time and no time zone: a
#                     city business date), between "min" and "max"
#             int     a whole number between "min" and "max"
#             cursor  a page position the server itself issued (paging)
#   required  a missing required parameter is refused. A missing optional one
#             takes "default", or binds SQL NULL when there is none. An EMPTY
#             value (name=) is refused: a request cannot ask for NULL.
#   max_len   longest text / record value (characters after normalizing)
QUERY_PARAMETER_TYPES = {
    "record": "NVarChar", "text": "NVarChar", "enum": "NVarChar",
    "date": "Date", "int": "Int", "cursor": None,
}
QUERY_PARAMETER_FIELDS = {"name", "type", "required", "default", "max_len", "values", "min", "max"}
QUERY_STRING_MAX_CHARS = 1024
QUERY_PARAMETERS_MAX = 12
CURSOR_MAX_CHARS = 512
_PARAM_NAME = re.compile(r"^[a-z][a-z0-9_]{0,30}$")
_RECORD_VALUE = re.compile(r"^[A-Z0-9][A-Z0-9-]*$")
_DATE_VALUE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_INT_VALUE = re.compile(r"^-?\d{1,9}$")
_CONTROL_CHARS = re.compile(r"[\x00-\x1f\x7f]")


class ParameterError(Exception):
    """A request's parameters were refused. The message names the parameter,
    never its value (values can be permit numbers or staff names)."""


def _param_defs(spec):
    """The view's parameters, with a paged view's position parameters added."""
    return tuple(spec.get("params", ()))


def query_parameter_problems(view_id, spec):
    """Problems with a view's declared parameters, paging and query binding."""
    problems = []
    params = _param_defs(spec)
    names = []
    for d in params:
        if not isinstance(d, dict) or not set(d) <= QUERY_PARAMETER_FIELDS:
            problems.append("a parameter definition has unknown fields")
            continue
        name, kind = d.get("name"), d.get("type")
        if "required" in d and not isinstance(d["required"], bool):
            problems.append("parameter required must be True or False")
        if not isinstance(name, str) or not _PARAM_NAME.match(name):
            problems.append("parameter names must be lower-case letters, digits and _")
            continue
        if name in names:
            problems.append("parameter %s is declared twice" % name)
        names.append(name)
        if kind not in QUERY_PARAMETER_TYPES:
            problems.append("parameter %s has an unknown type" % name)
            continue
        if kind in ("record", "text") and not (isinstance(d.get("max_len"), int) and 1 <= d["max_len"] <= 200):
            problems.append("parameter %s needs max_len (1-200)" % name)
        if kind == "enum" and not (isinstance(d.get("values"), tuple) and d["values"]
                                   and all(isinstance(v, str) and v and _utf16_length(v) <= 60 for v in d["values"])):
            problems.append("parameter %s needs a tuple of values" % name)
        if kind == "int" and not (isinstance(d.get("min"), int) and not isinstance(d.get("min"), bool)
                                  and isinstance(d.get("max"), int) and not isinstance(d.get("max"), bool)
                                  and d["min"] <= d["max"]):
            problems.append("parameter %s needs min and max" % name)
        if kind == "date":
            try:
                low = datetime.date.fromisoformat(d.get("min", "1900-01-01"))
                high = datetime.date.fromisoformat(d.get("max", "2100-12-31"))
                if low > high:
                    raise ValueError("reversed dates")
            except (ValueError, TypeError):
                problems.append("parameter %s needs real, ordered date bounds" % name)
        if "default" in d and d["default"] is not None:
            try:
                _normalize_param(d, str(d["default"]))
            except ParameterError:
                problems.append("parameter %s has an invalid default" % name)
        if kind == "cursor" and (d.get("required") or "default" in d):
            problems.append("parameter %s (a page position) cannot be required or have a default" % name)
    if len(names) > QUERY_PARAMETERS_MAX:
        problems.append("a view may declare at most %d parameters" % QUERY_PARAMETERS_MAX)
    paging = spec.get("paging")
    cursors = [d["name"] for d in params if isinstance(d, dict) and d.get("type") == "cursor"]
    if paging is not None:
        keys, cursor, limit = paging.get("keys"), paging.get("cursor"), paging.get("limit")
        if set(paging) != {"keys", "cursor", "limit"} or not (isinstance(keys, tuple) and keys
                                                                and all(k in spec.get("required", ()) for k in keys)):
            problems.append("paging needs keys (part of the row key), cursor and limit")
        if cursors != [cursor]:
            problems.append("paging's cursor must be the view's one cursor parameter")
        if not any(isinstance(d, dict) and d.get("name") == limit and d.get("type") == "int" for d in params):
            problems.append("paging's limit must be a declared int parameter")
    elif cursors:
        problems.append("a cursor parameter needs a paging definition")
    if params and set(spec.get("payload") or {}) != {"max_rows", "max_bytes", "max_value_chars"}:
        problems.append("a parameterized view needs a complete payload budget (max_rows, max_bytes, max_value_chars)")
    if paging and not problems:
        page_limit = next(d for d in params if d["name"] == paging["limit"])
        if page_limit["min"] < 1 or page_limit["max"] + 1 > spec["payload"]["max_rows"]:
            problems.append("paging needs positive limits and room for its overflow row in max_rows")
    if not problems and params and spec.get("report") in _SQL_REPORTS:
        report = _SQL_REPORTS[spec["report"]]
        sql = globals().get(report["sql"])
        if isinstance(sql, str):
            problems.extend(binding_problems(sql, bound_parameter_names(spec), report.get("linked")))
    return problems


def bound_parameter_names(spec):
    """The SQL parameter names a view's query receives, in order: @p_<name>
    for each parameter, and @p_after_1..n (the keyset) for a cursor."""
    out = []
    paging = spec.get("paging") or {}
    for d in _param_defs(spec):
        if d["type"] == "cursor":
            out.extend("@p_after_%d" % (i + 1) for i in range(len(paging.get("keys", ()))))
        else:
            out.append("@p_" + d["name"])
    return out


_REMOTE_EXEC = re.compile(r"EXEC\s*\(\s*@q\s*((?:,\s*@p_\w+\s*)*)\)\s*AT\s+(\w+)\s*;\s*$", re.I)
_REMOTE_TEXT = re.compile(r"DECLARE\s+@q\s+nvarchar\(max\)\s*=\s*N'((?:[^']|'')*)'\s*;", re.I | re.S)


def binding_problems(sql, names, linked=None):
    """Static proof that a parameterized query binds its values and never
    builds SQL from them. Local query: each @p_ name is used and never joined
    to text with "+". Linked server: the remote text (DECLARE @q ... = N'...')
    uses only "?" markers, one per argument, and is run by
    EXEC (@q, @p_..., ...) AT <linked> passing every declared parameter (first
    uses in declared order)."""
    problems = []
    if re.search(r"\+\s*@p_|@p_\w+\s*\+", sql):
        problems.append("a parameter is joined to SQL text with +; bind it instead")
    if re.search(r"sp_executesql|EXEC\s*\(\s*@(?!q\b)|EXECUTE\s*\(", sql, re.I):
        problems.append("only the fixed EXEC (@q, ...) AT form may run dynamic SQL")
    if not linked:
        for name in names:
            if not re.search(re.escape(name) + r"\b", sql):
                problems.append("%s is declared but the query never uses it" % name)
        if re.search(r"\bAT\s+\w+\s*;", sql) or "?" in sql:
            problems.append("a local query uses @p_ names, not ? markers or a linked server")
        return problems
    text = _REMOTE_TEXT.search(sql)
    run = _REMOTE_EXEC.search(sql.strip())
    if not text or not run:
        return problems + ["a linked-server query must DECLARE @q nvarchar(max) = N'...' and end with EXEC (@q, ...) AT %s;" % linked]
    if run.group(2).upper() != linked.upper():
        problems.append("the query runs AT %s, not the registered %s" % (run.group(2), linked))
    # One argument per ? marker, in marker order. A value used twice remotely
    # (x IS NULL OR col = x) is passed twice; every declared name is passed,
    # nothing else is, and first uses follow the declared order.
    args = re.findall(r"@p_\w+", run.group(1))
    first = list(dict.fromkeys(args))
    if first != list(names):
        problems.append("EXEC AT must pass %s (first uses in that order)" % (", ".join(names) or "no parameters"))
    remote = text.group(1)
    if "@p_" in remote:
        problems.append("the remote text names @p_ parameters; use ? markers")
    if remote.count("?") != len(args):
        problems.append("the remote text has %d ? markers for %d arguments" % (remote.count("?"), len(args)))
    return problems


def _utf16_length(value):
    """SqlClient/browser string units, including supplementary characters."""
    try:
        return len(value.encode("utf-16-le")) // 2
    except UnicodeEncodeError:
        raise ParameterError("text contains an invalid Unicode character")


def _normalize_param(d, raw):
    """One value, checked and normalized for its declared type (a string, or
    raise ParameterError). Never echoes the value."""
    name, kind = d["name"], d["type"]
    if raw == "":
        raise ParameterError("%s has no value" % name)
    if kind == "record":
        v = raw.strip().upper()
        if not v or len(v) > d["max_len"] or not _RECORD_VALUE.match(v):
            raise ParameterError("%s is not a permit or record number" % name)
        return v
    if kind == "text":
        v = unicodedata.normalize("NFC", raw).strip()
        if not v or _CONTROL_CHARS.search(v):
            raise ParameterError("%s is empty or holds control characters" % name)
        if _utf16_length(v) > d["max_len"]:
            raise ParameterError("%s is longer than %d characters" % (name, d["max_len"]))
        return v
    if kind == "enum":
        if raw not in d["values"]:
            raise ParameterError("%s is not one of its allowed values" % name)
        return raw
    if kind == "date":
        if not _DATE_VALUE.match(raw):
            raise ParameterError("%s is not a date (YYYY-MM-DD)" % name)
        try:
            day = datetime.date.fromisoformat(raw)
        except ValueError:
            raise ParameterError("%s is not a real calendar date" % name)
        low = datetime.date.fromisoformat(d.get("min", "1900-01-01"))
        high = datetime.date.fromisoformat(d.get("max", "2100-12-31"))
        if not low <= day <= high:
            raise ParameterError("%s is outside its allowed dates" % name)
        return day.isoformat()
    if kind == "int":
        if not _INT_VALUE.match(raw):
            raise ParameterError("%s is not a whole number" % name)
        n = int(raw)
        if not d["min"] <= n <= d["max"]:
            raise ParameterError("%s is outside %d-%d" % (name, d["min"], d["max"]))
        return str(n)
    if kind == "cursor":
        if len(raw) > CURSOR_MAX_CHARS or not re.match(r"^[A-Za-z0-9_-]+$", raw):
            raise ParameterError("%s is not a page position this dashboard issued" % name)
        return raw
    raise ParameterError("%s has an unknown type" % name)


class ViewRequest:
    """One validated request for a database view: its canonical scope (the
    normalized values in declared order, defaults included) and what is bound.
    Two requests with the same scope are the same request (shared cache and
    single flight); any difference is a different request (roadmap Q5)."""

    def __init__(self, view_id, values, keyset=None):
        self.view_id = view_id
        self.values = tuple(values)            # ((name, value-or-None), ...) declared order
        self.keyset = tuple(keyset or ())      # a cursor's decoded key values

    @property
    def scope(self):
        """The canonical query string (values included): the answer's
        DashboardScope, and what the page compares with its own request."""
        return urllib.parse.urlencode([(n, v) for n, v in self.values if v is not None],
                                      quote_via=urllib.parse.quote, safe="")

    @property
    def key(self):
        spec = DATABASE_VIEWS[self.view_id]
        return (self.view_id, spec["schema"], self.values)

    def list_scope(self):
        """The scope without the page position: what a cursor is bound to."""
        spec = DATABASE_VIEWS[self.view_id]
        cursor = (spec.get("paging") or {}).get("cursor")
        return urllib.parse.urlencode([(n, v) for n, v in self.values if v is not None and n != cursor],
                                      quote_via=urllib.parse.quote, safe="")

    def bound(self):
        """[{"n": "@p_x", "t": SqlDbType, "s": size, "v": value-or-None}], in
        the order bound_parameter_names gives: what PowerShell binds."""
        spec = DATABASE_VIEWS[self.view_id]
        defs = {d["name"]: d for d in _param_defs(spec)}
        out = []
        for name, value in self.values:
            d = defs[name]
            if d["type"] == "cursor":
                keys = (spec.get("paging") or {}).get("keys", ())
                keyset = self.keyset or (None,) * len(keys)
                for i, k in enumerate(keyset):
                    out.append({"n": "@p_after_%d" % (i + 1), "t": "NVarChar", "s": 400, "v": k})
                continue
            kind = d["type"]
            size = d.get("max_len") or (max(_utf16_length(v) for v in d["values"]) if kind == "enum" else 0)
            if value is not None and name == (spec.get("paging") or {}).get("limit"):
                # SQL TOP receives the displayed limit PLUS one overflow row.
                # Canonical scope and displayed page size remain unchanged.
                value = str(int(value) + 1)
            out.append({"n": "@p_" + name, "t": QUERY_PARAMETER_TYPES[kind], "s": size, "v": value})
        return out

    def redact(self, text):
        """`text` with every bound value replaced by [value]: driver messages
        can quote a value ("Conversion failed when converting ... 'X'")."""
        for _name, value in sorted(self.values, key=lambda nv: -len(nv[1] or "")):
            if value and len(value) >= 2:
                text = text.replace(value, "[value]")
        for value in self.keyset:
            if value and len(value) >= 2:
                text = text.replace(value, "[value]")
        return text


_CURSOR_SECRET = secrets.token_bytes(32)


def _cursor_digest(view_id, list_scope):
    spec = DATABASE_VIEWS[view_id]
    raw = "%s|%d|%s" % (view_id, spec["schema"], list_scope)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:20]


def make_cursor(request, keyset):
    """The page position after the row whose key values are `keyset`, bound to
    this request's list scope: a position from another list, filter or format
    version is refused rather than silently skipping or repeating rows."""
    body = {"s": _cursor_digest(request.view_id, request.list_scope()), "k": list(keyset)}
    raw = json.dumps(body, separators=(",", ":"), ensure_ascii=True).encode("ascii")
    body["m"] = hmac.new(_CURSOR_SECRET, raw, hashlib.sha256).hexdigest()
    token = base64.urlsafe_b64encode(json.dumps(body, separators=(",", ":")).encode("ascii")).decode("ascii").rstrip("=")
    if len(token) > CURSOR_MAX_CHARS:
        raise SSRSError(502, "The paging key exceeds the supported cursor size. Ask the maintainer to review this source's paging keys.")
    return token


def parse_view_request(view_id, query):
    """Validate a request's query string for a registered view and return its
    ViewRequest, or raise ParameterError (before anything runs)."""
    spec = DATABASE_VIEWS[view_id]
    defs = _param_defs(spec)
    if len(query) > QUERY_STRING_MAX_CHARS:
        raise ParameterError("the request is too long")
    try:
        pairs = urllib.parse.parse_qsl(query, keep_blank_values=True, strict_parsing=bool(query),
                                       encoding="utf-8", errors="strict",
                                       max_num_fields=len(defs) + 1)
    except (ValueError, UnicodeDecodeError):
        raise ParameterError("the request's parameters could not be read")
    by_name = {d["name"]: d for d in defs}
    given = {}
    for name, raw in pairs:
        if name not in by_name:
            raise ParameterError("this view has no parameter called %s" % (name if _PARAM_NAME.match(name) else "that"))
        if name in given:
            raise ParameterError("%s was given more than once" % name)
        given[name] = raw
    values = []
    cursor_raw = None
    for d in defs:
        name = d["name"]
        if name in given:
            value = _normalize_param(d, given[name])
            if d["type"] == "cursor":
                cursor_raw = value
        elif d.get("required"):
            raise ParameterError("%s is required" % name)
        else:
            value = None if d.get("default") is None else _normalize_param(d, str(d["default"]))
        values.append((name, value))
    request = ViewRequest(view_id, values)
    if cursor_raw is not None:
        keys = spec["paging"]["keys"]
        try:
            padded = cursor_raw + "=" * (-len(cursor_raw) % 4)
            data = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("ascii"))
        except (ValueError, UnicodeDecodeError, binascii.Error):
            raise ParameterError("%s is not a page position this dashboard issued" % spec["paging"]["cursor"])
        if (not isinstance(data, dict) or data.get("s") != _cursor_digest(view_id, request.list_scope())
                or not isinstance(data.get("k"), list) or len(data["k"]) != len(keys)
                or not all(isinstance(k, str) and 0 < len(k) <= 400 for k in data["k"])):
            raise ParameterError("the page position belongs to a different list or version; start again from the first page")
        raw = json.dumps({"s": data["s"], "k": data["k"]}, separators=(",", ":"), ensure_ascii=True).encode("ascii")
        expected = hmac.new(_CURSOR_SECRET, raw, hashlib.sha256).hexdigest()
        if not isinstance(data.get("m"), str) or not hmac.compare_digest(data["m"], expected):
            raise ParameterError("the page position is invalid or belongs to an earlier session; start again from the first page")
        request = ViewRequest(view_id, values, data["k"])
    return request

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
# Error type
# ----------------------------------------------------------------------------

class SSRSError(Exception):
    """An error fetching SSRS, carrying the HTTP status to return to the browser."""

    def __init__(self, http_code, message, sql_number=None, sql_line=None):
        super().__init__(message)
        self.http_code = http_code
        self.message = message
        # Roadmap DEV2 (6.28): SQL Server's error number and the line in the
        # batch, when the database said so. Numbers only; the developer kit
        # reports them, staff messages do not.
        self.sql_number = sql_number
        self.sql_line = sql_line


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
_NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0) if sys.platform == "win32" else 0


def _run_powershell_fetch(url=None):
    """Invoke PowerShell once and return raw bytes, or raise SSRSError.

    url is the report to fetch; the main report when omitted.
    """
    url = url or SSRS_URL
    env = os.environ.copy()
    env["SSRS_URL"] = url
    env["SSRS_TIMEOUT_SEC"] = str(SSRS_TIMEOUT)

    try:
        result = subprocess.run(
            [
                "powershell.exe",
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy", "Bypass",
                "-Command", _PS_FETCH_SCRIPT,
            ],
            capture_output=True,
            timeout=SSRS_TIMEOUT + 30,
            env=env,
            creationflags=_NO_WINDOW,
        )
    except FileNotFoundError:
        raise SSRSError(
            500,
            "powershell.exe was not found. This server requires PowerShell, "
            "which ships with every supported version of Windows.",
        )
    except subprocess.TimeoutExpired:
        raise SSRSError(
            504,
            "PowerShell did not return within %d seconds while fetching SSRS."
            % (SSRS_TIMEOUT + 30),
        )

    stdout = result.stdout.decode("utf-8", errors="replace").strip()
    stderr = result.stderr.decode("utf-8", errors="replace").strip()

    if stdout.startswith("OK:"):
        try:
            return base64.b64decode(stdout[3:])
        except Exception as exc:  # pylint: disable=broad-except
            raise SSRSError(500, "Could not decode the PowerShell response (%s)." % exc)

    if stdout.startswith("ERR:"):
        parts = stdout[4:].split(":", 1)        # split once; messages contain colons
        try:
            code = int(parts[0])
        except (ValueError, IndexError):
            code = 0
        message = parts[1] if len(parts) > 1 else "(no message)"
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


def _land_use_connection_string():
    return ("Data Source=%s;Initial Catalog=%s;Integrated Security=SSPI;"
            "Application Name=Permit Review Dashboard;Connect Timeout=15"
            % (LAND_USE_SQL_SERVER, LAND_USE_SQL_DATABASE))


# What differs between the reports read straight from the database: the
# query, how long it may run, how its XML must look so the page reads it like
# the report's own export (see PS_SQL_SCRIPT), and what to tell staff.
# "linked" names the linked server a query runs AT (its remote text then binds
# request parameters with ? markers; binding_problems, roadmap Q2).
_SQL_REPORTS = {
    "land_use": {
        "sql": "LAND_USE_SQL", "timeout": "LAND_USE_SQL_TIMEOUT",
        "ns": "Land_x0020_Use_x0020_Active_x0020_Workflow_x0020_Tasks",
        "name": "Land Use Active Workflow Tasks", "tablix": "TaskTablix",
        "prefix": "Det_", "omit_null": False,
        "label": "Site Plan", "query_name": "LAND_USE_SQL",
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
        "label": "Site Plan (live)", "query_name": "LAND_USE_LIVE_SQL",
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
        "label": "Historic", "query_name": "HISTORIC_SQL",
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
        "label": "workflow task", "query_name": "TASKS_SQL",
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
        "label": "review history", "query_name": "HISTORY_SQL",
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
        "label": "permit issuance", "query_name": "ISSUANCE_SQL",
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
        "label": "issued permits", "query_name": "ISSUED_SQL",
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
        "label": "issued-permit contacts", "query_name": "ISSUED_CONTACTS_SQL",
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
        "label": "issued-permit inspection summary", "query_name": "ISSUED_INSPECTIONS_SQL",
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
        "label": "online intake", "query_name": "INTAKE_SQL",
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
        "label": "inspections", "query_name": "INSPECTIONS_SQL",
        "where": "live Accela data for inspections",
        "why": ("A permit's inspections are read only from live Accela data, through the "
                "reporting database's link to it, which your own account must be allowed to "
                "use. Ask the database administrator for that access. The rest of the "
                "dashboard keeps working without it."),
    },
    "active_workflow": {
        "sql": "ACTIVE_WORKFLOW_SQL", "timeout": "ACTIVE_WORKFLOW_SQL_TIMEOUT",
        "ns": "Permit_Active_Workflow", "name": "Permit_Active_Workflow", "tablix": "Tablix1",
        "prefix": "", "omit_null": True,
        "label": "active workflow", "query_name": "ACTIVE_WORKFLOW_SQL",
        "why": ("This computer is set to read the active workflow data straight from the database "
                "(active_workflow_source in settings.ini), which needs your own read access. Ask "
                "for read access to that database, or set active_workflow_source = report to use "
                "the report server again."),
    },
}


def _payload_budget(report):
    """Release-controlled budgets only; other current lists stay full scope."""
    return next((view.get("payload", {}) for view in DATABASE_VIEWS.values()
                 if view["report"] == report), {})


def _run_sql_report(report, selftest=False, request=None, budget=None):
    """Run one report's query (_SQL_REPORTS) with the user's Windows sign-in
    and return the rows as that report's XML (bytes), or raise SSRSError with
    what to do. `request` (a ViewRequest) supplies typed, bound parameters;
    its values are removed from any error text. `budget` overrides the
    report's payload budget (a parameterized view's own)."""
    spec = _SQL_REPORTS[report]
    sql = globals()[spec["sql"]]            # looked up now, so tests can replace it
    timeout = globals()[spec["timeout"]]
    env = os.environ.copy()
    env["REPORT_SQL_B64"] = base64.b64encode(sql.encode("utf-8")).decode("ascii")
    env["REPORT_SQL_CONNECTION"] = _land_use_connection_string()
    env["REPORT_SQL_TIMEOUT_SEC"] = str(timeout)
    env["REPORT_XML_NS"] = spec["ns"]
    env["REPORT_XML_NAME"] = spec["name"]
    env["REPORT_XML_TABLIX"] = spec["tablix"]
    env["REPORT_XML_PREFIX"] = spec["prefix"]
    env["REPORT_XML_OMIT_NULL"] = "1" if spec["omit_null"] else "0"
    budget = budget if budget is not None else _payload_budget(report)
    env.pop("REPORT_SQL_PARAMS_B64", None)
    if request is not None and request.bound():
        env["REPORT_SQL_PARAMS_B64"] = base64.b64encode(
            json.dumps(request.bound(), separators=(",", ":"), ensure_ascii=True).encode("ascii")).decode("ascii")
    redact = request.redact if request is not None else (lambda text: text)
    env["REPORT_MAX_ROWS"] = str(budget.get("max_rows", 0))
    env["REPORT_MAX_BYTES"] = str(budget.get("max_bytes", 0))
    env["REPORT_MAX_VALUE_CHARS"] = str(budget.get("max_value_chars", 0))
    env.pop("REPORT_SQL_SELFTEST", None)
    if selftest:
        env["REPORT_SQL_SELFTEST"] = "1"
    label = spec["label"]
    where = spec.get("where") or "the %s data in the %s database" % (label, LAND_USE_SQL_DATABASE)
    try:
        result = subprocess.run(
            ["powershell.exe", "-NoProfile", "-NonInteractive",
             "-ExecutionPolicy", "Bypass", "-Command", _PS_SQL_SCRIPT],
            capture_output=True,
            timeout=timeout + 30,
            env=env,
            creationflags=_NO_WINDOW,
        )
    except FileNotFoundError:
        raise SSRSError(500, "powershell.exe was not found. This server requires PowerShell, "
                             "which ships with every supported version of Windows.")
    except subprocess.TimeoutExpired:
        raise SSRSError(504, "Database: the %s query did not finish within %d seconds. "
                             "Try Refresh data again later." % (label, timeout + 30))
    raw = result.stdout.strip()
    if raw.startswith(b"OK:"):
        limit = budget.get("max_bytes", 0)
        if limit and len(raw) - 3 > 4 * ((limit + 2) // 3):
            raise SSRSError(413, HISTORY_LIMIT_HINT)
        try:
            data = base64.b64decode(raw[3:], validate=True)
        except (ValueError, TypeError) as exc:
            raise SSRSError(500, "Could not decode the database response (%s)." % exc)
        if limit and len(data) > limit:
            raise SSRSError(413, HISTORY_LIMIT_HINT)
        return data
    stdout = raw.decode("utf-8", errors="replace")
    if stdout.startswith("ERR:"):
        parts = stdout[4:].split(":", 1)
        try:
            code = int(parts[0])
        except (ValueError, IndexError):
            code = 0
        detail = parts[1] if len(parts) > 1 else "(no message)"
        sql_number = sql_line = None
        where_failed = _SQL_ERROR_PLACE.match(detail)
        if where_failed:
            sql_number, sql_line = int(where_failed.group(1)), int(where_failed.group(2))
            detail = detail[where_failed.end():] or "(no message)"
        detail = redact(detail)
        failure = _sql_failure(code, detail, request, spec, label, where)
        failure.sql_number, failure.sql_line = sql_number, sql_line
        raise failure
    stderr = result.stderr.decode("utf-8", errors="replace").strip()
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
        return SSRSError(413, HISTORY_LIMIT_HINT)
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
    try:
        result = subprocess.run(
            ["powershell.exe", "-NoProfile", "-NonInteractive",
             "-ExecutionPolicy", "Bypass", "-Command", _PS_DB_PROBE_SCRIPT],
            capture_output=True,
            timeout=DB_PROBE_TIMEOUT * len(DB_PROBES) + 30,
            env=env,
            creationflags=_NO_WINDOW,
        )
    except FileNotFoundError:
        raise SSRSError(500, "powershell.exe was not found.")
    except subprocess.TimeoutExpired:
        raise SSRSError(504, "The database checks did not finish in time.")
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
                    "db_issued_inspections_live", "db_issued_old_form", "db_intake_live"):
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
               "db_site_plan_live": "%d Site Plan tasks"}[name] % value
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


def _report_rows(data, required=(), budget=None):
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
        raise SSRSError(413, HISTORY_LIMIT_HINT)
    rows = bad = foreign = 0
    names = set()
    root = None
    try:
        for event, el in ET.iterparse(io.BytesIO(data), events=("start", "end")):
            if event == "start":
                if root is None:
                    tag = el.tag
                    ns = tag[1:].split("}", 1)[0] if tag.startswith("{") else ""
                    root = (ns, tag.rsplit("}", 1)[-1], el.get("Name", ""))
                continue
            if el.tag.rsplit("}", 1)[-1] == "Details":
                rows += 1
                if budget.get("max_rows") and rows > budget["max_rows"]:
                    raise SSRSError(413, HISTORY_LIMIT_HINT)
                if budget.get("max_value_chars") and any(len(v) > budget["max_value_chars"] or (not v.isascii() and len(v.encode("utf-16-le")) > 2 * budget["max_value_chars"]) for v in el.attrib.values()):
                    raise SSRSError(413, HISTORY_LIMIT_HINT)
                ns = el.tag[1:].split("}", 1)[0] if el.tag.startswith("{") else ""
                if ns != root[0]:
                    foreign += 1
                names.update(el.attrib)
                if any(not (el.get(k) or "").strip() for k in required):
                    bad += 1
                el.clear()
    except ET.ParseError:
        return None
    return rows, names, root, bad, foreign


def _database_answer_problem(data, need_rows, required, report=None, columns=(), budget=None):
    """Why a database answer must not be used, or "" when it is fine.
    A small schema contract only (roadmap R8): is it XML, is it this view's
    own document (report: the _SQL_REPORTS id whose namespace and Name the
    root must carry), does it hold rows when the source is never legitimately
    empty, does EVERY row carry its key (`required`, non-empty), and is each
    optional column present on at least one row. Business rules stay in the
    page; NULL optional values are legitimate."""
    seen = _report_rows(data, required, budget)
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

class _SSRSCache:
    """Caches the SSRS bytes for a few seconds and collapses concurrent fetches.

    Three protections in one:
      * Time cache: within CACHE_TTL_SECONDS, return the stored copy instead of
        re-fetching - cheap protection against rapid repeated Refresh clicks.
      * Single-flight: if a fetch is already in progress, other threads wait for
        and share its result instead of launching their own PowerShell process.
        This stops a thundering herd from spawning N PowerShell processes at once.
      * Error cache: a failed fetch is remembered for ERROR_CACHE_TTL_SECONDS
        and re-raised, so an SSRS outage doesn't turn every Refresh click into
        a fresh 2-minute PowerShell timeout.
    """

    def __init__(self, ttl, error_ttl, wait_timeout, url=None, fetcher=None, func=None):
        self.url = url              # None = the main report
        self.fetcher = fetcher      # name of a module function to call instead
        self.func = func            # or a callable (DATABASE_VIEWS)
        self.ttl = ttl
        self.error_ttl = error_ttl
        self.wait_timeout = wait_timeout
        self._lock = threading.Lock()
        self._fetch_lock = threading.Lock()
        self._data = None
        self._ts = 0.0
        self._error = None          # (http_code, message), not an exception
        self._error_ts = 0.0
        self._fetched_at = None     # wall-clock time (time.time()) of _data
        self._fetch_ms = None       # how long that fetch took (roadmap D2)

    def fetched_at_for(self, data):
        """When `data` was fetched (time.time()), if it is this cache's copy."""
        with self._lock:
            return self._fetched_at if data is self._data else None

    def fetch_ms_for(self, data):
        """How many milliseconds fetching `data` took (query or report run,
        PowerShell and serialization together), if it is this cache's copy."""
        with self._lock:
            return self._fetch_ms if data is self._data else None

    def _check_cached(self):
        """Return (data, True) if fresh, raise a fresh error, or return None."""
        now = time.monotonic()
        with self._lock:
            if (self.ttl > 0 and self._data is not None
                    and (now - self._ts) < self.ttl):
                return self._data, True
            error = None
            if (self.error_ttl > 0 and self._error is not None
                    and (now - self._error_ts) < self.error_ttl):
                error = self._error
        if error is not None:
            # Cache the facts, not the exception. Re-raising one shared
            # SSRSError instance across requests appends a new traceback to
            # it every time, so a burst of failures grows an ever-longer
            # chain of frames - and the request handling them all shares
            # mutable state on one object. A fresh exception per caller is
            # both cheaper and honest about where it came from.
            raise SSRSError(error[0], error[1])
        return None

    def get(self):
        cached = self._check_cached()
        if cached is not None:
            return cached

        # Only one thread fetches at a time; others wait here, then re-check
        # the cache so they pick up the just-fetched copy (or error) for free.
        # The wait is bounded: without a timeout, a slow upstream would park
        # every waiting request for the full fetch duration with nothing to
        # show for it. Better to fail one request quickly than to hold it.
        if not self._fetch_lock.acquire(timeout=self.wait_timeout):
            raise SSRSError(
                503,
                "The dashboard is already fetching the report and that fetch "
                "has not finished within %d seconds.\n\n"
                "Wait a moment and click Refresh again. If this keeps "
                "happening, the report server is responding very slowly."
                % self.wait_timeout,
            )
        try:
            cached = self._check_cached()
            if cached is not None:
                return cached

            started = time.monotonic()
            try:
                if self.func is not None:
                    data = self.func()
                elif self.fetcher:
                    # Looked up by name at call time, so tests can replace it.
                    data = globals()[self.fetcher]()
                else:
                    data = (_run_powershell_fetch() if self.url is None
                            else _run_powershell_fetch(self.url))
            except SSRSError as exc:
                with self._lock:
                    self._error = (exc.http_code, exc.message)
                    self._error_ts = time.monotonic()
                raise
            with self._lock:
                self._data = data
                self._ts = time.monotonic()
                self._fetched_at = time.time()
                self._fetch_ms = int((time.monotonic() - started) * 1000)
                self._error = None
            log.info("Fetched %d bytes in %d ms", len(data or b""), self._fetch_ms)
            return data, False                  # freshly fetched from SSRS
        finally:
            self._fetch_lock.release()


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


def _install_database_view(view_id):
    problems = source_contract_problems(view_id, DATABASE_VIEWS[view_id])
    if problems:
        raise ValueError("Database view %s is not registered correctly: %s" % (view_id, "; ".join(problems)))
    DATABASE_VIEW_PATHS[DATABASE_VIEW_PREFIX + view_id + ".xml"] = view_id
    _database_view_caches[view_id] = _new_view_cache(view_id)


def register_database_view(view_id, spec, sql_report=None):
    """Register one more database view (a test-only or future dataset) through
    the same checks, path, cache and request handling as the shipped ones.
    `sql_report` adds its _SQL_REPORTS entry (named by spec["report"]).
    Returns a function that removes it again. Raise ValueError when the
    contract is incomplete; nothing is left registered then."""
    if view_id in DATABASE_VIEWS or (sql_report is not None and spec.get("report") in _SQL_REPORTS):
        raise ValueError("Database view %s (or its report) is already registered" % view_id)
    if sql_report is not None:
        _SQL_REPORTS[spec["report"]] = sql_report
    DATABASE_VIEWS[view_id] = spec
    try:
        _install_database_view(view_id)
    except ValueError:
        DATABASE_VIEWS.pop(view_id, None)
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
    """Serves exactly two things: the dashboard HTML and the SSRS proxy.

    Deliberately does NOT inherit SimpleHTTPRequestHandler's directory serving -
    the server folder (which holds the source code and logs) must not be
    browsable over the network. Only the dashboard file, the proxy endpoint,
    and the tiny /health and /version probes are reachable; everything else
    is 404.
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
        else:
            self.send_error(404, "Not found")

    def do_POST(self):
        if not self._host_allowed():
            return
        if self.path.split("?", 1)[0] != "/open-accela":
            self.send_error(404, "Not found")
            return
        self._open_accela()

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
            log.warning("SSRS proxy error %d: %s",
                        exc.http_code, exc.message.split("\n", 1)[0])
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
        self._send_bytes(200, "application/xml; charset=utf-8", body,
                         _provenance_headers(path, body, cache, request))

    # -- low-level response helpers -----------------------------------------

    def _send_bytes(self, code, content_type, body, extra_headers=()):
        try:
            self.send_response(code)
            self.send_header("Content-Type", content_type)
            for name, value in extra_headers:
                self.send_header(name, value)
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
    """The Site Plan report (only the Site Plan Review section depends on it),
    or the database while the report is not published (LAND_USE_SOURCE)."""
    return _diagnostic_report(fetch_land_use_upstream, _LAND_USE_REPORT_ROOTS,
                              "Site Plan report")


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

    check("python", sys.version_info >= (3, 14), "Python meets the minimum requirement.",
          "Install Python 3.14 or newer and run the command again.")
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
    reports = (("ssrs", _diagnostic_ssrs,
                "SSRS was not checked. Run on Windows with PowerShell and omit --skip-ssrs to verify report access."),
               ("ssrs_historic", _diagnostic_historic, "The Historic report was not checked, for the same reason."),
               ("ssrs_land_use", _diagnostic_land_use, "The Site Plan report was not checked, for the same reason."))
    for name, probe, skipped in reports:
        if skip_ssrs or not windows or not powershell:
            status, message = "skipped", skipped
        else:
            status, message = probe()
        checks.append({"check": name, "status": status, "message": message})
    if database:
        if skip_ssrs or not windows or not powershell:
            for name, _sql in DB_PROBES:
                checks.append({"check": name, "status": "skipped",
                               "message": "The database was not checked, for the same reason."})
        else:
            for name, status, message in _diagnostic_database():
                checks.append({"check": name, "status": status, "message": message})
    statuses = {item["status"] for item in checks}
    result = "fail" if "fail" in statuses else "incomplete" if "skipped" in statuses else "pass"
    return {"schema_version": 1, "dashboard_version": VERSION,
            "python_version": "%d.%d.%d" % tuple(sys.version_info[:3]),
            "result": result, "checks": checks}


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
    setup_logging(to_console=not service_mode)

    script_dir = os.path.dirname(os.path.abspath(__file__))
    os.chdir(script_dir)
    if not os.path.exists(DASHBOARD_FILENAME):
        _exit_with_error("%s was not found in %s" % (DASHBOARD_FILENAME, script_dir), service_mode,
                         "Put the dashboard HTML next to this script and try again.")

    server = _bind_or_exit(service_mode)
    log.info("Permit Dashboard server v%s starting on port %d (host %s)",
             VERSION, PORT, socket.gethostname())
    for env in _SOURCE_ENV_PROBLEMS:
        log.warning("%s is not one of %s; it was ignored", env, ", ".join(DATA_SOURCES))
    log.info("Data sources: active workflow %s, Historic %s", ACTIVE_WORKFLOW_SOURCE, HISTORIC_SOURCE)
    if not service_mode:
        _print_banner(not args.no_browser)
        if not args.no_browser:
            _open_browser_soon()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        if not service_mode:
            print("\nShutting down.")
        log.info("Shutting down (keyboard interrupt).")
    finally:
        server.shutdown()
        server.server_close()
        log.info("Server stopped.")


if __name__ == "__main__":
    main()
