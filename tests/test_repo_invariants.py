"""Cross-file invariants that are easy to break and hard to notice.

Each test here encodes a rule that used to live only in a code comment.
"""

import no_city; no_city.on()  # no test may reach a city server
import os
import re
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import serve_dashboard as sd  # noqa: E402

HTML_PATH = os.path.join(ROOT, "Permit_Review_Dashboard.html")


def _html():
    with open(HTML_PATH, encoding="utf-8") as fh:
        return fh.read()


class UrlSyncTests(unittest.TestCase):

    def test_report_url_matches_between_server_and_dashboard(self):
        # serve_dashboard.py: "It must stay in sync with REPORT_XML_URL in
        # Permit_Review_Dashboard.html". Now it's enforced.
        m = re.search(r'REPORT_XML_URL:\s*"([^"]+)"', _html())
        self.assertIsNotNone(m, "REPORT_XML_URL not found in the dashboard HTML")
        self.assertEqual(m.group(1), sd.SSRS_URL)

    def test_historic_report_url_matches_between_server_and_dashboard(self):
        # Rule 3 applies to the Historic report too: change both or neither.
        m = re.search(r'HISTORIC_XML_URL:\s*"([^"]+)"', _html())
        self.assertIsNotNone(m, "HISTORIC_XML_URL not found in the dashboard HTML")
        self.assertEqual(m.group(1), sd.HISTORIC_URL)
        self.assertNotEqual(sd.HISTORIC_URL, sd.SSRS_URL)

    def test_accela_host_matches_between_server_and_dashboard(self):
        # 6.35: the server opens only Accela record links on ACCELA_HOST, so
        # it must be the host the page builds its links with.
        m = re.search(r'ACCELA:\s*\{\s*HOST:\s*"([^"]+)"', _html())
        self.assertIsNotNone(m, "CONFIG.ACCELA.HOST not found in the dashboard HTML")
        self.assertEqual(m.group(1), "https://" + sd.ACCELA_HOST)

    def test_land_use_report_url_matches_between_server_and_dashboard(self):
        # Rule 3 for the third report: change both or neither.
        m = re.search(r'LAND_USE_XML_URL:\s*"([^"]+)"', _html())
        self.assertIsNotNone(m, "LAND_USE_XML_URL not found in the dashboard HTML")
        self.assertEqual(m.group(1), sd.LAND_USE_URL)
        self.assertNotIn(sd.LAND_USE_URL, (sd.SSRS_URL, sd.HISTORIC_URL))

    def test_land_use_proxy_path_matches(self):
        m = re.search(r'LAND_USE_PROXY_URL:\s*"([^"]+)"', _html())
        self.assertIsNotNone(m)
        self.assertEqual(m.group(1), sd.LAND_USE_PROXY_PATH)

    def test_historic_proxy_path_matches(self):
        m = re.search(r'HISTORIC_PROXY_URL:\s*"([^"]+)"', _html())
        self.assertIsNotNone(m)
        self.assertEqual(m.group(1), sd.HISTORIC_PROXY_PATH)

    def test_proxy_path_matches(self):
        m = re.search(r'PROXY_URL:\s*"([^"]+)"', _html())
        self.assertIsNotNone(m)
        self.assertEqual(m.group(1), sd.PROXY_PATH)


class OfflineTests(unittest.TestCase):

    def test_no_external_scripts_or_stylesheets(self):
        # The dashboard must work with no internet: everything is inline.
        html = _html()
        self.assertIsNone(re.search(r"<script[^>]+\bsrc\s*=", html, re.I))
        self.assertIsNone(re.search(r"<link[^>]+rel=[\"']?stylesheet", html, re.I))
        self.assertIsNone(re.search(r"@import\s+url\(\s*['\"]?https?:", html, re.I))

    def test_exactly_one_inline_script(self):
        # tests/js/harness.js relies on this.
        self.assertEqual(len(re.findall(r"<script>", _html())), 1)


class LineEndingTests(unittest.TestCase):
    """cmd.exe misparses LF-only batch files (labels, goto, multi-line ifs).

    .gitattributes forces CRLF on checkout; this catches a file committed
    or edited in a way that slipped past it.
    """

    def test_batch_and_powershell_files_are_crlf(self):
        for name in os.listdir(ROOT):
            if not name.lower().endswith((".bat", ".ps1")):
                continue
            with open(os.path.join(ROOT, name), "rb") as fh:
                data = fh.read()
            bare_lf = data.count(b"\n") - data.count(b"\r\n")
            self.assertEqual(bare_lf, 0, "%s has LF-only line endings" % name)


def strip_js_noncode(src):
    """Return JS source with comments, strings and regex literals blanked out.

    Just enough of a scanner to let a style check look at CODE only (so the
    words "let" and "const" inside an email template or comment don't count).
    Newlines are kept so line numbers still match. Regex-vs-division is the
    usual heuristic: a "/" starts a regex after an operator or opening
    bracket, and is division after a value.
    """
    out, i, n = [], 0, len(src)
    prev = ""                                   # last non-space code char
    while i < n:
        c = src[i]
        nxt = src[i + 1] if i + 1 < n else ""
        if c == "/" and nxt == "/":             # line comment
            while i < n and src[i] != "\n":
                i += 1
        elif c == "/" and nxt == "*":           # block comment
            end = src.find("*/", i + 2)
            end = n if end < 0 else end + 2
            out.append("\n" * src.count("\n", i, end))
            i = end
        elif c in "'\"":                        # string literal
            q, i = c, i + 1
            while i < n and src[i] != q:
                i += 2 if src[i] == "\\" else 1
            i += 1
            out.append('""')
            prev = '"'
        elif c == "/" and (prev == "" or prev in "(,=:[!&|?{};+-*%<>~^"):
            i += 1                              # regex literal
            in_class = False
            while i < n and (src[i] != "/" or in_class):
                if src[i] == "\\":
                    i += 1
                elif src[i] == "[":
                    in_class = True
                elif src[i] == "]":
                    in_class = False
                i += 1
            i += 1
            while i < n and src[i].isalpha():   # flags
                i += 1
            out.append("0")
            prev = "0"
        else:
            out.append(c)
            if not c.isspace():
                prev = c
            i += 1
    return "".join(out)


# AGENTS.md "Code style": the dashboard script uses var + function
# declarations only. (name, regex run against comment/string-free code)
JS_STYLE_RULES = [
    ("let",             r"(?<![\w$.])let\s+[\w$\[{]"),
    ("const",           r"(?<![\w$.])const\s+[\w$\[{]"),
    ("class",           r"(?<![\w$.])class\s+[\w$]"),
    ("arrow function",  r"=>"),
    ("template literal", r"`"),
    ("import/export",   r"(?m)^\s*(import|export)\s"),
]


class NoConsoleWindowTests(unittest.TestCase):
    """Hard rule 10: under pythonw every console program the app starts
    needs CREATE_NO_WINDOW, or Windows flashes a black window each time."""

    # The one start without it is the browser window itself (a GUI program).
    GUI_STARTS = {("launch_app.py", "Popen", ("close_fds",))}

    def test_every_child_program_is_started_without_a_window(self):
        import ast
        for name in ("serve_dashboard.py", "sql_workers.py", "report_cache.py", "arrival_calibration.py", "diagnostics.py", "source_fallback.py", "source_registry.py", "site_plan_approvals.py", "location_match.py", "email_drafts.py", "project_email_links.py", "launch_app.py", "source_requests.py",
                     "report_scripts.py", "report_powershell.py", "install_dashboard.py",
                     "arrival_engine.py", "arrival_model.py", "arrival_service.py", "arrival_actuals.py", "arrival_admin.py", "arrival_streets.py", "arrival_train.py", "arrival_street_model.py", "arrival_progress.py", "arrival_accuracy.py", "arrival_review.py",
                     "Permit_Dashboard.pyw"):
            with open(os.path.join(ROOT, name), encoding="utf-8") as f:
                tree = ast.parse(f.read())
            for node in ast.walk(tree):
                if (isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute)
                        and isinstance(node.func.value, ast.Name) and node.func.value.id == "subprocess"
                        and node.func.attr in ("run", "Popen", "call", "check_call", "check_output")):
                    keywords = tuple(k.arg for k in node.keywords)
                    if (name, node.func.attr, keywords) in self.GUI_STARTS:
                        continue
                    self.assertIn("creationflags", keywords, "%s line %d" % (name, node.lineno))


class JsStyleTests(unittest.TestCase):
    """Keep the ~3,300 lines of dashboard JS in one consistent style."""

    def test_scanner_understands_js_enough(self):
        code = strip_js_noncode(
            'var a = "let x = 1"; // const b = () => 2\n'
            'var re = /[`"]=>/g; /* class Foo */ var d = a / 2 / 3;\n'
            "var s = 'it\\'s const z';\n")
        for name, rule in JS_STYLE_RULES:
            self.assertIsNone(re.search(rule, code), name)

    def test_rules_catch_real_violations(self):
        for bad in ("let x = 1;", "const f = 2;", "class A {}",
                    "var g = (a) => a;", "var s = `t`;", "import x from 'y';"):
            code = strip_js_noncode(bad)
            self.assertTrue(
                any(re.search(rule, code) for _n, rule in JS_STYLE_RULES), bad)

    def test_dashboard_js_uses_var_and_function_only(self):
        js_dir = os.path.join(ROOT, "src", "js")
        problems = []
        for name in sorted(os.listdir(js_dir)):
            if not name.endswith(".js"):
                continue
            with open(os.path.join(js_dir, name), encoding="utf-8") as fh:
                code = strip_js_noncode(fh.read())
            for rule_name, rule in JS_STYLE_RULES:
                for m in re.finditer(rule, code):
                    line = code.count("\n", 0, m.start()) + 1
                    problems.append("src/js/%s:%d uses %s" % (name, line, rule_name))
        self.assertEqual(problems, [],
                         "AGENTS.md style: use var and function declarations "
                         "only (no let/const/class/arrow functions/template "
                         "literals/modules).")


class BuildTests(unittest.TestCase):
    """Permit_Review_Dashboard.html is BUILT from src/ and committed.

    Editing the built file by hand, or editing src/ without rebuilding,
    would silently ship the wrong thing. Fix with:
        python tools/build_dashboard.py
    """

    def test_built_dashboard_matches_src(self):
        sys.path.insert(0, os.path.join(ROOT, "tools"))
        try:
            import build_dashboard
        finally:
            sys.path.pop(0)
        with open(HTML_PATH, "rb") as fh:
            self.assertEqual(
                fh.read(), build_dashboard.build(),
                "Permit_Review_Dashboard.html is out of date with src/. "
                "Run: python tools/build_dashboard.py")

    def test_js_partials_form_one_iife(self):
        names = sorted(n for n in os.listdir(os.path.join(ROOT, "src", "js"))
                       if n.endswith(".js"))
        self.assertEqual(names[0], "00-prologue.js")
        self.assertEqual(names[-1], "ZZ-epilogue.js")
        with open(os.path.join(ROOT, "src", "js", names[-1]),
                  encoding="utf-8") as fh:
            self.assertEqual(fh.read().strip(), "})();")


class RuntimeFilesTests(unittest.TestCase):

    def test_every_shipped_module_is_linted_and_released(self):
        # CI left two shipped modules out of its lint line until December 2026.
        with open(os.path.join(ROOT, ".github", "workflows", "ci.yml"), encoding="utf-8") as fh:
            ci = fh.read()
        with open(os.path.join(ROOT, "AGENTS.md"), encoding="utf-8") as fh:
            agents = fh.read()
        with open(os.path.join(ROOT, "tools", "make_release.py"), encoding="utf-8") as fh:
            released = set(re.findall(r'^    "([^"]+)",', fh.read(), re.M))
        modules = {name for name in os.listdir(ROOT) if name.endswith((".py", ".pyw"))}
        self.assertIn("serve_dashboard.py", modules)
        self.assertEqual(modules - released, set(), "add to tools/make_release.py")
        commands = []
        for where, text in ((".github/workflows/ci.yml", ci), ("AGENTS.md", agents)):
            lines = re.findall(r"^[ \t]*(.*python -m pyflakes .+?)(?:\s+#.*)?$", text, re.M)
            self.assertEqual(len(lines), 1, where)
            self.assertEqual(modules - set(lines[0].split()), set(), "add to the pyflakes line in " + where)
            commands.append(lines[0])
        # The whole command: no "|| true", and tests and tools stay in it.
        self.assertEqual(commands[0], commands[1], "the CI lint command and the one in AGENTS.md differ")
        self.assertEqual(commands[0].split()[:3] + commands[0].split()[-2:], ["python", "-m", "pyflakes", "tests", "tools"])

    def test_runtime_files_present(self):
        for name in ("serve_dashboard.py", "report_scripts.py", "report_powershell.py", "source_requests.py", "sql_workers.py", "report_cache.py", "arrival_calibration.py", "diagnostics.py", "source_fallback.py", "source_registry.py", "site_plan_approvals.py", "location_match.py", "email_drafts.py", "project_email_links.py",
                     "arrival_engine.py", "arrival_model.py", "arrival_service.py", "arrival_actuals.py", "arrival_admin.py", "arrival_streets.py", "arrival_train.py", "arrival_street_model.py", "arrival_progress.py", "arrival_accuracy.py", "arrival_review.py", "Permit_Review_Dashboard.html",
                     "Start_Dashboard.bat", "Start_Dashboard.ps1",
                     "Run_Service.bat", "Run_Service.ps1", "launch_app.py",
                     "install_dashboard.py", "Install_Dashboard.bat", "Uninstall_Dashboard.bat",
                     "Check_Update_Folder.bat",
                     "Permit_Dashboard.pyw", "PermitDashboard.ico",
                     "launcher_settings.ini",
                     "INSTALL_SERVICE.md"):
            self.assertTrue(os.path.isfile(os.path.join(ROOT, name)), name)


if __name__ == "__main__":
    unittest.main()
