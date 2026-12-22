"""DV5 decision verification, SQL, probe and server stages: Building Code,
Zoning, Sign/Letter and Historic.

tools/make_review_cases.py writes the cases (Accela rows and what staff must
see, written by hand, on a fixed clock) and the answers of the three
registered queries the review views read, through tools/sql_emulate.py:
ACTIVE_WORKFLOW_SQL (the daily copy's active-workflow view, passed through),
TASKS_SQL (the live current assignment) and HISTORIC_SQL. This test checks,
by full parent key, the task rows the live list returns (open Plan, Zoning,
Landmark and Local Historic Review tasks only, on active, non-void,
complete Building or Zoning permits of the agency), who HISTORIC_SQL lists
(an open Historic review, or an approved one at Permit Issuance), that each
answer's rows belong to their own parent, that shuffled loads agree, that
the probes count the same, and that every answer passes the server's check.
The page stages are tests/js/review-cases.test.js.

Replay one case: REVIEW_CASE=A02 python -m unittest tests.test_review_cases -v
Not covered here: which permits the city's BI_PERMIT_ACTIVE_WORKFLOW view
lists (its rows are the cases' own), the SSRS reports, and whether SQL
Server compiles the queries or what Madison's tables hold
(docs/DECISION_VERIFICATION.md#city-check).
"""

import no_city; no_city.on()  # no test may reach a city server
import copy
import json
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))

import make_review_cases as mk  # noqa: E402
import report_scripts as rs  # noqa: E402
import serve_dashboard as sd  # noqa: E402
import sql_emulate  # noqa: E402

SEEDS = [1, 2, 3, 4, 5] + ([int(os.environ["REVIEW_CASE_SEED"])] if os.environ.get("REVIEW_CASE_SEED") else [])
ONLY = os.environ.get("REVIEW_CASE", "")


def load_doc():
    with open(mk.CASES_PATH, encoding="utf-8") as fh:
        return json.load(fh)


def by_record(cases):
    """A record number belongs to one case per agency; the answers carry
    the Accela ids, so rows are matched by the full parent key."""
    return {tuple(c["key"]): c for c in cases}


def compare(cases, main, tasks, historic):
    """The first stage at which an answer differs from a case, or None."""
    known = by_record(cases)
    stages = [("sql-main", main, lambda r: ("MADISON", r["T_ID1"], r["T_ID2"], r["T_ID3"]), "RECORD_ID"),
              ("sql-tasks", tasks, lambda r: ("MADISON", r["AccelaID1"], r["AccelaID2"], r["AccelaID3"]), "RecordID"),
              ("sql-historic", historic, lambda r: ("MADISON", r["AccelaID1"], r["AccelaID2"], r["AccelaID3"]),
               "RecordID")]
    got = {}
    for stage, rows, key, rid in stages:
        got[stage] = {}
        for r in rows:
            c = known.get(key(r))
            if not c:
                return "%s: a row for no case %r" % (stage, key(r))
            if r[rid] != c["record"]:
                return "%s-parent: %s has another record's row" % (stage, c["id"])
            got[stage].setdefault(c["id"], []).append(r)
    seen = set()
    for r in tasks:
        k = (r["RecordID"], r["ProcessId"], r["StepId"])
        if k in seen:
            return "sql-tasks-key: the row key %r is repeated" % (k,)
        seen.add(k)
    for c in cases:
        e, where = c["expect"], "%s (%s)" % (c["id"], c["title"])
        if bool(got["sql-main"].get(c["id"])) != e["main"]:
            return "sql-main: %s listed=%s, expected %s" % (where, not e["main"], e["main"])
        labels = sorted("%s/%s" % (r["Task"], r.get("AssignedTo") or "") for r in got["sql-tasks"].get(c["id"], []))
        if labels != e["tasks"]:
            return "sql-tasks: %s returns %r" % (where, labels)
        h = got["sql-historic"].get(c["id"], [])
        if bool(h) != e["historic"] or len(h) > 1:
            return "sql-historic: %s returns %d rows, expected %s" % (where, len(h), int(e["historic"]))
    return None


def answers(cases, seed=0):
    return mk.main_rows(cases, seed), mk.task_rows(cases, seed), mk.historic_rows(cases, seed)


class ReviewCaseFixtures(unittest.TestCase):
    def test_fixtures_are_current(self):
        self.assertEqual(mk.main(["--check"]), 0, "run python tools/make_review_cases.py")

    def test_cases_cover_every_view_and_category(self):
        cases = load_doc()["cases"]
        self.assertEqual(len({c["id"] for c in cases}), len(cases))
        self.assertEqual(len({tuple(c["key"]) for c in cases}), len(cases))
        views = {v for c in cases for v in c["expect"]["views"]}
        self.assertEqual(views, set(mk.VIEWS))
        for name in ("lead", "ages", "waits", "groups", "context"):
            self.assertTrue(any(name in c["expect"] for c in cases), name)
        colours = {a[1] for c in cases for a in c["expect"].get("ages", {}).values()}
        self.assertEqual(colours, {"green", "yellow", "red"})
        cats = {c["expect"][t][0] for c in cases for t in ("plan", "zon", "land", "hld") if c["expect"][t]}
        self.assertEqual(cats, {mk.IN_LINE, mk.NEEDS, mk.REVISIONS, mk.DONE, mk.READY, mk.OTHER})
        self.assertGreaterEqual(sum(1 for c in cases if not c["expect"]["views"]), 8)


class ReviewSqlStage(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cases = load_doc()["cases"]
        cls.answers = answers(cls.cases)

    def test_every_case_matches_by_full_key(self):
        keys = {tuple(c["key"]) for c in self.cases if not ONLY or c["id"] == ONLY}
        cases = [c for c in self.cases if tuple(c["key"]) in keys]
        mine = lambda rows, k: [r for r in rows if ("MADISON",) + tuple(r[x] for x in k) in keys]  # noqa: E731
        main, tasks, historic = self.answers
        self.assertIsNone(compare(cases, mine(main, ("T_ID1", "T_ID2", "T_ID3")),
                                  mine(tasks, ("AccelaID1", "AccelaID2", "AccelaID3")),
                                  mine(historic, ("AccelaID1", "AccelaID2", "AccelaID3"))))

    def test_shuffled_loads_give_the_same_answers(self):
        for seed in SEEDS:
            got = answers(self.cases, seed)
            self.assertIsNone(compare(self.cases, *got), "seed %d" % seed)
            self.assertEqual(got[1:], self.answers[1:], "stage sql-load, seed %d" % seed)

    def test_one_changed_fact_is_reported_with_its_case(self):
        # A02's later assignment finished: one open instance left.
        cases = copy.deepcopy(self.cases)
        a02 = next(c for c in cases if c["id"] == "A02")
        a02["rows"]["GPROCESS"][1][mk.COLUMNS["GPROCESS"].index("SD_CHK_LV2")] = "Y"
        self.assertRegex(compare(cases, *answers(cases)), r"^sql-tasks: A02 ")
        # T04 gains Permit Issuance: its approval is now in the Historic answer.
        cases = copy.deepcopy(self.cases)
        t04 = next(c for c in cases if c["id"] == "T04")
        row = list(t04["rows"]["GPROCESS"][0])
        cols = mk.COLUMNS["GPROCESS"]
        row[cols.index("SD_PRO_DES")], row[cols.index("SD_CHK_LV1")], row[cols.index("SD_CHK_LV2")] = \
            "Permit Issuance", "Y", "N"
        row[cols.index("SD_STP_NUM")] = 9
        t04["rows"]["GPROCESS"].append(row)
        self.assertRegex(compare(cases, *answers(cases)), r"^sql-historic: T04 ")

    def test_the_probes_count_the_rows(self):
        db = mk.connect()
        self.addCleanup(db.close)
        mk.load(db, self.cases)
        probes = dict(rs.DB_PROBES)
        main, tasks, historic = self.answers
        self.assertEqual(sql_emulate.count(db, probes["db_tasks_live"], mk.NOW), len(tasks))
        # db_historic_live is an access check: it counts every open Landmark
        # and Local Historic Review TASK of the agency, whatever its record
        # (inactive, Planning, incomplete) and two on one record, not the
        # records Historic lists. Written by hand: A05, T01, T02 (two), T05,
        # T07, T08, T09 and T10 (explained difference, DV5): 9. Then T11 to
        # T17 and T19 to T21 (10; T18's are finished or never reached), T22 to
        # T27 (two each, 12), T28, D01 to D13, T30 and T33: 38 more.
        self.assertEqual(sql_emulate.count(db, probes["db_historic_live"], mk.NOW), 9 + 38)
        # Listed: 6 of the first cases, then T13 to T28 (16), D01 to D13, T30, T32, T33.
        self.assertEqual(len(historic), 6 + 16 + 13 + 3)

    def test_the_answers_pass_the_servers_check(self):
        for path, report, key in [(mk.MAIN_PATH, "active_workflow", ("RECORD_ID",)),
                                  (mk.TASKS_PATH, "tasks", ("RecordID",)),
                                  (mk.HISTORIC_PATH, "historic", ("RecordID",))]:
            with open(path, "rb") as fh:
                data = fh.read()
            self.assertEqual(sd._database_answer_problem(data, False, key, report), "", report)


if __name__ == "__main__":
    unittest.main()
