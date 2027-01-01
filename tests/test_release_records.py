"""Guard the release references without inferring deployment from a build."""
import no_city; no_city.on()  # no test may reach a city server
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[1]


def read(name):
    return (ROOT / name).read_text(encoding="utf-8")


class ReleaseRecords(unittest.TestCase):
    def test_the_development_version_is_kept_in_one_place(self):
        version = re.search(r'^VERSION = "([^"]+)"', read("serve_dashboard.py"), re.M)[1]
        newest = re.search(r"^## (\d+\.\d+)\b", read("CHANGELOG.md"), re.M)[1]
        self.assertEqual(version, newest)
        # One document says which version is current; the others link to it (ARCH-01D).
        status = read("docs/swarm/BACKLOG.md").split("### Release status\n", 1)[1].split("\n### ", 1)[0]
        row = next(line for line in status.splitlines() if line.startswith("| Latest development version |"))
        self.assertRegex(row, r"\| %s[, ]" % re.escape(version), "the release status names another development version")
        for name in ("docs/ROADMAP.md", "docs/README.md", "README.md", "AGENTS.md", "docs/swarm/README.md", "docs/swarm/COORDINATOR.md"):
            self.assertNotRegex(read(name), r"(?i)(current|latest) (runtime|version|release)[^.\n]{0,12}7\.\d\d", name)

    def test_release_milestones_have_independent_history_evidence(self):
        # A newer commit may be under review while the previous release
        # remains the latest build or handoff. Those dates advance separately.
        status = read("docs/swarm/BACKLOG.md").split("### Release status\n", 1)[1].split("\n### ", 1)[0]
        history = read("docs/swarm/HISTORY.md")
        for label in ("Merged and built by CI", "Package handed to maintainer"):
            with self.subTest(label=label):
                row = next(line for line in status.splitlines() if line.startswith("| " + label + " |"))
                version = re.search(r"\[(\d+\.\d+)\]\(HISTORY.md#", row)[1]
                section = history.split("\n## " + version + " ", 1)[1].split("\n## ", 1)[0]
                if label.startswith("Merged"):
                    self.assertIn("/actions/runs/", section)
                else:
                    self.assertRegex(section, r"(?i)handed (?:over|to)|handoff")
        # Seven different facts; none follows from the one above it.
        for label in ("Latest development version", "Latest merged revision", "Staff package built", "Publishing confirmed", "Staff use confirmed"):
            self.assertIn("| " + label + " |", status)
        # Nobody else keeps a second table.
        for name in ("docs/ROADMAP.md", "docs/README.md", "docs/DEVELOPER_GUIDE.md"):
            self.assertIn("swarm/BACKLOG.md#release-status", read(name))
