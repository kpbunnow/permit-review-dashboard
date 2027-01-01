"""Small, exact checks that keep the program from drifting (FND-07).
Development only, no packages, about two seconds; changes nothing.

    python tools/safeguards.py           what is new since the baseline
    python tools/safeguards.py --list    everything found, with the accepted

Each check names one kind of drift. What is there today and accepted is in
docs/SAFEGUARDS.json with a reason; anything new fails, and an accepted entry
that is gone fails too, so the list only holds what is true. Nothing here
counts lines or limits a file's size. Checks that other tests already make are
named in that file under "elsewhere" and not repeated.
"""
import ast
import collections
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT), str(ROOT / "tools"), str(ROOT / "tests")]
BASELINE = ROOT / "docs" / "SAFEGUARDS.json"
SAME_BODY = 20          # a shorter function is too small to be worth sharing
SAME_BLOCK = 60         # tokens in a row that two functions share
COLOUR = re.compile(r"#[0-9a-fA-F]{3,8}\b|\brgba?\(")


def read(root, name):
    return (root / name).read_text(encoding="utf-8")


class Page:
    """The page's scripts as tokens: each function's body, and every name used."""
    def __init__(self, root):
        from test_docs_names import js_literal, js_tokens  # pylint: disable=import-outside-toplevel
        self.functions, self.used = {}, collections.Counter()
        scripts = {p.name: js_tokens(p.read_text(encoding="utf-8")) for p in sorted((root / "src/js").glob("*.js"))}
        for name, tokens in scripts.items():
            self.used.update(v for k, v in tokens if k in ("name", "string"))
            depth = 0
            for i, (kind, value) in enumerate(tokens):
                if kind == "op":
                    depth += (value in "([{") - (value in ")]}")
                if depth == 0 and (kind, value) == ("name", "function") and tokens[i + 1][0] == "name":
                    self.functions[tokens[i + 1][1]] = (name, tuple(self._body(tokens, i + 2)))
        self.used.update(re.findall(r"[A-Za-z_$][\w$]*", read(root, "src/template.html")))
        config = scripts.get("10-config.js", [])
        at = [i for i in range(len(config) - 1) if config[i:i + 2] == [("name", "var"), ("name", "CONFIG")]]
        self.config = js_literal(config, at[0] + 3)[0] if at else {}

    @staticmethod
    def _body(tokens, i):
        depth, start = 0, i
        while True:
            if tokens[i][0] == "op":
                depth += (tokens[i][1] in "([{") - (tokens[i][1] in ")]}")
                if depth == 0 and tokens[i][1] == "}":
                    return tokens[start:i + 1]
            i += 1


def same_function(page):
    """Two functions with the same body: one decision kept twice."""
    bodies = collections.defaultdict(list)
    for name, (_file, body) in page.functions.items():
        if len(body) >= SAME_BODY:
            bodies[body].append(name)
    return [" = ".join(sorted(names)) for names in bodies.values() if len(names) > 1]


def same_block(page):
    """Two functions that share a long run of code."""
    first, found = {}, set()
    for name, (_file, body) in page.functions.items():
        for i in range(len(body) - SAME_BLOCK):
            owner = first.setdefault(body[i:i + SAME_BLOCK], name)
            if owner != name:
                found.add(" ~ ".join(sorted((owner, name))))
    return sorted(found)


def unused_function(page):
    """A function the page never calls."""
    return [n for n in page.functions if page.used[n] == 1]


def unused_setting(page):
    """A CONFIG value nothing reads."""
    def names(values, prefix=""):
        for key, value in values.items():
            if re.fullmatch(r"[A-Z][A-Z_0-9]*", key):
                yield prefix + key, key
                if isinstance(value, dict):
                    yield from names(value, prefix + key + ".")
    return [path for path, key in names(page.config) if page.used[key] == 1]


def fixed_colour(root):
    """A colour written in a rule instead of a variable: it ignores the theme."""
    css = re.sub(r"/\*.*?\*/", "", read(root, "src/styles.css"), flags=re.S)
    found = set()
    for selector, body in re.findall(r"([^{};]+)\{([^{}]*)\}", css):
        # var(--line, #ddd) is a variable with a fallback.
        if any(COLOUR.search(re.sub(r"var\([^()]*\)", "", d)) for d in body.split(";") if not d.strip().startswith("--")):
            found.add(" ".join(selector.split()))
    return sorted(found)


def modules(root):
    """{runtime module: the runtime modules it imports}."""
    files = {p.stem: p for p in sorted(root.glob("*.py"))}
    out = {}
    for name, path in files.items():
        wanted = set()
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if isinstance(node, ast.Import):
                wanted.update(a.name.split(".")[0] for a in node.names)
            elif isinstance(node, ast.ImportFrom) and node.module:
                wanted.add(node.module.split(".")[0])
        out[name] = sorted(wanted & files.keys() - {name})
    return out


def import_cycle(graph):
    """Modules that need each other."""
    def reach(start):
        seen, todo = set(), list(graph.get(start, ()))
        while todo:
            at = todo.pop()
            if at not in seen:
                seen.add(at)
                todo.extend(graph.get(at, ()))
        return seen
    reached = {m: reach(m) for m in graph}
    return sorted({" <-> ".join(sorted([m] + [o for o in reached[m] if o != m and m in reached[o]])) for m in graph if m in reached[m]})


def unregistered_module(root, graph):
    """A program file that does not ship, or is not checked by the lint."""
    import make_release  # pylint: disable=import-outside-toplevel
    shipped = set(make_release.VERSION_FILES) | set(make_release.STAGING_FILES)
    out = [m + ".py does not ship (tools/make_release.py)" for m in graph if m + ".py" not in shipped]
    for name in ("AGENTS.md", ".github/workflows/ci.yml"):
        lint = re.search(r"python -m pyflakes serve_dashboard.*", read(root, name))
        out += ["%s.py is not in the lint line of %s" % (m, name) for m in graph if not lint or m + ".py" not in lint[0].split()]
    return out


def public_names(root):
    """What staff computers keep or other programs ask for by name: a saved
    setting, filter or link made with an older version must still be read."""
    import serve_dashboard as sd  # pylint: disable=import-outside-toplevel
    scripts = "\n".join(p.read_text(encoding="utf-8") for p in sorted((root / "src/js").glob("*.js")))
    views = re.search(r"var REVIEW_TYPES = \[(.*?)\n\];", scripts, re.S)
    settings = re.findall(r"^([a-z_]+) *=", read(root, "launcher_settings.ini"), re.M)
    return {
        "browser storage": sorted(set(re.findall(r'"(permit-dash[a-z0-9-]*)"', scripts))),
        "view": sorted(set(re.findall(r'\bid: "(\w+)"', views[1])) | set(re.findall(r'\bissuedQueueView\("(\w+)"', views[1]))) if views else [],
        "address": sorted(set(sd.REPORT_ENDPOINTS) | set(sd.DATABASE_VIEW_PATHS) | set(sd.DERIVED_ANSWERS)),
        "setting": sorted(set(settings)),
    }


def find(root=ROOT):
    """{check: [what it found]}; the public names are compared separately."""
    page, graph = Page(root), modules(root)
    return {"same function": same_function(page), "same block": same_block(page), "unused function": unused_function(page),
            "unused setting": unused_setting(page), "fixed colour": fixed_colour(root), "import cycle": import_cycle(graph),
            "unregistered module": unregistered_module(root, graph)}


def problems(found, names, baseline):
    """What differs from the accepted baseline, in words that say what to do."""
    out = []
    accepted = baseline["accepted"]
    for check in sorted(set(found) | set(accepted)):
        known = {item for entry in accepted.get(check, ()) for item in entry["items"]}
        out += ["%s: %s (new; correct it, or add it with a reason)" % (check, item) for item in sorted(set(found.get(check, ())) - known)]
        out += ["%s: %s is accepted but no longer there; remove it" % (check, item) for item in sorted(known - set(found.get(check, ())))]
        out += ["%s: an accepted entry has no reason" % check for entry in accepted.get(check, ()) if not entry.get("why", "").strip()]
    for kind in sorted(set(names) | set(baseline["public"])):
        was, now = set(baseline["public"].get(kind, ())), set(names.get(kind, ()))
        out += ["%s %s was removed or renamed: what is saved under it is lost" % (kind, n) for n in sorted(was - now)]
        out += ["%s %s is new: add it to \"public\"" % (kind, n) for n in sorted(now - was)]
    return out


def main(argv):
    found, names, baseline = find(), public_names(ROOT), json.loads(BASELINE.read_text(encoding="utf-8"))
    if "--list" in argv:
        print(json.dumps({"found": found, "public": names}, indent=1, ensure_ascii=False))
    wrong = problems(found, names, baseline)
    for line in wrong:
        print(line)
    print("%d checks, %d accepted, %d to correct" % (len(found) + 1, sum(len(v) for v in found.values()) - sum("(new;" in w for w in wrong), len(wrong)))
    return 1 if wrong else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
