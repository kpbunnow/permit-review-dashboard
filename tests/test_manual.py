"""The staff user manual (docs/manual/) builds, and its pictures are complete.

tools/build_manual.py turns docs/manual/manual.md and the screenshots in
docs/manual/images/ (taken from synthetic data by tools/manual/capture.cjs)
into one self-contained HTML file. These checks keep the source buildable:
every picture it names exists, every picture is used, every internal link
lands on a section.
"""

import no_city; no_city.on()  # no test may reach a city server
import os
import re
import sys
import tempfile
import unittest
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))

import build_manual  # noqa: E402


class ManualTests(unittest.TestCase):
    def setUp(self):
        with open(build_manual.SOURCE, encoding="utf-8") as fh:
            self.text = fh.read()

    def test_source_has_no_problems(self):
        title, _, chapters, problems, _ = build_manual.parse(self.text)
        self.assertEqual(problems, [])
        self.assertTrue(title)
        self.assertGreaterEqual(len(chapters), 10)

    def test_links_and_index(self):
        # Only "[text](#section)" and picture links are understood; anything
        # else would show as raw text. The Index lists every chapter, A to Z.
        for line in self.text.splitlines():
            if line.startswith("!["):
                self.assertRegex(line, build_manual.IMAGE_RE)   # a whole picture line
                continue
            for m in re.finditer(r"\]\(([^)]*)\)", line):
                self.assertRegex(m.group(1), r"^#[a-z0-9-]+$", line)
        _, _, chapters, _, _ = build_manual.parse(self.text)
        self.assertEqual(chapters[-1]["title"], "Index")
        index = self.text.split("## Index", 1)[1]
        names = re.findall(r"^- \[(.+?)\]\(#", index, re.M)
        self.assertEqual(names, sorted(names, key=str.lower))
        linked = set(re.findall(r"\]\(#([a-z0-9-]+)\)", index))
        for ch in chapters[:-1]:
            self.assertIn(ch["id"], linked, ch["title"])

    def test_pictures_are_png(self):
        for name in os.listdir(build_manual.IMAGES):
            with open(os.path.join(build_manual.IMAGES, name), "rb") as fh:
                self.assertEqual(fh.read(8), b"\x89PNG\r\n\x1a\n", name)

    def test_builds_one_self_contained_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = os.path.join(tmp, "manual.html")
            self.assertEqual(build_manual.main(["--out", out]), 0)
            with open(out, encoding="utf-8") as fh:
                page = fh.read()
        self.assertIn('id="q"', page)                 # the search box
        self.assertNotIn('src="images/', page)        # every picture embedded
        self.assertFalse(re.search(r'<(script|link)[^>]+(src|href)="https?:', page))  # works offline

    def test_sample_data_only(self):
        # Hard rule 7: the manual describes synthetic data; no real-looking
        # email domains or phone numbers in its text.
        for m in re.finditer(r"[\w.+-]+@([\w-]+\.)+\w+", self.text):
            self.assertTrue(m.group(0).endswith("example.com"), m.group(0))
        self.assertIsNone(re.search(r"\b\d{3}[-.]\d{3}[-.]\d{4}\b", self.text))

    def test_every_built_link_has_one_destination(self):
        class Links(HTMLParser):
            def __init__(self):
                super().__init__()
                self.ids, self.targets = [], []

            def handle_starttag(self, tag, attrs):
                attrs = dict(attrs)
                if "id" in attrs:
                    self.ids.append(attrs["id"])
                href = attrs.get("href", "")
                if href.startswith("#"):
                    self.targets.append(href[1:])

        title, intro, chapters, _, _ = build_manual.parse(self.text)
        links = Links()
        links.feed(build_manual.build(title, intro, chapters, "test"))
        self.assertEqual(len(links.ids), len(set(links.ids)), "duplicate HTML id")
        self.assertTrue(links.targets)
        self.assertEqual(set(links.targets) - set(links.ids), set())

    def test_unsupported_markdown_fails_instead_of_stalling(self):
        for line in ("#### Unsupported heading", "![Broken picture](images/broken.png"):
            with self.subTest(line=line):
                _, _, _, problems, _ = build_manual.parse("# Guide\n\n## Chapter\n\n" + line)
                self.assertTrue(any("unsupported Markdown" in p for p in problems))


if __name__ == "__main__":
    unittest.main()
