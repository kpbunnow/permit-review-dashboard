"""The issued-permit summary (roadmap S1, 6.10): its fixed query, count probe
and page agreement.

The population test runs the query's own FROM/WHERE text on synthetic
SQLite, substituting only the T-SQL date expression. It proves predicate
semantics and probe parity, not SQL Server access, execution plans or real
staff acceptance (docs/SQL_INTAKE_S1_ISSUED_SUMMARY.md, item 6).
"""
import os
import re
import sqlite3
import unittest

import report_scripts as rs
import serve_dashboard as sd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TSQL_WINDOW = "DATEADD(day, -89, CAST(GETDATE() AS date))"


class IssuedQueryTextTests(unittest.TestCase):
    def test_read_only_live_and_fixed(self):
        sql = rs.ISSUED_SQL
        self.assertTrue(sql.rstrip().endswith("EXEC (@q) AT ERDBPROD;"))
        self.assertIn(rs.ISSUED_CANDIDATE_FROM_SQL, sql)
        for word in ("INSERT", "UPDATE ", "DELETE", "MERGE", "DROP", "EXEC (@q,", "INTO #"):
            self.assertNotIn(word, sql.upper() if word.isupper() else sql, word)
        self.assertEqual(sd._SQL_REPORTS["issued"]["linked"], "ERDBPROD")

    def test_the_verified_fields_and_population(self):
        shared = rs.ISSUED_CANDIDATE_FROM_SQL
        self.assertIn("PD.FIRST_ISSUED_DATE >= " + TSQL_WINDOW, shared)
        self.assertIn("PD.B1_CLOSED_DATE IS NULL", shared)
        self.assertIn("A.B1_PER_TYPE IN (''Building'',''Zoning'')", shared)
        self.assertIn("A.B1_APPL_STATUS NOT IN (''VOID'',''VOIDED'')", shared)
        # The page's parser requires exactly the server's key columns.
        for column in sd.DATABASE_VIEWS["issued"]["required"] + sd.DATABASE_VIEWS["issued"]["columns"]:
            self.assertIn(" AS %s" % column, rs.ISSUED_SQL, column)

    def test_the_window_matches_the_page(self):
        with open(os.path.join(ROOT, "src", "js", "10-config.js"), encoding="utf-8") as fh:
            config = fh.read()
        days = int(re.search(r"ISSUED: \{[\s\S]*?WINDOW_DAYS:\s*(\d+)", config).group(1))
        self.assertEqual(days, 90)
        # Today counts as one of the days.
        self.assertIn("DATEADD(day, -%d," % (days - 1), rs.ISSUED_CANDIDATE_FROM_SQL)
        self.assertIn("issued in the last %d days" % days, sd.DATABASE_VIEWS["issued"]["scope"])

    def test_bounded_and_probed(self):
        spec = sd.DATABASE_VIEWS["issued"]
        self.assertEqual(spec["payload"], sd.ISSUED_PAYLOAD_BUDGET)
        self.assertEqual(spec["probe"], "db_issued_live")
        self.assertIn("db_issued_live", dict(rs.DB_PROBES))


class IssuedPopulationTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.execute("ATTACH DATABASE ':memory:' AS dbo")
        self.db.executescript("""
          CREATE TABLE dbo.B1PERMIT (SERV_PROV_CODE TEXT, B1_PER_ID1 TEXT, B1_PER_ID2 TEXT, B1_PER_ID3 TEXT,
            REC_STATUS TEXT, B1_PER_GROUP TEXT, B1_PER_TYPE TEXT, B1_APPL_STATUS TEXT);
          CREATE TABLE dbo.BPERMIT_DETAIL (SERV_PROV_CODE TEXT, B1_PER_ID1 TEXT, B1_PER_ID2 TEXT, B1_PER_ID3 TEXT,
            FIRST_ISSUED_DATE TEXT, B1_CLOSED_DATE TEXT);
        """)
        self.shared = rs.ISSUED_CANDIDATE_FROM_SQL.replace("''", "'")
        self.portable = self.shared.replace(TSQL_WINDOW, "date('now', '-89 day')")

    def add(self, key, issued_days_ago=5, closed=False, kind="Building", group="Permitting",
            status="Issued", agency="MADISON", rec="A", detail=True):
        ids = (agency, key, "00", "01")
        self.db.execute("INSERT INTO dbo.B1PERMIT VALUES (?,?,?,?,?,?,?,?)", ids + (rec, group, kind, status))
        if detail:
            issued = None if issued_days_ago is None else self.db.execute(
                "SELECT date('now', ?)", ("-%d day" % issued_days_ago,)).fetchone()[0]
            self.db.execute("INSERT INTO dbo.BPERMIT_DETAIL VALUES (?,?,?,?,?,?)",
                            ids + (issued, "2026-01-01" if closed else None))

    def listed(self):
        return sorted(r[0] for r in self.db.execute("SELECT A.B1_PER_ID1 " + self.portable))

    def probe(self):
        query = dict(rs.DB_PROBES)["db_issued_live"]
        self.assertTrue(query.startswith("EXEC ('") and query.endswith("') AT ERDBPROD"))
        query = query[len("EXEC ('"):-len("') AT ERDBPROD")].replace("''", "'")
        self.assertIn(self.shared, query)
        return self.db.execute(query.replace(self.shared, self.portable).replace("COUNT_BIG", "COUNT")).fetchone()[0]

    def test_open_issued_building_and_zoning_permits_in_the_window(self):
        self.add("today", 0)
        self.add("edge", 89)
        self.add("zoning", 30, kind="Zoning")
        self.add("old", 90)
        self.add("closed", 5, closed=True)
        self.add("never-issued", None)
        self.add("no-detail", detail=False)
        self.add("void", status="VOID")
        self.add("voided", status="VOIDED")
        self.add("null-status", status=None)
        self.add("inactive-record", rec="I")
        self.add("other-type", kind="Fire")
        self.add("other-group", group="Licenses")
        self.add("other-agency", agency="EXAMPLE")
        self.assertEqual(self.listed(), ["edge", "null-status", "today", "zoning"])
        # The diagnostic counts exactly the listed population.
        self.assertEqual(self.probe(), 4)


if __name__ == "__main__":
    unittest.main()
