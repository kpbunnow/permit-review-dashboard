"""Is this copy of the project ready to work in? (FND-05; development only)

    python tools/doctor.py           quick: about ten seconds
    python tools/doctor.py --full    also the complete Python and JS tests
    python tools/doctor.py --json    the same, for a program to read

Each line says PASS, WARNING (something optional is missing) or FAIL, and a
FAIL says which command to run. It asks the project's own tools and tests and
decides nothing itself. It changes no file, needs no city network and never
runs the browser tests, a release or a live query. It does not replace GitHub's
checks on the final commit.

Exit code: 0 nothing failed, 1 something failed, 2 wrong use.
"""
import argparse
import concurrent.futures
import json
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PASS, WARNING, FAIL = "PASS", "WARNING", "FAIL"
VIEWS = ("const {load}=require('./tests/js/harness'),D=load(),p=D.REVIEW_TYPES.flatMap(v=>Array.from(D.viewDeclarationProblems(v),x=>v.id+': '+x));"
         "console.log(p.length?p.join('\\n'):D.REVIEW_TYPES.length+' views');process.exitCode=p.length?1:0")
MUTANTS = ("const m=require('./tools/mutation_check.cjs'),p=m.problems(m.MUTANTS);"
           "console.log(p.length?p.join('\\n'):m.MUTANTS.length+' mistakes');process.exitCode=p.length?1:0")
SOURCES = ("import sys; sys.path[:0]=['tools']; import sql_dev, serve_dashboard as sd; r=sql_dev.audit(sd);"
           "p=[e['report']+': '+x for e in r['queries'] for x in e['problems']]+[v+': '+x for v in sorted(sd.DATABASE_VIEWS) for x in sd.source_definition_problems(v)];"
           "print('\\n'.join(p) or '%d queries, offline; a live check needs a city workstation' % len(r['queries'])); sys.exit(bool(p))")


def run(command, root=ROOT):
    """(worked, its last line or what failed). Never raises."""
    try:
        done = subprocess.run(command, cwd=root, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=900, check=False)
    except (OSError, subprocess.TimeoutExpired) as exc:
        return False, type(exc).__name__
    lines = [line.strip() for line in (done.stdout + "\n" + done.stderr).splitlines() if line.strip()]
    if done.returncode == 0:
        return True, lines[-1] if lines else "ok"
    told = [line for line in lines if re.match(r"(FAIL|ERROR|AssertionError|not ok)\b", line)] or lines
    return False, " | ".join(told[:3]) or "ended with %d" % done.returncode


def python_version(root=ROOT, version=sys.version_info):
    wanted = re.search(r"^MIN_PYTHON = \((\d+), (\d+)\)", (root / "serve_dashboard.py").read_text(encoding="utf-8"), re.M)
    need = (int(wanted[1]), int(wanted[2]))
    return (PASS if tuple(version[:2]) >= need else FAIL), "%d.%d, needs %d.%d" % (*version[:2], *need)


def node_version(root=ROOT, said=None):
    want = re.search(r'node-version: "(\d+)"', (root / ".github/workflows/ci.yml").read_text(encoding="utf-8"))[1]
    have = said if said is not None else (run(["node", "--version"])[1] if shutil.which("node") else "")
    number = re.match(r"v(\d+)\.", have)
    if not number:
        return FAIL, "Node.js was not found; needs %s" % want
    return (PASS if int(number[1]) >= int(want) else FAIL), "%s, GitHub uses %s" % (have, want)


def lint_tool(root=ROOT):
    want = re.search(r"^pyflakes==([\d.]+)", (root / "tools/requirements-dev.txt").read_text(encoding="utf-8"), re.M)[1]
    ok, said = run([sys.executable, "-m", "pyflakes", "--version"])
    if not ok:
        return FAIL, "pyflakes is not installed"
    have = said.split()[0]
    return (PASS, have) if have == want else (WARNING, "%s, the project uses %s" % (have, want))


def browser_tool(root=ROOT):
    want = json.loads((root / "tools/browser/package.json").read_text(encoding="utf-8"))["devDependencies"]["playwright"]
    ok, said = run(["node", "-p", "try{require('./tools/browser/node_modules/playwright/package.json').version}catch(e){require('playwright/package.json').version}"])
    if not ok:
        return WARNING, "Playwright is not installed; only the browser tests need it"
    return (PASS, said) if said == want else (WARNING, "%s, the project uses %s" % (said, want))


def versions(root=ROOT):
    runtime = re.search(r'^VERSION = "([^"]+)"', (root / "serve_dashboard.py").read_text(encoding="utf-8"), re.M)[1]
    newest = re.search(r"^## (\d+\.\d+)\b", (root / "CHANGELOG.md").read_text(encoding="utf-8"), re.M)[1]
    told = re.search(r"^\| Latest development version \| (\d+\.\d+)\b", (root / "docs/swarm/BACKLOG.md").read_text(encoding="utf-8"), re.M)
    said = "program %s, changelog %s, release status %s" % (runtime, newest, told[1] if told else "none")
    return (PASS if runtime == newest == (told and told[1]) else FAIL), said


def packaging(root=ROOT):
    sys.path.insert(0, str(root / "tools"))
    import make_release  # pylint: disable=import-outside-toplevel
    files = make_release.VERSION_FILES + make_release.STAGING_FILES
    gone = [name for name in files if not (root / name).is_file()]
    return (FAIL, "missing: " + ", ".join(gone)) if gone else (PASS, "%d files" % len(files))


def tool(*command):
    def check():
        ok, said = run(list(command))
        return (PASS if ok else FAIL), said
    return check


# The complete suites ask these again, so --full leaves them to the suites.
REPEATED = ("Built dashboard", "Source manifest", "View coverage", "Documents", "Drift")
# What the documents say today. The tests of these checks themselves belong to the suite.
DOCUMENTS = ("tests.test_docs_links", "tests.test_docs_names.DocsNamesTests.test_every_name_in_the_documents_is_in_the_code",
             "tests.test_release_records")


def checks(full=False):
    """[(name, the check, what to run when it fails)]"""
    py = sys.executable
    out = [
        ("Python", python_version, "install Python 3.14 or newer"),
        ("Node.js", node_version, "install Node.js 22 or newer"),
        ("Lint tool", lint_tool, "python -m pip install --require-hashes -r tools/requirements-dev.txt"),
        ("Browser tool", browser_tool, "npm ci --prefix tools/browser --ignore-scripts"),
        ("Built dashboard", tool(py, "tools/build_dashboard.py", "--check"), "python tools/build_dashboard.py"),
        ("Inline script", tool("node", "tools/check_inline_js.js"), "node tools/check_inline_js.js"),
        ("Source manifest", tool(py, "tools/source_manifest.py", "--check"), "python tools/source_manifest.py"),
        ("Queries and data contracts", tool(py, "-c", SOURCES), "python tools/sql_dev.py audit"),
        ("View declarations", tool("node", "-e", VIEWS), "node --test tests/js/review-types.test.js"),
        ("View coverage", tool("node", "tools/view_coverage.cjs", "--check"), "node tools/view_coverage.cjs --write"),
        ("Email places", tool("node", "tools/make_email_places.cjs", "--check"), "node tools/make_email_places.cjs"),
        ("Mutation references", tool("node", "-e", MUTANTS), "node tools/mutation_check.cjs"),
        ("Documents", tool(py, "-m", "unittest", *DOCUMENTS), "python -m unittest " + " ".join(DOCUMENTS)),
        ("User manual", tool(py, "tools/build_manual.py", "--check"), "python tools/build_manual.py --check"),
        ("Version", versions, "make VERSION, CHANGELOG.md and the release status of docs/swarm/BACKLOG.md name the same version"),
        ("Release files", packaging, "correct VERSION_FILES in tools/make_release.py"),
        ("Drift", tool(py, "tools/safeguards.py"), "python tools/safeguards.py"),
    ]
    if full:
        out = [check for check in out if check[0] not in REPEATED]
        files = sorted(p.name for p in ROOT.glob("*.py")) + ["Permit_Dashboard.pyw", "tests", "tools"]
        out += [("Lint", tool(py, "-m", "pyflakes", *files), "python -m pyflakes <the file named>"),
                ("Python tests", tool(py, "-m", "unittest", "discover", "-s", "tests"), "python -m unittest discover -s tests"),
                ("JavaScript tests", tool("node", "--test", "--test-reporter=tap"), "node --test")]
    return out


def examine(listed, slow=("Python tests", "JavaScript tests")):
    """[{name, status, detail, seconds, fix?}] in the order listed; the long
    suites run one after the other, last."""
    def one(item):
        name, check, fix = item
        started = time.monotonic()
        try:
            status, detail = check()
        except Exception as exc:  # pylint: disable=broad-except
            status, detail = FAIL, "could not check: %s: %s" % (type(exc).__name__, exc)
        entry = {"name": name, "status": status, "detail": detail, "seconds": round(time.monotonic() - started, 1)}
        return entry if status == PASS else dict(entry, fix=fix)
    with concurrent.futures.ThreadPoolExecutor(3) as pool:
        quick = list(pool.map(one, [i for i in listed if i[0] not in slow]))
    return quick + [one(i) for i in listed if i[0] in slow]


def main(argv=None):
    parser = argparse.ArgumentParser(description="Check that this copy of the project is ready to work in.")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--quick", action="store_true", help="the default")
    mode.add_argument("--full", action="store_true", help="also the complete Python and JavaScript tests")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)
    results = examine(checks(args.full))
    failed = sum(r["status"] == FAIL for r in results)
    if args.json:
        print(json.dumps({"ok": not failed, "mode": "full" if args.full else "quick", "checks": results}, indent=1))
        return 1 if failed else 0
    for r in results:
        print("%-8s%-27s %s" % (r["status"], r["name"], r["detail"][:200]))
        if "fix" in r:
            print("%-8s%-27s run: %s" % ("", "", r["fix"]) if r["status"] == FAIL else "%-8s%-27s if needed: %s" % ("", "", r["fix"]))
    print("%d passed, %d warnings, %d failed" % (sum(r["status"] == PASS for r in results), sum(r["status"] == WARNING for r in results), failed))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
