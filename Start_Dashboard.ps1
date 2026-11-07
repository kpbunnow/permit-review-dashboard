<#
.SYNOPSIS
  Permit Review Dashboard - start the local server.

.DESCRIPTION
  Normally started by double-clicking Start_Dashboard.bat, which runs this
  script. It checks that the dashboard files are present, finds a working
  Python, and runs serve_dashboard.py in this window. Leave the window open
  while you use the dashboard; closing it (or pressing Ctrl+C) shuts the
  dashboard down.

  No administrator rights are needed and nothing is installed.

  -SelfTest   Check the folder and Python, print the result, and exit
              WITHOUT starting the server. Used by the automated tests.

  Exit code: 0 = fine, anything else = something went wrong (the message
  above it says what to do). Start_Dashboard.bat keeps the window open on a
  non-zero code so the message can be read.

  Written for Windows PowerShell 5.1 (the version that ships with Windows);
  keep it ASCII-only and avoid newer syntax.
#>
[CmdletBinding()]
param(
  [switch]$SelfTest
)

function Write-Problem {
  param([string]$Title, [string[]]$Lines)
  $bar = "=" * 60
  Write-Host ""
  Write-Host (" " + $bar)
  Write-Host ("  " + $Title)
  Write-Host (" " + $bar)
  Write-Host ""
  foreach ($line in $Lines) { Write-Host ("  " + $line) }
  Write-Host ""
}

# Name of a Python that actually runs, or $null. Checking that it RUNS (not
# just that the name exists) matters: Windows ships a "python" shortcut that
# only opens the Microsoft Store when Python is not installed.
function Find-Python {
  foreach ($name in @("py", "python", "python3")) {
    if (-not (Get-Command $name -ErrorAction SilentlyContinue)) { continue }
    $out = ""
    try { $out = (& $name --version 2>&1 | Out-String) } catch { continue }
    if (($LASTEXITCODE -eq 0) -and ($out -match "Python 3")) { return $name }
  }
  return $null
}

try { $Host.UI.RawUI.WindowTitle = "Permit Review Dashboard - leave this window open" } catch { }
Set-Location -LiteralPath $PSScriptRoot

# ---- Check the dashboard files are present ---------------------------------
foreach ($needed in @("Permit_Review_Dashboard.html", "serve_dashboard.py")) {
  if (-not (Test-Path -LiteralPath $needed)) {
    Write-Problem ("Missing file: " + $needed) @(
      "This file must sit in the SAME folder as Start_Dashboard.bat.",
      "If you copied only some of the files, copy the whole folder again.",
      "",
      "This folder is:",
      $PSScriptRoot
    )
    exit 1
  }
}

# ---- Find Python ------------------------------------------------------------
$py = Find-Python
if (-not $py) {
  Write-Problem "Python was not found on this computer" @(
    "The dashboard needs Python to run. If you believe it is",
    "installed, it may not have been added to the system PATH",
    "during setup.",
    "",
    "Ask whoever set up the dashboard for help, or reinstall",
    'Python making sure "Add Python to PATH" is ticked on the',
    "first screen of the installer."
  )
  exit 1
}

if ($SelfTest) {
  $version = (& $py --version 2>&1 | Out-String).Trim()
  Write-Host ("SELFTEST OK python=" + $py + " (" + $version + ") folder=" + $PSScriptRoot)
  exit 0
}

# ---- Start the dashboard ----------------------------------------------------
Write-Host ""
Write-Host " Starting the Permit Review Dashboard..."
Write-Host ""
& $py serve_dashboard.py
exit $LASTEXITCODE
