"""Shared parts of the decision-case generators (decision verification; development only).

Each phase (tools/make_issuance_cases.py, tools/make_intake_cases.py, ...)
keeps its own rules and fixtures and uses these small helpers for what is
the same everywhere:

  - identity: one synthetic parent per case, with the full Accela key
    (agency and the three record IDs) and a 2099 record number;
  - loading the case rows into the emulated database, in order or shuffled
    by a fixed seed;
  - the answer in the server's XML shape (no attribute for NULL, the
    database writer's DashboardColumns list on the root);
  - writing the fixtures, one case per line, or checking they are current.

See docs/DECISION_VERIFICATION.md.
"""

import json
import os
import random
import sys
from xml.sax.saxutils import quoteattr

import sql_emulate

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AGENCY = "MADISON"
KEY = "SERV_PROV_CODE, B1_PER_ID1, B1_PER_ID2, B1_PER_ID3"
KEY_COLUMNS = KEY.split(", ")


class Case:
    """One synthetic parent and the table rows a query reads about it.
    columns: {table: [column names]}; a table whose first four columns are
    the parent key gets them filled in by add()."""

    def __init__(self, columns, n, cid, title, alt, id1, agency=AGENCY):
        self.columns = columns
        self.n, self.id, self.title, self.alt = n, cid, title, alt
        self.ids = (agency, id1, "00000", "%05d" % n)
        self.rows = {t: [] for t in columns}
        self.expect = {}

    def add(self, table, **values):
        cols = self.columns[table]
        if cols[:4] == KEY_COLUMNS:
            values.update(dict(zip(KEY_COLUMNS, self.ids)))
        row = [values.get(c) for c in cols]
        self.rows[table].append(row)
        return row

    def data(self):
        return {"id": self.id, "title": self.title, "record": self.alt, "key": list(self.ids),
                "rows": self.rows, "expect": self.expect}


def load(db, cases, seed=0):
    """Insert every case's rows. seed 0: in order; otherwise shuffled (the
    answer must not depend on the order the database stores rows in)."""
    rows = [(t, r) for c in cases for t, rs_ in c["rows"].items() for r in rs_]
    if seed:
        random.Random(seed).shuffle(rows)
    for table, row in rows:
        sql_emulate.insert(db, table, row)


def _text(v):
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return str(v)


def server_datetime(v, inspection=False):
    """A datetime column as the server's database writer writes it
    (report_powershell: ToString("yyyy-MM-ddTHH:mm:ss"))."""
    if v is None:
        return v
    v = str(v)
    if len(v) == 10:
        v += " 00:00:00"
    v, dot, fraction = v.partition(".")
    if dot and (not fraction.isdigit() or len(fraction) > 7):
        raise ValueError("invalid fractional seconds")
    if len(v) != 19 or v[10] != " ":
        raise ValueError("not a stored date or datetime: %r" % v)
    # Only the InspectionDate column keeps fractional seconds in both writers.
    fraction = fraction.rstrip("0") if inspection else ""
    return v.replace(" ", "T") + ("." + fraction if fraction else "")


def server_answer(report, rows, comment, dates=()):
    """The answer the server writes for a registered SQL report
    (serve_dashboard._SQL_REPORTS[report]: its namespace, root name, tablix,
    column prefix and NULL rule), as report_powershell's writer does."""
    import serve_dashboard as sd
    spec = sd._SQL_REPORTS[report]
    return answer_xml(rows, spec["ns"], spec["tablix"], comment, dates, name=spec["name"],
                      prefix=spec.get("prefix", ""), omit_null=spec.get("omit_null", True))


def answer_xml(rows, namespace, collection, comment, dates=(), name=None, prefix="", omit_null=True):
    """The server's XML for these rows (omit_null: no attribute for NULL).
    dates: the answer columns that are SQL datetime values, written as the
    server writes them (DV1 and DV2 fixtures keep the stored text; the page
    reads both, and DV3's same-day order needs the time)."""
    rows = [{k: (server_datetime(v, k == "InspectionDate") if k in dates else v) for k, v in row.items()} for row in rows]
    out = ['<?xml version="1.0" encoding="utf-8"?>',
           '<!-- %s Fake values only. -->' % comment,
           '<Report xmlns="%s" Name=%s DashboardSource="database"' % (namespace, quoteattr(name or namespace)) +
           ' DashboardColumns=%s>' % quoteattr(" ".join(prefix + k for k in rows[0]) if rows else "") +
           '<%s><Details_Collection>' % collection]
    for row in rows:
        attrs = "".join(" %s%s=%s" % (prefix, k, quoteattr("" if v is None else _text(v)))
                        for k, v in row.items() if v is not None or not omit_null)
        out.append("<Details%s />" % attrs)
    out.append("</Details_Collection></%s></Report>" % collection)
    return "\n".join(out) + "\n"


def dump(note, sections):
    """The cases file: one case per line, so a changed case is a one-line
    diff. sections: [(name, [case dicts])], written in that order."""
    text = json.dumps({"note": note})[:-1]
    for name, items in sections:
        text += ', "%s": [\n' % name + ",\n".join(
            json.dumps(c, sort_keys=True, separators=(",", ":")) for c in items) + "\n]"
    return text + "}\n"


def write_or_check(files, check, script):
    """files: [(path, text)]. Write the ones that changed, or with check
    report them and return 1."""
    stale = []
    for path, text in files:
        try:
            with open(path, encoding="utf-8", newline="") as fh:
                same = fh.read() == text
        except FileNotFoundError:
            same = False
        if same:
            continue
        if check:
            stale.append(os.path.relpath(path, ROOT))
        else:
            with open(path, "w", encoding="utf-8", newline="\n") as fh:
                fh.write(text)
    if stale:
        sys.stderr.write("Out of date: %s. Run python %s\n" % (", ".join(stale), script))
        return 1
    return 0
