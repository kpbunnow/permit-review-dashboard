"""Every relative link in the repository's Markdown points at a file that
exists (December 11, 2026: the dated reviews moved to docs/reviews/ and the
finished plans to docs/archive/; this keeps a later move from silently
breaking the links that carry the project's evidence)."""

import no_city; no_city.on()  # no test may reach a city server
import os
import re
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP_DIRS = {".git", "node_modules", "dist", "__pycache__"}
LINK = re.compile(r"\]\(([^)\s]+)\)")


def markdown_files():
    for folder, dirs, files in os.walk(ROOT):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        for name in files:
            if name.endswith(".md"):
                yield os.path.join(folder, name)


def broken_links():
    bad = []
    main_prefix = "https://github.com/kpbunnow/permit-review-dashboard/blob/main/"
    for path in markdown_files():
        with open(path, encoding="utf-8") as handle:
            text = handle.read()
        here = os.path.dirname(path)
        for match in LINK.finditer(text):
            target = match.group(1)
            if target.startswith(main_prefix):
                target = target[len(main_prefix):]
                here = ROOT
            else:
                here = os.path.dirname(path)
            if re.match(r"^[a-z][a-z0-9+.-]*:", target) or target.startswith("#"):
                continue
            file_part = target.split("#", 1)[0]
            if file_part and not os.path.exists(os.path.normpath(os.path.join(here, file_part))):
                bad.append("%s -> %s" % (os.path.relpath(path, ROOT), target))
    return bad


def heading_anchor(text):
    """GitHub's anchor of a heading."""
    text = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", text).strip().lower()
    text = re.sub(r"[`*~]|(?<!\w)_|_(?!\w)", "", text)
    return re.sub(r"[^\w\- ]", "", text).replace(" ", "-")


def anchors(text):
    found, count, code = set(re.findall(r'<a (?:id|name)="([^"]+)"', text)), {}, False
    for line in text.splitlines():
        if line.lstrip().startswith("```"):
            code = not code
        heading = None if code else re.match(r"#{1,6} +(.*?)#* *$", line)
        if heading:
            name = heading_anchor(heading.group(1))
            seen = count.get(name, 0)
            count[name] = seen + 1
            found.add(name if not seen else "%s-%d" % (name, seen))
    return found


def broken_anchors():
    """Links to a section that is not there. The manual has its own anchors
    (tools/build_manual.py checks them)."""
    bad, main_prefix = [], "https://github.com/kpbunnow/permit-review-dashboard/blob/main/"
    for path in markdown_files():
        name = os.path.relpath(path, ROOT).replace(os.sep, "/")
        if name == "docs/manual/manual.md":
            continue
        with open(path, encoding="utf-8") as handle:
            text = handle.read()
        for target in LINK.findall(text):
            here = os.path.dirname(path)
            if target.startswith(main_prefix):
                target, here = target[len(main_prefix):], ROOT
            if re.match(r"^[a-z][a-z0-9+.-]*:", target) or "#" not in target:
                continue
            file_part, anchor = target.split("#", 1)
            other = os.path.normpath(os.path.join(here, file_part)) if file_part else path
            if other.endswith(".md") and os.path.isfile(other):
                with open(other, encoding="utf-8") as handle:
                    if anchor not in anchors(handle.read()):
                        bad.append("%s -> %s" % (name, target))
    return bad


class DocsLinkTests(unittest.TestCase):
    def test_links_to_a_section_find_it(self):
        self.assertEqual(broken_anchors(), [])
        self.assertEqual(anchors("# A `b` (c)\n## A b c\n```\n# no\n```\n"), {"a-b-c", "a-b-c-1"})

    def test_relative_markdown_links_resolve(self):
        self.assertEqual(broken_links(), [])

    def test_dated_reviews_live_in_docs_reviews(self):
        loose = [name for name in os.listdir(os.path.join(ROOT, "docs"))
                 if re.match(r"(CODE_REVIEW|RELIABILITY_REVIEW|INDEPENDENT_REVIEW).*\.md$", name)]
        self.assertEqual(loose, [], "put dated reviews in docs/reviews/")


if __name__ == "__main__":
    unittest.main()
