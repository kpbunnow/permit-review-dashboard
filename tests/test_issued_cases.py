"""DV3 decision verification, SQL, probe and server stages: the Issued
permits list, its inspection summary and one permit's inspection history.

tools/make_issued_cases.py writes the cases (Accela rows and what staff must
see, written by hand, on a fixed clock) and the answers the real ISSUED_SQL,
ISSUED_INSPECTIONS_SQL and INSPECTIONS_SQL return for them through
tools/sql_emulate.py. This test checks who is listed (by full parent key),
the issued date and staff each row carries, each permit's completed and
scheduled counts, next date and latest completed inspection, that the
latest one is the first in its own Full details history (the same
inspection of the same parent), the history's order, exclusions and
comments, that shuffled loads agree, that the issued probes count what
the list holds, and that the answers pass the server's checks and row
budget. The page stages are tests/js/issued-cases.test.js.

Replay one case: ISSUED_CASE=Q18 python -m unittest tests.test_issued_cases -v
It does NOT prove SQL Server compiles the queries or what Madison's tables
hold (docs/DECISION_VERIFICATION.md#city-check).
"""

import no_city; no_city.on()  # no test may reach a city server
import copy
import json
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))

import make_issued_cases as mk  # noqa: E402
import report_scripts as rs  # noqa: E402
import serve_dashboard as sd  # noqa: E402
import sql_emulate  # noqa: E402

SEEDS = [1, 2, 3, 4, 5] + ([int(os.environ["ISSUED_CASE_SEED"])] if os.environ.get("ISSUED_CASE_SEED") else [])
ONLY = os.environ.get("ISSUED_CASE", "")


def load_doc():
    with open(mk.CASES_PATH, encoding="utf-8") as fh:
        return json.load(fh)


def key_of(row):
    return (mk.dc.AGENCY, row["AccelaID1"], row["AccelaID2"], row["AccelaID3"])


def day(v):
    return (v or "")[:10] or None


def compare(cases, rows, summary):
    """The first stage at which the answers differ from a case, or None."""
    by_key, by_record = {}, {}
    for r in rows:
        if key_of(r) in by_key:
            return "sql-membership: %r is listed twice" % (key_of(r),)
        by_key[key_of(r)] = r
    for s in summary:
        if s["RecordID"] in by_record:
            return "sql-summary: %s has two summaries" % s["RecordID"]
        by_record[s["RecordID"]] = s
    known = {tuple(c["key"]) for c in cases}
    for key in by_key:
        if key not in known:
            return "sql-membership: a row for no case %r" % (key,)
    if set(by_record) != {r["RecordID"] for r in rows}:
        return "sql-summary: the summary lists other permits than the list"
    for c in cases:
        e, r = c["expect"], by_key.get(tuple(c["key"]))
        where = "%s (%s)" % (c["id"], c["title"])
        if bool(r) != e["listed"]:
            return "sql-membership: %s listed=%s, expected %s" % (where, bool(r), e["listed"])
        if not r:
            continue
        if r["RecordID"] != c["record"]:
            return "sql-parent: %s names %s" % (where, r["RecordID"])
        if day(r["IssuedDate"]) != e["issued"]:
            return "sql-issued-date: %s reads %s" % (where, r["IssuedDate"])
        if r.get("AssignedStaff") != e["staff"]:
            return "sql-staff: %s reads %r" % (where, r.get("AssignedStaff"))
        s = by_record[c["record"]]
        got = (int(s["InspectionsDone"]), int(s["InspectionsPending"]), day(s.get("NextInspectionDate")))
        if got != (e["done"], e["pending"], e["next"]):
            return "sql-summary: %s reads done/pending/next %r" % (where, got)
        # TRIAL-34-P: the next one from today on, the last one and the undated.
        got = (day(s.get("UpcomingInspectionDate")), day(s.get("LatestScheduledDate")), s.get("InspectionsUndated"))
        if got != (e["upcoming"], e["latest"], str(e["undated"])):
            return "sql-schedule: %s reads upcoming/latest/undated %r" % (where, got)
        last = [int(s["LastInspectionId"]), s["LastInspectionType"], s["LastInspectionResult"],
                s["LastInspectionDate"]] if s.get("LastInspectionId") else None
        if last != e["last"]:
            return "sql-latest: %s reads %r" % (where, last)
    return None


def compare_history(case, rows):
    """One permit's INSPECTIONS_SQL answer against its case."""
    e, where = case["expect"], "%s (%s)" % (case["id"], case["title"])
    if any(r["RecordID"] != case["record"] for r in rows):
        return "sql-history-parent: %s has another permit's inspection" % where
    if len(rows) != e["done"]:
        return "sql-history: %s lists %d, the summary counts %d" % (where, len(rows), e["done"])
    ids = [int(r["InspectionId"]) for r in rows]
    if e["last"] and ids[0] != e["last"][0]:
        return "sql-latest-history: %s history starts with %d, the latest is %d" % (where, ids[0], e["last"][0])
    if e["last"] and [rows[0]["InspectionType"], rows[0]["Result"], rows[0]["InspectionDate"]] != e["last"][1:]:
        return "sql-latest-history: %s first row is not the latest inspection" % where
    if e["history"] is not None and ids != e["history"]:
        return "sql-history-order: %s lists %r" % (where, ids)
    comments = {r["InspectionId"]: r["ResultComment"] for r in rows if r.get("ResultComment")}
    if e["history"] is not None and comments != e["comments"]:
        return "sql-history-comments: %s has %r" % (where, comments)
    return None


class IssuedCaseFixtures(unittest.TestCase):
    def test_fixtures_are_current(self):
        self.assertEqual(mk.main(["--check"]), 0, "run python tools/make_issued_cases.py")

    def test_cases_cover_every_view_and_inspection_state(self):
        cases = load_doc()["cases"]
        self.assertEqual(len({c["id"] for c in cases}), len(cases))
        self.assertEqual(len({tuple(c["key"]) for c in cases}), len(cases))
        listed = [c["expect"] for c in cases if c["expect"]["listed"]]
        for view in mk.VIEWS:
            self.assertGreaterEqual(sum(1 for e in listed if view in e["views"]), 3 if view != "issued" else 10, view)
        for state in ("none", "scheduled", "completed"):
            self.assertTrue(any(e["state"] == state for e in listed), state)
        self.assertTrue(any(len(e["views"]) > 2 for e in listed), "a permit in two queues")
        self.assertGreaterEqual(sum(1 for c in cases if not c["expect"]["listed"]), 10)


class IssuedSqlStage(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cases = load_doc()["cases"]
        cls.rows = mk.answer_rows(cls.cases)
        cls.summary = mk.summary_rows(cls.cases)

    def test_every_case_matches_by_full_key(self):
        cases = [c for c in self.cases if not ONLY or c["id"] == ONLY]
        keys = {tuple(c["key"]) for c in cases}
        rows = [r for r in self.rows if key_of(r) in keys]
        records = {r["RecordID"] for r in rows}
        self.assertIsNone(compare(cases, rows, [s for s in self.summary if s["RecordID"] in records]))

    def test_every_history_matches_its_summary_and_case(self):
        for c in self.cases:
            if c["expect"]["listed"] and (not ONLY or c["id"] == ONLY):
                with self.subTest(case=c["id"]):
                    self.assertIsNone(compare_history(c, mk.history_rows(self.cases, c["record"])))

    def test_shuffled_loads_give_the_same_answers(self):
        for seed in SEEDS:
            rows, summary = mk.answer_rows(self.cases, seed), mk.summary_rows(self.cases, seed)
            self.assertIsNone(compare(self.cases, rows, summary), "seed %d" % seed)
            self.assertEqual(rows, self.rows, "stage sql-load, seed %d" % seed)
            self.assertEqual(summary, self.summary, "stage sql-load summary, seed %d" % seed)
            h01 = next(c for c in self.cases if c["id"] == "H01")
            self.assertIsNone(compare_history(h01, mk.history_rows(self.cases, h01["record"], seed)), seed)

    def test_only_the_next_date_depends_on_the_databases_day(self):
        # A minute before and after midnight, by hand: SG1 has inspections
        # marked Scheduled on 2, 20 and 27 March. The earliest, the last and
        # the undated count are the same, so an answer kept past midnight can
        # still be read with the page's own date.
        cases = [c for c in self.cases if c["id"] in ("SG1", "SB1")]
        for now, sb1, sg1 in (("2099-03-18 23:59:00", "2099-03-18", "2099-03-20"),
                              ("2099-03-19 00:01:00", None, "2099-03-20"),
                              ("2099-03-21 00:01:00", None, "2099-03-27"),
                              ("2099-03-28 00:01:00", None, None)):
            got = {r["RecordID"]: r for r in mk.summary_rows(cases, now=now)}
            rows = {c["id"]: got[c["record"]] for c in cases}
            self.assertEqual((rows["SB1"]["UpcomingInspectionDate"], rows["SG1"]["UpcomingInspectionDate"]), (sb1, sg1), now)
            self.assertEqual([rows["SG1"][k] for k in ("NextInspectionDate", "LatestScheduledDate", "InspectionsUndated",
                                                       "InspectionsPending")], ["2099-03-02", "2099-03-27", "0", "3"], now)

    def test_one_changed_fact_is_reported_with_its_case(self):
        # Inspection 10 becomes 8: the failed 9 is now the latest that day.
        cases = copy.deepcopy(self.cases)
        q18 = next(c for c in cases if c["id"] == "Q18")
        col = mk.COLUMNS["G6ACTION"].index("G6_ACT_NUM")
        q18["rows"]["G6ACTION"][1][col] = 8
        self.assertRegex(compare(cases, mk.answer_rows(cases), mk.summary_rows(cases)), r"^sql-latest: Q18 ")
        # The first day of the window moves one day out.
        cases = copy.deepcopy(self.cases)
        l03 = next(c for c in cases if c["id"] == "L03")
        l03["rows"]["GPROCESS"][0][mk.COLUMNS["GPROCESS"].index("G6_STAT_DD")] = "2096-03-16"
        self.assertRegex(compare(cases, mk.answer_rows(cases), mk.summary_rows(cases)), r"^sql-membership: L03 ")
        # A request comment changed to a result comment shows in the history.
        cases = copy.deepcopy(self.cases)
        h01 = next(c for c in cases if c["id"] == "H01")
        h01["rows"]["BACTIVITY_COMMENT"][2][mk.COLUMNS["BACTIVITY_COMMENT"].index("COMMENT_TYPE")] = mk.RESULT_COMMENT
        self.assertRegex(compare_history(h01, mk.history_rows(cases, h01["record"])), r"^sql-history-comments: H01 ")

    def test_the_issued_probes_count_the_list(self):
        db = mk.connect()
        self.addCleanup(db.close)
        mk.load(db, self.cases)
        probes = dict(rs.DB_PROBES)
        listed = [c for c in self.cases if c["expect"]["listed"]]
        keys = sorted(tuple(c["key"]) for c in listed)
        for probe in ("db_issued_live", "db_issued_old_form"):
            self.assertEqual(sql_emulate.members(db, probes[probe], mk.NOW), keys, "probe %s" % probe)
        self.assertEqual(sql_emulate.count(db, probes["db_issued_inspections_live"], mk.NOW),
                         sum(1 for c in listed if c["expect"]["done"]), "probe db_issued_inspections_live")
        self.assertEqual(sql_emulate.count(db, probes["db_inspections_live"], mk.NOW),
                         sum(c["expect"]["done"] for c in listed), "probe db_inspections_live")
        self.assertEqual(sql_emulate.count(db, probes["db_issued_assigned"], mk.NOW),
                         sum(1 for c in listed if c["expect"]["staff"]), "probe db_issued_assigned")
        # Named: a staff record matches the id (L18, L20, L23), not L19's.
        self.assertEqual(sql_emulate.count(db, probes["db_issued_assigned_named"], mk.NOW), 3,
                         "probe db_issued_assigned_named")


class IssuedServerStage(unittest.TestCase):
    def check(self, view, data):
        spec = sd.DATABASE_VIEWS[view]
        return sd._database_answer_problem(data, spec["need_rows"], spec["required"], spec["report"],
                                           spec.get("columns", ()), spec.get("payload"))

    def test_the_answers_pass_the_servers_checks(self):
        for view, path in (("issued", mk.ANSWER_PATH), ("issued_inspections", mk.SUMMARY_PATH)):
            with open(path, "rb") as fh:
                self.assertEqual(self.check(view, fh.read()), "", view)
        with open(mk.HISTORY_PATH, encoding="utf-8") as fh:
            for record, text in json.load(fh).items():
                self.assertEqual(self.check("inspections", text.encode("utf-8")), "", record)
                self.assertIn('DashboardScope="record=%s"' % record, text)

    def test_a_history_over_500_is_refused_not_cut(self):
        # INSPECTIONS_SQL reads TOP (501); the server's budget is 500 rows,
        # so 501 refuses the answer rather than show part of a history.
        case = mk.Case(90, "P01", "500 results", mk.ago(400))
        for i in range(501):
            case.insp(done=mk.ago(300 - i % 300))
        cases = [case.data()]
        rows = mk.history_rows(cases, case.alt)
        self.assertEqual(len(rows), 501, "TOP (501) reads one past the budget")
        self.assertEqual(self.check("inspections", mk.history_xml(rows[:500], case.alt).encode("utf-8")), "")
        with self.assertRaises(sd.SSRSError) as raised:
            self.check("inspections", mk.history_xml(rows, case.alt).encode("utf-8"))
        self.assertEqual(raised.exception.http_code, 413)


class Translation(unittest.TestCase):
    def test_dateadd_and_top_n_and_bound_values(self):
        db = mk.connect()
        self.addCleanup(db.close)
        db.execute("INSERT INTO G6ACTION (B1_PER_ID3, G6_ACT_NUM, G6_COMPL_DD) VALUES ('1', 1, '2099-03-17'),"
                   " ('1', 2, '2099-03-16 23:59:00'), ('2', 3, '2099-03-17')")
        sql = rs.remote_batch("SELECT TOP (1) I.G6_ACT_NUM AS N FROM dbo.G6ACTION AS I\n"
                              "WHERE I.B1_PER_ID3 = ? AND I.G6_COMPL_DD >= DATEADD(day, -1, CAST(GETDATE() AS date))\n"
                              "ORDER BY I.G6_ACT_NUM DESC;", params=("@p_x",))
        self.assertEqual(sql_emulate.rows(db, sql, mk.NOW, ("1",)), [{"N": 1}])
        with self.assertRaisesRegex(ValueError, "markers"):
            sql_emulate.rows(db, sql, mk.NOW)
        with self.assertRaisesRegex(ValueError, "untranslated"):
            sql_emulate.translate(rs.remote_batch("SELECT DATEADD(week, 1, A.D) FROM dbo.T AS A;"))


    def test_a_correlated_first_row_orders_in_an_inner_select(self):
        # SQLite before 3.53 (as on the CI runner) refuses an outer column in a
        # correlated subquery's ORDER BY; the order terms move inward.
        text = sql_emulate.translate(rs.remote_batch(
            "SELECT (SELECT TOP 1 S.GA_FNAME FROM dbo.G3STAFFS AS S WHERE S.SERV_PROV_CODE = A.SERV_PROV_CODE\n"
            "ORDER BY CASE WHEN S.USER_NAME = A.B1_ALT_ID THEN 0 ELSE 1 END, S.GA_LNAME DESC) AS N\n"
            "FROM dbo.B1PERMIT AS A;"))
        self.assertNotRegex(text, r"ORDER BY[^)]*\bA\.")
        self.assertIn("ORDER BY o_0, o_1 DESC LIMIT 1", text)
        db = mk.connect()
        self.addCleanup(db.close)
        db.execute("INSERT INTO B1PERMIT (SERV_PROV_CODE, B1_ALT_ID) VALUES ('MADISON', 'PEXAMPLE')")
        for row in mk.STAFF:
            sql_emulate.insert(db, "G3STAFFS", list(row))
        self.assertEqual([r[0] for r in db.execute(text)], ["Pat"])

if __name__ == "__main__":
    unittest.main()
