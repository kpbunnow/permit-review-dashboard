"""The page's scripts as tokens and plain values, for the checks that read them
(tests/test_docs_names.py, tools/safeguards.py). Development only; never shipped.
It knows the style this repository allows (no template literals, no classes)."""
import functools
import re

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
