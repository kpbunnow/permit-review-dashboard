"""Assemble Permit_Review_Dashboard.html from the files under src/.

    python tools/build_dashboard.py           # write the built file
    python tools/build_dashboard.py --check   # exit 1 if it is out of date

Staff still receive ONE self-contained HTML file; src/ exists so developers
can work on small files. The built file is committed on purpose: the server
serves it directly, and staff can deploy by copying that one file.

Layout:
    src/template.html    page shell; @@STYLES@@ and @@SCRIPT@@ lines are
                         replaced by the CSS and JS below
    src/styles.css       all CSS
    src/js/*.js          concatenated in filename order inside ONE IIFE.
                         00-prologue.js opens it, ZZ-epilogue.js closes it.
                         The files are text partials, not modules: they
                         share one scope, exactly as the single file did.
    src/email_templates.json   reviewed, optional choices for each queue.
    email_drafts.LINKS   embedded once at the @@MAIL_LINKS@@ marker.

Files are joined byte-for-byte (no newline added or stripped), so every
src file must end where the original text ended. Standard library only.
"""

import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "src")
OUTPUT = os.path.join(ROOT, "Permit_Review_Dashboard.html")

STYLES_MARKER = b"@@STYLES@@\n"
SCRIPT_MARKER = b"@@SCRIPT@@\n"


def _read(*parts):
    with open(os.path.join(SRC, *parts), "rb") as fh:
        return fh.read()


def js_files():
    """Source partial names, in build order (plain filename sort)."""
    return sorted(n for n in os.listdir(os.path.join(SRC, "js"))
                  if n.endswith(".js"))


def build():
    # One public link directory for the preview and the local MIME writer.
    sys.path.insert(0, ROOT)
    try:
        from email_drafts import LINKS
        from tools.email_templates import validate
    finally:
        sys.path.pop(0)
    template = _read("template.html")
    for marker in (STYLES_MARKER, SCRIPT_MARKER):
        if template.count(marker) != 1:
            sys.exit("src/template.html must contain exactly one %r line"
                     % marker.decode().strip())
    script = b"".join(_read("js", n) for n in js_files())
    if script.count(b"@@MAIL_LINKS@@") != 1:
        sys.exit("Expected one email link directory in the dashboard")
    links = json.dumps(LINKS, ensure_ascii=True).replace("<", r"\u003c")
    script = script.replace(b"@@MAIL_LINKS@@", links.encode("ascii"))
    if script.count(b"@@PROJECT_TEMPLATES@@") != 1:
        sys.exit("Expected one project email template directory")
    approved = validate(_read("email_templates.json"), LINKS)
    embedded = json.dumps(approved, ensure_ascii=True).replace("<", r"\u003c")
    script = script.replace(b"@@PROJECT_TEMPLATES@@", embedded.encode("ascii"))
    return (template.replace(STYLES_MARKER, _read("styles.css"))
                    .replace(SCRIPT_MARKER, script))


def main(argv):
    built = build()
    if "--check" in argv:
        try:
            with open(OUTPUT, "rb") as fh:
                current = fh.read()
        except OSError:
            current = None
        if current != built:
            print("Permit_Review_Dashboard.html is out of date with src/.\n"
                  "Run: python tools/build_dashboard.py   and commit the result.")
            return 1
        print("OK: Permit_Review_Dashboard.html matches src/.")
        return 0
    with open(OUTPUT, "wb") as fh:
        fh.write(built)
    print("Wrote %s (%d bytes) from %d JS files."
          % (os.path.basename(OUTPUT), len(built), len(js_files())))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
