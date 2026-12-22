"""Roadmap Q6 (6.01): the development-only SQL foundation demo and its
test-only page profile never ship, and the demo page is the built page plus
the profile. The browser scenario in tools/browser_smoke.cjs drives it."""

import no_city; no_city.on()  # no test may reach a city server
import os
import sys
import unittest

ROOT = os.path.join(os.path.dirname(__file__), "..")
sys.path.insert(0, os.path.join(ROOT, "tools"))
import make_release  # noqa: E402
import sql_foundation_demo  # noqa: E402


class DemoTests(unittest.TestCase):
    def test_the_demo_page_is_the_built_page_plus_the_test_profile(self):
        with open(os.path.join(ROOT, "Permit_Review_Dashboard.html"), encoding="utf-8") as fh:
            built = fh.read()
        page = sql_foundation_demo.demo_page()
        self.assertIn("SCOPED_SOURCES.sqlsyn_events", page)
        self.assertTrue(page.rstrip().endswith(built[built.rindex("})();"):].rstrip()))
        for marker in ("SCOPED_SOURCES.sqlsyn", "SyntheticFoundation", "sqlsyn_issued.xml"):
            self.assertNotIn(marker, built)

    def test_nothing_test_only_is_shipped(self):
        shipped = set(make_release.VERSION_FILES) | set(getattr(make_release, "STAGING_FILES", ()))
        for name in shipped:
            for marker in ("sql_foundation", "synthetic_sql", "sql_discovery", "source_manifest"):
                self.assertNotIn(marker, name)


if __name__ == "__main__":
    unittest.main()
