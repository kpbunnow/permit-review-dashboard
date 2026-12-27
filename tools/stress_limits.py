"""Hold the plan's stress answers to the server's own limits (development only).

Refactoring plan R7 (docs/reviews/REFACTORING_PLAN_7_07.md): "Test limit
handling separately." Everything is synthetic and local: the answers come
from tools/perf_baseline.cjs (the same generators as the browser
measurements), and each is checked by the server's own answer check
(serve_dashboard._database_answer_problem, the check a real database answer
passes before it is cached), with the view's own row, byte and value budget.
No database, PowerShell or city system is used.

    python tools/stress_limits.py            # writes the answers to a temporary folder
    python tools/stress_limits.py DIR        # or reads ones already written there

Then, at each budget's edge, the largest answer that fits and the smallest
that does not (one row, one byte or one character over) are built from the
same rows, so the limit is shown to hold exactly where it is set. Prints a
table; exits 1 if a stress answer is refused or an edge answer is handled
the wrong way.
"""
import os
import re
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import serve_dashboard as sd  # noqa: E402

# The stress answer for each database view, by the file name --dump writes.
VIEW_FILES = {"tasks": "db_tasks.xml", "issued": "db_issued.xml", "issued_contacts": "db_issued_contacts.xml",
              "issued_inspections": "db_issued_inspections.xml"}
# Report endpoints have no server budget; their rows are checked for the key
# the server's fallback rule requires.
REPORT_FILES = {"Active workflow": ("ssrs.xml", ("RECORD_ID",)), "Site Plan": ("landuse.xml", ("Det_RecordId",))}
DETAILS = re.compile(rb"<Details\b[^>]*/>")
# The browser generators leave out contract columns the page does not read
# (or, on rows with nothing to say, every optional one); a real database
# answer has each column on every row, so missing ones are added (synthetic
# values) before the answer is checked, and the output says which.
FILL = {b"StatusDate": b"2026-12-01", b"LastInspectionId": b"1"}


def complete(view_id, data):
    """(answer with every contract column on each row, names added)."""
    spec = sd.DATABASE_VIEWS[view_id]
    want = [n.encode() for n in list(spec["required"]) + list(spec.get("columns", ()))]
    added = set()

    def fill(match):
        row = match.group(0)
        have = set(re.findall(rb'(\w+)="', row))
        missing = [n for n in dict.fromkeys(want) if n not in have]
        added.update(missing)
        extra = b"".join(b' %s="%s"' % (n, FILL.get(n, b"X0")) for n in missing)
        return row[:-2].rstrip() + extra + b"/>" if missing else row
    return DETAILS.sub(fill, data), sorted(n.decode() for n in added)


def check(view_id, data):
    """(rows, problem or "", refusal message or "") for one view's answer."""
    spec = sd.DATABASE_VIEWS[view_id]
    try:
        problem = sd._database_answer_problem(data, spec["need_rows"], spec["required"], spec["report"],
                                              spec.get("columns", ()), spec.get("payload"))
        return len(DETAILS.findall(data)), problem, ""
    except sd.SSRSError as exc:
        return len(DETAILS.findall(data)), "", "%d %s" % (exc.http_code, exc.message)


def with_rows(data, rows):
    """The same answer holding exactly `rows` rows, made from its own rows
    (record ids made unique)."""
    found = DETAILS.findall(data)
    head, tail = data[:data.index(found[0])], data[data.rindex(found[-1]) + len(found[-1]):]
    out = []
    for i in range(rows):
        row = found[i % len(found)]
        out.append(re.sub(rb'RecordID="([^"]*)"', lambda m: b'RecordID="%s-%d"' % (m.group(1), i), row, count=1))
    return head + b"".join(out) + tail


def with_value(data, chars):
    """The first row's last attribute value padded to `chars` characters."""
    row = DETAILS.search(data).group(0)
    name = re.findall(rb'(\w+)="[^"]*"', row)[-1]
    padded = re.sub(rb'%s="[^"]*"' % name, b'%s="%s"' % (name, b"x" * chars), row, count=1)
    return data.replace(row, padded, 1)


def with_links(data, chars):
    """The first row's Links value made of related-permit entries (the shape
    CO_SQL writes) to exactly `chars` characters."""
    row = DETAILS.search(data).group(0)
    entries, i = [], 0
    while len("|".join(entries)) < chars:
        entries.append("BLDNRE-2099-%07d~New Electrical~Issued~Approved~2026-10-10~Sam Test~99BLD~00000~%05d" % (i, i))
        i += 1
    value = "|".join(entries)[:chars]
    if b' Links="' in row:
        padded = re.sub(rb' Links="[^"]*"', b' Links="' + value.encode() + b'"', row, count=1)
    else:
        padded = row[:-2].rstrip() + b' Links="' + value.encode() + b'"/>'
    return data.replace(row, padded, 1)


def with_bytes(data, size):
    """The answer grown to exactly `size` bytes by padding a comment."""
    pad = size - len(data) - len(b"<!---->")
    return data.replace(b"<Details", b"<!--" + b"x" * pad + b"--><Details", 1) if pad >= 0 else data


def main(argv):
    folder = argv[1] if len(argv) > 1 else tempfile.mkdtemp(prefix="stress_limits_")
    if len(argv) <= 1:
        subprocess.run(["node", os.path.join(ROOT, "tools", "perf_baseline.cjs"), "--dump", folder], check=True)
    failed = False
    print("| Answer | Rows | MB | Row budget | Byte budget | Result |")
    print("|---|---:|---:|---:|---:|---|")
    added = {}
    answers = {}
    # CO1 is a separate on-demand read. Approximate the original population
    # with synthetic records only, even when using an older --dump directory.
    # CO2 (7.29): made from the decision cases' answer (tools/make_co_cases.py),
    # so every group and odd value is in the 5,279 rows.
    # 7.41: the certificate contacts from their synthetic fixture.
    sources = dict(VIEW_FILES, certificates=os.path.join(ROOT, "tests", "fixtures", "co_cases_answer.xml"),
                   certificate_contacts=os.path.join(ROOT, "tests", "fixtures", "certificate_contacts.xml"))
    for view_id, name in sources.items():
        with open(os.path.join(folder, name), "rb") as fh:
            data, added[view_id] = complete(view_id, fh.read())
        if view_id == "certificates":
            data = with_rows(data, 5279)
        answers[view_id] = data
        rows, problem, refused = check(view_id, data)
        budget = sd.DATABASE_VIEWS[view_id].get("payload") or {}
        result = refused or problem or "accepted"
        failed |= result != "accepted"
        print("| %s | %d | %.1f | %s | %s | %s |" % (view_id, rows, len(data) / 1e6, share(rows, budget.get("max_rows")),
                                                   share(len(data), budget.get("max_bytes")), result))
    for label, (name, key) in REPORT_FILES.items():
        data = open(os.path.join(folder, name), "rb").read()
        seen = sd._report_rows(data, key)
        result = "accepted" if seen and not seen[3] else "rows without %s" % ", ".join(key)
        failed |= result != "accepted"
        print("| %s | %d | %.1f | none | none | %s |" % (label, seen[0] if seen else 0, len(data) / 1e6, result))

    print("\n| Edge | Expected | Result |\n|---|---|---|")
    for view_id in sources:
        budget = sd.DATABASE_VIEWS[view_id].get("payload")
        if not budget:
            continue
        data = answers[view_id]
        sample = with_rows(data, 50)
        cases = [("%d rows (the row budget)" % budget["max_rows"], with_rows(data, budget["max_rows"]), True),
                 ("%d rows (one over)" % (budget["max_rows"] + 1), with_rows(data, budget["max_rows"] + 1), False),
                 ("a value of %d characters" % budget["max_value_chars"], with_value(sample, budget["max_value_chars"]), True),
                 ("a value of %d characters (one over)" % (budget["max_value_chars"] + 1),
                  with_value(sample, budget["max_value_chars"] + 1), False),
                 ("%d bytes (the byte budget)" % budget["max_bytes"], with_bytes(sample, budget["max_bytes"]), True),
                 ("%d bytes (one over)" % (budget["max_bytes"] + 1), with_bytes(sample, budget["max_bytes"] + 1), False)]
        if view_id == "certificates":
            # The field nearest its limit is Links (every related permit in
            # one value, 7.26): real link entries up to the edge.
            limit = budget["max_value_chars"]
            cases += [("Links of %d characters" % limit, with_links(sample, limit), True),
                      ("Links of %d characters (one over)" % (limit + 1), with_links(sample, limit + 1), False)]
        for what, answer, fits in cases:
            _rows, problem, refused = check(view_id, answer)
            ok = (not refused and not problem) if fits else refused.startswith("413 ") and view_id_label(view_id) in refused
            failed |= not ok
            print("| %s: %s | %s | %s |" % (view_id, what, "accepted" if fits else "refused whole (413)",
                                            ("as expected" if ok else "WRONG: ") + (("" if ok else (refused or problem or "accepted")))))
    notes = ["%s: %s" % (v, ", ".join(a)) for v, a in added.items() if a]
    if notes:
        print("\nContract columns the browser generators leave out, added before checking: " + "; ".join(notes))
    return 1 if failed else 0


def share(n, limit):
    """n as a share of a budget, or "none" when the view has no budget."""
    return "%d%%" % round(100.0 * n / limit) if limit else "none"


def view_id_label(view_id):
    """The source name the 413 message must carry (6.64: not "Review history")."""
    return sd._SQL_REPORTS[sd.DATABASE_VIEWS[view_id]["report"]]["label"]


if __name__ == "__main__":
    sys.exit(main(sys.argv))
