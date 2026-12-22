"""Site Plan Review read live from Accela through ERDBPROD (6.14):
report_scripts.LAND_USE_LIVE_SQL, the live-then-daily-copy order, the
freshness header and the db_site_plan_live probe.

The mapping to base tables was checked on the city PC against the daily copy
(0 mismatches over 479 task rows, December 9). These tests are synthetic:
query text, the source order, and the candidate filter's semantics on SQLite
(the T-SQL date expression and OUTER APPLY rewritten only for SQLite). They do
not prove SQL Server access, plans or parity with real data
(tools/sql_discovery.py compare-site-plan does that on a city PC).
"""
import no_city; no_city.on()  # no test may reach a city server
import os
import re
import sqlite3
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import report_scripts as rs  # noqa: E402
import serve_dashboard as sd  # noqa: E402

NS = b'xmlns="Land_x0020_Use_x0020_Active_x0020_Workflow_x0020_Tasks" Name="Land Use Active Workflow Tasks"'


def answer(record="LNDUSE-2026-00001"):
    return (b'<Report ' + NS + b'><TaskTablix><Details_Collection><Details Det_RecordId="' + record.encode() +
            b'" Det_Task="Planning Review" /></Details_Collection></TaskTablix></Report>')


class QueryTextTests(unittest.TestCase):
    def test_live_read_only_and_fixed(self):
        sql = rs.LAND_USE_LIVE_SQL
        self.assertTrue(sql.rstrip().endswith("EXEC (@q) AT ERDBPROD;"))
        self.assertIn(rs.remote_text(rs.LAND_USE_LIVE_CANDIDATE_FROM_SQL), sql)
        for word in ("INSERT", "UPDATE ", "DELETE", "MERGE", "DROP", "INTO #", "PL_LAND_WORKFLOW", "PL_LNDUSE"):
            self.assertNotIn(word, sql, word)
        self.assertEqual(sd._SQL_REPORTS["land_use_live"]["linked"], "ERDBPROD")

    def test_the_same_columns_as_the_daily_copy_query(self):
        def aliases(sql):
            return {a for a in re.findall(r"\bAS\s+(\w+)", sql) if a[0].isupper() and a != "CHAR"}
        copy = aliases(rs.LAND_USE_SQL)
        live = aliases(rs.LAND_USE_LIVE_SQL)
        self.assertTrue({"RecordId", "TID4", "TID5", "ParentTask", "RespPartyEmail", "ApplicantEmail",
                         "AssignedDept", "ActionByDept", "RecordType", "Comments"} <= copy)
        self.assertEqual(copy - live, set())

    def test_the_verified_mappings(self):
        sql, cand = rs.LAND_USE_LIVE_SQL, rs.LAND_USE_LIVE_CANDIDATE_FROM_SQL
        for text in ("CONVERT(varchar(30), T.RELATION_SEQ_ID) AS TID4", "CONVERT(varchar(30), T.SD_STP_NUM) AS TID5",
                     "T.B1_APP_TYPE_ALIAS AS RecordType", "T.B1_FILE_DD AS RecordOpenDate",
                     "T.PARENT AS ParentTask", "c.B1_CONTACT_TYPE = ''Applicant''",
                     "c.B1_CONTACT_TYPE = ''Responsible Party''",
                     "ORDER BY T.B1_ALT_ID, T.SD_PRO_ORD, T.PARENT, T.SD_PRO_DES;"):
            self.assertIn(text, sql, text)
        self.assertIn("x.PARENTTASKNAME", cand)
        self.assertIn("P.SD_PRO_DES = 'LM Agency Verification' AND P.SD_CHK_LV1 = 'Y'", cand)
        # The page's client timeout and single-flight wait cover the extra try.
        self.assertEqual(sd.LAND_USE_FETCH_BUDGET_SECONDS,
                         sd.SSRS_TIMEOUT + 30 + sd.LAND_USE_LIVE_SQL_TIMEOUT + 30 + sd.LAND_USE_SQL_TIMEOUT + 30)


class SourceOrderTests(unittest.TestCase):
    def setUp(self):
        saved = sd.LAND_USE_SOURCE, sd._land_use_answer
        self.addCleanup(lambda: (setattr(sd, "LAND_USE_SOURCE", saved[0]), setattr(sd, "_land_use_answer", saved[1])))
        sd.LAND_USE_SOURCE = "auto"

    def headers(self, body):
        return dict(sd._provenance_headers(sd.LAND_USE_PROXY_PATH, body, cache=None))

    def test_live_first_and_labelled_live(self):
        live = answer("LNDUSE-2026-00002")
        with mock.patch.object(sd, "_run_powershell_land_use_live_sql", return_value=live), \
             mock.patch.object(sd, "_run_powershell_sql") as copy, \
             mock.patch.object(sd, "_run_powershell_fetch") as report:
            self.assertEqual(sd.fetch_land_use_upstream(), live)
        copy.assert_not_called()
        report.assert_not_called()
        self.assertEqual(self.headers(live)["X-Dashboard-Freshness"], "live")

    def test_live_failure_uses_the_daily_copy_not_called_live(self):
        copy = answer("LNDUSE-2026-00003")
        with mock.patch.object(sd, "_run_powershell_land_use_live_sql", side_effect=sd.SSRSError(403, "no link")), \
             mock.patch.object(sd, "_run_powershell_sql", return_value=copy), \
             mock.patch.object(sd, "_run_powershell_fetch") as report, \
             self.assertLogs("permit_dashboard", "WARNING") as logs:
            self.assertEqual(sd.fetch_land_use_upstream(), copy)
        report.assert_not_called()
        self.assertIn("using the daily copy", logs.output[0])
        self.assertEqual(self.headers(copy)["X-Dashboard-Freshness"], "unknown")

    def test_a_live_answer_that_breaks_the_contract_uses_the_daily_copy(self):
        bad = b'<Report ' + NS + b'><Details Det_Task="x" /></Report>'
        copy = answer("LNDUSE-2026-00004")
        with mock.patch.object(sd, "_run_powershell_land_use_live_sql", return_value=bad), \
             mock.patch.object(sd, "_run_powershell_sql", return_value=copy), \
             self.assertLogs("permit_dashboard", "WARNING") as logs:
            self.assertEqual(sd.fetch_land_use_upstream(), copy)
        self.assertIn("missing Det_RecordId", logs.output[0])

    def test_both_database_tries_fail_then_the_report_server(self):
        with mock.patch.object(sd, "_run_powershell_land_use_live_sql", side_effect=sd.SSRSError(504, "slow")), \
             mock.patch.object(sd, "_run_powershell_sql", side_effect=sd.SSRSError(403, "no access")), \
             mock.patch.object(sd, "_run_powershell_fetch", return_value=b"<Report r/>") as report, \
             self.assertLogs("permit_dashboard", "WARNING"):
            self.assertEqual(sd.fetch_land_use_upstream(), b"<Report r/>")
        report.assert_called_once_with(sd.LAND_USE_URL)
        self.assertEqual(self.headers(b"<Report r/>")["X-Dashboard-Freshness"], "unknown")

    def test_database_setting_never_uses_the_report_server(self):
        sd.LAND_USE_SOURCE = "database"
        copy = answer()
        with mock.patch.object(sd, "_run_powershell_land_use_live_sql", side_effect=sd.SSRSError(403, "no link")), \
             mock.patch.object(sd, "_run_powershell_sql", return_value=copy), \
             mock.patch.object(sd, "_run_powershell_fetch") as report, \
             self.assertLogs("permit_dashboard", "WARNING"):
            self.assertEqual(sd.fetch_land_use_upstream(), copy)
        report.assert_not_called()

    def test_equal_bytes_from_different_fetches_do_not_share_live_provenance(self):
        cached_copy = answer("LNDUSE-2026-00009")
        later_live = bytes(bytearray(cached_copy))
        self.assertEqual(cached_copy, later_live)
        self.assertIsNot(cached_copy, later_live)
        sd._land_use_answer = (later_live, "live")
        self.assertEqual(self.headers(cached_copy)["X-Dashboard-Freshness"], "unknown")
        self.assertEqual(self.headers(later_live)["X-Dashboard-Freshness"], "live")

    def test_report_setting_runs_no_query(self):
        sd.LAND_USE_SOURCE = "report"
        with mock.patch.object(sd, "_run_powershell_land_use_live_sql") as live, \
             mock.patch.object(sd, "_run_powershell_sql") as copy, \
             mock.patch.object(sd, "_run_powershell_fetch", return_value=b"<Report r/>"):
            sd.fetch_land_use_upstream()
        live.assert_not_called()
        copy.assert_not_called()


class CandidatePopulationTests(unittest.TestCase):
    """The live filter's meaning on SQLite: record types, not closed, opened
    in the last year, active tasks plus every child of an active LM Agency
    Verification parent; and the probe counts exactly those rows."""
    WINDOW = "DATEADD(year, -1, CAST(GETDATE() AS date))"

    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.execute("ATTACH DATABASE ':memory:' AS dbo")
        self.db.executescript("""
          CREATE TABLE dbo.B1PERMIT (SERV_PROV_CODE TEXT, B1_PER_ID1 TEXT, B1_PER_ID2 TEXT, B1_PER_ID3 TEXT,
            REC_STATUS TEXT, B1_ALT_ID TEXT, B1_APPL_STATUS TEXT, B1_FILE_DD TEXT);
          CREATE TABLE dbo.GPROCESS (SERV_PROV_CODE TEXT, B1_PER_ID1 TEXT, B1_PER_ID2 TEXT, B1_PER_ID3 TEXT,
            RELATION_SEQ_ID INT, SD_STP_NUM INT, SD_PRO_DES TEXT, SD_CHK_LV1 TEXT);
          CREATE TABLE dbo.GPROCESS_GROUP (SERV_PROV_CODE TEXT, B1_PER_ID1 TEXT, B1_PER_ID2 TEXT, B1_PER_ID3 TEXT,
            RELATION_SEQ_ID INT, PARENTTASKNAME TEXT);
        """)
        shared = rs.LAND_USE_LIVE_CANDIDATE_FROM_SQL
        self.shared = shared
        match = re.search(r"OUTER APPLY \((SELECT CASE[\s\S]*?)\) AS PG\n", shared)
        self.assertIsNotNone(match)
        portable = shared.replace(match.group(0), "").replace("PG.PARENT", "(%s)" % match.group(1))
        portable = portable.replace(self.WINDOW, "'2027-03-01'")
        portable = portable.replace("DATEADD(day, 1, CAST(GETDATE() AS date))", "'2028-03-02'")
        self.portable = portable.replace("ISNULL(", "IFNULL(")

    def record(self, rid, opened_days_ago=3, status="Submitted", rec="A", agency="MADISON"):
        when = self.db.execute("SELECT date('2028-03-01', ?)", ("-%d day" % opened_days_ago,)).fetchone()[0]
        self.db.execute("INSERT INTO dbo.B1PERMIT VALUES (?,?,?,?,?,?,?,?)",
                        (agency, rid, "00", "01", rec, rid, status, when))

    def task(self, rid, process, step, name, active, parent=None):
        self.db.execute("INSERT INTO dbo.GPROCESS VALUES (?,?,?,?,?,?,?,?)",
                        ("MADISON", rid, "00", "01", process, step, name, active))
        if parent:
            self.db.execute("INSERT INTO dbo.GPROCESS_GROUP VALUES (?,?,?,?,?,?)",
                            ("MADISON", rid, "00", "01", process, parent))

    def listed(self):
        return sorted(r for r in self.db.execute("SELECT A.B1_ALT_ID, G.SD_PRO_DES " + self.portable))

    def probe(self):
        query = dict(rs.DB_PROBES)["db_site_plan_live"]
        self.assertTrue(query.startswith("EXEC ('") and query.endswith("') AT ERDBPROD"))
        query = query[len("EXEC ('"):-len("') AT ERDBPROD")].replace("''", "'")
        self.assertIn(self.shared, query)
        return self.db.execute(query.replace(self.shared, self.portable).replace("COUNT_BIG", "COUNT")).fetchone()[0]

    def test_population(self):
        self.record("LNDUSE-1")
        self.task("LNDUSE-1", 1, 1, "Planning Review", "Y")
        self.task("LNDUSE-1", 1, 2, "Intake", "N")                       # inactive, no LM parent
        self.task("LNDUSE-1", 1, 3, "LM Agency Verification", "Y")
        self.task("LNDUSE-1", 2, 1, "Fire Review", "N", parent="LM Agency Verification")  # child of active LM
        self.record("LNDSPR-2")
        self.task("LNDSPR-2", 1, 1, "Fire Review", "N", parent="LM Agency Verification")  # LM parent not active
        self.task("LNDSPR-2", 1, 2, "Zoning Review", "Y")
        self.record("LNDMAP-3", status="Closed")
        self.task("LNDMAP-3", 1, 1, "Planning Review", "Y")
        self.record("LNDMAC-4", opened_days_ago=31)
        self.task("LNDMAC-4", 1, 1, "Planning Review", "Y")
        self.record("LNDMAC-5", opened_days_ago=30)
        self.task("LNDMAC-5", 1, 1, "Planning Review", "Y")
        self.record("BLD-6")
        self.task("BLD-6", 1, 1, "Plan Review", "Y")
        self.record("LNDUSE-7", rec="I")
        self.task("LNDUSE-7", 1, 1, "Planning Review", "Y")
        self.record("LNDUSE-8", agency="EXAMPLE")
        self.assertEqual(self.listed(), [
            ("LNDMAC-4", "Planning Review"),
            ("LNDMAC-5", "Planning Review"),
            ("LNDSPR-2", "Zoning Review"),
            ("LNDUSE-1", "Fire Review"),
            ("LNDUSE-1", "LM Agency Verification"),
            ("LNDUSE-1", "Planning Review"),
        ])
        self.assertEqual(self.probe(), 6)

    def test_calendar_anniversary_includes_leap_day_and_excludes_future_dates(self):
        for days in (367, 366, 365, 0, -1):
            rid = "LNDSPR-" + str(days)
            self.record(rid, opened_days_ago=days)
            self.task(rid, 1, 1, "Review", "Y")
        self.assertEqual(self.listed(), [("LNDSPR-" + str(d), "Review") for d in (0, 365, 366)])
        self.assertEqual(self.probe(), 3)
        for sql in (rs.LAND_USE_SQL, dict(rs.DB_PROBES)["db_site_plan"], dict(rs.DB_PROBES)["db_site_plan_repeats"]):
            self.assertIn("RECORD_OPEN_DATE >= " + self.WINDOW, sql)
            self.assertIn("RECORD_OPEN_DATE < DATEADD(day, 1, CAST(GETDATE() AS date))", sql)


sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "tools"))
import sql_discovery  # noqa: E402


def site_plan_xml(rows):
    from xml.sax.saxutils import quoteattr
    body = "".join("<Details %s />" % " ".join("%s=%s" % (k, quoteattr(v)) for k, v in r.items()) for r in rows)
    return ('<Report ' + NS.decode() + '><TaskTablix><Details_Collection>' + body +
            '</Details_Collection></TaskTablix></Report>').encode()


def row(rid, t4, t5, **extra):
    r = {"Det_RecordId": rid, "Det_TID4": t4, "Det_TID5": t5, "Det_Task": "Planning Review",
         "Det_ApplicantEmail": ""}
    r.update(extra)
    return r


class CompareSitePlanTests(unittest.TestCase):
    def test_counts_only_and_the_deliberate_differences(self):
        copy = [row("LNDUSE-1", "1", "2"), row("LNDUSE-1", "1", "1"), row("LNDSPR-2", "1", "1", Det_Task="A")]
        live = [row("LNDUSE-1", "1", "1", Det_ApplicantEmail="a@example.com"), row("LNDUSE-1", "1", "2"),
                row("LNDSPR-2", "1", "1", Det_Task="A")]
        result = sql_discovery.compare_site_plan(copy, live)
        self.assertTrue(result["ok"])
        self.assertEqual(result["contact_values_added"], 1)
        self.assertEqual(result["records_with_new_task_order"], 1)
        self.assertNotIn("example.com", repr(result))
        self.assertNotIn("LNDUSE", repr(result))

    def test_mismatches_and_missing_rows_fail(self):
        copy = [row("LNDUSE-1", "1", "1"), row("LNDUSE-1", "1", "2", Det_ApplicantEmail="a@example.com")]
        live = [row("LNDUSE-1", "1", "1", Det_Task="Other"), row("LNDUSE-1", "1", "2"), row("LNDUSE-3", "1", "1")]
        result = sql_discovery.compare_site_plan(copy, live)
        self.assertFalse(result["ok"])
        self.assertEqual(result["column_mismatches"], {"Det_Task": 1})
        self.assertEqual(result["contact_values_changed"], 1)
        self.assertEqual(result["only_in_live"], 1)

    def test_mismatch_kinds_never_show_values(self):
        copy = [row("LNDUSE-1", "1", "1", Det_ActionBy="Pat Example", Det_ApplicantName="Lee Sample"),
                row("LNDUSE-1", "1", "2", Det_ActionBy="Pat Q Example", Det_AssignedTo="A  B")]
        live = [row("LNDUSE-1", "1", "1", Det_ActionBy="PAT EXAMPLE", Det_ApplicantName="LEE SAMPLE"),
                row("LNDUSE-1", "1", "2", Det_ActionBy="Pat Example", Det_AssignedTo="A B")]
        result = sql_discovery.compare_site_plan(copy, live)
        self.assertEqual(result["mismatch_kinds"], {
            "Det_ActionBy": {"case only, copy title, live upper": 1, "copy has extra words": 1},
            "Det_ApplicantName": {"case only, copy title, live upper": 1}})
        self.assertEqual(result["spacing_only"], {"Det_AssignedTo": 1})
        self.assertEqual(result["contact_values_case_only"], 1)
        self.assertNotIn("Example", repr(result))
        self.assertNotIn("Sample", repr(result))
        self.assertEqual(sql_discovery.mismatch_kind("", "x"), "copy blank")
        self.assertEqual(sql_discovery.mismatch_kind("x", ""), "live blank")
        self.assertEqual(sql_discovery.mismatch_kind("Smith Pat", "Pat Smith"), "same words, other order")
        self.assertEqual(sql_discovery.mismatch_kind("Pat", "Lee"), "other")

    def test_a_lone_space_is_no_name_and_no_failure(self):
        # The daily copy writes " " where a task has nobody; the live query
        # writes "". SQL Server compares them equal, and the page trims both.
        copy = [row("LNDUSE-1", "1", "1", Det_ActionBy=" ", Det_ApplicantOrg="ACME LLC")]
        live = [row("LNDUSE-1", "1", "1", Det_ActionBy="", Det_ApplicantOrg="Acme LLC")]
        result = sql_discovery.compare_site_plan(copy, live)
        self.assertTrue(result["ok"])
        self.assertEqual(result["spacing_only"], {"Det_ActionBy": 1})
        self.assertEqual(result["column_mismatches"], {})
        self.assertEqual(sql_discovery.mismatch_kind(" ", ""), "spacing only")

    def test_against_copy_runs_the_live_text_locally_and_restores_it(self):
        seen = []

        def fake(report, selftest=False):
            seen.append((report, sd.LAND_USE_LIVE_SQL.rstrip()[-30:]))
            return site_plan_xml([row("LNDUSE-1", "1", "1")])
        original = sd.LAND_USE_LIVE_SQL
        with mock.patch.object(sd, "_run_sql_report", side_effect=fake):
            result = sql_discovery.run_compare_site_plan("copy")
        self.assertTrue(result["ok"])
        self.assertEqual(seen[0][0], "land_use")
        self.assertEqual(seen[1][0], "land_use_live")
        self.assertTrue(seen[1][1].endswith("EXEC (@q);"))
        self.assertEqual(sd.LAND_USE_LIVE_SQL, original)
        with mock.patch.object(sd, "_run_sql_report", side_effect=fake):
            sql_discovery.run_compare_site_plan("live")
        self.assertTrue(seen[-1][1].endswith("AT ERDBPROD;"))

    def test_a_failure_is_a_category(self):
        with mock.patch.object(sd, "_run_sql_report", side_effect=sd.SSRSError(403, "Login failed for CITY\\someone")):
            with self.assertRaises(sql_discovery.DiscoveryError) as caught:
                sql_discovery.run_compare_site_plan("copy")
        self.assertNotIn("someone", str(caught.exception))


if __name__ == "__main__":
    unittest.main()


class ComparisonBoundaryTests(unittest.TestCase):
    def test_wrong_empty_root_and_missing_workflow_keys_never_compare_as_success(self):
        for answer in (b'<Login/>', b'<Report Name="Wrong"/>', site_plan_xml([{'Det_RecordId':'EXAMPLE-1','Det_Task':'Planning'}])):
            with self.assertRaises(sql_discovery.DiscoveryError): sql_discovery.site_plan_rows(answer)
        with self.assertRaises(sql_discovery.DiscoveryError): sql_discovery.compare_site_plan([{'Det_Task':'Planning'}],[{'Det_Task':'Planning'}])
        self.assertTrue(sql_discovery.compare_site_plan(sql_discovery.site_plan_rows(site_plan_xml([])),[])['ok'])

    def test_space_only_contact_is_blank_for_live_additions(self):
        a=row('EXAMPLE-1','1','1',Det_ApplicantName='   ');b=dict(a,Det_ApplicantName='Avery Example')
        result=sql_discovery.compare_site_plan([a],[b]);self.assertTrue(result['ok'])
        self.assertEqual(result['contact_values_added'],1);self.assertEqual(result['contact_values_changed'],0)
        self.assertNotIn('Avery',repr(result))

    def test_comparison_without_live_flag_does_not_execute_any_query(self):
        with mock.patch.object(sql_discovery,'run_compare_site_plan') as run:
            with self.assertRaises(SystemExit) as caught: sql_discovery.main(['compare-site-plan'])
        self.assertEqual(caught.exception.code,2);run.assert_not_called()
