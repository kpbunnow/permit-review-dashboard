"""Every file and code name in the two "where is it" documents still exists.

AGENTS.md's "Where things are" table and docs/ADDING_A_VIEW.md send people to
files, functions and constants by name. A rename or a moved file used to leave
them pointing nowhere without anything failing. Each name here is looked up at
its definition (a function statement, an object key, a query column), never by
searching for a mention, and never in the documents themselves. Where the text
says which page script holds a name (`places_in`), it must be that script.

A name of a form this test does not know fails too, so it is seen. Teach
`Checker.find` the form, or add it to EXEMPT with the reason. What is not
checked: names outside backticks (except file paths), scenario titles, version
numbers, function arguments, which registry an id is in (a view, track,
selector or source of that id will do), which query a column is in when its
line names none, which data a plain key such as `reason` is in, which class a
method is in, the place of a name mentioned in any other wording, and whether
the sentence around a name is true.
"""

import no_city; no_city.on()  # no test may reach a city server
import ast
import configparser
import fnmatch
import functools
import os
import re
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [ROOT, os.path.join(ROOT, "tools")]

import sql_dev  # noqa: E402  (projection: a query's result columns)

SKIP_DIRS = {".git", "node_modules", "dist", "__pycache__"}
AGENTS = "AGENTS.md"
ADDING = "docs/ADDING_A_VIEW.md"

# (document, name) -> why there is nothing in the code to look it up in.
# An entry no document uses any more fails.
EXEMPT = {
    (ADDING, "SELECT"): "an SQL keyword",
    (ADDING, 'rt === "<id>"'): "the code the document says not to write",
}

# The worked example's ids are test-only, so they are defined in its two files.
EXAMPLE_FILES = ("tests/fixtures/sql_foundation_profile.js", "tests/synthetic_sql_views.py")

# Objects whose entries' fields the documents name.
REGISTRIES = ("REVIEW_TYPES", "REVIEW_TRACKS", "REPORT_SOURCES", "INSPECTIONS_SOURCE")

IDENT = r"[A-Za-z_$][\w$]*"
EXTENSION = r"\.(?:py|pyw|js|cjs|md|json|xml|html|css|txt|ini|bat|ps1|ico|png)"
FILE_NAME = re.compile(r"[\w./*-]*[\w*]%s(?![\w.])" % EXTENSION)
JS_TOKEN = re.compile(r"""
    (?P<skip>\s+|//[^\n]*|/\*.*?\*/)
  | (?P<string>"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')
  | (?P<regex>/(?![/*])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\[\n])+/[a-z]*)
  | (?P<name>[A-Za-z_$][\w$]*)
  | (?P<number>\d[\w.]*)
  | (?P<op>[=!]==?|.)
""", re.X | re.S)
OPEN, CLOSE = "([{", ")]}"
BEFORE_REGEX = ("return", "typeof", "case", "in", "else", "do", "void", "delete", "new", "throw", "instanceof")
CONDITIONS = (("name", "if"), ("name", "while"), ("name", "for"))


@functools.lru_cache(maxsize=None)            # most files are the same in every Code
def js_tokens(text):
    """[(kind, value)] without comments. A "/" after a value divides; anywhere
    else, and after the condition of an if, while or for, it starts a regex."""
    out, pos = [], 0
    opened, after_condition = [], False         # is each open "(" an if/while/for condition?
    while pos < len(text):
        match = JS_TOKEN.match(text, pos)
        if match.lastgroup == "regex" and out and not after_condition and (
                out[-1][0] in ("string", "number") or out[-1][1] in (")", "]", "}")
                or (out[-1][0] == "name" and out[-1][1] not in BEFORE_REGEX)):
            out.append(("op", "/"))
            pos += 1
            continue
        pos = match.end()
        if match.lastgroup != "skip":
            value = match.group()
            if value == "(":
                opened.append(bool(out) and out[-1] in CONDITIONS)
            after_condition = value == ")" and bool(opened) and opened.pop()
            out.append((match.lastgroup, value[1:-1] if match.lastgroup == "string" else value))
    return out


def js_literal(tokens, i):
    """The value starting at tokens[i], and where it ends. An object is a dict,
    an array a list, a string "'text", a function "function". A call is what
    it is given first, when that is an object literal, or ("call", "text") for
    a string. Anything else is None."""
    kind, value = tokens[i]
    if value == "{" and kind == "op":
        out, i = {}, i + 1
        while tokens[i] != ("op", "}"):
            if tokens[i] == ("op", ","):
                i += 1
                continue
            key = tokens[i][1]
            out[key], i = js_literal(tokens, i + 2)
        return out, i + 1
    if value == "[" and kind == "op":
        out, i = [], i + 1
        while tokens[i] != ("op", "]"):
            if tokens[i] == ("op", ","):
                i += 1
                continue
            item, i = js_literal(tokens, i)
            out.append(item)
        return out, i + 1
    result = "'" + value if kind == "string" else "function" if value == "function" else None
    if kind == "name" and tokens[i + 1] == ("op", "(") and tokens[i + 2] == ("op", "{"):
        result = js_literal(tokens, i + 2)[0]
    elif kind == "name" and tokens[i + 1] == ("op", "(") and tokens[i + 2][0] == "string":
        result = ("call", tokens[i + 2][1])
    depth = 0
    while depth or tokens[i][0] != "op" or tokens[i][1] not in ",;)]}":
        if tokens[i][0] == "op":
            depth += (tokens[i][1] in OPEN) - (tokens[i][1] in CLOSE)
        i += 1
    return result, i


@functools.lru_cache(maxsize=None)
def python_file(text):
    """(names, methods, imports, strings, dictionary keys, database checks)
    of one Python file. Callers must not change them."""
    tree = ast.parse(text)
    names, methods, imports = {}, set(), {}
    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.ClassDef)):
            names[node.name] = "function" if isinstance(node, ast.FunctionDef) else "class"
        elif isinstance(node, (ast.Assign, ast.AnnAssign)):
            for target in node.targets if isinstance(node, ast.Assign) else [node.target]:
                names.update((n.id, "constant") for n in ast.walk(target) if isinstance(n, ast.Name))
        elif isinstance(node, ast.ImportFrom):
            imports.update((a.asname or a.name, (node.module, a.name)) for a in node.names)
        if isinstance(node, ast.ClassDef):
            methods.update(n.name for n in node.body if isinstance(n, ast.FunctionDef))
    notes = {id(n.value) for n in ast.walk(tree) if isinstance(n, ast.Expr)}   # docstrings
    strings, keys, probes = set(), set(), set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Constant) and isinstance(node.value, str) and id(node) not in notes:
            strings.add(node.value)
        elif isinstance(node, ast.Dict):
            keys.update(k.value for k in node.keys if isinstance(k, ast.Constant))
        elif (isinstance(node, ast.Tuple) and len(node.elts) == 2
              and isinstance(node.elts[0], ast.Constant) and str(node.elts[0].value).startswith("db_")):
            probes.add(node.elts[0].value)
    return names, methods, imports, strings, keys, probes


class Code:
    """What the repository defines. `changes` replaces a file's text (None:
    the file is gone), so a test can break the code without touching it."""

    def __init__(self, changes=None):
        self.changes = changes or {}
        self.files = set()
        for folder, dirs, names in os.walk(ROOT):
            dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
            for name in names:
                self.files.add(os.path.relpath(os.path.join(folder, name), ROOT).replace(os.sep, "/"))
        self.files -= {path for path, text in self.changes.items() if text is None}
        self.example_strings = {s for path in EXAMPLE_FILES if path in self.files
                                for s in re.findall(r"[\"'](\w+)[\"']|(?<=[{,] )(\w+)(?=:)", self.text(path)) for s in s if s}
        self.js_functions, self.js_vars, self.js_tokens = {}, {}, {}
        self.js_strings, self.element_ids = set(), set()
        for path in self.matching("src/js/*.js"):
            self._read_js(path)
        self.element_ids.update(re.findall(
            r'\bid="([\w-]+)"', re.sub(r"<!--.*?-->", "", self.text("src/template.html"), flags=re.S)))
        self.styles = re.sub(r"/\*.*?\*/", "", self.text("src/styles.css"), flags=re.S)
        self.py_names, self.py_methods, self.py_imports = {}, {}, {}
        self.py_strings, self.py_keys = {}, set()
        self.probes = set()
        for path in self.matching("*.py", "*.pyw", "tools/*.py"):
            self._read_py(path)
        self._read_registries()
        self._read_queries()
        settings = configparser.ConfigParser(interpolation=None)   # as launch_app.py reads it
        settings.read_string(self.text("launcher_settings.ini"))
        self.settings = {key: value for section in settings.sections() for key, value in settings[section].items()}

    def text(self, path):
        if path in self.changes:
            return self.changes[path]
        with open(os.path.join(ROOT, path), encoding="utf-8") as handle:
            return handle.read()

    def matching(self, *patterns):
        """Files matching a pattern; "*" stays inside one folder."""
        return sorted(f for f in self.files for p in patterns
                      if f.count("/") == p.count("/") and fnmatch.fnmatchcase(f, p))

    def _read_js(self, path):
        tokens = self.js_tokens[path] = js_tokens(self.text(path))
        depth = 0
        for i, (kind, value) in enumerate(tokens):
            if kind == "string":
                self.js_strings.add(value)
                self.element_ids.update(re.findall(r'\bid=\\?"([\w-]+)\\?"', value))
            elif kind == "op":
                depth += (value in OPEN) - (value in CLOSE)
            elif depth == 0 and value == "function" and tokens[i + 1][0] == "name":
                self.js_functions[tokens[i + 1][1]] = path
            elif depth == 0 and value == "var":
                at = i                          # var a = 1, b, c = {}: each name
                while tokens[at] in (("name", "var"), ("op", ",")):
                    name, literal, at = tokens[at + 1][1], None, at + 2
                    if tokens[at] == ("op", "="):
                        literal, at = js_literal(tokens, at + 1)
                    self.js_vars[name] = (path, literal)

    def _read_py(self, path):
        module = os.path.splitext(os.path.basename(path))[0]
        names, methods, imports, strings, keys, probes = python_file(self.text(path))
        self.py_names[module], self.py_methods[module], self.py_imports[module] = names, methods, imports
        self.py_strings[path] = strings
        self.py_keys |= keys
        if module == "report_scripts":
            self.probes |= probes

    def _read_queries(self):
        """Each query's result columns, as the source manifest reads them."""
        scripts = {"__name__": "report_scripts"}
        exec(compile(self.text("report_scripts.py"), "report_scripts.py", "exec"), scripts)
        self.columns = {name: set(sql_dev.projection(value) or ()) for name, value in scripts.items()
                        if name.endswith("_SQL") and isinstance(value, str)}

    def _read_registries(self):
        """The ids and fields of the page's views, tracks and sources."""
        self.ids, self.fields = {}, {}
        for name in ("REVIEW_TRACKS", "REPORT_SOURCES", "SCOPED_SOURCES", "RECORD_SELECTORS", "TEMPLATE_SCOPES"):
            for key in self.literal(name) or {}:
                self.ids.setdefault(key, name)
        for view in self.literal("REVIEW_TYPES") or []:
            # {id: "co", ...} or issuedQueueView("needinsp", ...)
            self.ids.setdefault(view[1] if isinstance(view, tuple) else view["id"][1:], "REVIEW_TYPES")
        self.fields.update((key, None) for key in self.literal("VIEW_FIELDS") or {})
        for name in REGISTRIES:
            value = self.literal(name) or {}
            entries = value if isinstance(value, list) else [value] if name.endswith("_SOURCE") else value.values()
            for entry in (e for e in entries if isinstance(e, dict)):
                for key, field in entry.items():
                    self.fields[key] = self.fields.get(key) or field

    def literal(self, name):
        return self.js_vars.get(name, (None, None))[1]

    def python_name(self, module, name):
        """What `module.name` is, following "from other import name"."""
        if name in self.py_names.get(module, {}):
            return self.py_names[module][name]
        if name in self.py_methods.get(module, ()):
            return "method"
        source = self.py_imports.get(module, {}).get(name)
        return self.python_name(*source) if source else None

    def has_sequence(self, wanted):
        """The code contains these tokens in this order (":" also as "=",
        because a view's field can be set either way)."""
        def same(a, b):
            return a == b or (a == ("op", ":") and b == ("op", "="))
        for tokens in self.js_tokens.values():
            for i in range(len(tokens) - len(wanted) + 1):
                if all(same(w, tokens[i + n]) for n, w in enumerate(wanted)):
                    return True
        return False


class Checker:
    def __init__(self, code):
        self.code = code

    def file(self, name):
        """A path from the root or, by bare name, a page script or any file."""
        name = name.rstrip("/")
        if "*" in name:
            return "file pattern" if self.code.matching(name) else None
        if name in self.code.files or any(f.startswith(name + "/") for f in self.code.files):
            return "file"
        if "/" not in name:
            if "src/js/" + name in self.code.files:
                return "page script"
            if any(f.endswith("/" + name) for f in self.code.files):
                return "file, by its name alone"
            if name in self.code.py_strings.get("tools/make_release.py", ()):
                return "file built into a release"
        return None

    def dotted(self, name):
        if "." not in name:
            return self.word(name)
        first, rest = name.split(".", 1)
        if first in self.code.py_names:
            return self.code.python_name(first, rest) and "Python " + self.code.python_name(first, rest)
        value = self.code.literal(first)
        for key in rest.split("."):
            if not isinstance(value, dict) or key not in value:
                return None
            value = value[key]
        return "key of " + first

    def word(self, name, queries=()):
        """A single name. Which definitions count depends on how it is written,
        so that a renamed function is not excused by a data key. A column must
        be in one of `queries` when the text names any."""
        code = self.code
        if name in code.js_functions:
            return "page function"
        if name in code.js_vars:
            return "page variable"
        if name in code.ids:
            return "id in " + code.ids[name]
        if name in code.fields:
            return "field of a view, track or source"
        for module in code.py_names:
            # A plain word such as "apply" is not a Python name unless dotted.
            if "_" in name and name in code.py_names[module]:
                return "Python " + code.py_names[module][name]
        if any(name in columns for query, columns in code.columns.items() if query in (queries or code.columns)):
            return "query column"
        if name in code.probes:
            return "database check"
        if name in code.settings:
            return "setting"
        if re.match(r"sq[a-z_]+$", name) and name in code.example_strings:
            return "id of the test-only example"
        if re.match(r"PERMIT_DASH_\w+$", name) and any(name in s for s in code.py_strings.values()):
            return "environment variable"
        if re.match(r"[A-Z]+$", name) and self.config_has("'" + name, code.literal("CONFIG")):
            return "value in CONFIG"
        if re.match(r"[a-z]+(_[a-z]+)*$", name) and name in code.py_keys:
            return "key in the server's data"
        return None

    def config_has(self, wanted, value):
        if isinstance(value, (dict, list)):
            return any(self.config_has(wanted, v) for v in (value.values() if isinstance(value, dict) else value))
        return value == wanted

    def command(self, text):
        """python/node commands, and flags: the program and each flag exist."""
        words = [w for w in text.split() if w not in ("python", "node", "--test")]
        paths = [w for w in words if FILE_NAME.fullmatch(w)]
        flags = [w for w in words if w.startswith("--")]
        if any(not self.file(p) for p in paths):
            return None
        where = [s for p, s in self.code.py_strings.items() if p in paths or not paths]
        return "command" if all(any(f in s for s in where) for f in flags) else None

    def find(self, name, before=None, queries=()):
        """(known form?, what it is or None). `before` is the name it continues,
        as in `module.inspection_completed` / `_resulted`; `queries` are those
        the text says a column is in."""
        code = self.code
        if before and name.startswith("_"):
            # After a private name it is the next one of a list. After any other
            # it must continue that name: an unrelated `_name` does not do.
            alone = self.word(name) if before.startswith("_") else None
            return True, self.dotted(before.rsplit("_", 1)[0] + name) or alone
        if re.fullmatch(r"\d\d", name):
            return True, "script prefix" if code.matching("src/js/%s-*.js" % name) else None
        if re.match(r"(python|node) ", name) or name.startswith("--") or re.match(r"\S+\.py --", name):
            return True, self.command(name)
        if re.fullmatch(r"/[\w./]+", name):
            return True, "server address" if name in code.py_strings["serve_dashboard.py"] else None
        if FILE_NAME.fullmatch(name) or re.fullmatch(r"[\w-]+(/[\w-]+)*/|src/js", name):
            return True, self.file(name)
        if re.fullmatch(r"#[\w-]+", name):
            return True, "element id" if name[1:] in code.element_ids else None
        if re.fullmatch(r"db_[a-z_]*\*", name):
            return True, "database checks" if fnmatch.filter(code.probes, name) else None
        if re.fullmatch(IDENT, name):
            return True, self.word(name, queries)
        if re.fullmatch(IDENT + r"(\.%s)+" % IDENT, name):
            return True, self.dotted(name)
        match = re.fullmatch(r"(%s)\[\.\.\]\.(\w+)" % IDENT, name)
        if match:
            value = code.literal(match[1])
            entries = value.values() if isinstance(value, dict) else value if isinstance(value, list) else ()
            entries = [e for e in entries if isinstance(e, dict)]       # not one a call builds
            return True, "field of every entry" if entries and all(match[2] in e for e in entries) else None
        match = re.fullmatch(r"([\w.]+)\(([\w, .]*)\)", name)
        if match:
            found = self.dotted(match[1]) if "." in match[1] else self.word(match[1])
            callable_ = found and ("function" in found or code.fields.get(match[1]) == "function")
            constants = [a for a in re.split(r"[ ,]+", match[2]) if re.fullmatch(r"[A-Z][A-Z_]+", a)]
            return True, found if callable_ and all(self.word(a) for a in constants) else None
        match = re.fullmatch(r"(\w+) = (\w+)", name)
        if match:
            return True, "setting" if code.settings.get(match[1]) == match[2] else None
        if re.match(r'(var )?%s ?[:=] ?["\[{A-Z]' % IDENT, name) or re.fullmatch(r'"[^"]+"', name):
            wanted = js_tokens(name)
            if wanted[-1] == ("op", "]"):
                wanted = wanted[:-1]            # the list may hold more
            return True, "code" if code.has_sequence(wanted) else None
        match = re.fullmatch(r"(X-[\w-]+): (\w+)", name)
        if match:
            return True, "request header" if all(
                part in code.py_strings["serve_dashboard.py"] and part in code.js_strings for part in match.groups()) else None
        if re.fullmatch(r"permit-dash(-\w+)+", name):
            return True, "browser storage key" if name in code.js_strings else None
        if re.fullmatch(r"scroll(-[a-z]+)+", name):
            return True, "style property" if name in code.js_strings or name in code.styles else None
        return False, None


def read_document(code, document):
    """[(line number, text)]: the "Where things are" table's rows, or every
    line of the other document."""
    lines = list(enumerate(code.text(document).split("\n"), 1))
    if document != AGENTS:
        return lines
    start = next(n for n, line in lines if line.startswith("## Where things are"))
    end = next(n for n, line in lines if n > start and line.startswith("## "))
    return [(n, line) for n, line in lines if start < n < end and line.startswith("|")]


def names_in(text):
    """[(name, the name it continues)] in one line: everything in backticks,
    and file paths outside them."""
    out, last, end = [], None, 0
    for match in re.finditer(r"`([^`]+)`", text):
        joined = last if text[end:match.start()] == " / " else None
        name = match[1]
        out.append((name, joined))
        last = (joined if joined and name.startswith("_") else name)
        end = match.end()
    plain = re.sub(r"`[^`]+`", " ", text)
    plain = re.sub(r"\]\([^)]*\)", "]", plain)      # links: tests/test_docs_links.py
    out.extend((match[0], None) for match in FILE_NAME.finditer(plain))
    return out


def queries_for(name, text):
    """The queries a column must be in: "`A`, `B` in `X_SQL`" says which;
    otherwise any query the line names."""
    for listed, query in re.findall(r"((?:`\w+`, )*`\w+`) in `(\w+_SQL)`", text):
        if "`%s`" % name in listed:
            return {query}
    return set(re.findall(r"`(\w+_SQL)`", text))


def places_in(text):
    """[(name, page script)] where the text says a name is in a script:
    "`name` in `file.js`", "`name` (`file.js`", and the names listed after
    "`file.js` -" (a long dash) or "`file.js` owns", up to the first ";" and
    again after each "; 7.10 ..." note."""
    script = r"`(\w\w\w?-[\w-]+\.js)`"
    out = re.findall(r"`(%s)`(?: [a-z]+){0,2} (?:in |\()%s" % (IDENT, script), text)
    said = {name for name, _path in out}
    while re.search(r"\([^()]*\)", text):
        text = re.sub(r"\([^()]*\)", "", text)
    leads = list(re.finditer(script + r"(?: \u2014| owns)", text))
    for lead, after in zip(leads, leads[1:] + [None]):
        listed = text[lead.end():after.start() if after else len(text)]
        for n, part in enumerate(listed.split(";")):
            if n and not re.match(r" \d+\.\d+[: ]", part):
                continue
            path = lead[1]
            for name in re.findall(r"`([^`]+)`", part):
                if re.fullmatch(script, "`%s`" % name):
                    path = name                 # the rest of this part is about it
                elif re.fullmatch(IDENT, name) and name not in said:
                    out.append((name, path))
    return out


def problems(code, exempt=EXEMPT):
    """One sentence per name that is missing, somewhere else than the document
    says, or of an unknown form."""
    checker, out, used = Checker(code), [], set()
    for document in (AGENTS, ADDING):
        for line, text in read_document(code, document):
            where = "%s:%d: " % (document, line)
            if text.count("`") % 2 or text.lstrip().startswith("```"):
                out.append(where + "backticks do not pair up on this line, so its names cannot be read")
                continue
            for name, before in names_in(text):
                if (document, name) in exempt:
                    used.add((document, name))
                    continue
                known, found = checker.find(name, before, queries_for(name, text))
                if not known:
                    out.append(where + "`%s` is of a form this test cannot classify" % name)
                elif not found:
                    out.append(where + "`%s` is not defined in the code" % name)
            for name, path in places_in(text):
                actual = code.js_functions.get(name) or code.js_vars.get(name, (None,))[0]
                if actual and actual != "src/js/" + path:
                    out.append(where + "`%s` is in %s, not %s" % (name, actual, path))
    out.extend("%s: `%s` is exempt but no longer there" % key for key in exempt if key not in used)
    return out


class DocsNamesTests(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        cls.code = Code()

    def broken(self, path, old, new):
        """The problems after one change to one file (or to a document)."""
        text = self.code.text(path)
        self.assertIn(old, text)
        return problems(Code({path: text.replace(old, new)}))

    def test_every_name_in_the_documents_is_in_the_code(self):
        found = problems(self.code)
        self.assertEqual(found, [], "\nCorrect the document, or restore what was lost:\n" + "\n".join(found))

    def test_the_table_is_read(self):
        rows = read_document(self.code, AGENTS)
        self.assertGreater(len(rows), 30)
        self.assertGreater(sum(len(names_in(text)) for _n, text in rows), 300)
        self.assertGreater(sum(len(places_in(text)) for _n, text in rows), 100)

    def assertNames(self, found, pattern):
        self.assertTrue(found)
        for line in found:
            self.assertRegex(line, pattern)

    def test_a_wrong_file_name_fails(self):
        self.assertNames(self.broken(AGENTS, "`55-historic.js` \u2014", "`55-history.js` \u2014"),
                         r"^AGENTS\.md:\d+: `(55-history\.js` is not defined|\w+` is in src/js/55-historic\.js, not 55-history)")
        gone = Code({"tests/js/synthetic-view.test.js": None})
        self.assertNames(problems(gone), r"^docs/ADDING_A_VIEW\.md:\d+: `tests/js/synthetic-view\.test\.js` is not defined")

    def test_a_renamed_function_fails(self):
        self.assertNames(self.broken("src/js/55-historic.js", "function histTrack(", "function historicTrack("),
                         r"^AGENTS\.md:\d+: `histTrack` is not defined in the code$")
        self.assertNames(self.broken("arrival_service.py", "def order_cleared(", "def order_is_cleared("),
                         r"^AGENTS\.md:\d+: `arrival_service\.order_cleared` is not defined in the code$")

    def test_a_removed_constant_fails(self):
        self.assertNames(self.broken("src/js/10-config.js", "  SEARCH_ALL_ROWS: 100,", "  // SEARCH_ALL_ROWS: 100,"),
                         r"^AGENTS\.md:\d+: `CONFIG\.SEARCH_ALL_ROWS` is not defined in the code$")
        self.assertNames(self.broken("serve_dashboard.py", "\nMANUAL_PATH = ", "\nTHE_MANUAL = "),
                         r"^AGENTS\.md:\d+: `MANUAL_PATH` is not defined in the code$")

    def test_a_moved_function_fails(self):
        moved = {"src/js/90-metrics.js": self.code.text("src/js/90-metrics.js").replace("function renderDrill(", "function x("),
                 "src/js/91-history.js": self.code.text("src/js/91-history.js") + "\nfunction renderDrill(){}\n"}
        self.assertNames(problems(Code(moved)),
                         r"^AGENTS\.md:\d+: `renderDrill` is in src/js/91-history\.js, not 90-metrics\.js$")

    def test_a_name_of_an_unknown_form_is_reported(self):
        self.assertNames(self.broken(ADDING, "`viewDeclaration(view)`", "`view => declaration`"),
                         r"^docs/ADDING_A_VIEW\.md:\d+: `view => declaration` is of a form this test cannot classify$")
        self.assertNames(self.broken(ADDING, "`viewDeclaration(view)`", "`viewDeclaration(view)"),
                         r"^docs/ADDING_A_VIEW\.md:\d+: backticks do not pair up")

    def test_a_column_must_be_in_the_query_the_text_names(self):
        text = self.code.text("report_scripts.py")
        start = text.index("\nINTAKE_SQL = ")
        end = text.index('"""', text.index('"""', start) + 3)
        query = text[start:end]
        self.assertIn(" AS AssignedTo,", query)
        for new in (" AS Assignee,", " AS Assignee, /* AS AssignedTo, */"):     # other queries still have it
            renamed = text[:start] + query.replace(" AS AssignedTo,", new) + text[end:]
            self.assertNames(problems(Code({"report_scripts.py": renamed})),
                             r"^AGENTS\.md:\d+: `AssignedTo` is not defined in the code$")
        self.assertNames(self.broken(ADDING, "`viewDeclaration(view)`", "`nvarchar`"),    # CAST(... AS nvarchar)
                         r"^docs/ADDING_A_VIEW\.md:\d+: `nvarchar` is not defined in the code$")

    def test_a_mention_is_not_a_definition(self):
        # What is left after a rename: the old name in a comment, a string or
        # an inner function.
        historic, config = "src/js/55-historic.js", "src/js/10-config.js"
        server, manual = "serve_dashboard.py", '\nMANUAL_PATH = "/manual.html"'
        box = re.search(r'<[^>]*\bid="qAll"[^>]*>', self.code.text("src/template.html"))[0]
        padding = re.search(r"scroll-padding-top:[^;]*;", self.code.text("src/styles.css"))[0]
        for path, old, new, name in (
                (historic, "function histTrack(", "// function histTrack(\nfunction x(", "histTrack"),
                (historic, "function histTrack(", 'var y = "function histTrack(){}";\nfunction x(', "histTrack"),
                (historic, "function histTrack(", "function y(){ function histTrack(){} }\nfunction x(", "histTrack"),
                (config, "  SEARCH_ALL_ROWS: 100,", "  /* SEARCH_ALL_ROWS: 100, */", r"CONFIG\.SEARCH_ALL_ROWS"),
                (config, "  SEARCH_ALL_ROWS: 100,", '  X: "SEARCH_ALL_ROWS: 100",', r"CONFIG\.SEARCH_ALL_ROWS"),
                (server, manual, "\n#" + manual[1:] + '\nX = ("MANUAL_PATH", "/manual.html")', "MANUAL_PATH"),
                ("arrival_service.py", "def order_cleared(", 'X = "order_cleared"\ndef x(', r"arrival_service\.order_cleared"),
                ("src/template.html", box, "<!-- " + box + " -->", "#qAll"),
                ("src/styles.css", padding, "/* " + padding + " */", "scroll-padding-top")):
            with self.subTest(path=path, new=new[:40]):
                self.assertNames(self.broken(path, old, new), r"^AGENTS\.md:\d+: `%s` is not defined in the code$" % name)

    def test_a_continued_name_or_a_list_s_field_is_looked_up(self):
        for name, missing in (("`taskCompleted` / `_outstanding`", "_outstanding"),
                              # _hint_for_code exists, but continues neither of these.
                              ("`taskCompleted` / `_hint_for_code`", "_hint_for_code"),
                              ("`arrival_actuals.inspection_completed` / `_hint_for_code`", "_hint_for_code"),
                              ("`REVIEW_TYPES[..].nothing`", r"REVIEW_TYPES\[\.\.\]\.nothing"),
                              ("`CONFIG[..].id`", r"CONFIG\[\.\.\]\.id")):
            self.assertNames(self.broken(ADDING, "`viewDeclaration(view)`", name),
                             r"^docs/ADDING_A_VIEW\.md:\d+: `%s` is not defined in the code$" % missing)
        for name in ("`REVIEW_TYPES[..].id`", "`_live_report` / `_live_only`"):
            self.assertEqual(self.broken(ADDING, "`viewDeclaration(view)`", name), [])

    def test_a_regex_after_a_condition_is_not_a_division(self):
        path = "src/js/70-rendering.js"
        for line in ("if (x) /\\(/.test(y);", "while (f(x)) /[(]/.exec(y);", "if (x) y(); else /\\(/.test(y);", "var z = (a) / 2 / (b);"):
            self.assertEqual(problems(Code({path: line + "\n" + self.code.text(path)})), [], line)

    def test_every_name_of_one_var_is_read(self):
        code = Code({"src/js/60-state.js": self.code.text("src/js/60-state.js") + "\nvar a1 = [1, 2], b1, C1 = {D: 3};\n"})
        self.assertLessEqual({"a1", "b1", "C1"}, set(code.js_vars))
        self.assertEqual(Checker(code).find("C1.D"), (True, "key of C1"))

    def test_a_percent_sign_in_the_settings_is_read(self):
        path = "launcher_settings.ini"
        self.assertEqual(self.broken(path, "update_source =", "update_source = %x%"), [])

    def test_an_unused_exemption_is_reported(self):
        self.assertEqual(problems(self.code, {**EXEMPT, (AGENTS, "gone"): "x"}),
                         ["AGENTS.md: `gone` is exempt but no longer there"])

    def test_no_other_definition_stands_in_for_a_page_function(self):
        # Each function the documents name, taken away on its own, is missed.
        checker, excused = Checker(self.code), []
        names = {name for document in (AGENTS, ADDING) for _n, text in read_document(self.code, document)
                 for name, _before in names_in(text) if name in self.code.js_functions}
        for name in names:
            path = self.code.js_functions.pop(name)
            if checker.find(name)[1]:
                excused.append(name)
            self.code.js_functions[name] = path
        # templateScope is also the view field ADDING_A_VIEW.md means.
        self.assertEqual(excused, ["templateScope"])


if __name__ == "__main__":
    unittest.main()
