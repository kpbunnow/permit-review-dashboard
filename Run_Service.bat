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
REM  It runs Run_Service.ps1, which launches the server in
REM  --service mode: no browser pop-up, all output written to the
REM  rotating log under .\logs\.
REM
REM  The server listens on 127.0.0.1 only, so this serves THIS
REM  computer - it does not publish the dashboard to anyone else.
REM  The report is fetched as whatever account the task runs
REM  under, so that account needs access to it. See INSTALL_SERVICE.md.
REM ============================================================

cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Run_Service.ps1" %*
exit /b %errorlevel%
