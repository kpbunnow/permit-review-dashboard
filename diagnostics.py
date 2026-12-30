"""The --diagnose report: what each check found, in words staff can act on.

Refactoring plan R6 (7.15): moved out of serve_dashboard.py unchanged.
Standard library only; ships beside the server in every release
(tools/make_release.py). This module starts no program and opens no
connection: the probes that do (PowerShell, the database checks, the
loopback request) stay in the server. Every function that needs them takes
the server module as its first argument and calls them on it at call time,
so tests that replace a probe on the server still decide what happens here
(tests/test_diagnostics_report.py runs these against a stand-in server).

Support output never carries report data, URLs, paths, user or machine
names, environment values or raw error text: only fixed sentences, counts,
codes and validated tokens.
"""
import json
import logging
import os
import re
import sys
import xml.etree.ElementTree as ET

import arrival_service
import source_requests

SSRSError = source_requests.SSRSError

log = logging.getLogger("permit_dashboard")


# -- Database checks (--diagnose --database) ---------------------------------

# CO1 (7.25): the Certificate of Occupancy probes (report_scripts.CO_PROBES),
# for the planned tab; counts only. Each says what it counted, so one run
# answers the intake questions (docs/SQL_INTAKE_CO_CERTIFICATE_OF_OCCUPANCY.md).
CO_PROBE_TEXT = {
    "db_co_relations_live": ("the related-records table", "%d related-record links under BLDNRC and BLDNCC permits"),
    "db_co_relations_reverse": ("the related-records direction",
                                "%d links with a BLDNRC or BLDNCC permit as the related record"),
    "db_co_issued_open": ("the issued BLDNRC and BLDNCC permits",
                          "%d issued with the Certificate of Occupancy task not completed"),
    "db_co_fee_any": ("the certificate fee lines", "%d of them have an active COO1 or ZNCOO fee line"),
    "db_co_fee_new": ("the certificate fee lines not yet invoiced", "%d have such a line not yet invoiced"),
    "db_co_fee_other": ("the certificate fee lines' other statuses", "%d have such a line neither new nor invoiced"),
    "db_co_fee_zoning": ("the permits listed for the ZNCOO fee", "%d have the ZNCOO fee invoiced and no invoiced COO1 fee"),
    "db_co_candidates_live": ("the Certificate of Occupancy candidates", "%d have a COO1 or ZNCOO fee invoiced"),
    "db_co_fee_paid": ("the certificate fee payments", "%d of those have a line fully paid"),
    "db_co_balance_zero": ("the candidates' balance due", "%d of those owe nothing on the permit"),
    "db_co_commercial": ("the commercial candidates", "%d of those are BLDNCC"),
    "db_co_task_active": ("the active Certificate of Occupancy tasks", "%d have the task active now"),
    "db_co_no_task": ("the candidates with no Certificate of Occupancy task", "%d have no such task"),
    "db_co_task_no_fee": ("the tasks with no certificate fee",
                          "%d issued permits have the task but no invoiced COO1 or ZNCOO line"),
    "db_co_older": ("the older candidates", "%d were issued more than 3 years ago"),
    "db_co_linked_electrical": ("the linked electrical permits", "%d candidates have one"),
    "db_co_linked_hvac": ("the linked HVAC permits", "%d candidates have one"),
    "db_co_linked_plumbing": ("the linked plumbing permits", "%d candidates have one"),
    "db_co_no_trade": ("the candidates with no trade permit", "%d have no linked trade permit"),
    "db_co_trade_links": ("the linked trade permits", "%d linked trade permits in all"),
    "db_co_other_links": ("the other related records", "%d related records that are not trade permits"),
    "db_co_trade_closed_out": ("the closed-out trade permits", "%d linked trade permits voided, withdrawn or expired"),
    "db_co_trade_final_approved": ("the trade permits' Final inspections", "%d linked trade permits with an approved Final"),
    "db_co_trade_final_other": ("the trade permits' other Final results",
                                "%d linked trade permits whose latest Final is another result"),
    "db_co_building_final": ("the building permits' Final inspections", "%d candidates have a resulted Final"),
    "db_co_building_final_approved": ("the building permits' approved Finals", "%d candidates have an approved Final"),
    "db_co_fire_task": ("the commercial Fire Inspection tasks", "%d BLDNCC candidates have the task"),
    "db_co_fire_approved": ("the approved Fire Inspection tasks", "%d BLDNCC candidates have it Approved"),
    "db_co_ready": ("the candidates ready to issue", "%d pass fee, Final and Fire checks (manual checks may remain)"),
    "db_certificates_live": ("live Accela data for the Certificate of Occupancy list",
                        "%d permits in the Certificate of Occupancy tab"),
    "db_co_fire_conflict": ("commercial candidates whose Fire Inspection tasks disagree",
                            "%d have an Approved and a not-approved Fire Inspection task (the approved one counts; the row says so)"),
    "db_co_task_reopened": ("permits whose completed Certificate of Occupancy task was reopened",
                            "%d have an active open task dated after completion (listed again, flagged for a check)"),
    "db_co_task_uncertain": ("permits with an unconfirmed reopening",
                             "%d have completed and active tasks without a confirmed reopening (Waiting)"),
    "db_co_task_stale": ("permits with a completed task beside an inactive open one",
                         "%d have an old open task row that is not active (not listed: the completed task stands)"),
    "db_co_fee_negative": ("listed permits with a negative invoiced certificate fee line",
                              "%d have one (a credit: it never counts as the fee or as paid)"),
    "db_co_many_links": ("listed permits with very many related records",
                         "%d have more than 100 (near the size limit that refuses the whole list)"),
    "db_certificate_contacts_live": ("live Accela data for the Certificate of Occupancy contacts",
                                     "%d professionals and contacts on the listed permits"),
    "db_co_task_start_column": ("the workflow task start-date column",
                                "%d (1: the Days column can count from when the certificate task became active)"),
    "db_co_task_start": ("the certificate tasks' start dates",
                         "%d listed permits have an active certificate task with a start date (compare with the task-active count)"),
    "db_co_task_start_previous": ("the step before the certificate task",
                                  "%d listed permits have an active certificate task after a completed earlier step (compare with the task-active count)"),
}

# What each probe is called in support output, and what passing means.
DB_PROBE_LABELS = {
    "db_active_workflow": "the active workflow view",
    "db_copy_age_hours": "the daily copy of Accela",
    "db_site_plan": "the Site Plan tables",  # counted as LAND_USE_SQL lists them
    "db_site_plan_live": "live Accela data for Site Plan Review",
    "db_site_plan_repeats": "the Site Plan task keys",
    "db_historic_live": "live Accela data for Historic",
    "db_tasks_live": "live Accela data for the workflow task list",
    "db_issuance_live": "live Accela data for the issuance queue",
    "db_issuance_signs": "the sign permits at Issuance",
    "db_issuance_fees_new": "the issuance queue's fee status",
    "db_issuance_unfinished_review": "the unfinished reviews at Permit Issuance",
    "db_issuance_never_started": "the reviews never started at Permit Issuance",
    "db_issuance_approved_unmarked": "the approved reviews not marked complete at Permit Issuance",
    "db_issuance_no_review": "the no-review permits at Permit Issuance",
    "db_issuance_building_waits": "the trade permits waiting for a linked building permit",
    "db_issuance_building_other": "the other permits linked to a building permit not issued",
    "db_issuance_no_professional": "the permits without a licensed professional",
    "db_issuance_people": "the contacts and Intake history the issuance queue reads",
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
    "db_intake_queue_other": "the Intake Task Still Open queue",
    "db_intake_building_waits": "the trade permits at Intake waiting for a building permit",
    "db_intake_building_none": "the trade permits at Intake linked to no building permit",
    "db_site_places_live": "live Accela data for the Site Plan records' parcels",
    "db_route_day_live": "live Accela data for today's inspection routes",
    "db_inspection_actuals_live": "live Accela data for yesterday's completed inspections",
}
DB_PROBE_LABELS.update((name, text[0]) for name, text in CO_PROBE_TEXT.items())

# The probes that go to live Accela data through the reporting database's
# linked server: a "not found" there means the connection, not the view.
LIVE_PROBES = frozenset((
    "db_historic_live", "db_tasks_live", "db_issuance_live", "db_issuance_signs", "db_issuance_fees_new",
    "db_issuance_no_review", "db_issuance_unfinished_review", "db_issuance_never_started", "db_issuance_approved_unmarked", "db_issuance_building_waits", "db_issuance_building_other", "db_issuance_no_professional", "db_issuance_people", "db_issued_live", "db_history_live", "db_site_plan_live",
    "db_issued_contacts_live", "db_inspections_live",
    "db_issued_assigned", "db_issued_assigned_named",
    "db_issued_one_year", "db_issued_two_years", "db_issued_five_years",
    "db_issued_inspections_live", "db_issued_old_form", "db_intake_live",
    "db_intake_queue_intake", "db_intake_queue_needinfo", "db_intake_queue_other",
    "db_intake_building_waits", "db_intake_building_none",
    "db_site_places_live", "db_route_day_live", "db_inspection_actuals_live")) | frozenset(CO_PROBE_TEXT)

# What a passing count means, per probe.
DB_PROBE_COUNTS = {
    "db_active_workflow": "%d rows", "db_site_plan": "%d Site Plan tasks",
    "db_historic_live": "%d active review tasks",
    "db_tasks_live": "%d active tasks",
    "db_issuance_live": "%d permits at Permit Issuance",
    "db_issuance_signs": "%d of them are ZON records (Sign/Letter, At Permit Issuance)",
    "db_issuance_fees_new": "%d fee items marked NEW (assessed, not invoiced) on them",
    "db_issuance_never_started": "%d whose Plan and Zoning Review were both never started (not held for that)",
    "db_issuance_approved_unmarked": "%d with an unfinished review only because an Approved review is not marked complete",
    "db_issuance_unfinished_review": "%d with a Plan or Zoning Review that is neither active nor finished (Needs verification)",
    "db_issuance_no_review": "%d with no Plan/Zoning Review tasks or every reported review Not Required",
    "db_issuance_building_waits": "%d trade permits linked to a building permit that is not issued (Waiting on building permit)",
    "db_issuance_building_other": "%d other permits linked to a building permit that is not issued (not held for that)",
    "db_issuance_no_professional": "%d building permits with no licensed professional (Needs Professional, unless something else is in the way)",
    "db_issuance_people": "%d of them have an applicant, a professional or an Intake date",
    "db_issued_live": "%d permits issued in the last 7306 days and not closed",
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
    "db_intake_queue_intake": "%d online submittals and trade permits there for their building permit",
    "db_intake_queue_needinfo": "%d waiting on the applicant",
    "db_intake_queue_other": "%d other records with Intake still open",
    "db_intake_building_waits": "%d trade permits In Process with only Intake open, linked to a building permit not issued (now in Intake)",
    "db_intake_building_none": "%d like them linked to no building permit (still in Intake Task Still Open)",
    "db_site_plan_live": "%d Site Plan tasks",
    "db_site_places_live": "%d parcels on Site Plan records",
    "db_route_day_live": "%d inspections on today's routes",
    "db_inspection_actuals_live": "%d inspections completed yesterday"}
DB_PROBE_COUNTS.update((name, text[1]) for name, text in CO_PROBE_TEXT.items())


def sentence(text):
    """First letter up, the rest as written (str.capitalize() lowercased
    "Site Plan" and "Accela" in 5.61)."""
    return text[:1].upper() + text[1:]


def db_probe_failure(server, name, code):
    label = DB_PROBE_LABELS[name]
    if code == "!403":
        return "This Windows account cannot read %s. Ask the database administrator for read access." % label
    if code == "!404":
        if name in CO_PROBE_TEXT:
            # CO1: these probes test table names not yet confirmed in Madison's
            # Accela; a missing table or view is the answer the run is for.
            return ("%s was not found under the name the dashboard expected. Send this result "
                    "to the dashboard maintainer." % sentence(label))
        if name in LIVE_PROBES:
            return ("Live Accela data could not be reached through the reporting database. "
                    "Ask the database administrator whether the dashboard may use that connection.")
        return "%s was not found in the reporting database. Ask the dashboard maintainer to check it." % sentence(label)
    if code == "!504":
        return "%s did not answer within %d seconds. Try again later." % (sentence(label), server.DB_PROBE_TIMEOUT)
    if code == "!0":
        return "The reporting database could not be reached. Check the city network or VPN and try again."
    return "%s could not be read. Ask the dashboard maintainer for help." % sentence(label)


def db_probe_success(server, name, value):
    if name == "db_copy_age_hours":
        hours = max(value, 0)
        if hours > server.DB_COPY_MAX_AGE_HOURS:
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
    counted = DB_PROBE_COUNTS[name] % value
    return "pass", "%s can be read (%s)." % (sentence(DB_PROBE_LABELS[name]), counted)


def database_checks(server):
    """One check per DB_PROBES entry: [(check, status, message)]."""
    try:
        answers = server._run_powershell_db_probes()
    except Exception:  # PowerShell/OS details must not enter support output
        answers = {}
    results = []
    for name, _sql in server.DB_PROBES:
        value = answers.get(name)
        if value is None:
            status, message = "fail", "The database check could not complete. Ask the dashboard maintainer for help."
        elif isinstance(value, str):
            status, message = "fail", server._db_probe_failure(name, value)
        else:
            status, message = server._db_probe_success(name, value)
        # 6.39: how long each check took, so a slow query can be found.
        ms = getattr(answers, "ms", {}).get(name)
        if value is not None and ms is not None:
            message += " Took %.1f seconds." % (ms / 1000.0)
        results.append((name, status, message))
    return results


# -- Report checks ------------------------------------------------------------

# The XML root each report starts with ({namespace}Report). The Historic
# report was renamed once, so both of its spellings are accepted.
MAIN_REPORT_ROOTS = ("{Permit_Active_Workflow}Report",)
HISTORIC_REPORT_ROOTS = ("{ActiveLandmarkHistoricReviewPermits}Report",
                         "{Active_x0020_Landmark_x0020_Historic_x0020_Review_x0020_Permits}Report")
# SSRS names the XML after the published report; a name with spaces is
# encoded (_x0020_), so both spellings are accepted.
LAND_USE_REPORT_ROOTS = ("{Land_x0020_Use_x0020_Active_x0020_Workflow_x0020_Tasks}Report",
                         "{LandUseActiveWorkflowTasks}Report",
                         "{Land_Use_Active_Workflow_Tasks}Report")


def report_check(fetch, roots, label):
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


def upstream_checks(server, skip, database):
    """The report and (with database) database checks, each "skipped" when
    this computer cannot run them (not Windows, no PowerShell, --skip-ssrs)."""
    checks = []
    reports = (("ssrs", server._diagnostic_ssrs,
                "SSRS was not checked. Run on Windows with PowerShell and omit --skip-ssrs to verify report access."),
               ("ssrs_historic", server._diagnostic_historic, "The Historic report was not checked, for the same reason."),
               ("ssrs_land_use", server._diagnostic_land_use, "The Site Plan report was not checked, for the same reason."))
    for name, probe, skipped in reports:
        status, message = ("skipped", skipped) if skip else probe()
        checks.append({"check": name, "status": status, "message": message})
    if not database:
        return checks
    if skip:
        return checks + [{"check": name, "status": "skipped",
                          "message": "The database was not checked, for the same reason."}
                         for name, _sql in server.DB_PROBES]
    return checks + [{"check": name, "status": status, "message": message}
                     for name, status, message in server._diagnostic_database()]


# -- The whole report -----------------------------------------------------------

def collect(server, skip_ssrs=False, database=False):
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

    check("python", sys.version_info >= server.MIN_PYTHON, "Python meets the minimum requirement.",
          "Install Python %d.%d or newer and run the command again." % server.MIN_PYTHON)
    windows = os.name == "nt"
    check("windows", windows, "Running on Windows.",
          "Run this diagnostic on the staff Windows PC for integrated-authentication checks.")
    folder = os.path.dirname(os.path.abspath(server.__file__))
    dashboard = os.path.isfile(os.path.join(folder, server.DASHBOARD_FILENAME))
    check("dashboard_file", dashboard, "Dashboard file is present.",
          "Extract the complete staff ZIP into one folder and try again.")
    powershell = server._diagnostic_powershell() if windows else False
    check("powershell", powershell, "PowerShell 5.1 or newer runs.",
          "Windows PowerShell could not be verified. Run on Windows and ask support to check PowerShell 5.1 or newer.")
    if not windows:
        checks[-1]["status"] = "skipped"      # PowerShell is only expected on Windows
    health = server._diagnostic_local_probe("/health", b"ok")
    check("local_health", health, "The local dashboard answers health checks.",
          "Start the dashboard on this PC and rerun. If already running, check the configured port with the maintainer.")
    version = server._diagnostic_local_probe("/version", server.VERSION.encode("ascii")) if health else False
    check("local_version", version, "The running dashboard matches this release.",
          "The running release could not be verified. Restart the dashboard from this release folder and rerun.")
    checks.extend(server._upstream_checks(skip_ssrs or not windows or not powershell, database))
    statuses = {item["status"] for item in checks}
    result = "fail" if "fail" in statuses else "incomplete" if "skipped" in statuses else "pass"
    return {"schema_version": 1, "dashboard_version": server.VERSION,
            "python_version": "%d.%d.%d" % tuple(sys.version_info[:3]),
            "result": result, "checks": checks, "arrivals": server._arrival_diagnostics(),
            "sql_workers": server.sql_worker_stats()}


# Which configured source each report check belongs to, so the page does not
# call the dashboard broken when only an unused backup is down. "ssrs" and
# "ssrs_historic" always ask the report server; "ssrs_land_use" follows
# LAND_USE_SOURCE, so it checks whatever Site Plan actually reads.
SOURCE_OF_CHECK = {"ssrs": "ACTIVE_WORKFLOW_SOURCE", "ssrs_historic": "HISTORIC_SOURCE"}


def for_page(server, report, state, age_seconds):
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
        setting = SOURCE_OF_CHECK.get(item.get("check"))
        if setting:
            source = getattr(server, setting)
            item["role"] = {"report": "primary", "auto": "backup", "database": "unused"}.get(source, "primary")
        elif item.get("check") == "ssrs_land_use":
            item["role"] = "primary"
        checks.append(item)
    out["checks"] = checks
    return out


# -- The Inspections section ------------------------------------------------------

TOKEN = re.compile(r"^[A-Za-z0-9._-]{1,40}$")


def arrivals(server):
    """The Inspections state for the diagnostics report (plan R-SV-3):
    which route source runs and whether a projection model is usable, from
    where and how old, whether times are switched on, and how the latest
    route read went. Informational: it never changes the report's result.
    Fixed codes, counts and
    model identity only, each checked against a plain-token pattern; never a
    folder, file name or error text. --diagnose run by itself sees only the
    environment variables, not launcher_settings.ini."""
    def token(value):
        return value if isinstance(value, str) and TOKEN.match(value) else None
    try:
        status = json.loads(server.ARRIVALS.status()[1])
        read = server.ARRIVALS.last_read_summary() or {}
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
