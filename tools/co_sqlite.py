"""Run the Certificate of Occupancy SQL on SQLite (CO2, 7.29; development only).

The Certificate of Occupancy list (report_scripts.CO_SQL) is written for SQL
Server: OUTER APPLY, TOP 1, ISNULL, CONVERT and a FOR XML PATH string list.
This module translates that exact text, mechanically, into SQLite so the
decision audit (tests/test_co_cases.py, tools/make_co_cases.py) runs the
query itself on synthetic tables rather than a hand-written copy of it:

  - OUTER APPLY (SELECT [TOP 1] cols FROM ... ORDER BY ...) AS x becomes one
    correlated scalar subquery per x.col that the query reads;
  - STUFF((SELECT '|' + e FROM ... ORDER BY ... FOR XML PATH(''), TYPE)
    .value(...), 1, 1, '') becomes group_concat over the same ordered rows;
  - ISNULL, TOP 1, CONVERT(varchar(10), x, 23), "+" between strings, dbo.
    and COUNT_BIG get their SQLite spelling.

Madison's database compares text without regard to case or trailing spaces
(a case-insensitive SQL Server collation). The tables made by make_tables
use the "CI" collation, which does the same, and every translated ISNULL
and scalar subquery is given it, so 'approved' and 'Approved ' compare as
SQL Server compares them. The street address (ADDRESS_LINE_SQL) is not
part of any decision and is returned as NULL.

It proves what the query text decides on these tables. It does NOT prove
SQL Server will compile or plan it, or that Madison's tables hold these
columns; that is the city-PC run (docs/SQL_INTAKE_CO_CERTIFICATE_OF_OCCUPANCY.md).
"""

import re
import sqlite3

KEY = "SERV_PROV_CODE, B1_PER_ID1, B1_PER_ID2, B1_PER_ID3"
TABLES = {
    "B1PERMIT": KEY + ", B1_ALT_ID, REC_STATUS, B1_APPL_STATUS, B1_PER_TYPE, B1_PER_SUB_TYPE, B1_PER_CATEGORY",
    "GPROCESS": KEY + ", SD_PRO_DES, SD_APP_DES, SD_CHK_LV1, SD_CHK_LV2, G6_STAT_DD",
    "F4FEEITEM": KEY + ", FEEITEM_SEQ_NBR, REC_STATUS, GF_COD, GF_ITEM_STATUS_FLAG, GF_FEE",
    "X4PAYMENT_FEEITEM": KEY + ", FEEITEM_SEQ_NBR, FEE_ALLOCATION, REC_STATUS",
    "BPERMIT_DETAIL": KEY + ", BALANCE",
    "G6ACTION": KEY + ", REC_STATUS, G6_ACT_TYP, INSP_RESULT_TYPE, G6_STATUS, G6_COMPL_DD, G6_ACT_NUM",
    "XAPP2REF": "SERV_PROV_CODE, B1_MASTER_ID1, B1_MASTER_ID2, B1_MASTER_ID3, B1_PER_ID1, B1_PER_ID2, B1_PER_ID3, REC_STATUS",
    "BWORKDES": KEY + ", B1_WORK_DESC",
}
NUMERIC = {"GF_FEE", "FEE_ALLOCATION", "BALANCE", "G6_ACT_NUM", "FEEITEM_SEQ_NBR"}


def _ci(a, b):
    a, b = a.rstrip(" ").casefold(), b.rstrip(" ").casefold()
    return (a > b) - (a < b)


def connect():
    db = sqlite3.connect(":memory:")
    db.create_collation("CI", _ci)
    for table, cols in TABLES.items():
        spec = ", ".join(c + (" NUMERIC" if c in NUMERIC else " TEXT COLLATE CI") for c in cols.split(", "))
        db.execute("CREATE TABLE %s (%s)" % (table, spec))
    return db


def unwrap(sql):
    """The query inside remote_batch / remote_count (EXEC ... AT ERDBPROD)."""
    m = re.match(r"\s*DECLARE @q nvarchar\(max\) = N'(.*)';\s*EXEC \(@q\) AT ERDBPROD;\s*$", sql, re.S)
    if not m:
        m = re.match(r"\s*EXEC \('(.*)'\) AT ERDBPROD\s*$", sql, re.S)
    if not m:
        raise ValueError("not a remote batch or count")
    return m.group(1).replace("''", "'")


def _close(text, start):
    """Index of the parenthesis closing the one at text[start]."""
    depth, i, quoted = 0, start, False
    while i < len(text):
        ch = text[i]
        if ch == "'":
            quoted = not quoted
        elif not quoted:
            if ch == "(":
                depth += 1
            elif ch == ")":
                depth -= 1
                if depth == 0:
                    return i
        i += 1
    raise ValueError("unbalanced parenthesis at %d" % start)


def _split_top(text, sep=","):
    parts, depth, quoted, last = [], 0, False, 0
    for i, ch in enumerate(text):
        if ch == "'":
            quoted = not quoted
        elif not quoted:
            depth += ch == "("
            depth -= ch == ")"
            if ch == sep and depth == 0:
                parts.append(text[last:i])
                last = i + 1
    parts.append(text[last:])
    return [p.strip() for p in parts]


def _top_level(text, word):
    """Position of `word` at parenthesis depth 0 in text, or -1."""
    depth, quoted = 0, False
    for i, ch in enumerate(text):
        if ch == "'":
            quoted = not quoted
        elif not quoted:
            depth += ch == "("
            depth -= ch == ")"
            if depth == 0 and text.startswith(word, i):
                return i
    return -1


def _wrap_isnull(sql):
    out, i = [], 0
    while True:
        j = sql.find("ISNULL(", i)
        if j < 0:
            out.append(sql[i:])
            return "".join(out)
        k = _close(sql, j + len("ISNULL"))
        inner = _wrap_isnull(sql[j + len("ISNULL("):k])
        out.append(sql[i:j] + "(IFNULL(" + inner + ") COLLATE CI)")
        i = k + 1


def _top1(sql):
    """(SELECT TOP 1 ...) -> ((SELECT ... LIMIT 1) COLLATE CI)."""
    while True:
        j = sql.find("(SELECT TOP 1 ")
        if j < 0:
            return sql
        k = _close(sql, j)
        body = sql[j + len("(SELECT TOP 1 "):k]
        sql = sql[:j] + "((SELECT " + body + " LIMIT 1) COLLATE CI)" + sql[k + 1:]


def _apply_subqueries(sql):
    """Every OUTER APPLY (...) AS x becomes scalar subqueries for x.col."""
    while True:
        j = sql.rfind("OUTER APPLY (")
        if j < 0:
            return sql
        k = _close(sql, j + len("OUTER APPLY "))
        m = re.match(r"\s*AS (\w+)", sql[k + 1:])
        alias = m.group(1)
        body = sql[j + len("OUTER APPLY ("):k].strip()
        sql = sql[:j] + sql[k + 1 + m.end():]
        top = body.startswith("SELECT TOP 1 ")
        body = body[len("SELECT TOP 1 " if top else "SELECT "):]
        cut = _top_level(body, "FROM ")
        cols, rest = _split_top(body[:cut]), body[cut:]
        for col in cols:
            mm = re.match(r"(.*?)(?:\s+AS\s+(\w+))?$", col, re.S)
            expr, name = mm.group(1).strip(), mm.group(2) or mm.group(1).strip().split(".")[-1]
            scalar = "((SELECT %s %s%s) COLLATE CI)" % (expr, rest, " LIMIT 1" if top else "")
            sql = re.sub(r"\b%s\.%s\b" % (alias, name), lambda _m: scalar, sql)
        if re.search(r"\b%s\.\w" % alias, sql):
            raise ValueError("%s reads a column its OUTER APPLY does not return" % alias)


def _stuff_lists(sql):
    while True:
        j = sql.find("STUFF((SELECT '|' + ")
        if j < 0:
            return sql
        k = _close(sql, j + len("STUFF"))
        inner_start = j + len("STUFF(")
        inner_end = _close(sql, inner_start)
        select = sql[inner_start + 1:inner_end]
        if not sql[inner_end:k].startswith(").value('.', 'nvarchar(max)'), 1, 1, ''"):
            raise ValueError("unexpected STUFF shape")
        select = select[len("SELECT '|' + "):]
        cut = _top_level(select, "FROM ")
        entry, rest = select[:cut].strip(), select[cut:]
        rest = rest[:rest.index("FOR XML PATH('')")].rstrip().rstrip(",")
        entry = entry.replace(" + ", " || ")
        sql = sql[:j] + "(SELECT group_concat(e, '|') FROM (SELECT %s AS e %s))" % (entry, rest) + sql[k + 1:]


def translate(sql):
    """SQLite text for a CO query (remote_batch or remote_count)."""
    text = unwrap(sql)
    text = re.sub(r"--[^\n]*", "", text)
    text = text.replace("SET NOCOUNT ON;", "").replace("dbo.", "").replace("COUNT_BIG(", "COUNT(")
    if "OUTER APPLY (" in text and "AS ad" in text:
        j = text.index("OUTER APPLY (", text.index("LEFT JOIN BWORKDES"))
        k = _close(text, j + len("OUTER APPLY "))
        m = re.match(r"\s*AS ad\b", text[k + 1:])
        text = text[:j] + text[k + 1 + m.end():]
        text = text.replace("ad.AddrLine", "NULL")
    text = re.sub(r"CONVERT\(varchar\(10\), ([\w.]+), 23\)", r"substr(\1, 1, 10)", text)
    text = text.replace("NCHAR(", "CHAR(").replace("LIKE '%[|~]%'", "GLOB '*[|~]*'")
    text = _stuff_lists(text)
    text = _apply_subqueries(text)
    text = _top1(text)
    text = _wrap_isnull(text)
    if re.search(r"\b(TOP|APPLY|ISNULL|CONVERT|STUFF)\b", text):
        raise ValueError("untranslated SQL Server syntax remains")
    return text.strip().rstrip(";")


def rows(db, sql):
    """The query's rows as dicts (column name -> value)."""
    cur = db.execute(translate(sql))
    names = [d[0] for d in cur.description]
    return [dict(zip(names, r)) for r in cur.fetchall()]


def members(db, count_sql):
    """The full parent keys a COUNT probe counts (SELECT COUNT -> the keys)."""
    text = translate(count_sql)
    if not text.startswith("SELECT COUNT(*) FROM B1PERMIT AS A"):
        raise ValueError("not a count over B1PERMIT AS A")
    text = "SELECT A.SERV_PROV_CODE, A.B1_PER_ID1, A.B1_PER_ID2, A.B1_PER_ID3" + text[len("SELECT COUNT(*)"):]
    return sorted(db.execute(text).fetchall())
