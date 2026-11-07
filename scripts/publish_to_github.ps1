<#
.SYNOPSIS
  First-time publish of this folder to a new PRIVATE GitHub repository.

.DESCRIPTION
  Run once, from the repo folder, in PowerShell:

      powershell -ExecutionPolicy Bypass -File scripts\publish_to_github.ps1

  Optional parameters:
      -RepoName  permit-review-dashboard   (default)
      -Owner     your-org                  (default: your personal account)
      -RemoteUrl https://github.com/org/repo.git   (skip gh, use an existing empty repo)

  Uses the GitHub CLI (gh) if installed and signed in; otherwise it prepares
  the local repository and tells you the two commands to finish by hand.

  Safe to re-run: it will not re-initialise an existing repository, and it
  refuses to continue if report data (XML/CSV) is about to be committed.
#>
param(
  [string]$RepoName = "permit-review-dashboard",
  [string]$Owner = "",
  [string]$RemoteUrl = ""
)

# "Continue", not "Stop": in Windows PowerShell 5.1, git and gh write normal
# progress to stderr, which "Stop" turns into a terminating error. Exit codes
# ($LASTEXITCODE) are checked explicitly instead.
$ErrorActionPreference = "Continue"
Set-Location (Split-Path -Parent $PSScriptRoot)

function Fail($msg) { Write-Host "`nERROR: $msg`n" -ForegroundColor Red; exit 1 }

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  Fail "git is not installed. Install Git for Windows from https://git-scm.com/download/win and re-run."
}

# --- Local repository ------------------------------------------------------
if (-not (Test-Path ".git")) {
  git init -b main | Out-Null
  Write-Host "Initialised a new git repository (branch: main)."
} else {
  Write-Host "Existing git repository found; leaving it as is."
}

# Guard: never publish real report data.
git add -A
$staged = git diff --cached --name-only
$data = $staged | Where-Object { $_ -match '\.(xml|csv)$' -and $_ -notmatch '^tests/fixtures/' }
if ($data) {
  git reset -q
  Fail ("These look like report exports and must not be committed:`n  " + ($data -join "`n  ") +
        "`nMove them out of the folder (or into tests/fixtures/ if they are synthetic) and re-run.")
}

$pending = git status --porcelain
if ($pending) {
  git -c user.useConfigOnly=true commit -q -m "Initial import: Permit Review Dashboard v5.2 with tests, CI and Codex instructions"
  if ($LASTEXITCODE -ne 0) {
    Fail ("git needs your name and email first:`n" +
          "  git config --global user.name  `"Your Name`"`n" +
          "  git config --global user.email `"you@cityofmadison.com`"`nThen re-run.")
  }
  Write-Host "Committed."
} else {
  Write-Host "Nothing new to commit."
}

# --- Remote ----------------------------------------------------------------
$hasOrigin = (git remote) -contains "origin"

if (-not $hasOrigin -and $RemoteUrl) {
  git remote add origin $RemoteUrl
  $hasOrigin = $true
}

if (-not $hasOrigin) {
  $gh = Get-Command gh -ErrorAction SilentlyContinue
  if ($gh) {
    gh auth status *> $null
    if ($LASTEXITCODE -ne 0) { Fail "GitHub CLI is installed but not signed in. Run: gh auth login" }
    $full = if ($Owner) { "$Owner/$RepoName" } else { $RepoName }
    Write-Host "Creating PRIVATE repository $full ..."
    gh repo create $full --private --source . --remote origin --push
    if ($LASTEXITCODE -ne 0) { Fail "gh repo create failed (see message above)." }
    Write-Host "`nDone. Pushed to GitHub." -ForegroundColor Green
    gh repo view --web *> $null
    exit 0
  }
  Write-Host ""
  Write-Host "Local repository is ready. To publish:" -ForegroundColor Yellow
  Write-Host "  1. On github.com create a new PRIVATE repository named '$RepoName'"
  Write-Host "     (do NOT add a README, .gitignore or license - this folder has them)."
  Write-Host "  2. Then run:"
  Write-Host "       git remote add origin https://github.com/<owner>/$RepoName.git"
  Write-Host "       git push -u origin main"
  exit 0
}

git push -u origin main
if ($LASTEXITCODE -ne 0) { Fail "git push failed (see message above)." }
Write-Host "`nDone. Pushed to GitHub." -ForegroundColor Green
