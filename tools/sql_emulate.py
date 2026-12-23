"""Run a registered SQL Server query on SQLite (decision verification; development only).

The decision audits (CO2 7.29, DV1 onward) run the query text the
server ships, not a hand-written copy of it, on synthetic Accela tables.
This module is the shared, mechanical translation from that T-SQL into
SQLite. It translates only the constructs the registered queries use and
raises ValueError on anything it does not recognise, so a new construct
fails loudly instead of being read some other way:

  - the batch inside remote_batch / remote_count (EXEC ... AT ERDBPROD), or
    with local=True a query run on the daily copy itself (ACTIVE_WORKFLOW_SQL);
  - several statements: SELECT ... INTO #t (also after WITH ...) becomes
    CREATE TEMP TABLE tmp_t AS [WITH ...] SELECT ...; SET NOCOUNT ON, CREATE
    [UNIQUE] CLUSTERED INDEX and DROP TABLE #t are dropped (they change no
    answer);
  - CROSS APPLY (SELECT expr AS name) AS x, with no FROM (one row always),
    becomes the expression itself wherever x.name is read; CROSS APPLY
    (SELECT TOP 1 ... FROM ...) becomes the OUTER APPLY below, and the row
    is kept only when that SELECT finds a row (EXISTS in the same WHERE);
    CROSS APPLY (SELECT MAX(...) ... FROM ...) with only aggregates and no
    GROUP BY always yields one row, so it reads as that OUTER APPLY;
    any other CROSS APPLY is refused;
  - a parameterized batch (EXEC (@q, @p_x) AT ...) keeps its ? markers,
    bound to the values rows() is given; SELECT TOP (n) becomes LIMIT n;
  - DATEADD(day|month|year, n, d) becomes date(d, 'n days'), compared as
    text with the stored 'YYYY-MM-DD[ hh:mm:ss]' values;
  - GETDATE() is a fixed clock the caller gives (refused without one);
  - OUTER APPLY (SELECT [TOP 1] cols [FROM ...]) AS x becomes one correlated
    scalar subquery per x.col that the query reads;
  - STUFF((SELECT 'sep' + e FROM ... ORDER BY ... FOR XML PATH(''), TYPE)
    .value(...), 1, len(sep), '') becomes group_concat over the same rows;
  - STRING_AGG(e, sep) WITHIN GROUP (ORDER BY o) becomes SQLite's
    string_agg(e, sep ORDER BY o) (SQLite 3.44 or newer); without WITHIN
    GROUP its order is undefined, so it is refused;
  - an ordered TOP 1 whose ORDER BY names an outer query's column computes
    its order terms in an inner SELECT (SQLite before 3.53 refuses the
    outer column there);
  - ISNULL, TOP 1, CONVERT(varchar(10), x, 23), CONVERT(varchar(n), x),
    CAST(x AS varchar(n)), LEFT(x, n), "+" between strings (refused next to
    a number), dbo. and COUNT_BIG get their SQLite spelling; so do LEN,
    N'...' literals, CAST(x AS nvarchar(n|max)) and CAST(x AS decimal(p, s));
  - DECLARE @d date = ? (the route and actuals queries, DV6) binds one
    parameter that the batch reads as @d: each @d becomes a numbered ?N and
    DATEADD(day, n, @d) becomes date(?N, 'n days'); any other @variable is
    refused.

Madison's database compares text without regard to case or trailing spaces
(a case-insensitive SQL Server collation). Tables made by connect() use the
"CI" collation, which does the same, and every translated ISNULL and scalar
subquery is given it. The street address (an OUTER APPLY over B3ADDRES
named ad) is returned as NULL unless rows() is given address=True (the
route answer, DV6, where the address groups same-site stops).

Known differences, none of which a decision reads: CONVERT(varchar, 12.50)
is '12.50' on SQL Server and '12.5' here (the page reads both as 12.5); the
order of a STUFF list follows its ORDER BY on both; CAST(x AS decimal(p, s))
keeps no scale here (800000.00 reads back as 800000, the same number).

It proves what the query text decides on these tables. It does NOT prove
SQL Server will compile or plan it, or that Madison's tables hold these
columns; that is the city-PC run.
"""

import re
import sqlite3


def _ci(a, b):
    a, b = a.rstrip(" ").casefold(), b.rstrip(" ").casefold()
    return (a > b) - (a < b)


def connect(tables, numeric=()):
    """An in-memory database with one table per entry: {name: "COL, COL"}."""
    db = sqlite3.connect(":memory:")
    db.create_collation("CI", _ci)
    for table, cols in tables.items():
        spec = ", ".join(c + (" NUMERIC" if c in numeric else " TEXT COLLATE CI") for c in cols.split(", "))
        db.execute("CREATE TABLE %s (%s)" % (table, spec))
    return db


def insert(db, table, row):
    db.execute("INSERT INTO %s VALUES (%s)" % (table, ",".join("?" * len(row))), row)


def unwrap(sql, local=False):
    """The query inside remote_batch / remote_count (EXEC ... AT ERDBPROD).
    local: a query run on the daily copy itself (ACTIVE_WORKFLOW_SQL), read
    as it is; it must not name the linked server."""
    if local:
        if "ERDBPROD" in sql or "EXEC" in sql:
            raise ValueError("a local query names the linked server")
        return sql
    m = re.match(r"\s*DECLARE @q nvarchar\(max\) = N'(.*)';\s*EXEC \(@q(?:, @p_\w+)*\) AT ERDBPROD;\s*$", sql, re.S)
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


def _first_row(body):
    """'expr FROM ... ORDER BY t1, t2 DESC' -> SQLite text for its first row.
    The order terms are computed in an inner SELECT: SQLite before 3.53
    refuses an outer query's column in a correlated subquery's ORDER BY
    ("no such column"), which a correlated SELECT TOP 1 always has."""
    order = _top_level(body, "ORDER BY")
    if order < 0:
        return "SELECT " + body.rstrip() + " LIMIT 1"
    cut = _top_level(body, "FROM ")
    if cut < 0 or cut > order:
        raise ValueError("an ordered SELECT TOP 1 without FROM")
    own = set(re.findall(r"\b(?:FROM|JOIN)\s+[\w.]+\s+(?:AS\s+)?(\w+)", body[cut:order]))
    if set(re.findall(r"\b(\w+)\.\w", body[order:])) <= own:
        # Only its own tables: no inward move (an extra level can overflow
        # the fixed parser stack of SQLite before 3.46 in a deep query).
        return "SELECT " + body.rstrip() + " LIMIT 1"
    names, outer = ["%s AS v_" % body[:cut].strip()], []
    for n, term in enumerate(_split_top(body[order + len("ORDER BY"):])):
        m = re.match(r"(.*?)(\s+(?:ASC|DESC))?$", term, re.S)
        names.append("%s AS o_%d" % (m.group(1).strip(), n))
        outer.append("o_%d%s" % (n, m.group(2) or ""))
    return "SELECT v_ FROM (SELECT %s %s) ORDER BY %s LIMIT 1" % (
        ", ".join(names), body[cut:order].strip(), ", ".join(outer))


def _top1(sql):
    """(SELECT TOP 1 ...) -> ((SELECT ... LIMIT 1) COLLATE CI)."""
    while True:
        j = sql.find("(SELECT TOP 1 ")
        if j < 0:
            return sql
        k = _close(sql, j)
        body = sql[j + len("(SELECT TOP 1 "):k]
        sql = sql[:j] + "((" + _first_row(body) + ") COLLATE CI)" + sql[k + 1:]


def _columns(body):
    """[(expression, name)] of a select list."""
    out = []
    for col in _split_top(body):
        m = re.match(r"(.*?)(?:\s+AS\s+(\w+))?$", col, re.S)
        out.append((m.group(1).strip(), m.group(2) or m.group(1).strip().split(".")[-1]))
    return out


def _drop_address(sql, address=False):
    """The street-line OUTER APPLY (over B3ADDRES, alias ad) reads as NULL,
    unless address: then it is translated like any other OUTER APPLY (DV6:
    the route stops' address and grid coordinates are decisions there)."""
    if address:
        return sql
    j = 0
    while True:
        j = sql.find("OUTER APPLY (", j)
        if j < 0:
            return sql
        k = _close(sql, j + len("OUTER APPLY "))
        m = re.match(r"\s*AS ad\b", sql[k + 1:])
        if m and "B3ADDRES" in sql[j:k]:
            sql = re.sub(r"\bad\.\w+", "NULL", sql[:j] + sql[k + 1 + m.end():])
        else:
            j = k


def _scope_end(sql, j):
    """Where the query level that holds position j ends: the parenthesis
    closing it, or the end of the statement."""
    depth, quoted = 0, False
    for i in range(j, len(sql)):
        ch = sql[i]
        if ch == "'":
            quoted = not quoted
        elif not quoted:
            if ch == "(":
                depth += 1
            elif ch == ")":
                if depth == 0:
                    return i
                depth -= 1
    return len(sql)


def _require_row(sql, j, exists):
    """Add `exists` to the WHERE of the query level at position j (a CROSS
    APPLY drops the rows it finds nothing for)."""
    end = _scope_end(sql, j)
    level = sql[j:end]
    cut = min([x for x in (_top_level(level, "ORDER BY"), _top_level(level, "GROUP BY")) if x >= 0] or [len(level)])
    where = _top_level(level[:cut], "WHERE ")
    if where >= 0:
        body = level[where + len("WHERE "):cut].rstrip()
        level = level[:where] + "WHERE " + exists + " AND (" + body + ")\n" + level[cut:]
    else:
        level = level[:cut].rstrip() + "\nWHERE " + exists + "\n" + level[cut:]
    return sql[:j] + level + sql[end:]


def _cross_apply(sql):
    """CROSS APPLY (SELECT expr AS name) AS x -> expr wherever x.name is read.
    CROSS APPLY (SELECT TOP 1 cols FROM ...) AS x -> an OUTER APPLY of the
    same rows, and the row is kept only when that SELECT finds one."""
    while True:
        j = sql.find("CROSS APPLY (")
        if j < 0:
            return sql
        k = _close(sql, j + len("CROSS APPLY "))
        m = re.match(r"\s*AS (\w+)", sql[k + 1:])
        if not m:
            raise ValueError("CROSS APPLY without an alias")
        alias, body = m.group(1), re.sub(r"^SELECT\s+", "SELECT ", sql[j + len("CROSS APPLY ("):k].strip())
        if body.startswith("SELECT TOP 1 ") and _top_level(body, "FROM ") >= 0:
            rest = body[_top_level(body, "FROM "):]
            order = _top_level(rest, "ORDER BY")
            exists = "EXISTS (SELECT 1 %s)" % (rest[:order] if order >= 0 else rest).strip()
            sql = sql[:j] + "OUTER APPLY (" + body + ") AS " + alias + sql[k + 1 + m.end():]
            sql = _require_row(sql, j, exists)
            continue
        if body.startswith("SELECT ") and _top_level(body, "FROM ") >= 0 and _top_level(body, "GROUP BY") < 0 \
                and all(re.match(r"(MAX|MIN|COUNT|SUM)\(", e) for e, _ in
                        _columns(body[len("SELECT "):_top_level(body, "FROM ")])):
            # Only aggregates and no GROUP BY: always exactly one row (NULL
            # when nothing matches), so it reads as an OUTER APPLY.
            sql = sql[:j] + "OUTER APPLY (" + body + ") AS " + alias + sql[k + 1 + m.end():]
            continue
        if not body.startswith("SELECT ") or _top_level(body, "FROM ") >= 0:
            raise ValueError("unsupported CROSS APPLY %s: only a SELECT without FROM, SELECT TOP 1 or one aggregate row is translated" % alias)
        sql = sql[:j] + sql[k + 1 + m.end():]
        for expr, name in _columns(body[len("SELECT "):]):
            # A bare select-list entry keeps its column name.
            sql = re.sub(r"(?<=[,\s])%s\.%s(?=\s*(?:,|\bINTO\b|\bFROM\b))" % (alias, name),
                         lambda _m: "(" + expr + ") AS " + name, sql)
            sql = re.sub(r"\b%s\.%s\b" % (alias, name), lambda _m: "(" + expr + ")", sql)
        if re.search(r"\b%s\.\w" % alias, sql):
            raise ValueError("%s reads a column its CROSS APPLY does not return" % alias)


def _apply_subqueries(sql):
    """Every OUTER APPLY (...) AS x becomes scalar subqueries for x.col."""
    while True:
        j = sql.rfind("OUTER APPLY (")
        if j < 0:
            return sql
        k = _close(sql, j + len("OUTER APPLY "))
        m = re.match(r"\s*AS (\w+)", sql[k + 1:])
        if not m:
            raise ValueError("OUTER APPLY without an alias")
        alias = m.group(1)
        body = sql[j + len("OUTER APPLY ("):k].strip()
        sql = sql[:j] + sql[k + 1 + m.end():]
        top = body.startswith("SELECT TOP 1 ")
        if not top and not body.startswith("SELECT "):
            raise ValueError("unsupported OUTER APPLY %s" % alias)
        body = body[len("SELECT TOP 1 " if top else "SELECT "):]
        cut = _top_level(body, "FROM ")
        cols, rest = (body[:cut], body[cut:]) if cut >= 0 else (body, "")
        for expr, name in _columns(cols):
            scalar = "((%s) COLLATE CI)" % (_first_row(expr + " " + rest) if top else "SELECT %s %s" % (expr, rest))
            # A bare select-list entry keeps its column name.
            sql = re.sub(r"(?<=[,\s])%s\.%s(?=\s*(?:,|\bINTO\b|\bFROM\b))" % (alias, name),
                         lambda _m: scalar + " AS " + name, sql)
            sql = re.sub(r"\b%s\.%s\b" % (alias, name), lambda _m: scalar, sql)
        if re.search(r"\b%s\.\w" % alias, sql):
            raise ValueError("%s reads a column its OUTER APPLY does not return" % alias)


def _stuff_lists(sql):
    while True:
        m = re.search(r"STUFF\(\(\s*SELECT '([^']*)' \+ ", sql)
        if not m:
            if "STUFF(" in sql:
                raise ValueError("unexpected STUFF shape")
            return sql
        j, sep = m.start(), m.group(1)
        k = _close(sql, j + len("STUFF"))
        inner_start = j + len("STUFF(")
        inner_end = _close(sql, inner_start)
        select = sql[inner_start + 1:inner_end].strip()
        if not sql[inner_end:k].startswith(").value('.', 'nvarchar(max)'), 1, %d, ''" % len(sep)):
            raise ValueError("unexpected STUFF shape")
        select = select[len("SELECT '%s' + " % sep):]
        cut = _top_level(select, "FROM ")
        entry, rest = select[:cut].strip(), select[cut:]
        rest = rest[:rest.index("FOR XML PATH('')")].rstrip().rstrip(",")
        entry = entry.replace(" + ", " || ")
        sql = sql[:j] + "(SELECT group_concat(e, '%s') FROM (SELECT %s AS e %s))" % (sep, entry, rest) + sql[k + 1:]


def _convert(sql):
    sql = re.sub(r"CONVERT\(varchar\(10\), ([\w.]+), 23\)", r"substr(\1, 1, 10)", sql)
    sql = re.sub(r"\bAS n?varchar\((?:\d+|max)\)\)", "AS TEXT)", sql)
    # CAST(x AS decimal(p,s)): SQLite keeps the number without its scale
    # (800000.00 reads back as 800000); the readers parse both.
    sql = re.sub(r"\bAS decimal\(\d+,\s*\d+\)\)", "AS NUMERIC)", sql)
    sql = re.sub(r"\bLEN\(", "length(", sql)
    while True:
        m = re.search(r"\bLEFT\(", sql)
        if not m:
            break
        k = _close(sql, m.end() - 1)
        parts = _split_top(sql[m.end():k])
        if len(parts) != 2 or not re.match(r"\d+$", parts[1]):
            raise ValueError("unsupported LEFT: %s" % sql[m.start():k + 1])
        sql = sql[:m.start()] + "substr(%s, 1, %s)" % (parts[0], parts[1]) + sql[k + 1:]
    # STRING_AGG(e, sep) WITHIN GROUP (ORDER BY o) -> SQLite 3.44+ string_agg.
    while True:
        m = re.search(r"\bSTRING_AGG\(", sql)
        if not m:
            break
        k = _close(sql, m.end() - 1)
        w = re.match(r"\s*WITHIN GROUP \(ORDER BY ", sql[k + 1:])
        if not w:
            raise ValueError("STRING_AGG without WITHIN GROUP (ORDER BY ...): its order is not defined")
        e = _close(sql, k + 1 + w.end() - len("(ORDER BY ") )
        order = sql[k + 1 + w.end():e]
        sql = sql[:m.start()] + "string_agg(%s ORDER BY %s)" % (sql[m.end():k], order) + sql[e + 1:]
    while True:
        m = re.search(r"CONVERT\(n?varchar\(\d+\), ", sql)
        if not m:
            return sql
        k = _close(sql, m.start() + len("CONVERT"))
        inner = sql[m.end():k]
        if len(_split_top(inner)) != 1:
            raise ValueError("unsupported CONVERT style: %s" % sql[m.start():k + 1])
        sql = sql[:m.start()] + "CAST(" + inner + " AS TEXT)" + sql[k + 1:]


def _string_plus(sql):
    if re.search(r"(?<![\w.'])\d+(?:\.\d+)?\s*\+|\+\s*\d", sql):
        raise ValueError("'+' next to a number: numeric addition is not translated")
    return re.sub(r" \+(?=\s)", " ||", sql)     # also at the end of a line (LAND_USE_LIVE_SQL's street line)


def _statements(text):
    """Top-level statements of a batch (split on ; outside quotes and brackets)."""
    out = _split_top(text, ";")
    return [s for s in out if s]


def _clock(text, now):
    """GETDATE() is the case's fixed clock (never the computer's)."""
    if "GETDATE()" not in text:
        return text
    if not now:
        raise ValueError("the query reads GETDATE(): give a fixed clock")
    return text.replace("CAST(GETDATE() AS date)", "'%s'" % now[:10]).replace("GETDATE()", "'%s'" % now)


def _dateadd(text):
    """DATEADD(day|month|year, n, d) on a date literal or column -> SQLite
    date(d, 'n days'); any other DATEADD is left and refused below."""
    return re.sub(r"DATEADD\((day|month|year), (-?\d+), ('[^']*'|[\w.]+)\)",
                  lambda m: "date(%s, '%d %ss')" % (m.group(3), int(m.group(2)), m.group(1)), text)


def _limit(text):
    """A statement's own SELECT TOP (n) ... -> SELECT ... LIMIT n (TOP 1 inside
    it is left to _top1; any other TOP is refused as untranslated)."""
    m = re.match(r"((?:CREATE TEMP TABLE \w+ AS )?SELECT )TOP \((\d+)\) ", text)
    if not m:
        return text
    return m.group(1) + text[m.end():].rstrip() + "\nLIMIT " + m.group(2)


def _expression(text, address=False):
    text = re.sub(r"\bSELECT\s+TOP 1\s+", "SELECT TOP 1 ", text)
    text = _limit(text)
    text = _dateadd(text)
    text = _drop_address(text, address)
    text = re.sub(r"(?<![\w'])N'", "'", text)
    text = _convert(text)
    text = text.replace("NCHAR(", "CHAR(").replace("LIKE '%[|~]%'", "GLOB '*[|~]*'")
    text = _stuff_lists(text)
    text = _cross_apply(text)
    text = _apply_subqueries(text)
    text = _top1(text)
    text = _wrap_isnull(text)
    text = _string_plus(text)
    # Quoted text is data (the street line's ", #" before a unit), not syntax.
    if re.search(r"\b(TOP|APPLY|ISNULL|CONVERT|STUFF|INTO|NOLOCK|PIVOT|MERGE|DATEADD|DATEDIFF)\b|#|FOR XML",
                 re.sub(r"'[^']*'", "''", text)):
        raise ValueError("untranslated SQL Server syntax remains")
    return text


def translate_batch(sql, now=None, local=False, address=False):
    """The SQLite statements for a registered remote query, in order. now:
    the fixed clock ('YYYY-MM-DD HH:MM:SS') a query that reads GETDATE() needs.
    local: a query on the daily copy (unwrap). address: translate the
    street-line OUTER APPLY instead of reading it as NULL."""
    text = _clock(unwrap(sql, local), now)
    text = re.sub(r"--[^\n]*", "", text)
    text = text.replace("dbo.", "").replace("COUNT_BIG(", "COUNT(")
    out, made, declared = [], set(), []
    for stmt in _statements(text):
        m = re.match(r"DECLARE @(\w+) date = \?$", stmt)
        if m:
            # A bound date parameter (DECLARE @d date = ?): each later @d
            # reads the same bound value, SQLite's numbered ?N.
            declared.append(m.group(1))
            continue
        for n, name in enumerate(declared, start=1):
            stmt = re.sub(r"@%s\b" % name, "?%d" % n, stmt)
            stmt = re.sub(r"DATEADD\(day, (-?\d+), \?%d\)" % n,
                          lambda d: "date(?%d, '%d days')" % (n, int(d.group(1))), stmt)
        if stmt == "SET NOCOUNT ON" or re.match(r"CREATE (?:UNIQUE )?CLUSTERED INDEX \w+ ON #\w+ \([\w, ]+\)$", stmt) \
                or re.match(r"DROP TABLE #\w+$", stmt):
            continue
        if not stmt.startswith(("SELECT ", "WITH ")):
            raise ValueError("unsupported statement: %s" % stmt.split("\n")[0][:60])
        into = _top_level(stmt, "INTO #")
        if into >= 0:
            m = re.match(r"INTO #(\w+)\s+", stmt[into:])
            stmt = "CREATE TEMP TABLE tmp_%s AS %s %s" % (m.group(1), stmt[:into].rstrip(), stmt[into + m.end():])
            made.add(m.group(1))
        unknown = set(re.findall(r"#(\w+)", stmt)) - made
        if unknown:
            raise ValueError("untranslated: temporary table #%s is read before it is made" % sorted(unknown)[0])
        stmt = re.sub(r"#(\w+)", r"tmp_\1", stmt)
        if re.search(r"@\w", stmt):
            raise ValueError("untranslated: a variable is read that no DECLARE ... = ? binds")
        out.append(_expression(stmt, address).strip())
    if not out or out[-1].startswith("CREATE "):
        raise ValueError("the batch returns no rows")
    return out


def translate(sql, now=None):
    """SQLite text for a one-statement query (remote_batch or remote_count)."""
    out = translate_batch(sql, now)
    if len(out) != 1:
        raise ValueError("a batch of %d statements: use rows()" % len(out))
    return out[0]


def _markers(stmt):
    """How many values a statement binds: plain ? markers, or numbered ?N."""
    numbered = set(re.findall(r"\?(\d+)", stmt))
    plain = len(re.findall(r"\?(?!\d)", stmt))
    if numbered and plain:
        raise ValueError("both plain and numbered ? markers")
    return max(int(n) for n in numbered) if numbered else plain


def rows(db, sql, now=None, params=(), local=False, address=False):
    """The query's rows as dicts (column name -> value). Temporary tables a
    batch makes are dropped afterwards, as the batch itself drops them.
    params: the bound values of a parameterized query's ? markers, in order
    (bound by SQLite, never pasted into the text)."""
    stmts = translate_batch(sql, now, local, address)
    made = []
    try:
        for stmt in stmts[:-1]:
            db.execute(stmt)
            made.append(re.match(r"CREATE TEMP TABLE (\w+)", stmt).group(1))
        if _markers(stmts[-1]) != len(params):
            raise ValueError("the query has %d ? markers and %d values" % (_markers(stmts[-1]), len(params)))
        cur = db.execute(stmts[-1], tuple(params))
        names = [d[0] for d in cur.description]
        return [dict(zip(names, r)) for r in cur.fetchall()]
    finally:
        for name in made:
            db.execute("DROP TABLE IF EXISTS %s" % name)


KEY_SELECT = "SELECT A.SERV_PROV_CODE, A.B1_PER_ID1, A.B1_PER_ID2, A.B1_PER_ID3"


def members(db, count_sql, now=None):
    """The full parent keys a COUNT probe counts. Two shapes are read: a
    count over B1PERMIT AS A (first or joined), and a count of SELECT DISTINCT
    parent keys."""
    text = translate(count_sql, now)
    distinct = "SELECT COUNT(*) FROM (" + KEY_SELECT.replace("SELECT ", "SELECT DISTINCT ")
    if text.startswith("SELECT COUNT(*) FROM ") and not text.startswith(distinct) \
            and re.search(r"\bJOIN B1PERMIT AS A\b|^SELECT COUNT\(\*\) FROM B1PERMIT AS A\b", text):
        text = KEY_SELECT + text[len("SELECT COUNT(*)"):]
    elif text.startswith("SELECT COUNT(*) FROM (" + KEY_SELECT.replace("SELECT ", "SELECT DISTINCT ")) \
            and text.endswith(") AS permits"):
        text = text[len("SELECT COUNT(*) FROM ("):-len(") AS permits")]
    else:
        raise ValueError("not a count of parent permits")
    return sorted(db.execute(text).fetchall())


def count(db, count_sql, now=None):
    """What a COUNT probe returns."""
    return db.execute(translate(count_sql, now)).fetchone()[0]
