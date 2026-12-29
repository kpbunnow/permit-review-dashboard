"""CO2 decision audit, SQL stage (7.29): the Certificate of Occupancy query
itself on the synthetic decision cases.

tools/make_co_cases.py writes the cases (Accela table rows and what staff
must see, written by hand) and the answer the real CO_SQL text returns for
them, run on SQLite through tools/co_sqlite.py (a mechanical translation,
with SQL Server's case- and trailing-space-insensitive comparisons). This
test checks that stage: who is listed, the facts a row carries, that a
shuffled load with repeated rows gives the same answer, and that the
readiness probe counts the permits the page calls Ready. The page stage
(reader and verdict) is tests/js/co-cases.test.js on the same answer.

Every comparison is by the full parent key (agency and the three Accela
record IDs), never the record number alone. A failure names the stage, the
case and the seed. CO_CASE_SEED=<n> adds one more seed.

It does NOT prove SQL Server compiles or plans the query, or what Madison's
tables hold: that is the city-PC run.
"""
import no_city; no_city.on()  # no test may reach a city server
import json
import os
import random
import re
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))

import co_sqlite  # noqa: E402
import make_co_cases as mk  # noqa: E402
import report_scripts as rs  # noqa: E402
import serve_dashboard as sd  # noqa: E402

SEEDS = [1, 2, 3, 4, 5] + ([int(os.environ["CO_CASE_SEED"])] if os.environ.get("CO_CASE_SEED") else [])


def load_cases():
    with open(mk.CASES_PATH, encoding="utf-8") as fh:
        return json.load(fh)["cases"]


def key_of(row):
    return (mk.AGENCY, row["AccelaID1"], row["AccelaID2"], row["AccelaID3"])


def dedupe_links(row):
    """The page reads a link entered twice as one (parseCertificateLinks)."""
    row = dict(row)
    if row.get("Links"):
        seen, out = set(), []
        for entry in row["Links"].split("|"):
            if entry not in seen:
                seen.add(entry)
                out.append(entry)
        row["Links"] = "|".join(out)
    return row


class COCaseFixtures(unittest.TestCase):
    def test_fixtures_are_current(self):
        # The committed answer is what the query returns today.
        self.assertEqual(mk.main(["--check"]), 0, "run python tools/make_co_cases.py")

    def test_every_case_is_synthetic_and_named_once(self):
        cases = load_cases()
        self.assertGreaterEqual(sum(1 for c in cases if not c["id"].startswith("M")), 60)
        self.assertEqual(len({c["id"] for c in cases}), len(cases))
        self.assertEqual(len({tuple(c["key"]) for c in cases}), len(cases))
        for c in cases:
            self.assertRegex(c["record"], r"(?i)^BLD[A-Z]{3}-2099-\d{5}$", c["id"])


class COCaseSqlStage(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cases = load_cases()
        cls.by_key = {tuple(c["key"]): c for c in cls.cases}
        cls.rows = mk.answer_rows(cls.cases)

    def test_listed_exactly_once_by_full_key(self):
        keys = [key_of(r) for r in self.rows]
        self.assertEqual(len(keys), len(set(keys)), "a permit appears twice")
        for key in keys:
            self.assertIn(key, self.by_key, "stage sql-membership: a row for no case %r" % (key,))
        listed = set(keys)
        for c in self.cases:
            with self.subTest(case=c["id"]):
                self.assertEqual(tuple(c["key"]) in listed, c["expect"]["listed"],
                                 "stage sql-membership: %s (%s)" % (c["id"], c["title"]))

    def test_each_row_carries_the_expected_facts(self):
        rows = {key_of(r): r for r in self.rows}
        for c in self.cases:
            want = c["expect"].get("row")
            if want and c["expect"]["listed"]:
                got = rows[tuple(c["key"])]
                for column, value in want.items():
                    self.assertEqual(got.get(column), value, "stage sql-row: %s %s" % (c["id"], column))

    def test_each_order_in_the_query_is_needed_by_a_case(self):
        # Each fault, put into the query on purpose, must break exactly these
        # W cases (make_co_cases.order_cases).
        cases = [c for c in self.cases if c["id"].startswith("W")]
        db = co_sqlite.connect()
        self.addCleanup(db.close)
        mk.load(db, cases)

        def links_final(row):
            return [x.split("~")[3] for x in row["Links"].split("|") if "NRE-" in x.split("~")[0]]

        def broken(sql):
            rows = {key_of(r): r for r in co_sqlite.rows(db, sql)}
            out = set()
            for c in cases:
                got = rows[tuple(c["key"])]
                if any(got.get(k) != v for k, v in (c["expect"].get("row") or {}).items()):
                    out.add(c["id"])
                electric = [x for x in c["expect"]["open"] if x.startswith("Electric")]
                if links_final(got) != (["Failed"] if electric else ["Approved"]):
                    out.add(c["id"])
            return out
        self.assertEqual(broken(rs.CO_SQL), set())
        by_date, by_number = "I.G6_COMPL_DD DESC", "I.G6_ACT_NUM DESC"
        fire = "CASE WHEN G.SD_APP_DES = ''Approved'' THEN 0 ELSE 1 END"
        for name, end, old, new, want in (
                ("permit Final by number", ") AS fn", by_date + ", ", "", {"W01", "W02"}),
                ("permit Final, earliest", ") AS fn", by_date, "I.G6_COMPL_DD", {"W01", "W02"}),
                ("permit Final, lower number", ") AS fn", by_number, "I.G6_ACT_NUM", {"W05"}),
                ("trade Final by number", ") AS cf", by_date + ", ", "", {"W03", "W04"}),
                ("trade Final, earliest", ") AS cf", by_date, "I.G6_COMPL_DD", {"W03", "W04"}),
                ("trade Final, lower number", ") AS cf", by_number, "I.G6_ACT_NUM", {"W06"}),
                ("Fire, earliest", ") AS fi", "G.G6_STAT_DD DESC", "G.G6_STAT_DD", {"W15"}),
                ("Fire, date before the approval", ") AS fi", fire + ", G.G6_STAT_DD DESC", "G.G6_STAT_DD DESC, " + fire, {"W14"}),
                ("Fire, not approved first", ") AS fi", "THEN 0 ELSE 1", "THEN 1 ELSE 0", {"W07", "W08", "W14"}),
                ("Fire, status backwards", ") AS fi", "G.SD_APP_DES, G.GA_LNAME", "G.SD_APP_DES DESC, G.GA_LNAME", {"W09"}),
                ("Fire, no status", ") AS fi", "G.SD_APP_DES, G.GA_LNAME", "G.GA_LNAME", {"W09"}),
                ("Fire, no last name", ") AS fi", "G.GA_LNAME, ", "", {"W10"}),
                ("Fire, first name backwards", ") AS fi", "G.GA_FNAME", "G.GA_FNAME DESC", {"W11"}),
                ("certificate task, status backwards", ") AS ct", "G.SD_STP_NUM DESC, G.SD_APP_DES", "G.SD_STP_NUM DESC, G.SD_APP_DES DESC", {"W13"})):
            with self.subTest(fault=name):
                stop = rs.CO_SQL.index(end)
                start = rs.CO_SQL.rindex("ORDER BY", 0, stop)
                order = rs.CO_SQL[start:stop]
                self.assertIn(old, order)
                self.assertEqual(broken(rs.CO_SQL[:start] + order.replace(old, new) + rs.CO_SQL[stop:]), want)
        self.assertEqual(rs.CO_SQL.count("MAX(G.G6_STAT_DD) AS IssuedDate"), 1)
        self.assertEqual(broken(rs.CO_SQL.replace("MAX(G.G6_STAT_DD) AS IssuedDate", "MIN(G.G6_STAT_DD) AS IssuedDate")), {"W12"})

    def test_the_readiness_probe_needs_the_same_order_of_finals(self):
        probe = dict(rs.DB_PROBES)["db_co_ready"]
        cases = [c for c in self.cases if c["id"] in ("W01", "W02", "W03", "W04", "W05", "W06")]
        ids = {tuple(c["key"]): c["id"] for c in cases}
        db = co_sqlite.connect()
        self.addCleanup(db.close)
        mk.load(db, cases)

        def ready(sql):
            return {ids[k] for k in co_sqlite.members(db, sql)}
        self.assertEqual(ready(probe), {"W02", "W04"})
        self.assertEqual(ready(probe.replace("I.G6_COMPL_DD DESC, ", "")), {"W01", "W03"})
        self.assertEqual(ready(probe.replace("I.G6_ACT_NUM DESC", "I.G6_ACT_NUM")), {"W02", "W04", "W05", "W06"})

    def test_a_final_that_is_not_approved_is_never_ready(self):
        """TRIAL-120: the words, whole, in the query and its probe; not "Approved" in them."""
        def ready(result):
            case = mk.Case(1099, "X01", "one Final").permit().issued().co_task().paid().final(result)
            case.trades()
            db = co_sqlite.connect()
            self.addCleanup(db.close)
            mk.load(db, [case.data()])
            return len(co_sqlite.members(db, dict(rs.DB_PROBES)["db_co_ready"]))
        self.assertEqual([ready(r) for r in ("Approved", "Not Approved", "NOT APPROVED ", "Failed")], [1, 0, 0, 0])

    def test_shuffled_and_repeated_rows_give_the_same_answer(self):
        base = [dedupe_links(r) for r in self.rows]
        for seed in SEEDS:
            got = [dedupe_links(r) for r in mk.answer_rows(self.cases, seed)]
            if got != base:
                first = next((i for i, (a, b) in enumerate(zip(base, got)) if a != b), min(len(base), len(got)))
                case = self.by_key.get(key_of(base[first])) if first < len(base) else None
                diff = sorted(k for k in set(base[first]) | set(got[first]) if base[first].get(k) != got[first].get(k)) \
                    if first < min(len(base), len(got)) else "row count"
                self.fail("stage sql-load, seed %d: case %s differs in %s" % (seed, case and case["id"], diff))

    def test_readiness_probe_counts_the_permits_staff_see_as_ready(self):
        db = co_sqlite.connect()
        self.addCleanup(db.close)
        mk.load(db, self.cases)
        ready = set(co_sqlite.members(db, dict(rs.DB_PROBES)["db_co_ready"]))
        listed = set(co_sqlite.members(db, dict(rs.DB_PROBES)["db_certificates_live"]))
        self.assertEqual(listed, {key_of(r) for r in self.rows}, "stage probe: db_certificates_live")
        # 7.30 (CO2 review): the count and the page agree on every case. The
        # two 7.29 differences (no issue date; a doubled space in a trade
        # category) are now read the same way by both.
        for c in self.cases:
            e = c["expect"]
            if not e["listed"]:
                continue
            with self.subTest(case=c["id"]):
                self.assertEqual(e["sql_ready"], e["group"] == "ready", "the case expects a difference: %s" % c["id"])
                self.assertEqual(tuple(c["key"]) in ready, e["group"] == "ready",
                                 "stage probe-ready: %s (%s)" % (c["id"], c["title"]))
        self.assertEqual(len(ready), sum(1 for c in self.cases if c["expect"].get("group") == "ready"))

    def test_the_count_and_the_page_have_the_same_settled_statuses(self):
        text = open(os.path.join(ROOT, "src", "js", "10-config.js"), encoding="utf-8").read()
        listed = re.search(r"SETTLED_STATUSES: \[([^\]]*)\]", text).group(1)
        self.assertEqual(tuple(re.findall(r'"([^"]*)"', listed)), rs.CO_SETTLED_STATUSES)

    def test_the_owner_question_probes_count_their_cases(self):
        db = co_sqlite.connect()
        self.addCleanup(db.close)
        mk.load(db, self.cases)
        probes = dict(rs.DB_PROBES)
        conflict = set(co_sqlite.members(db, probes["db_co_fire_conflict"]))
        want = {tuple(c["key"]) for c in self.cases
                if c["expect"]["listed"] and "Another Fire Inspection task is not approved" in c["expect"].get("flags", [])}
        self.assertTrue(want)
        self.assertEqual(conflict, want)
        def keys(*ids):
            return sorted(tuple(c["key"]) for c in self.cases if c["id"] in ids)
        self.assertEqual(co_sqlite.members(db, probes["db_co_task_reopened"]), keys("R12", "R14", "N01", "N04", "N05", "N06"))
        self.assertEqual(co_sqlite.members(db, probes["db_co_task_uncertain"]),
                         keys("R15", "R16", "R17", "R18", "R19", "R20", "N02"))
        self.assertEqual(co_sqlite.members(db, probes["db_co_task_stale"]), keys("R13"))
        linked = co_sqlite.members(db, probes["db_co_linked_electrical"])
        for key in keys("T20", "T23", "T24"):
            self.assertIn(key, linked)
        # D-102: listed for the ZNCOO fee alone (not Z03 to Z05, which have COO1 too).
        self.assertEqual(co_sqlite.members(db, probes["db_co_fee_zoning"]), keys("Z01", "Z02", "Z08"))
        self.assertEqual(co_sqlite.members(db, probes["db_co_fee_negative"]), keys("F18", "F19", "F22"))
        self.assertEqual(co_sqlite.members(db, probes["db_co_many_links"]), [])

    def test_equal_status_dates_keep_the_task_and_its_start_together(self):
        c = mk.ready_base(903, "Q04", "two active tasks with tied status dates")
        c.task("Certificate of Occupancy", "Pending", "Y", "N", start="2026-11-27T09:00:00")
        for seed in (0, 1):
            db = co_sqlite.connect()
            self.addCleanup(db.close)
            mk.load(db, [c.data()], seed=seed)
            row, = co_sqlite.rows(db, rs.CO_SQL)
            self.assertEqual((row["CoTaskStatus"], row["CoTaskStart"], row["CoTaskStartFrom"]),
                             ("Pending", "2026-11-27T09:00:00", "T"))

    def test_a_reopened_certificate_task_is_listed_and_an_old_row_is_not(self):
        # 7.30 (CO2 review): a completed task removes the permit unless a
        # certificate task is active and open again (reopened). An open row
        # that is not active is history: the completed task stands.
        c = mk.ready_base(900, "Q01", "reopened")
        c.trades()
        c.task("Certificate of Occupancy", "Issued", "N", "Y", "2026-11-30")
        for _ in range(101):
            c.link(None)
        db = co_sqlite.connect()
        self.addCleanup(db.close)
        mk.load(db, [c.data()])
        probes = dict(rs.DB_PROBES)
        self.assertEqual(co_sqlite.members(db, probes["db_co_task_reopened"]), [c.ids])
        self.assertEqual(co_sqlite.members(db, probes["db_certificates_live"]), [c.ids])
        self.assertEqual(co_sqlite.members(db, probes["db_co_many_links"]), [c.ids])
        self.assertEqual([r["CoTaskReopened"] for r in co_sqlite.rows(db, rs.CO_SQL)], ["Y"])
        # The open task goes inactive: an old row, not a reopening.
        db.execute("UPDATE GPROCESS SET SD_CHK_LV1 = 'N' WHERE SD_CHK_LV2 = 'N' AND SD_PRO_DES = 'Certificate of Occupancy'")
        self.assertEqual(co_sqlite.members(db, probes["db_certificates_live"]), [])
        self.assertEqual(co_sqlite.members(db, probes["db_co_task_reopened"]), [])
        self.assertEqual(co_sqlite.members(db, probes["db_co_task_stale"]), [c.ids])

    def test_two_permits_with_one_record_number_are_both_returned(self):
        # Conflicting IDs: the query keeps both (by full key); the page then
        # refuses the whole answer (tests/js/co-cases.test.js), so neither
        # can be shown as Ready under the other's facts.
        a = mk.ready_base(901, "Q02", "first")
        a.trades()
        b = mk.ready_base(902, "Q03", "second")
        b.alt = a.alt
        b.rows = {t: [] for t in b.rows}
        b.permit().issued().co_task().fee().final("Failed")
        rows = mk.answer_rows([a.data(), b.data()])
        self.assertEqual([r["RecordID"] for r in rows], [a.alt, a.alt])
        self.assertEqual(sorted(key_of(r) for r in rows), sorted([a.ids, b.ids]))

    def test_the_answer_passes_the_servers_checks(self):
        spec = sd.DATABASE_VIEWS["certificates"]
        with open(mk.ANSWER_PATH, "rb") as fh:
            data = fh.read()
        # 7.30: Address is NULL on every row here (co_sqlite does not build
        # the street line). The root's column list, as the database writer
        # now writes it, keeps that legitimate all-NULL column acceptable.
        self.assertNotIn(b" Address=", data)
        self.assertEqual(sd._database_answer_problem(data, spec["need_rows"], spec["required"], spec["report"],
                                                     spec.get("columns", ()), spec.get("payload")), "")
        # Without the list, the same answer is refused for that column.
        bare = re.sub(rb' DashboardColumns="[^"]*"', b"", data, count=1)
        self.assertIn("Address", sd._database_answer_problem(bare, spec["need_rows"], spec["required"], spec["report"],
                                                             spec.get("columns", ()), spec.get("payload")))
        # Every other optional column a decision reads is present even where
        # the task has no status yet (an all-NULL column refuses the list).
        self.assertIn(b'CoTaskStatus=""', data)
        # A row without an issue date is now accepted (held on the page).
        self.assertIn(b'Description="Synthetic case R11"', data)
        self.assertNotIn(b'IssuedDate', re.search(rb'<Details [^>]*Synthetic case R11"[^>]*/>', data).group(0))


class COTranslation(unittest.TestCase):
    def test_translation_reads_the_query_text_not_a_copy(self):
        text = co_sqlite.translate(rs.CO_SQL)
        # Every decision fragment of the real query is in the translation.
        for fragment in (rs._CO_INVOICED, rs._CO_FIRE_CONFLICT, rs._co_same("C", "R")):
            core = fragment.replace("dbo.", "").replace("ISNULL(", "")
            self.assertIn(core.split(" AND ")[0], text)
        self.assertNotRegex(text, r"\b(TOP|APPLY|ISNULL|STUFF)\b")

    def test_collation_matches_sql_server(self):
        db = co_sqlite.connect()
        self.addCleanup(db.close)
        db.execute("INSERT INTO G6ACTION (G6_STATUS) VALUES ('approved ')")
        self.assertEqual(db.execute("SELECT COUNT(*) FROM G6ACTION WHERE G6_STATUS IN ('Approved')").fetchone()[0], 1)
        self.assertEqual(db.execute("SELECT COUNT(*) FROM G6ACTION WHERE G6_STATUS = ' Approved'").fetchone()[0], 0)

    def test_seeded_load_really_shuffles_and_repeats(self):
        cases = load_cases()[:20]
        db = co_sqlite.connect()
        self.addCleanup(db.close)
        mk.load(db, cases, seed=3)
        total = sum(len(r) for c in cases for r in c["rows"].values())
        self.assertGreater(sum(db.execute("SELECT COUNT(*) FROM %s" % t).fetchone()[0] for t in co_sqlite.TABLES), total)
        random.Random(3)  # the seed is all a failure needs to repeat the load


if __name__ == "__main__":
    unittest.main()
