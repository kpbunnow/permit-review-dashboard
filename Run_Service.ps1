<#
.SYNOPSIS
  Permit Review Dashboard - unattended runner (for Task Scheduler).

.DESCRIPTION
  Normally started through Run_Service.bat. It launches the server in
  --service mode: no browser pop-up, all output written to the rotating log
  under .\logs\. It is NOT meant to be double-clicked - use
  Start_Dashboard.bat for normal use and for testing.

  The server listens on 127.0.0.1 only, so this serves THIS computer; it
  does not publish the dashboard to anyone else. The report is fetched as
  whatever account the task runs under, so that account needs access to it.
  See INSTALL_SERVICE.md.

  Exit code is the server's exit code, so Task Scheduler can show failures.

  Written for Windows PowerShell 5.1; keep it ASCII-only.
#>
[CmdletBinding()]
param()

# Same check as Start_Dashboard.ps1: a Python that actually RUNS.
function Find-Python {
  foreach ($name in @("py", "python", "python3")) {
    if (-not (Get-Command $name -ErrorAction SilentlyContinue)) { continue }
    $out = ""
    try { $out = (& $name --version 2>&1 | Out-String) } catch { continue }
    if (($LASTEXITCODE -eq 0) -and ($out -match "Python 3")) { return $name }
  }
  return $null
}

Set-Location -LiteralPath $PSScriptRoot

$py = Find-Python
if (-not $py) {
  [Console]::Error.WriteLine("Permit Review Dashboard: Python was not found. Install Python and tick 'Add Python to PATH'.")
  exit 1
}

& $py serve_dashboard.py --service
exit $LASTEXITCODE
