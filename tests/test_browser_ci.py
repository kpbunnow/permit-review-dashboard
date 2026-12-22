"""CI runs every browser scenario area (6.55): the areas in
tools/browser_smoke.cjs, the files in tools/smoke/ and the CI groups agree."""
import no_city; no_city.on()  # no test may reach a city server
import os
import re
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _read(*parts):
    with open(os.path.join(ROOT, *parts), encoding="utf-8") as fh:
        return fh.read()


class BrowserAreaTests(unittest.TestCase):

    def areas(self):
        found = re.search(r"const AREAS = \[([^\]]*)\];", _read("tools", "browser_smoke.cjs"))
        self.assertTrue(found)
        return re.findall(r'"([a-z]+)"', found.group(1))

    def test_every_area_file_is_listed(self):
        files = sorted(f[:-4] for f in os.listdir(os.path.join(ROOT, "tools", "smoke"))
                       if f.endswith(".cjs") and f != "common.cjs")
        self.assertEqual(sorted(self.areas()), files)

    def test_ci_runs_each_area_exactly_once(self):
        groups = re.findall(r"^\s+- areas: ([a-z ]+)$", _read(".github", "workflows", "ci.yml"), re.M)
        self.assertGreater(len(groups), 1)
        listed = [a for g in groups for a in g.split()]
        self.assertEqual(sorted(listed), sorted(self.areas()))

    def test_the_combined_result_keeps_its_name(self):
        ci = _read(".github", "workflows", "ci.yml")
        self.assertIn("    name: Browser regressions\n    if: always()\n    needs: [browser, browser-edge]", ci)
        self.assertIn('test "${{ needs.browser.result }}" = "success" && '
                      'test "${{ needs.browser-edge.result }}" = "success"', ci)

    def test_edge_on_windows_runs_every_area(self):
        # 6.57: staff use Edge on Windows; every scenario runs there too.
        ci = _read(".github", "workflows", "ci.yml")
        job = ci[ci.index("  browser-edge:"):ci.index("  browser-all:")]
        self.assertIn("runs-on: windows-latest", job)
        self.assertIn("SMOKE_CHANNEL: msedge", job)
        self.assertIn("run: node tools/browser_smoke.cjs\n", job)    # no areas named: all of them

    def test_staff_artifact_waits_for_windows_edge_and_the_browser_aggregate(self):
        ci = _read(".github", "workflows", "ci.yml")
        job = ci[ci.index("  release-zip:"):]
        self.assertIn("needs: [test, browser-all]", job)


if __name__ == "__main__":
    unittest.main()
