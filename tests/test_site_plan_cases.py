"""DV4 decision verification, SQL, probe and server stages: Site Plan Review.

tools/make_site_plan_cases.py writes the cases (Accela rows and what staff
must see, written by hand, on a fixed clock) and the answer the real
LAND_USE_LIVE_SQL returns for them through tools/sql_emulate.py. This test
checks who is listed (by full parent key), which task rows each record
returns (only active tasks, and every reported subtask of an active LM
Agency Verification parent), that the row keys are unique, that shuffled
loads agree, that db_site_plan_live counts the same rows, and that the
answer passes the server's check. The page stages are
tests/js/site-plan-cases.test.js.

Replay one case: SITE_PLAN_CASE=P04 python -m unittest tests.test_site_plan_cases -v
LAND_USE_SQL (the daily copy, read when the live query fails) runs on the same
cases as the copy holds them: the same answer where nothing changed since
yesterday, yesterday's where something did (C01 to C05). Its view rows are
built by the documented mapping, so this checks the query, not the views.
Not covered here: the SSRS report, the last fallback; and whether SQL Server
compiles the query or what Madison's tables hold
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

import make_site_plan_cases as mk  # noqa: E402
import report_scripts as rs  # noqa: E402
import serve_dashboard as sd  # noqa: E402
import sql_emulate  # noqa: E402

SEEDS = [1, 2, 3, 4, 5] + ([int(os.environ["SITE_PLAN_CASE_SEED"])] if os.environ.get("SITE_PLAN_CASE_SEED") else [])
ONLY = os.environ.get("SITE_PLAN_CASE", "")


def load_doc():
    with open(mk.CASES_PATH, encoding="utf-8") as fh:
        return json.load(fh)


def key_of(row):
    return (row["AgencyId"], row["TID1"], row["TID2"], row["TID3"])


def label(row):
    """The task as the page names it (a subtask under its LM parent)."""
    if row["ParentTask"] == mk.LM and row["Task"] != mk.LM:
        return mk.lm_child(row["Task"])
    return row["Task"]


def compare(cases, rows):
    """The first stage at which the SQL answer differs from a case, or None."""
    by_key, seen, repeats = {}, {}, {}
    for r in rows:
        k = (r["RecordId"], r["TID4"], r["TID5"])
        if k in seen:
            # The same task again (D01): only where the case says so, and
            # with nothing different in it.
            if seen[k] != r:
                return "sql-key: the row key %r comes with two contents" % (k,)
            repeats[key_of(r)] = repeats.get(key_of(r), 0) + 1
            continue
        seen[k] = r
        by_key.setdefault(key_of(r), []).append(r)
    known = {tuple(c["key"]) for c in cases}
    for key in by_key:
        if key not in known:
            return "sql-membership: a row for no case %r" % (key,)
    for c in cases:
        e, got = c["expect"], by_key.get(tuple(c["key"]), [])
        where = "%s (%s)" % (c["id"], c["title"])
        if bool(got) != e["listed"]:
            return "sql-membership: %s listed=%s, expected %s" % (where, bool(got), e["listed"])
        if any(r["RecordId"] != c["record"] for r in got):
            return "sql-parent: %s has another record's row" % where
        again = repeats.get(tuple(c["key"]), 0)
        if again != e.get("repeats", 0):
            return "sql-key: %s repeats %d rows, expected %d" % (where, again, e.get("repeats", 0))
        labels = sorted(label(r) if r["Task"] else mk.lm_child("") for r in got)
        if not e["listed"]:
            continue
        want = sorted(x for x in e["rows"])
        if [x for x in labels if x != mk.lm_child("")] != want:
            return "sql-tasks: %s returns %r" % (where, labels)
        if e.get("order") and [label(r) for r in got] != e["order"]:
            return "sql-order: %s returns %r" % (where, [label(r) for r in got])
    return None


class SitePlanCaseFixtures(unittest.TestCase):
    def test_fixtures_are_current(self):
        self.assertEqual(mk.main(["--check"]), 0, "run python tools/make_site_plan_cases.py")

    def test_cases_cover_every_verdict(self):
        doc = load_doc()
        cases = doc["cases"]
        self.assertEqual(len({c["id"] for c in cases}), len(cases))
        self.assertEqual(len({tuple(c["key"]) for c in cases}), len(cases))
        verdicts = {c["expect"]["lm"] for c in cases if c["expect"]["listed"]}
        self.assertEqual(verdicts, {None, "ready", "one", "check", "progress"})
        self.assertGreaterEqual(sum(1 for c in cases if not c["expect"]["listed"]), 9)
        ids = {c["id"] for c in cases}
        self.assertTrue(all(f["case"] in ids for f in doc["filters"]))


class SitePlanSqlStage(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cases = load_doc()["cases"]
        cls.rows = mk.answer_rows(cls.cases)
        cls.shared = [c for c in cls.cases if not c["expect"]["refused"]]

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
        # P04's set-aside subtask: its parent becomes inactive, so neither the
        # parent nor its subtasks are read.
        cases = copy.deepcopy(self.cases)
        p04 = next(c for c in cases if c["id"] == "P04")
        active = mk.COLUMNS["GPROCESS"].index("SD_CHK_LV1")
        p04["rows"]["GPROCESS"][0][active] = "N"
        self.assertRegex(compare(cases, mk.answer_rows(cases)), r"^sql-membership: P04 ")
        # W02 opened one day earlier leaves the window.
        cases = copy.deepcopy(self.cases)
        w02 = next(c for c in cases if c["id"] == "W02")
        w02["rows"]["B1PERMIT"][0][mk.COLUMNS["B1PERMIT"].index("B1_FILE_DD")] = "2098-03-17"
        self.assertRegex(compare(cases, mk.answer_rows(cases)), r"^sql-membership: W02 ")

    def test_the_daily_copy_answers_every_case_from_its_own_rows(self):
        cases = mk.in_copy(self.cases)
        self.assertEqual({c["id"] for c in self.cases} - {c["id"] for c in cases}, set(mk.NOT_IN_COPY))
        got = mk.copy_answer_rows(cases)
        self.assertIsNone(compare(cases, got))
        # Where nothing changed since yesterday both queries give the same
        # rows and values, except the contacts of the record types
        # PL_LNDUSE leaves out (documented above LAND_USE_LIVE_SQL).
        changed = {c["record"] for c in self.cases if "copy" in c}
        self.assertEqual(len(changed), 5)
        contacts = ("RespPartyName", "RespPartyOrg", "RespPartyEmail", "ApplicantName", "ApplicantOrg", "ApplicantEmail")

        def values(rows):
            return sorted([str(v or "") for k, v in r.items()
                           if r["RecordId"].startswith("LNDUSE") or k not in contacts] for r in rows)
        keep = {c["record"] for c in cases} - changed
        self.assertEqual(values(r for r in got if r["RecordId"] in keep),
                         values(r for r in self.rows if r["RecordId"] in keep))
        spr = [r for rows in (self.rows, got) for r in rows if r["RecordId"].startswith("LNDSPR")]
        self.assertEqual([r["ApplicantName"].strip() for r in spr], ["Pat Example", ""])

    def test_of_two_contacts_the_one_accela_marks_primary_is_named(self):
        # A city count on December 27, 2026: the report view named the primary
        # contact, this query the one entered first.
        def named(kind, column, *people):
            c = copy.deepcopy(next(x for x in self.cases if x["expect"]["listed"]))
            at, first = mk.COLUMNS["B3CONTACT"].index, list(c["rows"]["B3CONTACT"][0])
            c["rows"]["B3CONTACT"] = rows = []
            for number, (who, flag, status) in enumerate(people, 1):
                row = list(first)
                for name, value in (("B1_CONTACT_NBR", number), ("B1_CONTACT_TYPE", kind), ("B1_FNAME", who),
                                    ("B1_FLAG", flag), ("REC_STATUS", status), ("B1_EMAIL", who.lower() + "@example.com")):
                    row[at(name)] = value
                rows.append(row)
            got = {(r[column + "Name"].split()[0], r[column + "Email"].split("@")[0]) for r in mk.answer_rows([c])}
            self.assertEqual(len(got), 1)
            return got.pop()
        for kind, column in (("Applicant", "Applicant"), ("Responsible Party", "RespParty")):
            with self.subTest(kind=kind):
                self.assertEqual(named(kind, column, ("Pat", "N", "A"), ("Sam", "Y", "A")), ("Sam", "sam"))
                self.assertEqual(named(kind, column, ("Pat", None, "A"), ("Sam", None, "A")), ("Pat", "pat"))
                self.assertEqual(named(kind, column, ("Pat", "N", "A"), ("Sam", "Y", "I")), ("Pat", "pat"))

    def test_the_daily_copy_orders_tasks_as_the_live_query_does(self):
        # D-20 (maintainer, 2026-12-22): workflow order in both.
        order = ["Planning Review", mk.LM, mk.lm_child("Fire Prevention"), mk.lm_child("Traffic Engineering"), "Final Review"]
        o03 = next(c for c in self.cases if c["id"] == "O03")
        self.assertEqual([label(r) for r in mk.copy_answer_rows([o03])], order)
        self.assertEqual([label(r) for r in self.rows if r["RecordId"] == o03["record"]], order)
        same = [c for c in mk.in_copy(self.cases) if "copy" not in c]
        tasks = lambda rows: [(r["RecordId"], r["TID4"], r["TID5"]) for r in rows]
        keep = {c["record"] for c in same}
        self.assertEqual(tasks(mk.copy_answer_rows(same)), tasks(r for r in self.rows if r["RecordId"] in keep))

    def test_the_probe_counts_the_rows(self):
        db = mk.connect()
        self.addCleanup(db.close)
        mk.load(db, self.cases)
        # Task rows, not answer rows: D01's repeats come from a join the
        # probe does not make.
        # A task without a name is a row too (TRIAL-118).
        want = sum(len(c["expect"]["rows"]) + c["expect"].get("unnamed", 0) for c in self.cases)
        self.assertEqual(sql_emulate.count(db, dict(rs.DB_PROBES)["db_site_plan_live"], mk.NOW), want)

    def test_both_probes_count_the_same_tasks_on_the_same_data(self):
        def live(cases):
            db = mk.connect()
            try:
                mk.load(db, cases)
                return sql_emulate.count(db, dict(rs.DB_PROBES)["db_site_plan_live"], mk.NOW)
            finally:
                db.close()
        # The live tables and the copy hold the same rows: equal, for all
        # the cases together and each one alone (so no two errors cancel).
        same = [c for c in self.cases if c["id"] not in mk.NOT_IN_COPY and "copy" not in c]
        self.assertGreater(live(same), 60)
        self.assertEqual(mk.copy_count(same), live(same))
        for c in same:
            self.assertEqual(mk.copy_count([c]), live([c]), c["id"])
        # A day of change: each count follows its own rows. C03 closed (one
        # task gone live), C04 opened and C05 moved from one task to two.
        for cid, now, before in (("C03", 0, 1), ("C04", 1, 0), ("C05", 2, 1)):
            c = next(x for x in self.cases if x["id"] == cid)
            self.assertEqual((live([c]), mk.copy_count([mk.copy_case(c)])), (now, before), cid)

    def test_the_answers_pass_the_servers_check(self):
        with open(mk.ANSWER_PATH, "rb") as fh:
            data = fh.read()
        self.assertEqual(sd._database_answer_problem(data, False, ("Det_RecordId",), "land_use_live"), "")
        with open(mk.COPY_PATH, "rb") as fh:
            self.assertEqual(sd._database_answer_problem(fh.read(), False, ("Det_RecordId",), "land_use"), "")
            self.assertEqual(sd._land_use_answer_problem(data, "land_use_live"), "", "its few unnamed tasks are gaps, not a layout")
        # As many unnamed as named: the server refuses it, as the page does
        # (tests/js/site-plan-cases.test.js), and tries its next source.
        for c in load_doc()["cases"]:
            if c["expect"]["refused"]:
                self.assertIn("without a task name", sd._land_use_answer_problem(c["answer"].encode("utf-8"), "land_use_live"), c["id"])


if __name__ == "__main__":
    unittest.main()
