"""DV2 decision verification, SQL, probe and server stages: the Online
Permits intake queues (Intake, Needs Information, Left at Intake).

tools/make_intake_cases.py writes the cases (Accela rows and what staff
must see, written by hand, on a fixed clock) and the answer the real
INTAKE_SQL returns for them through tools/sql_emulate.py. This test checks
who is listed (by full parent key), which open Intake task is read when
there are two, the status and contacts each row carries, that shuffled
loads agree, that the four intake probes count the same queues the page
draws, and that the answer passes the server's checks. It also reads the
holiday cases (each on its own clock) and the four permits of the refresh
steps, whose queue and assignee change. The page stages are
tests/js/intake-cases.test.js.

Replay one case: INTAKE_CASE=T02 python -m unittest tests.test_intake_cases -v
It does NOT prove SQL Server compiles the query or what Madison's tables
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

import make_intake_cases as mk  # noqa: E402
import report_scripts as rs  # noqa: E402
import serve_dashboard as sd  # noqa: E402
import sql_emulate  # noqa: E402

SEEDS = [1, 2, 3, 4, 5] + ([int(os.environ["INTAKE_CASE_SEED"])] if os.environ.get("INTAKE_CASE_SEED") else [])
ONLY = os.environ.get("INTAKE_CASE", "")
# The page's queue for a row (intakeItemQueue), written out from the rules.
NEEDS_INFO_TASK = {"add'l info req'd", "application incomplete"}


def load_doc():
    with open(mk.CASES_PATH, encoding="utf-8") as fh:
        return json.load(fh)


def key_of(row):
    return (mk.dc.AGENCY, row["AccelaID1"], row["AccelaID2"], row["AccelaID3"])


def compare(cases, rows):
    """The first stage at which the SQL answer differs from a case, or None."""
    by_key = {}
    for r in rows:
        if key_of(r) in by_key:
            return "sql-membership: %r is listed twice" % (key_of(r),)
        by_key[key_of(r)] = r
    known = {tuple(c["key"]) for c in cases}
    for key in by_key:
        if key not in known:
            return "sql-membership: a row for no case %r" % (key,)
    for c in cases:
        e, r = c["expect"], by_key.get(tuple(c["key"]))
        where = "%s (%s)" % (c["id"], c["title"])
        if bool(r) != e["listed"]:
            return "sql-membership: %s listed=%s, expected %s" % (where, bool(r), e["listed"])
        if not r:
            continue
        if r["RecordID"] != c["record"]:
            return "sql-parent: %s names %s" % (where, r["RecordID"])
        needs = (r.get("IntakeStatus") or "").strip().lower() in NEEDS_INFO_TASK or \
            (r.get("RecordStatus") or "").strip().lower() == "additional info required"
        # `task`: the Intake status read, where the row shows the record's
        # request instead (D-26; the page test checks which it shows).
        if e["queue"] == "needinfo" and (not needs or (r.get("IntakeStatus") or "") != e.get("task", e["shown"])):
            return "sql-task: %s reads status %r" % (where, r.get("IntakeStatus"))
        if e["queue"] != "needinfo" and needs:
            return "sql-task: %s reads a request for information" % where
        people = sum(1 for k in ("ApplicantName", "ProfName", "AppContactName") if r.get(k))
        if people != e["contacts"]:
            return "sql-contacts: %s has %d contacts" % (where, people)
        if (r.get("AssignedTo") or "") != e.get("staff", ""):
            return "sql-staff: %s names %r" % (where, r.get("AssignedTo"))
    return None


class IntakeCaseFixtures(unittest.TestCase):
    def test_fixtures_are_current(self):
        self.assertEqual(mk.main(["--check"]), 0, "run python tools/make_intake_cases.py")

    def test_cases_are_synthetic_and_cover_every_queue_and_level(self):
        cases = load_doc()["cases"]
        self.assertEqual(len({c["id"] for c in cases}), len(cases))
        self.assertEqual(len({tuple(c["key"]) for c in cases}), len(cases))
        listed = [c["expect"] for c in cases if c["expect"]["listed"]]
        for q in ("intake", "needinfo", "other"):
            self.assertGreaterEqual(sum(1 for e in listed if e["queue"] == q), 3, q)
        for level in ("ok", "warn", "alert", "done"):
            self.assertTrue(any(e["level"] == level for e in listed), level)
        self.assertGreaterEqual(sum(1 for c in cases if not c["expect"]["listed"]), 7)


class IntakeSqlStage(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.doc = load_doc()
        cls.cases = cls.doc["cases"]
        cls.rows = mk.answer_rows(cls.cases)

    def test_every_case_matches_by_full_key(self):
        cases = [c for c in self.cases if not ONLY or c["id"] == ONLY]
        keys = {tuple(c["key"]) for c in cases}
        self.assertIsNone(compare(cases, [r for r in self.rows if key_of(r) in keys]))

    def test_shuffled_loads_give_the_same_answer(self):
        for seed in SEEDS:
            got = mk.answer_rows(self.cases, seed)
            self.assertIsNone(compare(self.cases, got), "seed %d" % seed)
            self.assertEqual(got, self.rows, "stage sql-load, seed %d" % seed)

    def test_one_changed_fact_is_reported_with_its_case(self):
        cases = copy.deepcopy(self.cases)
        t02 = next(c for c in cases if c["id"] == "T02")
        t02["rows"]["GPROCESS"][-1][6] = "2099-03-01"     # the request is now the older task
        self.assertRegex(compare(cases, mk.answer_rows(cases)), r"^sql-task: T02 ")
        cases = copy.deepcopy(self.cases)
        i12 = next(c for c in cases if c["id"] == "I12")
        i12["rows"]["B3CONTACT"][0][-1] = mk.TODAY           # ends today: still a contact
        self.assertRegex(compare(cases, mk.answer_rows(cases)), r"^sql-contacts: I12 ")
        cases = copy.deepcopy(self.cases)
        i09 = next(c for c in cases if c["id"] == "I09")
        i09["rows"]["GPROCESS"][-1][mk.COLUMNS["GPROCESS"].index("ASGN_FNAME")] = "Sam"
        self.assertRegex(compare(cases, mk.answer_rows(cases)), r"^sql-staff: I09 ")

    def test_the_intake_probes_count_the_queues(self):
        db = mk.connect()
        self.addCleanup(db.close)
        mk.dc.load(db, self.cases)
        probes = dict(rs.DB_PROBES)
        want = lambda q: sorted(tuple(c["key"]) for c in self.cases if c["expect"]["queue"] == q)  # noqa: E731
        listed = sorted(tuple(c["key"]) for c in self.cases if c["expect"]["listed"])
        self.assertEqual(sql_emulate.members(db, probes["db_intake_live"], mk.NOW), listed, "probe db_intake_live")
        for probe, queue in (("db_intake_queue_intake", "intake"), ("db_intake_queue_needinfo", "needinfo"),
                             ("db_intake_queue_other", "other")):
            got = sql_emulate.count(db, probes[probe], mk.NOW)
            self.assertEqual(got, len(want(queue)), "probe %s" % probe)
        # In Process trade permits only: B01, B02, B06, B12 wait; B04 has no link.
        self.assertEqual(sql_emulate.count(db, probes["db_intake_building_waits"], mk.NOW), 4)
        self.assertEqual(sql_emulate.count(db, probes["db_intake_building_none"], mk.NOW), 1)

    def test_the_answer_passes_the_servers_checks(self):
        spec = sd.DATABASE_VIEWS["intake"]
        with open(mk.ANSWER_PATH, "rb") as fh:
            data = fh.read()
        self.assertEqual(sd._database_answer_problem(data, spec["need_rows"], spec["required"], spec["report"],
                                                     spec.get("columns", ()), spec.get("payload")), "")

    def test_the_sequence(self):
        for s in self.doc["sequence"]:
            with self.subTest(step=s["id"]):
                self.assertIsNone(compare([s], mk.answer_rows([s])))
        self.assertEqual(len({tuple(s["key"]) for s in self.doc["sequence"]}), 1, "one parent throughout")

    def test_the_holiday_cases_read_the_same_rows_on_their_own_clock(self):
        for c in self.doc["holidays"]:
            with self.subTest(case=c["id"]):
                self.assertIsNone(compare([c], mk.answer_rows([c], now=c["now"])))

    def test_every_refresh_step(self):
        parents = {tuple(tuple(c["key"]) for c in s["cases"]) for s in self.doc["refreshes"]}
        self.assertEqual(len(parents), 1, "the same permits throughout")
        for s in self.doc["refreshes"]:
            for seed in [0] + SEEDS:
                with self.subTest(step=s["id"], seed=seed):
                    self.assertIsNone(compare(s["cases"], mk.answer_rows(s["cases"], seed)))
            rows = mk.iss.answer_rows([dict(s["cases"][2], rows=s["issuance_rows"])])
            self.assertEqual([r["AssignedTo"] for r in rows], [s["issue_staff"]] if s["issue_staff"] else [], s["id"])


class CrossApplyTranslation(unittest.TestCase):
    def test_a_cross_apply_drops_a_row_with_no_match(self):
        # CROSS APPLY (SELECT TOP 1 ...) keeps a permit only when it finds a
        # task. The intake candidate population requires one anyway; this
        # checks the translation itself on a permit without one.
        sql = rs.remote_batch("SELECT A.B1_ALT_ID AS RecordID, it.SD_APP_DES AS S FROM dbo.B1PERMIT AS A\n"
                              "CROSS APPLY (SELECT TOP 1 G.SD_APP_DES FROM dbo.GPROCESS AS G\n"
                              "  WHERE G.B1_PER_ID3 = A.B1_PER_ID3 ORDER BY G.SD_STP_NUM DESC) AS it\n"
                              "WHERE A.REC_STATUS = 'A' OR A.REC_STATUS = 'B'\nORDER BY A.B1_ALT_ID;")
        db = mk.connect()
        self.addCleanup(db.close)
        db.execute("INSERT INTO B1PERMIT (B1_PER_ID3, B1_ALT_ID, REC_STATUS) VALUES ('1','one','A'), ('2','two','A'),"
                   " ('3','three','B')")
        db.execute("INSERT INTO GPROCESS (B1_PER_ID3, SD_APP_DES, SD_STP_NUM) VALUES ('1','first',1), ('1','last',2),"
                   " ('3','only',1)")
        self.assertEqual(sql_emulate.rows(db, sql), [{"RecordID": "one", "S": "last"}, {"RecordID": "three", "S": "only"}])

    def test_getdate_needs_a_fixed_clock(self):
        with self.assertRaisesRegex(ValueError, "fixed clock"):
            sql_emulate.translate_batch(rs.INTAKE_SQL)


if __name__ == "__main__":
    unittest.main()
