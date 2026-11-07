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
REM ============================================================

title Permit Review Dashboard - leave this window open
cd /d "%~dp0"

REM ---- Check the dashboard file is present -------------------
if not exist "Permit_Review_Dashboard.html" (
    echo.
    echo  ============================================================
    echo   Missing file: Permit_Review_Dashboard.html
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

REM ---- Find Python -------------------------------------------
set "PY="
where py >nul 2>nul && set "PY=py"
if not defined PY (
    where python >nul 2>nul && set "PY=python"
)
if not defined PY (
    echo.
    echo  ============================================================
    echo   Python was not found on this computer
    echo  ============================================================
    echo.
    echo   The dashboard needs Python to run. If you believe it is
    echo   installed, it may not have been added to the system PATH
    echo   during setup.
    echo.
    echo   Ask whoever set up the dashboard for help, or reinstall
    echo   Python making sure "Add Python to PATH" is ticked on the
    echo   first screen of the installer.
    echo.
    pause
    exit /b 1
)

REM ---- Start the dashboard -----------------------------------
echo.
echo  Starting the Permit Review Dashboard...
echo.
%PY% serve_dashboard.py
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
