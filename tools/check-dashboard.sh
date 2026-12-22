#!/usr/bin/env bash
# Permit Dashboard worker checks. Run at the repository root:
#   bash tools/check-dashboard.sh /path/to/scratch [issuance [accela ...]]
# No areas = run all. Set PYTHON to the project's Python 3.14+ interpreter.
# This reports local evidence only. Require GitHub checks on the final commit.
set -euo pipefail
if (( $# < 1 )) || [[ -z "$1" || "$1" == / ]]; then
    echo "Give a scratch directory, then optional browser areas." >&2
    exit 2
fi
[[ -f tools/browser_smoke.cjs && -d tests ]] || { echo "Run from the dashboard root." >&2; exit 2; }
mkdir -p -- "$1"
out=$(mktemp -d -- "$1/check.XXXXXXXX")
shift
exec > >(tee "$out/summary.log") 2>&1
echo "Evidence in $out"
py=${PYTHON:-python}
head=$(git rev-parse HEAD)
echo "HEAD $head"
git status --short
if [[ -n ${SMOKE_ONLY:-} ]]; then
    echo 'Clear SMOKE_ONLY before sign-off. A filtered run is for diagnosis only.'
    exit 2
fi
check() {
    local label=$1 rc
    shift
    echo "Running $label"
    if "$@" > "$out/$label.log" 2>&1; then
        echo "PASS $label"
    else
        rc=$?
        tail -n 25 "$out/$label.log" >&2
        echo "FAIL $label ($rc)" >&2
        exit "$rc"
    fi
}
require_match() {
    grep -E "$2" "$out/$1.log" || { echo "No execution evidence for $1"; exit 1; }
}
check interpreter "$py" -c 'import sys; sys.exit(0 if sys.version_info >= (3,14) else "Python 3.14+ required")'
# Decision replays can leave case filters in the worker's environment.
# Read the phase names from the register so new phases are covered too.
check scope "$py" -c 'import json, os, sys
with open("docs/DECISION_COVERAGE.json", encoding="utf-8") as f:
    phases = json.load(f)["phases"]
filters = [p["env"] + "_CASE" for p in phases if os.environ.get(p["env"] + "_CASE")]
if filters:
    sys.exit("Clear case filters before sign-off: " + ", ".join(filters))'
check build "$py" tools/build_dashboard.py --check
check syntax node tools/check_inline_js.js
check lint "$py" -m pyflakes ./*.py Permit_Dashboard.pyw tests tools
check manifest "$py" tools/source_manifest.py --check
check manual "$py" tools/build_manual.py --check
check sql "$py" tools/city_baseline.py
check whitespace git diff --check HEAD
check python "$py" -m unittest discover -s tests -v
require_match python '^Ran [1-9][0-9]* tests? '
require_match python '^OK'
check js node --test --test-reporter=tap
require_match js '^# pass [1-9][0-9]*'
require_match js '^# fail 0$'
check decisions "$py" tools/decision_replay.py --summary
if [[ -z ${PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH:-} && -x /opt/pw-browsers/chromium ]]; then
    export PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium
fi
if (( $# == 0 )); then
    echo "Full browser run"
    check browser node tools/browser_smoke.cjs
    require_match browser '^PASS '
else
    echo "Partial browser run: $*"
    for area in "$@"; do
        [[ "$area" =~ ^[a-z]+$ ]] || { echo "Invalid area"; exit 2; }
        check "browser-$area" node tools/browser_smoke.cjs "$area"
        require_match "browser-$area" '^PASS '
    done
fi
[[ $(git rev-parse HEAD) == "$head" ]] || { echo "HEAD moved. Retest."; exit 1; }
git status --short
echo "Requested local checks passed. Record any uncommitted changes and verify CI on the proposed commit."
