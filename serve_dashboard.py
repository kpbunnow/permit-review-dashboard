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
import http.client
import http.server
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
import webbrowser
import xml.etree.ElementTree as ET


# ----------------------------------------------------------------------------
# Configuration  (the only things an administrator should ever need to change)
# ----------------------------------------------------------------------------

# Version of this server. Bump when you deploy a change; check /version from
# any browser to confirm which build a machine is running.
VERSION = "5.58"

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

# Until "Land Use Active Workflow Tasks" is published at LAND_USE_URL, the
# dashboard runs the report's own query against its database instead, as the
# person using the dashboard (Windows sign-in, the way SSMS and the report's
# embedded connection do). Only people whose own account can read that
# database see Land Use data this way; everyone else sees "report
# unavailable" until the report is published.
#   "auto"     - the report first; the database only while the report server
#                says the report does not exist (rsItemNotFound / 404). Once
#                it is published, the report is used with no change here.
#   "report"   - the report only.
#   "database" - the database only.
LAND_USE_SOURCE = "auto"
LAND_USE_SQL_SERVER = "sqlelam"
LAND_USE_SQL_DATABASE = "AccelaReporting"
LAND_USE_SQL_TIMEOUT = 120

# Based on the report's query from the Land Use Active Workflow Tasks .rdl
# (dataset ActiveTasks, 2026-11-25). It lives HERE, not read from the .rdl on
# the shared drive, so that nobody can change what every computer runs against
# the database by editing a file. Change it together with the report. The
# column aliases are what the dashboard reads (56-land-use.js). For strict
# readiness it also includes inactive unfinished children of an active LM
# Agency Verification parent; mirror that coverage when publishing SSRS.
LAND_USE_SQL = r"""
SELECT
    wf.RECORD_ID                        AS RecordId,
    wf.AGENCY_ID                        AS AgencyId,
    wf.T_ID1                            AS TID1,
    wf.T_ID2                            AS TID2,
    wf.T_ID3                            AS TID3,
    wf.T_ID4                            AS TID4,
    wf.T_ID5                            AS TID5,
    wf.RECORD_TYPE                      AS RecordType,
    bw.B1_WORK_DESC                     AS DetailedDescription,
    wf.RECORD_STATUS                    AS RecordStatus,
    wf.RECORD_OPEN_DATE                 AS RecordOpenDate,
    ad.SiteAddress                      AS SiteAddress,
    LTRIM(RTRIM(ISNULL(lu.CONTACT_RespParty_FirstName, '') + ' '
              + ISNULL(lu.CONTACT_RespParty_LastName,  ''))) AS RespPartyName,
    lu.CONTACT_RespParty_OrgName        AS RespPartyOrg,
    lu.CONTACT_RespParty_Email          AS RespPartyEmail,
    LTRIM(RTRIM(ISNULL(lu.CONTACT_Applicant_FirstName, '') + ' '
              + ISNULL(lu.CONTACT_Applicant_LastName,  ''))) AS ApplicantName,
    lu.CONTACT_Applicant_OrgName        AS ApplicantOrg,
    lu.CONTACT_Applicant_Email          AS ApplicantEmail,
    CASE
        WHEN wf.[PARENT_TASK#] = 'LM Agency Verification'
             THEN 'LM Agency Verification Subtask'
        ELSE 'Other Active Task'
    END                                 AS RowSource,
    wf.[PARENT_TASK#]                   AS ParentTask,
    wf.TASK                             AS Task,
    wf.STATUS                           AS TaskStatus,
    wf.TASK_IS_ACTIVE                   AS IsActive,
    wf.TASK_IS_COMPLETE                 AS IsComplete,
    wf.[ACTION_BY_NAME_FML#]            AS ActionBy,
    wf.ACTION_BY_DEPT                   AS ActionByDept,
    wf.[ASSIGNED_NAME_FML#]             AS AssignedTo,
    wf.ASSIGNED_DEPT                    AS AssignedDept,
    wf.DATE_ASSIGNED                    AS DateAssigned,
    wf.DATE_STATUS                      AS DateStatus,
    wf.COMMENTS                         AS Comments
FROM dbo.PL_LAND_WORKFLOW AS wf
LEFT JOIN dbo.PL_LNDUSE AS lu
       ON lu.RECORD_RecordID = wf.RECORD_ID
LEFT JOIN dbo.BWORKDES AS bw                       -- Detailed Description (B1_WORK_DESC)
       ON  bw.SERV_PROV_CODE = wf.AGENCY_ID
       AND bw.B1_PER_ID1     = wf.T_ID1
       AND bw.B1_PER_ID2     = wf.T_ID2
       AND bw.B1_PER_ID3     = wf.T_ID3
OUTER APPLY (
    -- Site address built from B3ADDRES, primary address first (one row per record)
    SELECT TOP 1 LTRIM(RTRIM(
        ISNULL(RTRIM(CAST(y.B1_HSE_NBR_START AS CHAR)), '') +
        (CASE WHEN ISNULL(y.B1_HSE_FRAC_NBR_START, '') <> '' THEN ' ' + y.B1_HSE_FRAC_NBR_START ELSE '' END) +
        (CASE WHEN ISNULL(y.B1_STR_DIR, '')            <> '' THEN ' ' + y.B1_STR_DIR            ELSE '' END) +
        (CASE WHEN ISNULL(y.B1_STR_NAME, '')           <> '' THEN ' ' + y.B1_STR_NAME           ELSE '' END) +
        (CASE WHEN ISNULL(y.B1_STR_SUFFIX, '')         <> '' THEN ' ' + y.B1_STR_SUFFIX         ELSE '' END) +
        (CASE WHEN ISNULL(y.B1_STR_SUFFIX_DIR, '')     <> '' THEN ' ' + y.B1_STR_SUFFIX_DIR     ELSE '' END) +
        (CASE WHEN ISNULL(y.B1_UNIT_TYPE, '') = '' AND ISNULL(y.B1_UNIT_START, '') <> ''
              THEN ', #' + y.B1_UNIT_START ELSE '' END) +
        (CASE WHEN ISNULL(y.B1_UNIT_TYPE, '') <> ''
              THEN ', ' + y.B1_UNIT_TYPE + ' ' + ISNULL(y.B1_UNIT_START, '') ELSE '' END) +
        (CASE WHEN ISNULL(y.B1_SITUS_CITY, '')  = '' THEN '' ELSE ', ' + y.B1_SITUS_CITY  END) +
        (CASE WHEN ISNULL(y.B1_SITUS_STATE, '') = '' THEN '' ELSE ', ' + y.B1_SITUS_STATE END) +
        ' ' + ISNULL(y.B1_SITUS_ZIP, '')
    )) AS SiteAddress
    FROM dbo.B3ADDRES AS y
    WHERE y.SERV_PROV_CODE = wf.AGENCY_ID
      AND y.B1_PER_ID1     = wf.T_ID1
      AND y.B1_PER_ID2     = wf.T_ID2
      AND y.B1_PER_ID3     = wf.T_ID3
      AND y.REC_STATUS     = 'A'
    ORDER BY ISNULL(NULLIF(y.B1_PRIMARY_ADDR_FLG, ''), 'N') DESC,
             y.B1_ADDRESS_NBR
) AS ad
WHERE (   wf.RECORD_ID LIKE 'LNDUSE%'
       OR wf.RECORD_ID LIKE 'LNDMAP%'
       OR wf.RECORD_ID LIKE 'LNDMAC%'
       OR wf.RECORD_ID LIKE 'LNDSPR%')
  AND ISNULL(wf.RECORD_STATUS, '') <> 'Closed'
  AND wf.RECORD_OPEN_DATE >= DATEADD(day, -30, CAST(GETDATE() AS date))
  AND (
        wf.TASK_IS_ACTIVE = 'Y'
        OR (
              wf.[PARENT_TASK#] = 'LM Agency Verification'
          -- Include every reported child, even inactive/unfinished ones:
          -- omitting them could incorrectly imply all agency work is complete.
          AND EXISTS (
                SELECT 1
                FROM dbo.PL_LAND_WORKFLOW AS p
                WHERE p.RECORD_ID      = wf.RECORD_ID
                  AND p.TASK           = 'LM Agency Verification'
                  AND p.TASK_IS_ACTIVE = 'Y'
              )
           )
      )
ORDER BY wf.RECORD_ID, TRY_CAST(wf.STEPORDER AS int), wf.[PARENT_TASK#], wf.TASK;
"""

# Hostnames this server will answer to (the Host header, port ignored).
# Binding to 127.0.0.1 keeps other computers out, but a web page the user is
# visiting could still point its own hostname at 127.0.0.1 ("DNS rebinding")
# and ask THIS server for /ssrs.xml as if it were that page's own site,
# reading the report with the user's credentials. Such a request carries the
# attacker's hostname in its Host header, so refusing every name other than
# this computer's own loopback names closes that route.
LOCAL_HOSTNAMES = frozenset(("localhost", "127.0.0.1", "::1"))

# The dashboard HTML that lives next to this script.
DASHBOARD_FILENAME = "Permit_Review_Dashboard.html"

# Seconds to wait for SSRS to respond. The report is large; be generous.
SSRS_TIMEOUT = 120
# The automatic Land Use source can spend one process budget on SSRS and
# another on SQL. Its client and single-flight wait must cover both stages.
LAND_USE_FETCH_BUDGET_SECONDS = SSRS_TIMEOUT + 30 + LAND_USE_SQL_TIMEOUT + 30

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
    return time.monotonic() - _last_ping


# ----------------------------------------------------------------------------
# Error type
# ----------------------------------------------------------------------------

class SSRSError(Exception):
    """An error fetching SSRS, carrying the HTTP status to return to the browser."""

    def __init__(self, http_code, message):
        super().__init__(message)
        self.http_code = http_code
        self.message = message


# ----------------------------------------------------------------------------
# SSRS fetch via PowerShell (handles NTLM/Kerberos transparently)
# ----------------------------------------------------------------------------

# PowerShell does the actual HTTP request. It authenticates as the account this
# process runs under, then writes either "OK:<base64-bytes>" or
# "ERR:<code>:<message>" to stdout. Base64 avoids binary-vs-text corruption.
# On an HTTP error it ALSO sends the error page the report server returned,
# after a line "BODY64:<base64>": SSRS puts the real reason there
# ("An error has occurred during report processing. (rsProcessingAborted)"),
# while the .NET message only says "(500) Internal Server Error". In November
# 2026 that difference cost a round of manual testing in a browser. Reading
# the page is wrapped in its own try, so a problem there can never hide the
# error itself; the success path is untouched.
_PS_FETCH_SCRIPT = r"""
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
# Windows PowerShell 5.1 still defaults to TLS 1.0/1.1, which modern
# HTTPS servers refuse. Force TLS 1.2 (and 1.3 where available) or the
# request fails with a vague "underlying connection was closed" error.
try {
    [Net.ServicePointManager]::SecurityProtocol =
        [Net.SecurityProtocolType]::Tls12 -bor [Net.ServicePointManager]::SecurityProtocol
} catch {}
try {
    $timeout = [int]$env:SSRS_TIMEOUT_SEC
    $resp = Invoke-WebRequest -Uri $env:SSRS_URL `
        -UseDefaultCredentials `
        -UseBasicParsing `
        -TimeoutSec $timeout `
        -ErrorAction Stop
    $bytes = $resp.Content
    if ($bytes -is [string]) {
        $bytes = [System.Text.Encoding]::UTF8.GetBytes($bytes)
    }
    [Console]::Out.Write("OK:")
    [Console]::Out.Write([Convert]::ToBase64String($bytes))
} catch [System.Net.WebException] {
    $code = 0
    $msg = $_.Exception.Message
    $errResp = $_.Exception.Response
    # Windows PowerShell 5.1 reads the error page itself before throwing: the
    # text is in the error record's ErrorDetails.Message and the response
    # stream is already at its end (found by the Windows CI test, which saw
    # an empty page). So take ErrorDetails first, and only then the stream,
    # rewound when it can be.
    $errText = $null
    try { if ($_.ErrorDetails -ne $null) { $errText = $_.ErrorDetails.Message } } catch {}
    $detail = ""
    if ($errResp -ne $null) {
        try { $code = [int]$errResp.StatusCode } catch {}
    }
    if ($errText) {
        try {
            if ($errText.Length -gt 65536) { $errText = $errText.Substring(0, 65536) }
            $detail = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($errText))
        } catch {}
    } elseif ($errResp -ne $null) {
        try {
            $stream = $errResp.GetResponseStream()
            if ($stream.CanSeek) { $stream.Position = 0 }
            $buf = New-Object byte[] 65536
            $total = 0
            while ($total -lt $buf.Length) {
                $n = $stream.Read($buf, $total, $buf.Length - $total)
                if ($n -le 0) { break }
                $total += $n
            }
            if ($total -gt 0) { $detail = [Convert]::ToBase64String($buf, 0, $total) }
        } catch {}
    }
    [Console]::Out.Write("ERR:" + $code + ":" + $msg)
    if ($detail) { [Console]::Out.Write("`nBODY64:" + $detail) }
} catch {
    [Console]::Out.Write("ERR:0:" + $_.Exception.Message)
}
"""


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
# Land Use straight from the database (see LAND_USE_SOURCE)
# ----------------------------------------------------------------------------

# Runs LAND_USE_SQL with the user's Windows sign-in through .NET's SqlClient,
# which every Windows PowerShell 5.1 has (nothing to install), and writes the
# rows as the report's own XML export would look - same namespace, same
# Det_<column> attribute names - so the page reads it exactly like the
# published report. Values go through XmlWriter (escaped); control
# characters XML cannot hold become spaces. ASCII only, PowerShell 5.1 syntax.
# LAND_USE_SQL_SELFTEST reads a small built-in table instead of the database,
# so the Windows CI runner can check the XML writing without a SQL Server.
_PS_SQL_SCRIPT = r"""
$ErrorActionPreference = "Stop"
$conn = $null
try {
    $sql = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($env:LAND_USE_SQL_B64))
    if ($env:LAND_USE_SQL_SELFTEST -eq "1") {
        $table = New-Object System.Data.DataTable
        [void]$table.Columns.Add("RecordId", [string])
        [void]$table.Columns.Add("RecordOpenDate", [datetime])
        [void]$table.Columns.Add("Comments", [string])
        [void]$table.Rows.Add("LNDUSE-2026-1", (Get-Date -Year 2026 -Month 11 -Day 2 -Hour 0 -Minute 0 -Second 0), ("A & B <c> " + [char]7 + "d"))
        [void]$table.Rows.Add("LNDUSE-2026-2", [System.DBNull]::Value, [System.DBNull]::Value)
        $reader = $table.CreateDataReader()
    } else {
        $conn = New-Object System.Data.SqlClient.SqlConnection $env:LAND_USE_SQL_CONNECTION
        $conn.Open()
        $cmd = $conn.CreateCommand()
        $cmd.CommandText = $sql
        $cmd.CommandTimeout = [int]$env:LAND_USE_SQL_TIMEOUT_SEC
        $reader = $cmd.ExecuteReader()
    }
    $ns = $env:LAND_USE_XML_NS
    $settings = New-Object System.Xml.XmlWriterSettings
    $settings.Encoding = New-Object System.Text.UTF8Encoding($false)
    $ms = New-Object System.IO.MemoryStream
    $w = [System.Xml.XmlWriter]::Create($ms, $settings)
    $w.WriteStartElement("Report", $ns)
    $w.WriteAttributeString("Name", $env:LAND_USE_REPORT_NAME)
    $w.WriteAttributeString("DashboardSource", "database")
    $w.WriteStartElement("TaskTablix", $ns)
    $w.WriteStartElement("Details_Collection", $ns)
    $bad = New-Object System.Text.RegularExpressions.Regex "[\x00-\x08\x0B\x0C\x0E-\x1F]"
    $inv = [System.Globalization.CultureInfo]::InvariantCulture
    while ($reader.Read()) {
        $w.WriteStartElement("Details", $ns)
        for ($i = 0; $i -lt $reader.FieldCount; $i++) {
            $v = ""
            if (-not $reader.IsDBNull($i)) {
                $o = $reader.GetValue($i)
                if ($o -is [datetime]) { $v = $o.ToString("yyyy-MM-ddTHH:mm:ss", $inv) }
                else { $v = $bad.Replace([System.Convert]::ToString($o, $inv), " ") }
            }
            $w.WriteAttributeString("Det_" + $reader.GetName($i), $v)
        }
        $w.WriteEndElement()
    }
    $reader.Close()
    $w.WriteEndElement()
    $w.WriteEndElement()
    $w.WriteEndElement()
    $w.Flush()
    [Console]::Out.Write("OK:" + [System.Convert]::ToBase64String($ms.ToArray()))
} catch {
    $e = $_.Exception
    while ($e -and -not ($e -is [System.Data.SqlClient.SqlException]) -and $e.InnerException) { $e = $e.InnerException }
    $code = 0
    if ($e -is [System.Data.SqlClient.SqlException]) {
        $n = $e.Number
        if ($n -eq 18456 -or $n -eq 18452 -or $n -eq 229 -or $n -eq 230 -or $n -eq 4060 -or $n -eq 916) { $code = 403 }
        elseif ($n -eq -2) { $code = 504 }
        elseif ($n -eq 53 -or $n -eq -1 -or $n -eq 2 -or $n -eq 10054 -or $n -eq 10060 -or $n -eq 10061 -or $n -eq 11001) { $code = 0 }
        else { $code = 500 }
    }
    $msg = ($e.Message -replace "[\r\n]+", " ")
    [Console]::Out.Write("ERR:" + $code + ":" + $msg)
} finally {
    if ($conn) { $conn.Close() }
}
"""


def _land_use_connection_string():
    return ("Data Source=%s;Initial Catalog=%s;Integrated Security=SSPI;"
            "Application Name=Permit Review Dashboard;Connect Timeout=15"
            % (LAND_USE_SQL_SERVER, LAND_USE_SQL_DATABASE))


def _run_powershell_sql(selftest=False):
    """Run LAND_USE_SQL with the user's Windows sign-in and return the rows as
    the Land Use report's XML (bytes), or raise SSRSError with what to do."""
    env = os.environ.copy()
    env["LAND_USE_SQL_B64"] = base64.b64encode(LAND_USE_SQL.encode("utf-8")).decode("ascii")
    env["LAND_USE_SQL_CONNECTION"] = _land_use_connection_string()
    env["LAND_USE_SQL_TIMEOUT_SEC"] = str(LAND_USE_SQL_TIMEOUT)
    env["LAND_USE_XML_NS"] = "Land_x0020_Use_x0020_Active_x0020_Workflow_x0020_Tasks"
    env["LAND_USE_REPORT_NAME"] = "Land Use Active Workflow Tasks"
    if selftest:
        env["LAND_USE_SQL_SELFTEST"] = "1"
    where = "the Land Use data in the %s database" % LAND_USE_SQL_DATABASE
    try:
        result = subprocess.run(
            ["powershell.exe", "-NoProfile", "-NonInteractive",
             "-ExecutionPolicy", "Bypass", "-Command", _PS_SQL_SCRIPT],
            capture_output=True,
            timeout=LAND_USE_SQL_TIMEOUT + 30,
            env=env,
            creationflags=_NO_WINDOW,
        )
    except FileNotFoundError:
        raise SSRSError(500, "powershell.exe was not found. This server requires PowerShell, "
                             "which ships with every supported version of Windows.")
    except subprocess.TimeoutExpired:
        raise SSRSError(504, "Database: the Land Use query did not finish within %d seconds. "
                             "Try Refresh data again later." % (LAND_USE_SQL_TIMEOUT + 30))
    stdout = result.stdout.decode("utf-8", errors="replace").strip()
    if stdout.startswith("OK:"):
        try:
            return base64.b64decode(stdout[3:])
        except Exception as exc:  # pylint: disable=broad-except
            raise SSRSError(500, "Could not decode the database response (%s)." % exc)
    if stdout.startswith("ERR:"):
        parts = stdout[4:].split(":", 1)
        try:
            code = int(parts[0])
        except (ValueError, IndexError):
            code = 0
        detail = parts[1] if len(parts) > 1 else "(no message)"
        if code == 403:
            raise SSRSError(403, "Database: your Windows account cannot read %s.\n\n"
                            "The Land Use report is not published on the report server yet, so the "
                            "dashboard reads the database directly, which needs your own read access. "
                            "Ask for read access to that database, or for the report to be published; "
                            "you can also load an exported XML file.\n\nDetail: %s" % (where, detail))
        if code == 504:
            raise SSRSError(504, "Database: the Land Use query timed out. Try Refresh data again "
                                 "later.\n\nDetail: %s" % detail)
        if code == 0:
            raise SSRSError(502, "Database: could not reach the database server for the Land Use "
                                 "data. Check the city network or VPN.\n\nDetail: %s" % detail)
        raise SSRSError(500, "Database: the Land Use query failed. The query in serve_dashboard.py "
                             "(LAND_USE_SQL) may no longer match the database.\n\nDetail: %s" % detail)
    stderr = result.stderr.decode("utf-8", errors="replace").strip()
    raise SSRSError(500, "Unexpected PowerShell output from the Land Use query.\n\n"
                         "stdout (first 400 chars):\n%s\n\nstderr:\n%s"
                    % (stdout[:400], stderr or "(empty)"))


def _report_not_published(exc):
    """Did the report server say the report does not exist (as opposed to
    failing to run it)? SSRS answers rsItemNotFound with HTTP 500 or 404."""
    return exc.http_code == 404 or "rsItemNotFound" in (exc.message or "")


def fetch_land_use_upstream():
    """The Land Use XML from the report, or - while it is not published - from
    the database (LAND_USE_SOURCE). Raise SSRSError on failure."""
    if LAND_USE_SOURCE == "database":
        return _run_powershell_sql()
    try:
        return _run_powershell_fetch(LAND_USE_URL)
    except SSRSError as exc:
        if LAND_USE_SOURCE == "report" or not _report_not_published(exc):
            raise
        log.info("Land Use report is not published; reading the database instead")
        return _run_powershell_sql()


# Report-server error pages: what to keep. SSRS lists the error and its causes
# as "<li>Text. (rsSomeCode)</li>" items, outermost first, with links ("Get
# Online Help") and boilerplate around them.
_REASON_MAX_CHARS = 400
_REASON_SKIP = re.compile(
    r"^(get online help|report server error|for more information about this error"
    r"|power bi report server|sql server reporting services|reporting services error"
    r"|home|back|close)\b", re.I)
# Page titles and footers. Windows PowerShell 5.1 hands the error page over
# with the tags removed and NO line breaks ("Report Server ErrorAn error has
# occurred ...", as the Windows CI test showed), gluing these onto the real
# sentences, so they are removed wherever they appear. None of them is ever
# part of an SSRS error sentence.
_REASON_BOILERPLATE = re.compile(
    r"report server error|power bi report server|sql server reporting services"
    r"|reporting services error", re.I)


def report_server_reason(body):
    """The report server's own explanation from an error page, as one line.

    Returns '' when the page has nothing recognisable. Takes the lines that
    carry an SSRS error code ("(rsProcessingAborted)"), innermost cause last,
    else the first meaningful line; strips markup and boilerplate; caps the
    length. Only error-page text is kept: an error page holds no report data.
    """
    if isinstance(body, bytes):
        text = None
        for enc in ("utf-8", "utf-16"):
            try:
                text = body.decode(enc)
                break
            except UnicodeDecodeError:
                continue
        if text is None:
            text = body.decode("latin-1")
    else:
        text = str(body)
    text = re.sub(r"(?is)<(script|style|head)\b.*?</\1>", " ", text)
    text = re.sub(r"(?i)<br\s*/?>|</?(li|ul|ol|p|div|h\d|tr|td|table|title)\b[^>]*>", "\n", text)
    text = re.sub(r"<[^>]+>", " ", text)
    text = (text.replace("&nbsp;", " ").replace("&amp;", "&").replace("&lt;", "<")
                .replace("&gt;", ">").replace("&quot;", '"').replace("&#39;", "'"))
    # Text that arrives already flattened (Windows PowerShell 5.1) has no
    # structure left, so cut it at what SSRS itself marks: the end of each
    # error, "(rsCode)", and its "Get Online Help" link. Leftover style rules
    # ("body{...}") go too.
    text = _REASON_BOILERPLATE.sub("\n", text)
    text = re.sub(r"[A-Za-z0-9_.#:,-]*\{[^{}]*\}", " ", text)
    text = re.sub(r"(?i)get online help", "\n", text)
    text = re.sub(r"(\(rs[A-Za-z]+\))", "\\1\n", text)
    lines = []
    for raw in text.splitlines():
        line = re.sub(r"\s+", " ", raw).strip(" \t-*\u2022")
        if len(line) < 3 or _REASON_SKIP.match(line) or line in lines:
            continue
        lines.append(line)
    coded = [l for l in lines if re.search(r"\(rs[A-Za-z]+\)", l)]
    picked = coded or lines[:1]
    reason = " ".join(picked)
    if len(reason) > _REASON_MAX_CHARS:
        reason = reason[:_REASON_MAX_CHARS - 3].rstrip() + "..."
    return reason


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

    def __init__(self, ttl, error_ttl, wait_timeout, url=None, fetcher=None):
        self.url = url              # None = the main report
        self.fetcher = fetcher      # name of a module function to call instead
        self.ttl = ttl
        self.error_ttl = error_ttl
        self.wait_timeout = wait_timeout
        self._lock = threading.Lock()
        self._fetch_lock = threading.Lock()
        self._data = None
        self._ts = 0.0
        self._error = None          # (http_code, message), not an exception
        self._error_ts = 0.0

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

            try:
                if self.fetcher:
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
                self._error = None
            return data, False                  # freshly fetched from SSRS
        finally:
            self._fetch_lock.release()


_cache = _SSRSCache(CACHE_TTL_SECONDS, ERROR_CACHE_TTL_SECONDS, PROXY_WAIT_SECONDS)
# The Historic report has its own cache, so one report's failure or slowness
# never holds the other back.
_historic_cache = _SSRSCache(CACHE_TTL_SECONDS, ERROR_CACHE_TTL_SECONDS,
                             PROXY_WAIT_SECONDS, url=HISTORIC_URL)
_land_use_cache = _SSRSCache(CACHE_TTL_SECONDS, ERROR_CACHE_TTL_SECONDS,
                             LAND_USE_FETCH_BUDGET_SECONDS + 5, url=LAND_USE_URL,
                             fetcher="fetch_land_use_upstream")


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
            self._serve_proxy(globals()[REPORT_ENDPOINTS[path]])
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

    def do_HEAD(self):
        # Monitoring tools often probe with HEAD; answer cheaply instead of 501.
        if not self._host_allowed():
            return
        path = self.path.split("?", 1)[0]
        if path in REPORT_ENDPOINTS or path in ("/", "", "/" + DASHBOARD_FILENAME,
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

    def _serve_proxy(self, fetch):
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
            log.exception("Unexpected error proxying SSRS")
            self._send_text(500, "Unexpected error proxying SSRS: %s" % exc)
            return
        self._send_bytes(200, "application/xml; charset=utf-8", body)

    # -- low-level response helpers -----------------------------------------

    def _send_bytes(self, code, content_type, body):
        try:
            self.send_response(code)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
            self.send_header("Pragma", "no-cache")
            self.end_headers()
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            # Browser closed the connection mid-response. Harmless.
            pass

    def _send_text(self, code, message):
        self._send_bytes(code, "text/plain; charset=utf-8", message.encode("utf-8"))

    # Route handler log lines through our rotating file logger.
    def log_message(self, fmt, *args):
        # The page pings every few seconds; that would drown the real entries.
        if args and isinstance(args[0], str) and len(args[0].split(" ")) > 1 and args[0].split(" ")[1].partition("?")[0] == "/ping":
            return
        log.info("%s - %s", self.address_string(), fmt % args)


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
    """The Land Use report (only the Land Use Review section depends on it),
    or the database while the report is not published (LAND_USE_SOURCE)."""
    return _diagnostic_report(fetch_land_use_upstream, _LAND_USE_REPORT_ROOTS,
                              "Land Use report")


def collect_diagnostics(skip_ssrs=False):
    """Build an allowlisted report without env, paths, bodies or raw errors.

    Runs before server logging/browser startup. Only loopback health/version
    and, on Windows, the configured SSRS fetch are probed. Nothing is uploaded
    or cached; upstream bytes are used in memory only.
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
               ("ssrs_land_use", _diagnostic_land_use, "The Land Use report was not checked, for the same reason."))
    for name, probe, skipped in reports:
        if skip_ssrs or not windows or not powershell:
            status, message = "skipped", skipped
        else:
            status, message = probe()
        checks.append({"check": name, "status": status, "message": message})
    statuses = {item["status"] for item in checks}
    result = "fail" if "fail" in statuses else "incomplete" if "skipped" in statuses else "pass"
    return {"schema_version": 1, "dashboard_version": VERSION,
            "python_version": "%d.%d.%d" % tuple(sys.version_info[:3]),
            "result": result, "checks": checks}


def run_diagnostics(skip_ssrs=False, output=None):
    report = collect_diagnostics(skip_ssrs=skip_ssrs)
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
                        help="Print privacy-safe Windows/local-server/SSRS diagnostics and exit. Authenticated checks may include sequential SSRS and Land Use SQL timeouts (up to %s seconds for Land Use)." % LAND_USE_FETCH_BUDGET_SECONDS)
    parser.add_argument("--skip-ssrs", action="store_true",
                        help="With --diagnose, skip the authenticated report check.")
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


def _print_banner():
    line = "=" * 62
    for text in (line, " Permit Review Dashboard   v%s" % VERSION, line, "",
                 "   Your dashboard:  %s" % _url_for("localhost"), "",
                 " A browser tab should open automatically.",
                 " If it doesn't, copy the address above into your browser.", "",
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
    if (args.skip_ssrs or args.diagnostics_output) and not args.diagnose:
        parser.error("--skip-ssrs and --diagnostics-output require --diagnose")
    if args.diagnose:
        if args.service or args.no_browser or args.print_port:
            parser.error("--diagnose cannot be combined with server-start or --print-port options")
        sys.exit(run_diagnostics(args.skip_ssrs, args.diagnostics_output))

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
    if not service_mode:
        _print_banner()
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
