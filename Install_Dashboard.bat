@echo off
REM ============================================================
REM  Permit Review Dashboard - install it on this computer
REM
REM  Double-click this file ONCE. It adds a "Permit Review
REM  Dashboard" shortcut to your desktop (and Start menu); use that
REM  shortcut from then on. The dashboard opens in its own window
REM  with no black command window, and it keeps itself up to date.
REM
REM  No administrator rights needed. Only your own folders are
REM  touched. Run it again any time to repair the installation.
REM ============================================================

title Install Permit Review Dashboard
REM pushd (unlike cd) also works when this folder is a \\server\share path.
pushd "%~dp0"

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
    echo   The dashboard needs Python 3.14 or newer. Ask whoever set
    echo   up the dashboard for help, or install Python making sure
    echo   "Add Python to PATH" is ticked on the first screen.
    echo.
    pause
    exit /b 1
)

%PY% "%~dp0install_dashboard.py" %*
set "EXITCODE=%errorlevel%"

if not "%EXITCODE%"=="0" (
    echo.
    echo  ------------------------------------------------------------
    echo   The installer reported a problem ^(code %EXITCODE%^).
    echo   Read the message above, then press any key to close.
    echo  ------------------------------------------------------------
    pause >nul
)
popd
exit /b %EXITCODE%
