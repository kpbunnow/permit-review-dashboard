"""The online intake queue (6.50, trial): its fixed query, count probe and
page agreement.

The population test runs the query's own FROM/WHERE text on synthetic
SQLite, substituting only ISNULL. It proves predicate semantics and probe
parity, not SQL Server access, execution plans or real staff acceptance.
"""
import no_city; no_city.on()  # no test may reach a city server
import os
import re
import sqlite3
import unittest

import report_scripts as rs
import serve_dashboard as sd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class IntakeQueryTextTests(unittest.TestCase):
    def test_read_only_live_and_fixed(self):
        sql = rs.INTAKE_SQL
        self.assertTrue(sql.rstrip().endswith("EXEC (@q) AT ERDBPROD;"))
        self.assertIn(rs.remote_text(rs.INTAKE_CANDIDATE_FROM_SQL), sql)
        for word in ("INSERT", "UPDATE ", "DELETE", "MERGE", "EXEC (@q,"):
            self.assertNotIn(word, sql, word)
        # 7.68: two temporary tables, as the issuance query has, and nothing else.
        self.assertEqual(sorted(re.findall(r"\bINTO (\S+)", sql)), ["#bld", "#itk"])
        self.assertEqual(re.findall(r"\bDROP ([^;]+);", sql), ["TABLE #bld", "TABLE #itk"])
        self.assertEqual(sd._SQL_REPORTS["intake"]["linked"], "ERDBPROD")

    def test_the_maintainer_population(self):
        shared = rs.INTAKE_CANDIDATE_FROM_SQL
        self.assertIn("A.B1_ALT_ID LIKE 'BLD%'", shared)
        self.assertIn("G.SD_PRO_DES = 'Intake' AND G.SD_CHK_LV1 = 'Y'", shared)
        self.assertIn("ISNULL(G.SD_CHK_LV2,'N') <> 'Y'", shared)
        # Every record left at Intake, whatever its status (maintainer, 2026-12-11).
        self.assertNotIn("B1_APPL_STATUS", shared)
        self.assertNotIn("B1_FILE_DD", shared)
        # The page's parser requires exactly the server's key columns, and
        # every column the server expects is named in the query.
        for column in sd.DATABASE_VIEWS["intake"]["required"] + sd.DATABASE_VIEWS["intake"]["columns"]:
            self.assertIn(" AS %s" % column, rs.INTAKE_SQL, column)

    def test_contacts_are_named_columns_only(self):
        # PRIVACY: B3CONTACT and B3CONTRA hold identity numbers and birth
        # dates; only type, name, business, phone and email may be read.
        sql = rs.INTAKE_SQL
        self.assertIsNone(re.search(r"\b[A-Za-z]+\.\*", sql))
        self.assertNotIn("SELECT *", sql)
        for field in ("BIRTH", "SSN", "FEIN", "DRIVER", "PASSPORT", "B1_ID_NUMBER", "SALUTATION", "GENDER"):
            self.assertNotIn(field, sql.upper(), field)
        # L is also the link list of the shared #bld statement: Accela keys only.
        sql = sql.replace(rs._linked_buildings_sql("#itk").replace("'", "''"), "")
        self.assertNotIn("INTO #bld", sql)
        for alias in ("C", "L", "B"):
            used = set(re.findall(r"\b%s\.(\w+)" % alias, sql))
            allowed = {
                "C": {"SERV_PROV_CODE", "B1_PER_ID1", "B1_PER_ID2", "B1_PER_ID3", "B1_FNAME", "B1_LNAME",
                      "B1_BUSINESS_NAME", "B1_PHONE1", "B1_EMAIL", "REC_STATUS", "B1_CONTACT_TYPE",
                      "B1_END_DATE", "B1_CONTACT_NBR", "B1_FLAG"},
                "L": {"SERV_PROV_CODE", "B1_PER_ID1", "B1_PER_ID2", "B1_PER_ID3", "B1_LICENSE_TYPE",
                      "B1_CAE_FNAME", "B1_CAE_LNAME", "B1_BUS_NAME", "B1_PHONE1", "B1_EMAIL",
                      "REC_STATUS", "B1_PRINT_FLAG"},
                "B": {"SERV_PROV_CODE", "B1_PER_ID1", "B1_PER_ID2", "B1_PER_ID3", "B1_CHECKBOX_DESC",
                      "B1_CHECKLIST_COMMENT", "REC_STATUS"},
            }[alias]
            self.assertLessEqual(used, allowed, alias)

    def test_bounded_probed_and_on_demand(self):
        spec = sd.DATABASE_VIEWS["intake"]
        self.assertEqual(spec["payload"], sd.INTAKE_PAYLOAD_BUDGET)
        self.assertEqual(spec["probe"], "db_intake_live")
        self.assertEqual(spec["load"], "on demand")
        self.assertIn("db_intake_live", dict(rs.DB_PROBES))
        self.assertEqual(dict(rs.DB_PROBES)["db_intake_live"], rs.remote_count(rs.INTAKE_CANDIDATE_FROM_SQL))

    def test_the_page_agrees(self):
        with open(os.path.join(ROOT, "src", "js", "10-config.js"), encoding="utf-8") as fh:
            config = fh.read()
        self.assertIn('INTAKE_PROXY_URL: "/db/intake.xml"', config)
        self.assertIn('NAMESPACE: "%s"' % sd._SQL_REPORTS["intake"]["ns"], config)
        # The page waits longer than the server's query limit plus its margin.
        wait = int(re.search(r"INTAKE_REPORT_TIMEOUT_MS:\s*(\d+)", config).group(1))
        self.assertGreater(wait, (sd.INTAKE_SQL_TIMEOUT + 30) * 1000)


class IntakePopulationTests(unittest.TestCase):
    """The shared FROM/WHERE on synthetic rows (SQLite)."""

    def setUp(self):
        db = sqlite3.connect(":memory:")
        db.executescript("""
            CREATE TABLE B1PERMIT (SERV_PROV_CODE, B1_PER_ID1, B1_PER_ID2, B1_PER_ID3, B1_ALT_ID, REC_STATUS, B1_APPL_STATUS);
            CREATE TABLE GPROCESS (SERV_PROV_CODE, B1_PER_ID1, B1_PER_ID2, B1_PER_ID3, SD_PRO_DES, SD_CHK_LV1, SD_CHK_LV2);
        """)
        permits = [
            ("1", "BLDRES-2099-1", "A", "Online Submittal"),   # listed
            ("2", "BLDCOM-2099-2", "A", "In Process"),         # listed (left at Intake)
            ("3", "BLDRES-2099-3", "A", "Withdrawn"),          # listed (to clean up)
            ("4", "BLDRES-2099-4", "A", "Online Submittal"),   # Intake complete: not listed
            ("5", "BLDRES-2099-5", "A", "Online Submittal"),   # Intake not active: not listed
            ("6", "ZON-2099-6", "A", "Online Submittal"),      # not BLD: not listed
            ("7", "BLDRES-2099-7", "I", "Online Submittal"),   # deleted record: not listed
            ("8", "BLDRES-2099-8", "A", "Online Submittal"),   # two open Intake rows: listed once
            ("9", "BLDRES-2099-9", "A", "Online Submittal"),   # NULL complete flag counts as open
            ("10", "BLDRES-2099-10", "A", "Issued"),           # only Plan Review open: not listed
        ]
        for n, alt, rec, status in permits:
            db.execute("INSERT INTO B1PERMIT VALUES ('MADISON', ?, 'X', 'Y', ?, ?, ?)", (n, alt, rec, status))
        tasks = [("1", "Intake", "Y", "N"), ("2", "Intake", "Y", "N"), ("3", "Intake", "Y", "N"),
                 ("4", "Intake", "Y", "Y"), ("5", "Intake", "N", "Y"), ("6", "Intake", "Y", "N"),
                 ("7", "Intake", "Y", "N"), ("8", "Intake", "Y", "N"), ("8", "Intake", "Y", "N"),
                 ("9", "Intake", "Y", None), ("10", "Plan Review", "Y", "N")]
        for n, name, lv1, lv2 in tasks:
            db.execute("INSERT INTO GPROCESS VALUES ('MADISON', ?, 'X', 'Y', ?, ?, ?)", (n, name, lv1, lv2))
        self.db = db

    def run_shared(self, select):
        text = rs.INTAKE_CANDIDATE_FROM_SQL.replace("dbo.", "").replace("ISNULL(", "IFNULL(")
        return self.db.execute(select + " " + text).fetchall()

    def test_lists_every_bld_record_left_at_an_open_intake_once(self):
        ids = sorted(r[0] for r in self.run_shared("SELECT A.B1_ALT_ID"))
        self.assertEqual(ids, ["BLDCOM-2099-2", "BLDRES-2099-1", "BLDRES-2099-3", "BLDRES-2099-8", "BLDRES-2099-9"])

    def test_the_probe_counts_the_same_records(self):
        self.assertEqual(self.run_shared("SELECT COUNT(*)")[0][0], 5)


class IntakeQueueProbeTests(unittest.TestCase):
    """6.55: the three per-queue probes split the population exactly as the
    page's intakeItemQueue does, and add up to db_intake_live."""

    def setUp(self):
        db = sqlite3.connect(":memory:")
        db.executescript("""
            CREATE TABLE B1PERMIT (SERV_PROV_CODE, B1_PER_ID1, B1_PER_ID2, B1_PER_ID3, B1_ALT_ID, REC_STATUS, B1_APPL_STATUS, B1_PER_CATEGORY,
                B1_PER_GROUP, B1_PER_TYPE);
            CREATE TABLE XAPP2REF (SERV_PROV_CODE, B1_PER_ID1, B1_PER_ID2, B1_PER_ID3, B1_MASTER_ID1, B1_MASTER_ID2,
                B1_MASTER_ID3, REC_STATUS);
            CREATE TABLE GPROCESS (SERV_PROV_CODE, B1_PER_ID1, B1_PER_ID2, B1_PER_ID3, SD_PRO_DES, SD_CHK_LV1, SD_CHK_LV2,
                                   SD_APP_DES, G6_STAT_DD, SD_STP_NUM);
        """)
        # (id, record status, [(open Intake task status, status date, step)])
        rows = [
            ("1", "Online Submittal", [(None, "2026-12-01", 1)]),                       # Intake
            ("2", "Online Submittal", [("Received", "2026-12-01", 1)]),                 # Intake
            ("3", " Online Submittal ", [(None, "2026-12-01", 1)]),                     # Intake (spaces)
            ("4", "Online Submittal", [("Add'l Info Req'd", "2026-12-02", 1)]),         # Needs Information
            ("5", "In Process", [("Application Incomplete", "2026-12-02", 1)]),         # Needs Information
            ("6", "Additional Info Required", [(None, "2026-12-02", 1)]),               # Needs Information
            ("7", "Online Submittal", [("Received", "2026-12-03", 2),
                                        ("Add'l Info Req'd", "2026-12-01", 1)]),        # latest says Received: Intake
            ("8", "Online Submittal", [("Received", "2026-12-01", 1),
                                        ("Add'l Info Req'd", "2026-12-03", 2)]),        # latest asks for more
            ("9", "Issued", [(None, "2026-12-01", 1)]),                                 # Left at Intake
            ("10", None, [(None, "2026-12-01", 1)]),                                    # Left at Intake (no status)
            ("11", "Withdrawn", [("Received", "2026-12-01", 1)]),                       # Left at Intake
        ]
        for n, status, tasks in rows:
            db.execute("INSERT INTO B1PERMIT VALUES ('MADISON', ?, 'X', 'Y', ?, 'A', ?, '', 'Permitting', 'Building')", (n, "BLDRES-2099-" + n, status))
            for task_status, day, step in tasks:
                db.execute("INSERT INTO GPROCESS VALUES ('MADISON', ?, 'X', 'Y', 'Intake', 'Y', 'N', ?, ?, ?)",
                           (n, task_status, day, step))
        self.db = db

    def count(self, name):
        sql = dict(rs.DB_PROBES)[name]
        self.assertTrue(sql.startswith("EXEC ('SELECT COUNT_BIG(*) ") and sql.endswith("') AT ERDBPROD"), name)
        inner = sql[len("EXEC ('"):-len("') AT ERDBPROD")].replace("''", "'")
        # SQLite has no CROSS APPLY / TOP: the latest open Intake task's
        # status becomes the same query as a correlated subquery.
        apply = re.compile(r"CROSS APPLY \(SELECT TOP 1 (.*?) AS TaskStatus(.*?)\) AS it\n", re.S)
        m = apply.search(inner)
        self.assertTrue(m, name)
        latest = "(SELECT %s%s LIMIT 1)" % (m.group(1), m.group(2))
        inner = apply.sub("", inner)
        inner = inner.replace("it.TaskStatus", latest).replace("COUNT_BIG(", "COUNT(")
        inner = inner.replace("dbo.", "").replace("ISNULL(", "IFNULL(")
        return self.db.execute(inner).fetchone()[0]

    def test_each_queue_counts_what_its_chip_lists(self):
        self.assertEqual(self.count("db_intake_queue_intake"), 4)      # 1, 2, 3, 7
        self.assertEqual(self.count("db_intake_queue_needinfo"), 4)    # 4, 5, 6, 8
        self.assertEqual(self.count("db_intake_queue_other"), 3)       # 9, 10, 11

    def test_the_queues_add_up_to_the_whole_population(self):
        total = self.db.execute("SELECT COUNT(*) " + rs.INTAKE_CANDIDATE_FROM_SQL.replace("dbo.", "")
                                .replace("ISNULL(", "IFNULL(")).fetchone()[0]
        self.assertEqual(total, 11)
        self.assertEqual(sum(self.count(n) for n in ("db_intake_queue_intake", "db_intake_queue_needinfo",
                                                    "db_intake_queue_other")), total)

    def test_the_statuses_are_the_pages(self):
        with open(os.path.join(ROOT, "src", "js", "10-config.js"), encoding="utf-8") as fh:
            config = fh.read()
        lists = {}
        for key in ("ADDITIONAL_INFO_TASK_STATUSES", "ADDITIONAL_INFO_RECORD_STATUSES"):
            lists[key] = re.findall(r'"([^"]+)"', re.search(key + r": \[([^\]]*)\]", config).group(1))
        online = re.search(r'ONLINE_STATUS: "([^"]+)"', config).group(1)
        sql = rs._INTAKE_NEEDS_INFO_SQL
        self.assertEqual(re.findall(r"'((?:[^']|'')+)'", sql.split(" OR ")[0]),
                         [s.replace("'", "''") for s in lists["ADDITIONAL_INFO_TASK_STATUSES"]])
        self.assertEqual(re.findall(r"'([^']+)'", sql.split(" OR ")[1]), lists["ADDITIONAL_INFO_RECORD_STATUSES"])
        self.assertEqual(rs._INTAKE_ONLINE_SQL, "A.RecordStatus = '%s'" % online)
        self.assertIn("A.RecordStatus = '%s'" % re.search(r'TRADE_STATUS: "([^"]+)"', config).group(1), rs._INTAKE_TRADE_SQL)
        self.assertEqual(rs.INTAKE_QUEUE_FROM_SQL.count(rs.INTAKE_CANDIDATE_FROM_SQL), 1)

    def test_diagnose_names_each_queue(self):
        for name in ("db_intake_queue_intake", "db_intake_queue_needinfo", "db_intake_queue_other"):
            status, message = sd._db_probe_success(name, 12)
            self.assertEqual(status, "pass")
            self.assertIn("(12 ", message)
            self.assertIn("Ask the database administrator whether", sd._db_probe_failure(name, "!404"))

if __name__ == "__main__":
    unittest.main()
