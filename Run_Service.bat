@echo off
REM ============================================================
REM  Permit Review Dashboard - unattended runner
REM
REM  This is the command Task Scheduler runs if you want the
REM  dashboard already running when you sit down, instead of
REM  double-clicking Start_Dashboard.bat each morning. It is NOT
REM  meant to be double-clicked - use Start_Dashboard.bat for
REM  normal use and for testing.
REM
REM  It launches the server in --service mode: no browser pop-up,
REM  all output written to the rotating log under .\logs\.
REM
REM  The server listens on 127.0.0.1 only, so this serves THIS
REM  computer - it does not publish the dashboard to anyone else.
REM  The report is fetched as whatever account the task runs
REM  under, so that account needs access to it. See INSTALL_SERVICE.md.
REM ============================================================

cd /d "%~dp0"

where py >nul 2>nul
if %errorlevel%==0 (
    py serve_dashboard.py --service
) else (
    python serve_dashboard.py --service
)
