@echo off
REM ============================================================
REM  Permit Review Dashboard - start here
REM
REM  Double-click this file to open the dashboard.
REM
REM  A black window appears and stays open - that's normal, it
REM  IS the dashboard. Leave it open while you're working.
REM  Closing it shuts the dashboard down.
REM
REM  No administrator rights needed. Nothing is installed.
REM  Nobody else can connect to your computer - the dashboard
REM  listens only to this machine.
REM
REM  This file only starts Start_Dashboard.ps1 (the real launcher)
REM  for this one run, so double-clicking works even though
REM  Windows normally won't run .ps1 files by double-click.
REM ============================================================

title Permit Review Dashboard - leave this window open
cd /d "%~dp0"

if not exist "Start_Dashboard.ps1" (
    echo.
    echo  ============================================================
    echo   Missing file: Start_Dashboard.ps1
    echo  ============================================================
    echo.
    echo   This file must sit in the SAME folder as
    echo   Start_Dashboard.bat. If you copied only some of the
    echo   files, copy the whole folder again.
    echo.
    echo   This folder is:
    echo   %~dp0
    echo.
    pause
    exit /b 1
)

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Start_Dashboard.ps1" %*
set "EXITCODE=%errorlevel%"

REM ---- Pause only if something went wrong --------------------
if not "%EXITCODE%"=="0" (
    echo.
    echo  ------------------------------------------------------------
    echo   The dashboard stopped unexpectedly ^(code %EXITCODE%^).
    echo   Read the message above - it usually says exactly what
    echo   to do. Press any key to close this window.
    echo  ------------------------------------------------------------
    pause >nul
)
exit /b %EXITCODE%
