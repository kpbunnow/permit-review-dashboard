"""The issued-permit summary (roadmap S1, 6.10): its fixed query, count probe
and page agreement.

The population test runs the query's own FROM/WHERE text on synthetic
SQLite, substituting only the T-SQL date expression. It proves predicate
semantics and probe parity, not SQL Server access, execution plans or real
staff acceptance (docs/SQL_INTAKE_S1_ISSUED_SUMMARY.md, item 6).
"""
import no_city; no_city.on()  # no test may reach a city server
import os
import re
import sqlite3
import unittest
from unittest import mock

import report_scripts as rs
import serve_dashboard as sd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TSQL_WINDOW = "DATEADD(day, -7305, CAST(GETDATE() AS date))"   # 7.85: twenty years


class IssuedQueryTextTests(unittest.TestCase):
    def test_read_only_live_and_fixed(self):
        sql = rs.ISSUED_SQL
        self.assertTrue(sql.rstrip().endswith("EXEC (@q) AT ERDBPROD;"))
        self.assertIn(rs.remote_text(rs.ISSUED_CANDIDATE_FROM_SQL), sql)
        for word in ("INSERT", "UPDATE ", "DELETE", "MERGE", "DROP", "EXEC (@q,", "INTO #"):
            self.assertNotIn(word, sql.upper() if word.isupper() else sql, word)
        self.assertEqual(sd._SQL_REPORTS["issued"]["linked"], "ERDBPROD")

    def test_the_verified_fields_and_population(self):
        shared = rs.ISSUED_CANDIDATE_FROM_SQL
        # 6.11: the completed Permit Issuance task's "Issued" date, not
        # BPERMIT_DETAIL.FIRST_ISSUED_DATE (not written on the live server
        # since 2010; 6.10 listed nothing).
        self.assertNotIn("FIRST_ISSUED_DATE", rs.ISSUED_SQL)
        self.assertIn("G.SD_PRO_DES = 'Permit Issuance' AND G.SD_APP_DES IN ('Issued','Re-Issue Permit')", shared)
        # 7.87 (D-126): one definition of an issued permit; nothing reads "Issued" alone.
        for name in ("ISSUED_SQL", "ISSUANCE_SQL", "INTAKE_SQL", "CO_SQL", "CO_CONTACTS_SQL", "ISSUED_INSPECTIONS_SQL"):
            self.assertNotRegex(getattr(rs, name), r"(?i)SD_APP_DES = '+Issued", name)
        self.assertFalse([n for n, sql in rs.DB_PROBES if re.search(r"(?i)SD_APP_DES = '+Issued", sql)])
        self.assertIn("G.SD_CHK_LV2 = 'Y'", shared)
        # 6.39: the window is applied to the task dates first (date-first search).
        self.assertIn("G.G6_STAT_DD >= " + TSQL_WINDOW, shared)
        self.assertIn("iss.IssuedDate < DATEADD(day, 1, CAST(GETDATE() AS date))", shared)
        self.assertIn("PD.B1_CLOSED_DATE IS NULL", shared)
        self.assertIn("A.B1_PER_TYPE IN ('Building','Zoning')", shared)
        self.assertIn("A.B1_APPL_STATUS NOT IN ('VOID','VOIDED')", shared)
        # The page's parser requires exactly the server's key columns.
        for column in sd.DATABASE_VIEWS["issued"]["required"] + sd.DATABASE_VIEWS["issued"]["columns"]:
            self.assertIn(" AS %s" % column, rs.ISSUED_SQL, column)

    def test_the_window_matches_the_page(self):
        with open(os.path.join(ROOT, "src", "js", "10-config.js"), encoding="utf-8") as fh:
            config = fh.read()
        days = int(re.search(r"ISSUED: \{[\s\S]*?WINDOW_DAYS:\s*(\d+)", config).group(1))
        self.assertEqual(days, 7306)
        # Today counts as one of the days.
        self.assertIn("DATEADD(day, -%d," % (days - 1), rs.ISSUED_CANDIDATE_FROM_SQL)
        self.assertIn("issued in the last %d days" % days, sd.DATABASE_VIEWS["issued"]["scope"])

    def test_bounded_and_probed(self):
        spec = sd.DATABASE_VIEWS["issued"]
        self.assertEqual(spec["payload"], sd.ISSUED_PAYLOAD_BUDGET)
        self.assertEqual(spec["probe"], "db_issued_live")
        self.assertIn("db_issued_live", dict(rs.DB_PROBES))


def clause_order_problems(sql):
    """JOIN / APPLY after WHERE (or GROUP BY / ORDER BY / HAVING) in the same
    SELECT: the 6.10/6.11 issued query's syntax error, which the count probe
    could not show. A remote batch (N'...') is unquoted first; strings and
    comments are removed; each parenthesis level and each SELECT or ; starts
    its own clause order."""
    match = re.search(r"N'(.*)\n';", sql, flags=re.S)
    text = match.group(1).replace("''", "'") if match else sql.replace("''", "'")
    text = re.sub(r"/\*.*?\*/", " ", text, flags=re.S)
    text = re.sub(r"--[^\n]*", " ", text)
    text = re.sub(r"'[^']*'", " ", text)
    problems, closed = [], [False]
    for token in re.findall(r"\(|\)|;|[A-Za-z_]+", text):
        upper = token.upper()
        if token == "(":
            closed.append(False)
        elif token == ")":
            if len(closed) > 1:
                closed.pop()
        elif upper == "SELECT" or token == ";":
            closed[-1] = False
        elif upper in ("WHERE", "GROUP", "ORDER", "HAVING"):
            closed[-1] = True
        elif upper in ("JOIN", "APPLY") and closed[-1]:
            problems.append(upper)
    return problems


class FixedQueryClauseOrderTests(unittest.TestCase):
    def test_no_join_after_where_in_any_fixed_query(self):
        names = [n for n in dir(rs) if n.endswith("_SQL") and isinstance(getattr(rs, n), str)]
        self.assertIn("ISSUED_SQL", names)
        for name in names:
            self.assertEqual(clause_order_problems(getattr(rs, name)), [], name)
        for name, sql in rs.DB_PROBES:
            self.assertEqual(clause_order_problems(sql), [], name)

    def test_every_quote_inside_a_remote_batch_is_doubled(self):
        # 6.12 shipped a comment quoting an error message ('LEFT') inside
        # N'...': the lone quote ended the batch string early, so the issued
        # query failed again with a syntax error. Every quote in a batch
        # body, comments included, must be doubled.
        checked = 0
        for name in [n for n in dir(rs) if n.endswith("_SQL") and isinstance(getattr(rs, n), str)]:
            match = re.search(r"N'(.*)\n';", getattr(rs, name), flags=re.S)
            if not match:
                continue
            checked += 1
            lone = re.findall(r"(?<!')'(?!')", match.group(1).replace("''", ""))
            self.assertEqual(lone, [], name)
        self.assertGreaterEqual(checked, 5)
        for name, sql in rs.DB_PROBES:
            if sql.startswith("EXEC ('"):
                inner = sql[len("EXEC ('"):-len("') AT ERDBPROD")]
                self.assertEqual(re.findall(r"'", inner.replace("''", "")), [], name)

    def test_the_checker_sees_the_6_10_mistake(self):
        bad = "SELECT a FROM t AS A WHERE A.x = 1 LEFT JOIN u ON u.id = A.id ORDER BY a"
        self.assertEqual(clause_order_problems(bad), ["JOIN"])
        # The 6.11 shape itself: candidates pasted straight into the SELECT.
        shipped = ("DECLARE @q nvarchar(max) = N'\nSELECT A.B1_ALT_ID AS RecordID\n"
                   + rs.remote_text(rs.ISSUED_CANDIDATE_FROM_SQL) + "\nLEFT JOIN dbo.BWORKDES AS BW ON BW.x = A.x\n"
                   "OUTER APPLY (SELECT TOP 1 y FROM v WHERE v.id = A.id ORDER BY y) AS ad\n"
                   "ORDER BY A.B1_ALT_ID;\n';\nEXEC (@q) AT ERDBPROD;")
        self.assertEqual(clause_order_problems(shipped), ["JOIN", "APPLY"])
        good = "SELECT a FROM (SELECT x FROM t WHERE x = 1) AS A LEFT JOIN u ON u.id = A.id OUTER APPLY (SELECT TOP 1 y FROM v WHERE v.id = A.id ORDER BY y) AS w ORDER BY a"
        self.assertEqual(clause_order_problems(good), [])


class IssuedPopulationTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.execute("ATTACH DATABASE ':memory:' AS dbo")
        self.db.executescript("""
          CREATE TABLE dbo.B1PERMIT (SERV_PROV_CODE TEXT, B1_PER_ID1 TEXT, B1_PER_ID2 TEXT, B1_PER_ID3 TEXT,
            REC_STATUS TEXT, B1_PER_GROUP TEXT, B1_PER_TYPE TEXT, B1_APPL_STATUS TEXT);
          CREATE TABLE dbo.BPERMIT_DETAIL (SERV_PROV_CODE TEXT, B1_PER_ID1 TEXT, B1_PER_ID2 TEXT, B1_PER_ID3 TEXT,
            B1_CLOSED_DATE TEXT);
          CREATE TABLE dbo.GPROCESS (SERV_PROV_CODE TEXT, B1_PER_ID1 TEXT, B1_PER_ID2 TEXT, B1_PER_ID3 TEXT,
            SD_PRO_DES TEXT, SD_APP_DES TEXT, SD_CHK_LV2 TEXT, G6_STAT_DD TEXT);
        """)
        self.shared = rs.ISSUED_CANDIDATE_FROM_SQL
        # 6.39: the date-first search is plain SQL (a grouped derived table
        # and joins), so SQLite runs it with only the dates translated.
        self.portable = self.dates(self.shared)
        # The 6.11-6.38 form, for the equivalence test. SQLite has no CROSS
        # APPLY: its inner SELECT becomes a correlated scalar subquery (one
        # value per permit either way).
        old = rs.ISSUED_CANDIDATE_PER_PERMIT_SQL
        match = re.search(r"CROSS APPLY \((SELECT MAX\(G\.G6_STAT_DD\) AS IssuedDate[\s\S]*?)\) AS iss\n", old)
        self.assertIsNotNone(match)
        self.old_portable = self.dates(old.replace(match.group(0), "").replace("iss.IssuedDate", "(%s)" % match.group(1)))

    @staticmethod
    def dates(sql):
        return sql.replace(TSQL_WINDOW, "date('now', '-7305 day')").replace(
            "DATEADD(day, 1, CAST(GETDATE() AS date))", "date('now', '+1 day')")

    def add(self, key, issued_days_ago=5, closed=False, kind="Building", group="Permitting",
            status="Issued", agency="MADISON", rec="A", detail=True, tasks=None):
        ids = (agency, key, "00", "01")
        self.db.execute("INSERT INTO dbo.B1PERMIT VALUES (?,?,?,?,?,?,?,?)", ids + (rec, group, kind, status))
        if detail:
            self.db.execute("INSERT INTO dbo.BPERMIT_DETAIL VALUES (?,?,?,?,?)",
                            ids + ("2026-01-01" if closed else None,))
        if tasks is None:
            tasks = [] if issued_days_ago is None else [("Permit Issuance", "Issued", "Y", issued_days_ago)]
        for task, task_status, done, days_ago in tasks:
            when = self.db.execute("SELECT date('now', ?)", ("-%d day" % days_ago,)).fetchone()[0]
            self.db.execute("INSERT INTO dbo.GPROCESS VALUES (?,?,?,?,?,?,?,?)",
                            ids + (task, task_status, done, when))

    def listed(self, portable=None):
        return sorted(r[0] for r in self.db.execute("SELECT A.B1_PER_ID1 " + (portable or self.portable)))

    def listed_with_dates(self, portable):
        return sorted(self.db.execute("SELECT A.B1_PER_ID1, iss.IssuedDate " + portable
                                      if portable is self.portable else
                                      "SELECT A.B1_PER_ID1, " + self._old_date_expr() + " " + portable))

    def _old_date_expr(self):
        match = re.search(r"CROSS APPLY \((SELECT MAX\(G\.G6_STAT_DD\) AS IssuedDate[\s\S]*?)\) AS iss\n",
                          rs.ISSUED_CANDIDATE_PER_PERMIT_SQL)
        return "(%s)" % match.group(1)

    def test_date_first_lists_the_same_permits_and_dates_as_the_old_form(self):
        """6.39: starting from the in-window Issued tasks changes speed only."""
        import random
        rng = random.Random(639)
        for n in range(400):
            tasks = []
            for _ in range(rng.randint(0, 4)):
                tasks.append((rng.choice(["Permit Issuance", "Permit Issuance", "Plan Review"]),
                              rng.choice(["Issued", "Issued", "Ready to Issue"]),
                              rng.choice(["Y", "Y", "N"]),
                              rng.choice([0, 1, 30, 400, 729, 730, 1097, 2193, 3653, 3654, 5000, 7304, 7305, 7306, 7307, 9000, -1, -5])))
            self.add("p%03d" % n, closed=rng.random() < 0.1, kind=rng.choice(["Building", "Zoning", "Fire"]),
                     status=rng.choice(["Issued", "VOID", None, "Finaled"]), rec=rng.choice(["A", "A", "I"]),
                     tasks=tasks)
        new, old = self.listed_with_dates(self.portable), self.listed_with_dates(self.old_portable)
        self.assertGreater(len(new), 20)   # enough listed permits to mean something
        self.assertEqual(new, old)

    def probe(self):
        query = dict(rs.DB_PROBES)["db_issued_live"]
        self.assertTrue(query.startswith("EXEC ('") and query.endswith("') AT ERDBPROD"))
        query = query[len("EXEC ('"):-len("') AT ERDBPROD")].replace("''", "'")
        self.assertIn(self.shared, query)
        return self.db.execute(query.replace(self.shared, self.portable).replace("COUNT_BIG", "COUNT")).fetchone()[0]

    def test_open_issued_building_and_zoning_permits_in_the_window(self):
        self.add("today", 0)
        self.add("edge", 7305)
        self.add("zoning", 30, kind="Zoning")
        self.add("old", 7306)
        self.add("closed", 5, closed=True)
        # 7.86 (D-124): the record status Closed is closed too, without a date.
        self.add("status-closed", 5, status="Closed")
        self.add("status-closed-spaces", 5, status=" CLOSED ")
        self.add("status-closed-long-ago", 6000, status="Closed")
        # 8.04 (D-141): so are Withdrawn and Revoked; Expired is not.
        self.add("withdrawn", 5, status="Withdrawn")
        self.add("withdrawn-spaces", 5, status=" WITHDRAWN ")
        self.add("revoked", 5, status="Revoked")
        self.add("expired", 5, status="Expired")
        self.add("never-issued", None)
        self.add("no-detail", detail=False)
        self.add("void", status="VOID")
        self.add("voided", status="VOIDED")
        self.add("null-status", status=None)
        self.add("inactive-record", rec="I")
        self.add("other-type", kind="Fire")
        self.add("other-group", group="Licenses")
        self.add("other-agency", agency="EXAMPLE")
        # Only a completed "Issued" Permit Issuance task counts, at its latest date.
        self.add("not-done", tasks=[("Permit Issuance", "Issued", "N", 5)])
        self.add("ready", tasks=[("Permit Issuance", "Ready to Issue", "Y", 5)])
        self.add("other-task", tasks=[("Plan Review", "Issued", "Y", 5)])
        self.add("reissued", tasks=[("Permit Issuance", "Issued", "Y", 200),
                                    ("Permit Issuance", "Issued", "Y", 10)])
        self.add("issued-long-ago", tasks=[("Permit Issuance", "Issued", "Y", 8000)])
        self.assertEqual(self.listed(), ["edge", "expired", "null-status", "reissued", "today", "zoning"])
        # The diagnostic counts exactly the listed population, once per permit.
        self.assertEqual(self.probe(), 6)

    def test_future_issuance_is_outside_the_window_and_probe(self):
        self.add('future'); self.add('today', 0)
        self.db.execute("UPDATE dbo.GPROCESS SET G6_STAT_DD = datetime('now','+1 day') WHERE B1_PER_ID1='future'")
        self.assertEqual(self.listed(), ['today']); self.assertEqual(self.probe(), 1)


if __name__ == "__main__":
    unittest.main()


class IssuedAssignedStaffTests(unittest.TestCase):
    """6.36: the record's Assigned to Staff (BPERMIT_DETAIL.B1_ASGN_STAFF, a
    user id) shown as a name from G3STAFFS. Only the name columns are read;
    the staff table also holds phone, email, login and PIN fields."""

    def test_reads_only_the_name(self):
        sql = rs.ISSUED_SQL
        self.assertIn("AS AssignedStaff", sql)
        self.assertIn("PD.B1_ASGN_STAFF", sql)
        self.assertIn("FROM dbo.G3STAFFS AS S", sql)
        self.assertIn("S.USER_NAME = A.B1_ASGN_STAFF OR S.GA_USER_ID = A.B1_ASGN_STAFF", sql)
        for field in ("GA_EMAIL", "GA_EMPLOY_PH", "GA_IVR", "GA_PASSWORD", "GA_ID_NUM", "GA_FAX",
                      "GA_RATE", "S.*", "SELECT *"):
            self.assertNotIn(field, sql, field)
        # One staff row at most per permit, so the grain stays one row per permit.
        self.assertIn("SELECT TOP 1", sql)

    def test_assignment_is_probed_by_counts(self):
        probes = dict(rs.DB_PROBES)
        for name in ("db_issued_assigned", "db_issued_assigned_named"):
            self.assertTrue(probes[name].startswith("EXEC ('SELECT COUNT_BIG(*) "), name)
        self.assertIn("AssignedStaff", sd.DATABASE_VIEWS["issued"]["columns"])


class IssuedSizingProbeTests(unittest.TestCase):
    """6.37: counts of the same issued population over 1, 2 and 5 years."""

    def test_same_population_wider_window_counts_only(self):
        probes = dict(rs.DB_PROBES)
        for years in (1, 2, 5):
            sql = probes["db_issued_" + {1: "one_year", 2: "two_years", 5: "five_years"}[years]]
            self.assertTrue(sql.startswith("EXEC ('SELECT COUNT_BIG(*) "))
            self.assertIn("DATEADD(year, -%d, CAST(GETDATE() AS date))" % years, sql)
            self.assertNotIn("DATEADD(day, -7305", sql)
            # Everything else is the issued list's own filter.
            self.assertEqual(rs.remote_text(rs.issued_candidates_since(years)).replace(
                "DATEADD(year, -%d," % years, "DATEADD(day, -7305,"), rs.remote_text(rs.ISSUED_CANDIDATE_FROM_SQL))
        self.assertIn("DATEADD(day, -7305,", rs.ISSUED_SQL)   # 7.85: the list itself reads 7,306 days


class IssuedInspectionSummaryTests(unittest.TestCase):
    """6.38 queues read each issued permit's inspection summary; since 6.39 it
    is its own companion query (ISSUED_INSPECTIONS_SQL), one pass over the
    inspection table, so the issued list never waits for it."""

    COLUMNS = ("InspectionsDone", "InspectionsPending", "InspectionsUndated", "NextInspectionDate",
               "UpcomingInspectionDate", "LatestScheduledDate",
               "LastInspectionDate", "LastInspectionType", "LastInspectionResult", "LastInspectionId")

    def text(self):
        # remote_text shows the batch quoted twice over; read it back unquoted.
        return rs.remote_text(rs.ISSUED_INSPECTIONS_SQL).replace("\'\'\'\'", "\'")

    def test_columns_are_selected_registered_and_out_of_the_list(self):
        spec = sd.DATABASE_VIEWS["issued_inspections"]
        for column in self.COLUMNS:
            self.assertIn("AS " + column, rs.ISSUED_INSPECTIONS_SQL)
            self.assertIn(column, spec["required"] + spec["columns"])
            # The list itself no longer reads them (6.38 did, and timed out).
            self.assertNotIn(column, rs.ISSUED_SQL)
            self.assertNotIn(column, sd.DATABASE_VIEWS["issued"]["columns"])
        self.assertNotIn("G6ACTION", rs.ISSUED_SQL)
        self.assertEqual(spec["role"], "enrichment")
        self.assertEqual(spec["payload"], sd.ISSUED_INSPECTIONS_PAYLOAD_BUDGET)
        self.assertEqual(sd.source_contract_problems("issued_inspections", spec), [])

    def test_same_permits_as_the_list_one_pass_one_row_each(self):
        text = self.text()
        self.assertIn(rs.ISSUED_CANDIDATE_FROM_SQL + ";", text)
        # One read of the inspection table for all permits, not a lookup per permit.
        self.assertEqual(text.count("dbo.G6ACTION"), 1)
        self.assertNotIn("OUTER APPLY", text)
        self.assertIn("FROM #c AS k\nLEFT JOIN", text)       # every permit keeps its row
        self.assertIn("CONVERT(varchar(20), ISNULL(s.Done, 0)) AS InspectionsDone", text)
        self.assertTrue(rs.ISSUED_INSPECTIONS_SQL.rstrip().endswith("EXEC (@q) AT ERDBPROD;"))
        for word in ("INSERT", "UPDATE ", "DELETE", "MERGE", "DROP"):
            self.assertNotIn(word, text)

    def test_completed_means_what_full_details_lists(self):
        text = self.text()
        # The same completed rule as INSPECTIONS_SQL, and its newest-first order.
        self.assertIn("CASE WHEN ISNULL(I.INSP_RESULT_TYPE,'') <> ''\n                  AND ISNULL(I.G6_STATUS,'') <> 'Rescheduled' THEN 1 ELSE 0 END AS Done", text)
        self.assertIn("ORDER BY I.G6_COMPL_DD DESC, I.G6_ACT_NUM DESC", text)
        self.assertIn("ORDER BY I.G6_COMPL_DD DESC, I.G6_ACT_NUM DESC", rs.remote_text(rs.INSPECTIONS_SQL))
        self.assertIn("I.REC_STATUS = 'A'", text)
        self.assertIn("CASE WHEN ISNULL(I.INSP_RESULT_TYPE,'') = ''\n                  AND I.G6_STATUS = 'Scheduled' THEN 1 ELSE 0 END AS Pending", text)
        # The latest completed one is numbered among completed ones only.
        self.assertIn("I.B1_PER_ID3, d.Done", text)
        self.assertIn("i.Done = 1 AND i.Newest = 1 THEN i.InspectionId END) AS LastId", text)
        self.assertIn("CONVERT(varchar(20), I.G6_ACT_NUM) AS InspectionId", text)

    def test_counts_and_dates_only(self):
        for field in ("GA_FNAME", "GA_LNAME", "BACTIVITY_COMMENT", "CLOBTEXT", "TEXT,"):
            self.assertNotIn(field, rs.ISSUED_INSPECTIONS_SQL)

    def test_waits_up_to_360_seconds_and_the_page_waits_longer(self):
        self.assertEqual(sd.ISSUED_SQL_TIMEOUT, 360)
        self.assertEqual(sd.ISSUED_CONTACTS_SQL_TIMEOUT, 360)
        self.assertEqual(sd.ISSUED_INSPECTIONS_SQL_TIMEOUT, 360)
        self.assertEqual(sd.DB_PROBE_TIMEOUT, 120)
        with open(os.path.join(ROOT, "src", "js", "10-config.js"), encoding="utf-8") as fh:
            config = fh.read()
        page_ms = int(re.search(r"ISSUED_REPORT_TIMEOUT_MS:\s*(\d+)", config).group(1))
        # The server gives a query its timeout plus 30 seconds (_run_sql_report).
        self.assertGreater(page_ms, (sd.ISSUED_SQL_TIMEOUT + 30) * 1000)
        self.assertGreater(page_ms, (sd.ISSUED_CONTACTS_SQL_TIMEOUT + 30) * 1000)
        self.assertGreater(page_ms, (sd.ISSUED_INSPECTIONS_SQL_TIMEOUT + 30) * 1000)


class ProbeTimingTests(unittest.TestCase):
    """6.39: each --diagnose --database check says how long it took."""

    def test_answers_carry_milliseconds_and_messages_say_seconds(self):
        out = b"db_issued_live=31000@48210\ndb_issued_old_form=31000@119000\ndb_history_live=!504@120000\ndb_tasks_live=5\n"
        result = mock.Mock(stdout=out)
        with mock.patch.object(sd.subprocess, "run", return_value=result):
            answers = sd._run_powershell_db_probes()
        self.assertEqual(answers["db_issued_live"], 31000)
        self.assertEqual(answers["db_history_live"], "!504")
        self.assertEqual(answers.ms, {"db_issued_live": 48210, "db_issued_old_form": 119000, "db_history_live": 120000})
        with mock.patch.object(sd, "_run_powershell_db_probes", return_value=answers):
            results = {name: message for name, _status, message in sd._diagnostic_database()}
        self.assertTrue(results["db_issued_live"].endswith("Took 48.2 seconds."), results["db_issued_live"])
        self.assertIn("did not answer within 120 seconds", results["db_history_live"])
        self.assertNotIn("Took", results["db_tasks_live"])

    def test_the_powershell_reports_elapsed_time_for_every_answer(self):
        script = rs.PS_DB_PROBE_SCRIPT
        self.assertIn("[System.Diagnostics.Stopwatch]::StartNew()", script)
        self.assertEqual(script.count("$sw.ElapsedMilliseconds"), 3)
