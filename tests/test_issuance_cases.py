"""DV1 decision verification, SQL, probe and server stages: Ready to
Issue and no-review issuance.

tools/make_issuance_cases.py writes the cases (Accela table rows and what
staff must see, written by hand from the documented rules) and the answer
the real ISSUANCE_SQL batch returns for them, run on SQLite through
tools/sql_emulate.py (a mechanical translation that refuses constructs it
does not know, with SQL Server's case- and trailing-space-insensitive
comparisons). This test checks: which permits are listed and how many rows
each gives (by the full parent key, never the record number alone), the
evidence columns a decision reads, the no-review basis, that a shuffled load
gives the same answer, that the three diagnostics count the same population,
that the answer passes the server's own checks, and the refresh sequence.
The page stages are tests/js/issuance-cases.test.js on the same answer.

A failure names the stage, the case and the seed. Replay one case with
  ISSUANCE_CASE=R01 python -m unittest tests.test_issuance_cases -v
and add a seed with ISSUANCE_CASE_SEED=<n>.

It does NOT prove SQL Server compiles or plans the batch, or what Madison's
tables hold: that is the city-PC run (docs/DECISION_VERIFICATION.md).
"""

import no_city; no_city.on()  # no test may reach a city server
import collections
import copy
import json
import os
import re
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))

import make_issuance_cases as mk  # noqa: E402
import report_scripts as rs  # noqa: E402
import serve_dashboard as sd  # noqa: E402
import sql_emulate  # noqa: E402

SEEDS = [1, 2, 3, 4, 5] + ([int(os.environ["ISSUANCE_CASE_SEED"])] if os.environ.get("ISSUANCE_CASE_SEED") else [])
ONLY = os.environ.get("ISSUANCE_CASE", "")


def load_doc():
    with open(mk.CASES_PATH, encoding="utf-8") as fh:
        return json.load(fh)


def key_of(row):
    return (mk.AGENCY, row["AccelaID1"], row["AccelaID2"], row["AccelaID3"])


def compare(cases, rows):
    """The first stage at which the SQL answer differs from a case, or None."""
    by_key = collections.defaultdict(list)
    for r in rows:
        by_key[key_of(r)].append(r)
    known = {tuple(c["key"]) for c in cases}
    for key in by_key:
        if key not in known:
            return "sql-membership: a row for no case %r" % (key,)
    for c in cases:
        e, got = c["expect"], by_key.get(tuple(c["key"]), [])
        where = "%s (%s)" % (c["id"], c["title"])
        if len(got) != e["rows"]:
            return "sql-membership: %s gives %d rows, expected %d" % (where, len(got), e["rows"])
        for r in got:
            if r["RecordID"] != c["record"]:
                return "sql-parent: %s row names %s" % (where, r["RecordID"])
            if (r.get("NoReviewReason") or "") != e["basis"] or (r.get("NoReview") == "Y") != bool(e["basis"]):
                return "sql-basis: %s says %r" % (where, r.get("NoReviewReason"))
            if (r.get("OtherOpen") or "") != e["other"]:
                return "sql-open-tasks: %s says %r" % (where, r.get("OtherOpen"))
            waits = set(re.findall(r"BLDNRC-2099-\d{5}", " ".join(e["blockers"])))
            named = {x.split("~")[0] for x in (r.get("BuildingNotIssued") or "").split("|") if x}
            if not waits <= named or (named and not waits and int(r["BuildingCount"]) <= len(named)):
                return "sql-building-permits: %s says %r" % (where, r.get("BuildingNotIssued"))
    return None


class IssuanceCaseFixtures(unittest.TestCase):
    def test_fixtures_are_current(self):
        self.assertEqual(mk.main(["--check"]), 0, "run python tools/make_issuance_cases.py")

    def test_every_case_is_synthetic_and_named_once(self):
        cases = load_doc()["cases"]
        self.assertGreaterEqual(len(cases), 60)
        self.assertEqual(len({c["id"] for c in cases}), len(cases))
        self.assertEqual(len({tuple(c["key"]) for c in cases}), len(cases))
        for c in cases:
            self.assertRegex(c["record"], r"^[A-Z]{4,6}-2099-\d{5}$", c["id"])

    def test_the_cases_cover_every_decision_and_blocker(self):
        cases = load_doc()["cases"]
        listed = [c["expect"] for c in cases if c["expect"]["rows"]]
        for d in (mk.READY, mk.BALANCE, mk.VERIFY, mk.WAITS, mk.NOBODY):
            self.assertGreaterEqual(sum(1 for e in listed if e["decision"] == d), 3, d)
        blockers = {b for e in listed for b in e["blockers"]}
        for b in ("Collect balance", "Credit balance", "Missing balance", "Uninvoiced fee", "Hold or lock",
                  "Open prerequisite", "Conflicting evidence"):
            self.assertIn(b, blockers)
        self.assertTrue({"no_tasks", "not_required"} <= {e["basis"] for e in listed})
        self.assertGreaterEqual(sum(1 for c in cases if not c["expect"]["rows"]), 10)
        self.assertTrue(any(c["expect"]["rows"] and not c["expect"]["views"] for c in cases))
        # A Ready case never carries a blocker: a false Ready cannot be hand-written either.
        self.assertFalse([e for e in listed if e["decision"] == mk.READY and e["blockers"]])


class IssuanceSqlStage(unittest.TestCase):
    def test_a_tie_between_two_people_names_the_same_one_in_every_load(self):
        x = mk.Case(94, "tie", "two applicants and two professionals, equal but for name and address").issuance().detail().nobody()
        for who in ("Zoe", "Amy", "Max"):
            x.add("B3CONTACT", B1_CONTACT_NBR=1, B1_CONTACT_TYPE="Applicant", REC_STATUS="A", B1_LNAME="Example",
                  B1_FNAME=who, B1_EMAIL=who.lower() + "@example.com")
            x.add("B3CONTRA", B1_BUS_NAME="Example Co", B1_PRINT_FLAG="Y", REC_STATUS="A", B1_CAE_LNAME="Example",
                  B1_CAE_FNAME=who, B1_EMAIL="pro." + who.lower() + "@example.com")
        for seed in range(12):
            row, = mk.answer_rows([x.data()], seed)
            self.assertEqual((row["ApplicantEmail"], row["ProfEmail"]), ("amy@example.com", "pro.amy@example.com"), seed)

    def test_accelas_primary_applicant_is_named_before_the_first_entered(self):
        def named(*people):
            x = mk.Case(95, "primary", "two applicants").issuance().detail()
            for number, (who, flag, status, ended) in enumerate(people, 1):
                x.add("B3CONTACT", B1_CONTACT_NBR=number, B1_FLAG=flag, B1_CONTACT_TYPE="Applicant", REC_STATUS=status,
                      B1_END_DATE=ended, B1_FNAME=who, B1_LNAME="Example", B1_EMAIL=who.lower() + "@example.com")
            (first,), (second,) = mk.answer_rows([x.data()], 0), mk.answer_rows([x.data()], 7)
            self.assertEqual(first["ApplicantEmail"], second["ApplicantEmail"])
            return first["ApplicantEmail"].split("@")[0]
        self.assertEqual(named(("Pat", "N", "A", None), ("Sam", "Y", "A", None)), "sam")
        self.assertEqual(named(("Pat", None, "A", None), ("Sam", None, "A", None)), "pat")   # none marked: the first
        self.assertEqual(named(("Pat", "Y", "A", None), ("Sam", "Y", "A", None)), "pat")     # both marked: the first
        self.assertEqual(named(("Pat", "N", "A", None), ("Sam", "Y", "I", None)), "pat")     # an inactive primary
        self.assertEqual(named(("Pat", "N", "A", None), ("Sam", "Y", "A", "2000-01-01")), "pat")   # an ended primary
        # Intake reads the same text.
        self.assertIn(rs.ONLINE_CONTACTS_SQL.replace("'", "''"), rs.INTAKE_SQL)

    def test_the_people_probe_reads_every_table_the_queue_reads_for_them(self):
        probe = dict(rs.DB_PROBES)["db_issuance_people"]
        for table in ("B3CONTACT", "B3CONTRA", "GPROCESS_HISTORY"):
            self.assertIn("dbo.%s AS " % table, rs.ISSUANCE_SQL)
            self.assertIn("dbo.%s AS " % table, probe)
        self.assertIn(rs.ISSUANCE_CANDIDATE_FROM_SQL.replace("'", "''"), probe)

    def test_issuance_only_contact_and_clock_are_scoped_to_the_full_key(self):
        x = mk.Case(92, "age", "no status date").issuance(date=None).detail(balance=25).nobody()
        x.rows["B1PERMIT"][0][-1] = "2099-01-01"
        for day, active in [(2, "A"), (4, "A"), (6, "I")]:
            x.add("GPROCESS_HISTORY", SD_PRO_DES="Intake", SD_APP_DD="2099-01-%02d" % day, REC_STATUS=active)
        for name, primary, active in [("Other", "N", "A"), ("Trade", "Y", "A"), ("Absent", "Y", "I")]:
            x.add("B3CONTRA", B1_BUS_NAME=name, B1_PRINT_FLAG=primary, REC_STATUS=active,
                  B1_EMAIL=name.lower() + "@example.com")
        y = mk.Case(93, "other", "different parent")
        y.add("B3CONTACT", B1_CONTACT_TYPE="Applicant", REC_STATUS="A", B1_EMAIL="other@example.com")
        y.add("GPROCESS_HISTORY", SD_PRO_DES="Intake", SD_APP_DD="2099-02-01", REC_STATUS="A")
        for seed in (0, 42):
            row, = mk.answer_rows([x.data(), y.data()], seed)
            self.assertFalse(row["StatusDate"])
            self.assertEqual((row["IntakeDate"], row["FiledDate"]), ("2099-01-04", "2099-01-01"))
            self.assertEqual(row["ProfEmail"], "trade@example.com")
            self.assertFalse(row["ApplicantEmail"])

    @classmethod
    def setUpClass(cls):
        cls.doc = load_doc()
        cls.cases = cls.doc["cases"]
        cls.rows = mk.answer_rows(cls.cases)

    def test_every_case_matches_by_full_key(self):
        cases = [c for c in self.cases if not ONLY or c["id"] == ONLY]
        rows = [r for r in self.rows if key_of(r) in {tuple(c["key"]) for c in cases}]
        self.assertIsNone(compare(cases, rows))

    def test_shuffled_loads_give_the_same_answer(self):
        for seed in SEEDS:
            got = mk.answer_rows(self.cases, seed)
            problem = compare(self.cases, got)
            self.assertIsNone(problem, "stage %s, seed %d" % (problem, seed))
            self.assertEqual(sorted(map(repr, got)), sorted(map(repr, self.rows)), "stage sql-load, seed %d" % seed)

    def test_one_changed_fact_is_reported_with_its_case(self):
        # The comparison is not vacuous: one synthetic fact changed, the
        # expectation kept, and the failure names that case and stage.
        cases = copy.deepcopy(self.cases)
        target = next(c for c in cases if c["id"] == "N01")
        target["rows"]["GPROCESS"].append(list(target["rows"]["GPROCESS"][0]))
        target["rows"]["GPROCESS"][-1][6] = "Plan Review"
        self.assertRegex(compare(cases, mk.answer_rows(cases)), r"^sql-basis: N01 ")
        cases = copy.deepcopy(self.cases)
        target = next(c for c in cases if c["id"] == "R01")
        target["rows"]["GPROCESS"][-1][9] = "N"
        self.assertRegex(compare(cases, mk.answer_rows(cases)), r"^sql-membership: R01 .* 0 rows, expected 1")

    def test_the_three_diagnostics_count_the_listed_population(self):
        db = mk.connect()
        self.addCleanup(db.close)
        mk.load(db, self.cases)
        probes = dict(rs.DB_PROBES)
        listed = sorted({key_of(r) for r in self.rows})
        self.assertEqual(sql_emulate.members(db, probes["db_issuance_live"]), listed, "stage probe: db_issuance_live")
        signs = sorted(tuple(c["key"]) for c in self.cases if c["expect"]["rows"] and c["record"].startswith("ZON"))
        self.assertGreater(len(signs), 9)
        self.assertEqual(sql_emulate.members(db, probes["db_issuance_signs"]), signs, "stage probe: db_issuance_signs")
        no_review = sorted(tuple(c["key"]) for c in self.cases if c["expect"]["basis"])
        self.assertEqual(sql_emulate.members(db, probes["db_issuance_no_review"]), no_review,
                         "stage probe: db_issuance_no_review")
        unfinished = sorted(tuple(c["key"]) for c in self.cases if "(not marked complete)" in (c["expect"].get("other") or ""))
        self.assertGreater(len(unfinished), 5)
        self.assertEqual(sql_emulate.members(db, probes["db_issuance_unfinished_review"]), unfinished,
                         "stage probe: db_issuance_unfinished_review")
        never = sorted(tuple(c["key"]) for c in self.cases if c["id"] in ("Y01", "Y02", "Y03", "Y08", "Y09"))
        self.assertEqual(sql_emulate.members(db, probes["db_issuance_never_started"]), never,
                         "stage probe: db_issuance_never_started")
        # Of those unfinished, by hand, the ones that only lack the flag on an Approved review.
        approved = sorted(tuple(c["key"]) for c in self.cases if c["id"] in ("V06", "V16", "G05"))
        self.assertEqual(sql_emulate.members(db, probes["db_issuance_approved_unmarked"]), approved,
                         "stage probe: db_issuance_approved_unmarked")
        # D-97: trade permits waiting for a linked building permit, and other permits linked to one.
        waits = sorted(tuple(c["key"]) for c in self.cases if re.search(r"BLDNRC-2099-\d+ not issued", " ".join(c["expect"]["blockers"])))
        self.assertGreater(len(waits), 12)
        self.assertEqual(sql_emulate.members(db, probes["db_issuance_building_waits"]), waits, "stage probe: db_issuance_building_waits")
        other = sorted(tuple(c["key"]) for c in self.cases if c["id"] == "B24")
        self.assertEqual(sql_emulate.members(db, probes["db_issuance_building_other"]), other, "stage probe: db_issuance_building_other")
        # D-125, by hand: with nobody at all, or only a removed professional. A sign permit is not counted.
        nobody = sorted(tuple(c["key"]) for c in self.cases if "No licensed professional" in c["expect"]["blockers"])
        self.assertEqual(len(nobody), 11)
        self.assertEqual(sql_emulate.members(db, probes["db_issuance_no_professional"]), nobody, "stage probe: db_issuance_no_professional")
        # Active NEW fee lines on listed permits, counted from the inputs.
        new = sum(1 for c in self.cases if c["expect"]["rows"] for f in c["rows"]["F4FEEITEM"]
                  if f[4] == "A" and f[5].upper() == "NEW")
        self.assertEqual(sql_emulate.count(db, probes["db_issuance_fees_new"]), new, "stage probe: db_issuance_fees_new")

    def test_the_reviews_left_aside_are_the_pages(self):
        """The query and the page name the same statuses that decide nothing."""
        with open(os.path.join(ROOT, "src", "js", "10-config.js"), encoding="utf-8") as fh:
            page = re.search(r"var STATUS_INACTIVE = \{(.*?)\}", fh.read()).group(1)
        query = re.search(r"NOT IN \((.*?)\)", rs.ISSUANCE_UNFINISHED_REVIEW_SQL).group(1)
        self.assertEqual(sorted(re.findall(r'"(.*?)"', page)), sorted(t.lower() for t in re.findall(r"'(.*?)'", query)))

    def test_the_answer_passes_the_servers_checks(self):
        spec = sd.DATABASE_VIEWS["issuance"]
        with open(mk.ANSWER_PATH, "rb") as fh:
            data = fh.read()
        self.assertEqual(sd._database_answer_problem(data, spec["need_rows"], spec["required"], spec["report"],
                                                     spec.get("columns", ()), spec.get("payload")), "")

    def test_the_refresh_sequence(self):
        steps = self.doc["sequence"]
        self.assertEqual([s["title"] for s in steps],
                         ["balance due, no licensed professional", "paid, still none", "balance due", "paid", "a new hold", "the hold released", "Permit Issuance completed"])
        for s in steps:
            with self.subTest(step=s["id"]):
                self.assertIsNone(compare([s], mk.answer_rows([s])))
                self.assertEqual(s["answer"], mk.answer_xml(mk.answer_rows([s])))
                self.assertEqual({tuple(x["key"]) for x in steps}, {tuple(s["key"])}, "one parent throughout")


class IssuanceTranslation(unittest.TestCase):
    def test_the_batch_is_translated_statement_by_statement(self):
        stmts = sql_emulate.translate_batch(rs.ISSUANCE_SQL, mk.NOW)
        self.assertEqual([s.split(" AS ")[0] for s in stmts[:3]],
                         ["CREATE TEMP TABLE tmp_iss", "CREATE TEMP TABLE tmp_fee", "CREATE TEMP TABLE tmp_hold"])
        self.assertTrue(stmts[-1].startswith("SELECT A.B1_ALT_ID AS RecordID"))
        # The review basis is the query's own text, inlined.
        self.assertIn("UPPER(LTRIM(RTRIM(r.SD_APP_DES))) <> 'NOT REQUIRED'", stmts[0])

    def test_unsupported_constructs_fail_loudly(self):
        bad = {
            "CROSS APPLY (SELECT x FROM T) AS y": "unsupported CROSS APPLY",
            "SELECT 1 + B.N FROM T AS B": "numeric addition",
            "UPDATE T SET x = 1": "unsupported statement",
            "SELECT x FROM T WITH (NOLOCK) WHERE x = #y": "untranslated",
        }
        for body, why in bad.items():
            sql = rs.remote_batch("SELECT a FROM T AS t " + body if body.startswith("CROSS") else body)
            with self.subTest(body=body):
                with self.assertRaisesRegex(ValueError, why):
                    sql_emulate.translate_batch(sql)

    def test_temporary_tables_are_dropped_after_each_run(self):
        db = mk.connect()
        self.addCleanup(db.close)
        sql_emulate.rows(db, rs.ISSUANCE_SQL, mk.NOW)
        sql_emulate.rows(db, rs.ISSUANCE_SQL, mk.NOW)
        self.assertEqual(db.execute("SELECT COUNT(*) FROM sqlite_temp_master").fetchone()[0], 0)


if __name__ == "__main__":
    unittest.main()
