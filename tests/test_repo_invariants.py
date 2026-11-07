"""Cross-file invariants that are easy to break and hard to notice.

Each test here encodes a rule that used to live only in a code comment.
"""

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

    def test_batch_files_are_crlf(self):
        for name in os.listdir(ROOT):
            if not name.lower().endswith(".bat"):
                continue
            with open(os.path.join(ROOT, name), "rb") as fh:
                data = fh.read()
            bare_lf = data.count(b"\n") - data.count(b"\r\n")
            self.assertEqual(bare_lf, 0, "%s has LF-only line endings" % name)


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

    def test_runtime_files_present(self):
        for name in ("serve_dashboard.py", "Permit_Review_Dashboard.html",
                     "Start_Dashboard.bat", "Run_Service.bat",
                     "INSTALL_SERVICE.md"):
            self.assertTrue(os.path.isfile(os.path.join(ROOT, name)), name)


if __name__ == "__main__":
    unittest.main()
