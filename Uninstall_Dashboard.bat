@echo off
REM ============================================================
REM  Permit Review Dashboard - remove it from this computer
REM
REM  Double-click to remove the desktop and Start menu shortcuts
REM  and the program files (in %LOCALAPPDATA%\PermitDashboard).
REM  Nothing else on the computer is touched.
REM ============================================================

title Remove Permit Review Dashboard
pushd "%~dp0"
set "PY="
where py >nul 2>nul && set "PY=py"
if not defined PY (
    where python >nul 2>nul && set "PY=python"
)
if not defined PY (
    echo Python was not found, so the dashboard cannot be removed from here.
    echo Delete the "Permit Review Dashboard" shortcuts and the folder
    echo %%LOCALAPPDATA%%\PermitDashboard by hand instead.
    pause
    popd
    exit /b 1
)
%PY% "%~dp0install_dashboard.py" --uninstall
set "EXITCODE=%errorlevel%"
if not "%EXITCODE%"=="0" pause
popd
exit /b %EXITCODE%
