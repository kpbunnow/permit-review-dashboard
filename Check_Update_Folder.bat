@echo off
REM ============================================================
REM  Permit Review Dashboard - check the update folder
REM
REM  For whoever publishes releases. Double-click after copying a
REM  release into the update folder, and again after changing
REM  latest.txt. It checks the folder the way staff computers will
REM  use it and says plainly what (if anything) is wrong. It only
REM  reads; it changes nothing.
REM ============================================================

title Check the Permit Review Dashboard update folder
pushd "%~dp0"
set "PY="
where py >nul 2>nul && set "PY=py"
if not defined PY (
    where python >nul 2>nul && set "PY=python"
)
if not defined PY (
    echo Python was not found, so the folder cannot be checked from here.
    pause
    popd
    exit /b 1
)
%PY% "%~dp0install_dashboard.py" --check-folder %*
set "EXITCODE=%errorlevel%"
popd
exit /b %EXITCODE%
