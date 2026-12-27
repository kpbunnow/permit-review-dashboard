"""The city trial of the approval match (tools/site_approvals.py). Synthetic only.

The draft query is run on made-up Accela tables through tools/sql_emulate.py, so
these tests show what its text decides, and that the adapter loses nothing on the
way to the matcher. They do not show that SQL Server compiles it, or that
Madison's tables hold these fields: that is what the tool's own `fields` and
`counts` find out on a city PC.
"""
import no_city; no_city.on()  # no test may reach a city server
import datetime
import io
import json
import os
import random
import re
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from unittest import mock
from xml.sax.saxutils import quoteattr

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [ROOT, os.path.join(ROOT, "tools"), os.path.join(ROOT, "tests")]
import location_match as lm  # noqa: E402
import make_release  # noqa: E402
import make_sql_verification_bundle as kit  # noqa: E402
import site_approvals as sa  # noqa: E402
import site_plan_approvals as spa  # noqa: E402
import sql_dev  # noqa: E402
import sql_emulate  # noqa: E402
import test_location_match as cases  # noqa: E402

NOW = "2099-12-31 09:00:00"
KEY = list(sa.KEY)
TABLES = {
    "B1PERMIT": KEY + ["B1_ALT_ID", "REC_STATUS", "B1_APPL_STATUS", "B1_FILE_DD"],
    "GPROCESS": KEY + ["RELATION_SEQ_ID", "SD_PRO_DES", "SD_APP_DES", "SD_CHK_LV1", "SD_CHK_LV2", "G6_STAT_DD"],
    "GPROCESS_GROUP": KEY + ["RELATION_SEQ_ID", "PARENTTASKNAME"],
    "B3ADDRES": list(sa.REQUIRED["B3ADDRES"]) + ["B1_HSE_NBR_END"],
    "XPARADDR": list(sa.REQUIRED["XPARADDR"]),
    "B3PARCEL": KEY + ["B1_PARCEL_NBR", "REC_STATUS"],
    "BWORKDES": KEY + ["B1_WORK_DESC"],
}
COLUMN = {"number": "B1_HSE_NBR_START", "number_end": "B1_HSE_NBR_END", "fraction": "B1_HSE_FRAC_NBR_START", "direction": "B1_STR_DIR",
          "street": "B1_STR_NAME", "suffix": "B1_STR_SUFFIX", "suffix_direction": "B1_STR_SUFFIX_DIR", "unit_type": "B1_UNIT_TYPE",
          "unit": "B1_UNIT_START", "city": "B1_SITUS_CITY", "state": "B1_SITUS_STATE", "zip": "B1_SITUS_ZIP"}
BOTH = ("range_end", "record_parcel")


class World:
    """Accela rows for Site Plan records and permits, and what the query reads."""

    def __init__(self, seed=0):
        self.rows, self.seed, self.address = [], seed, 0

    def add(self, table, key, **values):
        self.rows.append((table, dict(zip(KEY, key), **values)))

    def record(self, record, filed=None, through="record"):
        """Its row, addresses and parcels; the parcels on the record itself or
        through its first address (XPARADDR)."""
        key = record["key"]
        self.add("B1PERMIT", key, B1_ALT_ID=record["number"], REC_STATUS="A", B1_APPL_STATUS=record.get("status"),
                 B1_FILE_DD=filed.isoformat() + " 08:00:00" if filed else None)
        first = self.address + 1
        for a in record["addresses"]:
            self.address += 1
            self.add("B3ADDRES", key, REC_STATUS="A", L1_ADDRESS_NBR=self.address, **{COLUMN[p]: v for p, v in a.items()})
        for parcel in record["parcels"]:
            if through == "record":
                self.add("B3PARCEL", key, B1_PARCEL_NBR=parcel, REC_STATUS="A")
            else:
                self.rows.append(("XPARADDR", {"SOURCE_SEQ_NBR": 155, "L1_ADDRESS_NBR": first, "L1_PARCEL_NBR": parcel, "REC_STATUS": "A"}))

    def site(self, s, through="record", active=True):
        self.record(dict(s, status="Received"), s["filed"], through)
        self.add("GPROCESS", s["key"], RELATION_SEQ_ID=1, SD_PRO_DES="Plan Commission", SD_APP_DES="In Review",
                 SD_CHK_LV1="Y" if active else "N", SD_CHK_LV2="N")

    def permit(self, p, through="record"):
        self.record(p, p["filed"], through)
        flag = {True: "Y", False: "N", None: None}
        for n, r in enumerate(p["reviews"], 1):
            self.add("GPROCESS", p["key"], RELATION_SEQ_ID=n, SD_PRO_DES=r["task"], SD_APP_DES=r["status"],
                     SD_CHK_LV1=flag[r["active"]], SD_CHK_LV2=flag[r["complete"]],
                     G6_STAT_DD=r["date"].isoformat() + " 15:30:00" if r["date"] else None)

    def read(self, options=BOTH, narrow=False):
        db = sql_emulate.connect({t: ", ".join(c) for t, c in TABLES.items()}, {"SOURCE_SEQ_NBR", "L1_ADDRESS_NBR", "RELATION_SEQ_ID"})
        rows = list(self.rows)
        random.Random(self.seed).shuffle(rows)
        for table, row in rows:
            sql_emulate.insert(db, table, [row.get(c) for c in TABLES[table]])
        try:
            return sql_emulate.rows(db, sa.places_sql(options, narrow), now=NOW)
        finally:
            db.close()


def world(site, permits, through="record", seed=0):
    w = World(seed)
    w.site(site, through)
    for p in permits:
        w.permit(p, through)
    return w


def text_of(path):
    with open(path, encoding="utf-8-sig") as fh:
        return fh.read()


def storable(site, permits):
    """Whether a hand case can come out of the tables at all: not a parcel
    marked as split (no such field is known), a missing or repeated key, text as
    a date, a Site Plan without a filing date (outside the one-year list) or a
    permit without a number (nothing says that it is a building plan)."""
    records = [site] + permits
    keys = [r["key"] for r in records]
    return (all(k and all(k) for k in keys) and len(set(keys)) == len(keys) and site["filed"] and all(p["number"] for p in permits) and
            not any(isinstance(p, dict) for r in records for p in r["parcels"]) and
            not any(isinstance(r["date"], str) for p in permits for r in p["reviews"]))


class SameAnswerAsTheMatcher(unittest.TestCase):

    def test_every_hand_case_through_the_tables_the_query_and_the_adapter(self):
        ran = 0
        for name, site, permits, want, _reason in cases.CASES:
            if not storable(site, permits):
                continue
            ran += 1
            with self.subTest(name):
                direct = lm.match([site], permits, cases.FULL)["results"][0]
                self.assertEqual(direct["result"], want)
                for seed in (1, 2):
                    got = sa.matched(world(site, permits, seed=seed).read())["results"]
                    self.assertEqual(len(got), 1)
                    self.assertEqual({k: got[0][k] for k in ("key", "result", "reasons")},
                                     {k: direct[k] for k in ("key", "result", "reasons")})
                    self.assertEqual([(c["key"], c["location"], c["approved_on"], c["conditions"]) for c in got[0]["candidates"] + got[0]["older"]],
                                     [(c["key"], c["location"], c["approved_on"], c["conditions"]) for c in direct["candidates"] + direct["older"]])
        self.assertGreaterEqual(ran, len(cases.CASES) * .85, "nearly every case must be able to run")

    def test_random_cities_give_the_same_results_too(self):
        rng = random.Random(7)
        for round_ in range(25):
            buildings = cases.city(rng, 8)
            sites, permits, w = [], [], World(round_)
            for n in range(6):
                parcels, addresses = cases.written(rng, buildings[rng.randrange(8)], .7, False)
                sites.append(cases.site(n, [p for p in parcels if isinstance(p, str)], addresses))
                w.site(sites[-1])
            for n in range(8):
                p = cases.random_permit(rng, n, buildings[rng.randrange(8)], .7, {})
                p["parcels"] = [x for x in p["parcels"] if isinstance(x, str)]
                permits.append(p)
                w.permit(p)
            # Another permit type is not read, so it cannot show that a parcel is a filler.
            read = [p for p in permits if p["number"].split("-")[0] in lm.BUILDING_PLAN_TYPES]
            direct = lm.match(sites, read, cases.FULL)["results"]
            self.assertEqual([(r["key"], r["result"]) for r in sa.matched(w.read())["results"]],
                             [(r["key"], r["result"]) for r in direct], "round %d" % round_)


class TheNarrowerQuery(unittest.TestCase):
    """It may leave permits out, never change what a result says."""

    def same(self, w, options=BOTH):
        wide, narrow = w.read(options), w.read(options, narrow=True)
        found = sa.compared(wide, narrow)
        self.assertTrue(found["same"], found)
        return tuple(sum(1 for r in rows if r["Kind"] == "permit") for rows in (wide, narrow))

    def test_every_hand_case(self):
        for name, site, permits, _want, _reason in cases.CASES:
            if storable(site, permits):
                for through in ("record", "address"):
                    with self.subTest(name, through=through):
                        self.same(world(site, permits, through))

    def test_random_cities_with_far_away_permits(self):
        rng, left_out = random.Random(11), 0
        for round_ in range(60):
            buildings, w = cases.city(rng, 12), World(round_)
            for n in range(3):
                parcels, addresses = cases.written(rng, buildings[rng.randrange(12)], .7, False)
                w.site(cases.site(n, [p for p in parcels if isinstance(p, str)], addresses))
            for n in range(12):
                p = cases.random_permit(rng, n, buildings[rng.randrange(12)], .7, {})
                w.permit(dict(p, parcels=[x for x in p["parcels"] if isinstance(x, str)]), rng.choice(("record", "address")))
            wide, narrow = self.same(w, rng.choice((BOTH, ("range_end",), ("record_parcel",))))
            left_out += wide - narrow
        self.assertGreater(left_out, 40, "the narrower query must leave something out")

    def test_permits_of_another_year_are_left_out_unless_they_show_a_filler(self):
        old = datetime.date(2090, 1, 1)
        crowd = [cases.permit(n, filed=old) for n in range(2, 9)]
        w = world(cases.site(), [cases.permit(1)] + crowd)
        self.assertEqual(self.same(w), (8, 8), "on the parcel of a near one: they may show a filler")
        self.assertEqual(sa.matched(w.read())["results"][0]["result"], "same_location")
        w = world(cases.site(), [cases.permit(1, parcels=(cases.P2,), addresses=[cases.addr("77", "NOWHERE")])] + crowd)
        self.assertEqual(self.same(w), (8, 7), "still on the Site Plan's own parcel")
        w = world(cases.site(parcels=()), [dict(p, parcels=[]) for p in crowd] + [cases.permit(1)])
        self.assertEqual(self.same(w), (8, 1), "at its address only: another project")

    def test_a_permit_elsewhere_that_shows_a_filler_parcel_is_kept(self):
        """The near permit's second parcel stands on another street too, far from the
        Site Plan. Without that far permit the match would look certain."""
        near = cases.permit(1, parcels=(cases.P1, cases.P2))
        far = cases.permit(2, parcels=(cases.P2,), addresses=[cases.addr("900", "ELSEWHERE")])
        other = cases.permit(3, parcels=(cases.P3,), addresses=[cases.addr("77", "NOWHERE")])
        w = world(cases.site(parcels=(cases.P1, cases.P2)), [near, far, other])
        self.assertEqual(self.same(w), (3, 2))
        w = world(cases.site(), [near, far, other])
        self.assertEqual(self.same(w), (3, 2))
        self.assertIn("parcel_on_several_streets", sa.matched(w.read(narrow=True))["results"][0]["reasons"])

    def test_leading_zeros_dashes_and_ranges(self):
        far = cases.permit(9, parcels=(cases.P3,), addresses=[cases.addr("77", "NOWHERE")])
        bare = cases.P1.lstrip("0")
        for parcel in (bare, "0" + bare, "-".join((cases.P1[:4], cases.P1[4:7], cases.P1[7:])), " ".join((cases.P1[:4], cases.P1[4:]))):
            w = world(cases.site(addresses=[]), [cases.permit(1, parcels=(parcel,), addresses=[]), far])
            self.assertEqual(self.same(w), (2, 1), parcel)
        ranged = [dict(cases.addr("90"), number_end="130")]
        self.assertEqual(self.same(world(cases.site(), [cases.permit(1, parcels=(), addresses=ranged), far])), (2, 1))
        self.assertEqual(self.same(world(cases.site(addresses=ranged), [cases.permit(1, parcels=()), far])), (2, 2))

    def test_a_difference_is_told_in_counts_only(self):
        w = world(cases.site(), [cases.permit()])
        rows = w.read()
        found = sa.compared(rows, [r for r in rows if r["Kind"] != "permit_review"])
        self.assertEqual((found["same"], found["both"]), (False, {"records": 1, "different": 1, "only_in_one": 0}))
        self.assertNotIn("2099", json.dumps(found))
        with mock.patch.object(sa, "live_fields", lambda: {"ok": True, "options": list(BOTH)}), \
             mock.patch.object(sa, "read_live", lambda options, narrow=False: (w.read(options, narrow), 5)):
            said = []
            self.assertEqual(sa.main(["compare", "--live"], out=said.append), 0)
        self.assertTrue(json.loads(said[0])["same"])
        self.assertNotIn("2099", said[0])


class WhatTheQueryKeeps(unittest.TestCase):

    def results(self, w, options=BOTH, parcels="both"):
        return [r["result"] for r in sa.matched(w.read(options), parcels)["results"]]

    def test_parcels_through_the_address_and_on_the_record_can_be_told_apart(self):
        w = world(cases.site(), [cases.permit()], through="address")
        self.assertEqual(self.results(w, ()), ["same_location"], "without the optional table")
        self.assertEqual(self.results(w, BOTH, "address"), ["same_location"])
        self.assertEqual(self.results(w, BOTH, "record"), ["possible"], "address only: no parcel on the record")

    def test_a_record_without_a_match_is_still_listed(self):
        w = world(cases.site(1), [cases.permit()])
        w.site(cases.site(2, parcels=(cases.P3,), addresses=[cases.addr("900", "ELSEWHERE")]))
        self.assertEqual(self.results(w), ["same_location", "none_found"])

    def test_a_second_project_at_the_place_is_not_hidden(self):
        self.assertEqual(self.results(world(cases.site(), [cases.permit(1), cases.permit(2)])), ["possible"])

    def test_every_active_address_counts_and_no_inactive_one(self):
        two = [cases.addr(), cases.addr("120")]
        w = world(cases.site(addresses=two), [cases.permit(addresses=two)])
        self.assertEqual(self.results(w), ["same_location"])
        w = world(cases.site(), [cases.permit()])
        key = cases.permit()["key"]
        w.add("B3ADDRES", key, REC_STATUS="I", B1_HSE_NBR_START="77", B1_STR_NAME="OLD")
        w.add("B3PARCEL", key, B1_PARCEL_NBR=cases.P3, REC_STATUS="I")
        self.assertEqual(self.results(w), ["same_location"])

    def test_two_records_with_one_public_number_stay_two(self):
        w = world(cases.site(), [cases.permit(1), cases.permit(2, number="BLDNRC-2099-00001", parcels=(cases.P2,), addresses=[cases.addr("300")])])
        _sites, permits = sa.adapt(w.read())
        self.assertEqual(len(permits), 2)
        self.assertEqual(self.results(w), ["same_location"])

    def test_only_listed_site_plans_but_every_building_plan_permit(self):
        w = world(cases.site(1), [cases.permit(1), cases.permit(9, parcels=(cases.P3,), addresses=[cases.addr("5", "FAR AWAY")]),
                                  cases.permit(7, kind="BLDNRE")])
        w.site(cases.site(2), active=False)
        w.site(cases.site(3, filed=datetime.date(2097, 1, 1)))
        w.permit(cases.permit(8, parcels=(), addresses=[]))
        w.permit(cases.permit(6))
        gone = next(row for table, row in w.rows if table == "B1PERMIT" and row["B1_ALT_ID"] == "BLDNRC-2099-00006")
        gone["REC_STATUS"] = "I"
        rows = w.read()
        sites, permits = sa.adapt(rows)
        self.assertEqual(([s["key"][3] for s in sites], sorted(p["key"][3] for p in permits)), (["00001"], ["00001", "00008", "00009"]))
        self.assertEqual(sa.matched(rows)["approved_permits_without_location"], 1)

    def test_repeated_table_rows_change_nothing(self):
        w = world(cases.site(), [cases.permit()])
        w.rows += [r for r in w.rows if r[0] in ("B3ADDRES", "B3PARCEL", "GPROCESS")]
        self.assertEqual(self.results(w), ["same_location"])


class TheAdapterRefuses(unittest.TestCase):

    def setUp(self):
        self.rows = world(cases.site(), [cases.permit()]).read()

    def test_an_answer_that_is_not_whole(self):
        for kind in ("site", "permit"):
            with self.assertRaisesRegex(sa.TrialError, "not whole"):
                sa.adapt([r for r in self.rows if r["Kind"] != kind])

    def test_a_repeated_record_an_unknown_kind_or_a_missing_key(self):
        site = next(r for r in self.rows if r["Kind"] == "site")
        for extra, words in ((dict(site), "twice"), (dict(site, Kind="other"), "unknown kind"), (dict(site, K3=" "), "full record key")):
            with self.assertRaisesRegex(sa.TrialError, words):
                sa.adapt(self.rows + [extra])


FIELDS = {t: set(c) for t, c in TABLES.items()}


def xml(rows):
    out = ['<Report xmlns="DashboardSiteApprovals" Name="DashboardSiteApprovals"><Rows><Details_Collection>']
    for row in rows:
        out.append("<Details %s/>" % " ".join("%s=%s" % (k, quoteattr(str(v))) for k, v in row.items() if v is not None))
    return ("".join(out) + "</Details_Collection></Rows></Report>").encode("utf-8")


class OnTheCityPc(unittest.TestCase):
    """The commands, with the database replaced: nothing here reaches one."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.world = World()
        for n in range(1, 41):
            here = [cases.addr(str(100 + n), "EXAMPLE")]
            self.world.site(cases.site(n, parcels=("0709%08d" % n,), addresses=here))
            if n % 4 != 3:
                self.world.permit(cases.permit(n, parcels=("0709%08d" % n,) if n % 4 else (), addresses=here))
        self.rows = self.world.read()

    def run_tool(self, *argv, fields=FIELDS, answer=None, ask=None):
        said, self.queries = [], []

        def discover(kind, values, linked):
            self.assertTrue(linked)
            return [{"ColumnName": c} for c in sorted(fields.get(values["table"], ()))] if kind == "columns" else \
                [{"TableName": "XPARADDR"}] if values["text"] == "XPAR" else []

        def report(name, budget):
            self.queries.append(sa.sd.SITE_APPROVALS_SQL)
            if isinstance(answer, Exception):
                raise answer
            return xml(self.rows) if answer is None else answer
        with mock.patch.object(sa.discovery, "run_live", side_effect=discover), mock.patch.object(sa.sd, "_run_sql_report", side_effect=report):
            code = sa.main(list(argv), out=said.append, ask=ask or (lambda prompt: ""))
        return code, "\n".join(said)

    def test_nothing_runs_without_live(self):
        for command in ("fields", "counts", "lookup"):
            code, said = self.run_tool(command)
            self.assertEqual((code, self.queries), (1, []))
            self.assertIn("Nothing was run", said)

    def test_a_missing_field_stops_before_the_query(self):
        fields = dict(FIELDS, XPARADDR=set())
        for command in ("fields", "counts"):
            code, said = self.run_tool(command, "--live", fields=fields)
            self.assertEqual((code, self.queries), (1, []))
            self.assertIn('"XPARADDR"', said)

    def test_the_query_has_only_the_optional_fields_that_exist(self):
        self.run_tool("counts", "--live")
        self.assertIn("B1_HSE_NBR_END", self.queries[0])
        self.assertIn("B3PARCEL", self.queries[0])
        fields = dict(FIELDS, B3PARCEL=set(), B3ADDRES=FIELDS["B3ADDRES"] - {"B1_HSE_NBR_END"})
        code, _said = self.run_tool("counts", "--live", fields=fields)
        self.assertNotIn("B1_HSE_NBR_END", self.queries[0])
        self.assertNotIn("B3PARCEL", self.queries[0])
        self.assertEqual(code, 0)

    def test_counts_hold_no_record_address_or_parcel(self):
        code, said = self.run_tool("counts", "--live")
        self.assertEqual(code, 0)
        result = json.loads(said)
        self.assertEqual(result["site_plan_records"], 40)
        self.assertEqual(result["match"]["record"]["results"], {"same_location": 20, "possible": 10, "none_found": 10})
        self.assertEqual(result["parcel_forms"]["site"], {"9" * 12: 40})
        for private in ("2099", "EXAMPLE", "0709", "MADISON"):
            self.assertNotIn(private, said)

    def test_a_refused_or_unreadable_answer_gives_no_numbers(self):
        for answer in (sa.sd.SSRSError(413, "server at secret-host"), sa.sd.SSRSError(504, "x"), b"<broken", b"<Report/>"):
            code, said = self.run_tool("counts", "--live", answer=answer)
            self.assertEqual(code, 1)
            self.assertNotIn("results", said)
            self.assertNotIn("secret-host", said)
        self.assertNotIn("site_approvals", sa.sd._SQL_REPORTS)

    def test_lookup_shows_one_record_here_only(self):
        code, said = self.run_tool("lookup", "--live", ask=lambda prompt: " lnduse-2099-00004 ")
        self.assertEqual(code, 0)
        self.assertIn("Parcels (address): none\nParcels (record):  070900000004\n", said, "apart, as step 3 asks")
        self.assertIn("104 E EXAMPLE ST", said)
        self.assertIn("Not in the list", self.run_tool("lookup", "--live", ask=lambda prompt: "LNDUSE-1")[1])

    def test_lookup_keeps_the_two_ways_apart_and_says_when_one_is_missing(self):
        self.rows = world(cases.site(), [cases.permit()], through="address").read()
        shown = lambda **more: self.run_tool("lookup", "--live", ask=lambda prompt: "LNDUSE-2099-00001", **more)[1]  # noqa: E731
        self.assertIn("Parcels (address): %s\nParcels (record):  none\n" % cases.P1, shown())
        self.assertIn("Parcels (record):  not available here", shown(fields=dict(FIELDS, B3PARCEL=set())))

    def test_an_empty_list_stops_instead_of_saying_that_nothing_matches(self):
        whole = self.rows
        for lost, words in (("permit", "building plan permits"), ("site", "Site Plan records"), ("permit_review", "Plan Review tasks")):
            self.rows = [r for r in whole if (r["Kind"] != lost if lost == "permit_review" else not r["Kind"].startswith(lost))]
            for command in (["counts"], ["pilot", os.path.join(self.tmp.name, "none")], ["lookup"]):
                code, said = self.run_tool(*command, "--live")
                self.assertEqual(code, 1)
                self.assertIn("holds no " + words, said)
                self.assertNotIn("none_found", said)
                self.assertNotIn("Not in the list", said)
        self.assertFalse(os.path.exists(os.path.join(self.tmp.name, "none")))

    def pilot(self):
        folder = os.path.join(self.tmp.name, "trial")
        code, said = self.run_tool("pilot", folder, "--live")
        self.assertEqual(code, 0, said)
        return folder

    def test_the_sheet_to_judge_does_not_show_what_the_matcher_says(self):
        folder = self.pilot()
        sheet = text_of(os.path.join(folder, sa.PAIRS))
        self.assertGreater(len(sheet.splitlines()), 30)
        for word in ("same_location", "possible", "near_by", "no_alert", "older"):
            self.assertNotIn(word, sheet)
        kinds = [row[3] for row in sa._table(os.path.join(folder, sa.LABELS))]
        self.assertGreater(len(set(kinds)), 2)
        changes = sum(1 for a, b in zip(kinds, kinds[1:]) if a != b)
        self.assertGreater(changes, 2 * len(set(kinds)), "the order must not give the kinds away")
        self.assertEqual(sa.trial(self.rows)[0], sa.trial(list(reversed(self.rows)))[0], "the same choice each time")

    def test_a_pair_is_confident_only_when_its_record_is(self):
        # Two exact permits at one place: the matcher is certain of neither.
        chosen, _named = sa.trial(world(cases.site(), [cases.permit(1), cases.permit(2)]).read())
        self.assertEqual([item[0] for item in chosen], ["possible", "possible"])

    def test_a_neighbour_is_a_permit_the_matcher_could_have_named(self):
        """One on the street and one on the next lot of another street; never one
        without an approval, or one that has ended."""
        far = [cases.addr("7", "RENAMED")]
        elsewhere = "081522430417"                       # another part of the city
        next_lot = cases.P1[:-1] + ("8" if cases.P1[-1] != "8" else "7")
        street, lot = cases.permit(2, parcels=(elsewhere,), addresses=[cases.addr("900")]), cases.permit(3, parcels=(next_lot,), addresses=far)
        good = [cases.permit(1), street, lot]
        bad = [cases.permit(4, parcels=(elsewhere,), addresses=[cases.addr("902")], status="Void"),
               dict(cases.permit(5, parcels=(next_lot,), addresses=far), reviews=[]),
               cases.permit(6, parcels=(elsewhere,), addresses=[cases.addr("55", "FAR AWAY")])]
        for seed in range(4):
            chosen, _named = sa.trial(world(cases.site(), good + bad, seed=seed).read())
            self.assertEqual({(kind, permit) for kind, _s, _n, _k, permit in chosen},
                             {("same_location", good[0]["key"]), ("near_by_street", street["key"]), ("near_by_parcel", lot["key"])})
        chosen, _named = sa.trial(world(cases.site(), bad + good[:1]).read())
        self.assertEqual([item[0] for item in chosen], ["same_location"], "neither the void nor the unapproved one")

    def test_a_parcel_this_reading_does_not_see_still_makes_a_neighbour(self):
        w = world(cases.site(), [cases.permit(addresses=[cases.addr("7", "RENAMED")])])          # one parcel, entered on both records
        self.assertEqual([i[0] for i in sa.trial(w.read(), "address")[0]], ["near_by_parcel"])

    def test_replay_counts_the_judged_pairs_under_todays_rules(self):
        year = datetime.timedelta(400)
        s, w = cases.site(), World()
        w.site(s)
        people = {1: cases.permit(1), 2: cases.permit(2, filed=cases.FILED - year), 3: cases.permit(3, addresses=[cases.addr("900")]),
                  4: cases.permit(4), 5: cases.permit(5), 6: cases.permit(6, filed=cases.FILED + year), 8: cases.permit(8, addresses=[cases.addr("902")])}
        for p in people.values():
            w.permit(p)
        w.add("BWORKDES", s["key"], B1_WORK_DESC="Proposed six-unit townhouse building")
        w.add("BWORKDES", people[1]["key"], B1_WORK_DESC="Townhouse with six units & garage")
        w.add("BWORKDES", people[4]["key"], B1_WORK_DESC="Solar panels on the building")
        w.add("BWORKDES", people[6]["key"], B1_WORK_DESC="Never read: too far away")
        self.rows = w.read(BOTH + ("work",))
        folder = os.path.join(self.tmp.name, "judged")
        os.makedirs(folder)
        answers = {1: "Yes", 2: "no", 3: "no", 4: "no", 5: "", 6: "", 8: ""}
        sheet = [sa.FIELDS] + [(n, s["number"], people[n]["number"], "yes" if a else "", a, "a note") for n, a in answers.items()]
        sheet.append((7, s["number"], "BLDNRC-2099-99999", "yes", "no", ""))
        sa._write(os.path.join(folder, sa.PAIRS), sheet)
        sa._write(os.path.join(folder, sa.LABELS), [("Pair", "", "", "Matcher")] + [row[:3] + ("possible",) for row in sheet[1:]])
        code, said = self.run_tool("replay", folder, "--live")
        self.assertEqual(code, 0, said)
        self.assertIn("BWORKDES", self.queries[0])
        for private in ("2099", "EXAMPLE", "ownhouse", "0709", "a note"):
            self.assertNotIn(private, said)
        got = json.loads(said)
        self.assertEqual((got["judged"], got["same_project_but_not_shown"], got["another_project_but_shown"], got["judge_next"], got["judge_also"], got["not_read"]),
                         (4, [], ["4"], ["5"], ["8"], ["7"]))
        self.assertEqual((got["opened_too_far_apart_to_judge"], got["problems"]), (1, []))
        self.assertEqual(got["result"], {"not shown, no": 2, "shown, possible, no": 1, "shown, possible, yes": 1})
        by = got["same_project_by"]
        self.assertEqual(by["place"], {"parcel and address": {"yes": 1, "no": 2}, "parcel, another address": {"no": 1}})
        self.assertEqual(by["opened"], {"more than a year": {"no": 1}, "within 3 months": {"yes": 1, "no": 2}})
        self.assertEqual(by["words_in_common"], {"0": {"no": 1}, "1": {"yes": 1}, "no description": {"no": 2}})
        # Anything else in the first column (a parcel, a phone number) is not echoed,
        # a repeated line counts once, and lines that cannot be read are said.
        for wrong, judged in (((s["number"],) + sheet[1][1:], 0), (("070900000101",) + sheet[1][1:], 0), (("6085550101", "", "", "", "no", ""), 0),
                              (("6085550101",) + sheet[1][1:], 0), (sheet[1], 1)):
            sa._write(os.path.join(folder, sa.PAIRS), sheet[:1] + [wrong] * 2)
            said = self.run_tool("replay", folder, "--live")[1]
            for private in ("2099", "0709", "608555"):
                self.assertNotIn(private, said)
            got = json.loads(said)
            self.assertEqual((got["judged"], got["not_read"]), (judged, []))
            self.assertEqual(len(got["problems"]), 3 - judged)
        with open(os.path.join(folder, sa.PAIRS), "wb") as fh:       # an open quotation mark, and a byte Excel's code page has no letter for
            fh.write(b"\r\n".join(",".join(map(str, row[:5])).encode() + (b',"caf\xe9 \x81' if n == 1 else b",") for n, row in enumerate(sheet)))
        got = json.loads(self.run_tool("replay", folder, "--live")[1])
        self.assertEqual((got["judged"], got["problems"]), (1, ["%d pairs are missing from the file or could not be read" % (len(sheet) - 2)]))

    def test_only_replay_reads_descriptions(self):
        for command in (["counts"], ["lookup"], ["pilot", os.path.join(self.tmp.name, "p")]):
            self.run_tool(*command, "--live")
            self.assertNotIn("BWORKDES", self.queries[0])
        self.assertIn("Name the folder", self.run_tool("replay", "--live")[1])
        self.assertIn("cannot be read", self.run_tool("replay", os.path.join(self.tmp.name, "gone"), "--live")[1])

    def test_a_folder_on_the_network_or_in_a_worktree_is_refused(self):
        for folder in ("//server/share/trial", "\\\\server\\share\\trial"):
            self.assertIn("not on a network drive", self.run_tool("pilot", folder, "--live")[1])
        with mock.patch.object(sa.os.path, "realpath", return_value="\\\\server\\share\\trial"):
            self.assertIn("not on a network drive", self.run_tool("pilot", "S:/trial", "--live")[1], "a mapped letter")
        tree = os.path.join(self.tmp.name, "tree")
        os.makedirs(tree)
        with open(os.path.join(tree, ".git"), "w", encoding="utf-8") as fh:
            fh.write("gitdir: elsewhere")
        self.assertIn("outside a Git checkout", self.run_tool("pilot", os.path.join(tree, "a"), "--live")[1])

    def test_the_files_are_not_written_over_or_into_a_checkout(self):
        folder = self.pilot()
        self.assertIn("not empty", self.run_tool("pilot", folder, "--live")[1])
        os.makedirs(os.path.join(self.tmp.name, "repo", ".git"))
        inside = os.path.join(self.tmp.name, "repo", "a", "b")
        self.assertIn("outside a Git checkout", self.run_tool("pilot", inside, "--live")[1])
        self.assertFalse(os.path.exists(inside))

    def judge(self, answer, extra=(), encoding="utf-8-sig", separator=","):
        """Fill the sheet in: answer(kind) -> (same place, same project)."""
        folder = self.pilot()
        kinds = {row[0]: row[3] for row in sa._table(os.path.join(folder, sa.LABELS))}
        path = os.path.join(folder, sa.PAIRS)
        rows = [list(sa.FIELDS)] + [row[:3] + list(answer(kinds[row[0]])) + [""] for row in sa._table(path)] + [list(r) for r in extra]
        with open(path, "w", encoding=encoding, newline="") as fh:
            fh.write("\r\n".join(separator.join(r) for r in rows) + "\r\n")
        with redirect_stdout(io.StringIO()):
            return sa.score(folder)

    def judged_again(self, answer, extra=()):
        folder = os.path.join(self.tmp.name, "trial")
        for name in os.listdir(folder):
            os.remove(os.path.join(folder, name))
        return self.judge(answer, extra)

    def test_a_right_trial_is_scored_in_counts_only(self):
        right = lambda kind: ("yes", "yes") if kind in ("same_location", "possible") else ("no", "")  # noqa: E731
        for encoding, separator in (("utf-8-sig", ","), ("cp1252", ";")):
            result = self.judge(right, [("", "LNDUSE-2099-00001", "BLDNRC-2099-00002", "Yes", "", "")], encoding, separator)
            self.assertEqual((result["verdict"], result["wrong_confident"], result["missed"], result["problems"]),
                             ("no wrong confident match in this sample", 0, 1, []))
            self.assertNotIn("2099", json.dumps(result))
            for name in os.listdir(os.path.join(self.tmp.name, "trial")):
                os.remove(os.path.join(self.tmp.name, "trial", name))

    def test_one_wrong_confident_match_blocks(self):
        result = self.judge(lambda kind: ("no", "no"))
        self.assertTrue(result["verdict"].startswith("blocked"))
        self.assertEqual(result["wrong_confident"], 16)
        # Something else wrong in the file does not hide it.
        path = os.path.join(self.tmp.name, "trial", sa.PAIRS)
        with open(path, "a", encoding="utf-8") as fh:
            fh.write(",LNDUSE-2099-00001,,,,\n")
        result = sa.score(os.path.dirname(path))
        self.assertEqual((result["verdict"][:7], len(result["problems"])), ("blocked", 1))

    RIGHT = staticmethod(lambda kind: ("yes", "yes") if kind in ("same_location", "possible") else ("no", ""))

    def test_only_yes_and_no_count(self):
        """One confident yes and thirty "cannot tell" decide nothing."""
        first = []

        def one_yes(kind):
            if kind == "same_location" and not first:
                first.append(1)
                return "yes", "yes"
            return "cannot tell", ""
        result = self.judge(one_yes)
        self.assertEqual((result["judged_yes_or_no"], result["confident_judged"]), (1, 1))
        self.assertEqual(result["verdict"], "too few to decide: too many pairs could not be told")

    def test_ten_confident_and_thirty_in_all(self):
        def answers(confident, others):
            left = {True: confident, False: others}

            def answer(kind):
                sure = kind == "same_location"
                left[sure] -= 1
                return self.RIGHT(kind) if left[sure] >= 0 else ("cannot tell", "")
            return answer
        good = "no wrong confident match in this sample"
        for n, (confident, others, want) in enumerate(((10, 20, good), (9, 22, "too few"), (10, 19, "too few"))):
            result = (self.judged_again if n else self.judge)(answers(confident, others))
            self.assertEqual((result["judged_yes_or_no"], result["confident_judged"]), (confident + others, confident))
            self.assertTrue(result["verdict"].startswith(want), result["verdict"])

    def test_a_confident_match_left_blank_is_not_finished(self):
        left = [10]

        def answer(kind):
            left[0] -= kind == "same_location"
            return self.RIGHT(kind) if left[0] >= 0 or kind != "same_location" else ("", "")
        result = self.judge(answer)
        self.assertEqual((result["confident_judged"], result["judged_yes_or_no"] >= 30), (10, True))
        self.assertTrue(result["verdict"].startswith("not finished: judge every confident match"))

    def test_a_known_match_that_was_called_contradicted_is_a_miss(self):
        folder = self.pilot()
        with open(os.path.join(folder, sa.NAMED), "a", encoding="utf-8") as fh:
            fh.write("LNDUSE-2099-1,BLDNRC-2099-1,no_alert\n")
        with open(os.path.join(folder, sa.PAIRS), "a", encoding="utf-8") as fh:
            fh.write(",LNDUSE-2099-1,BLDNRC-2099-1,yes,,\n")
        result = sa.score(folder)
        self.assertEqual((result["known_matches"], result["missed"]), ({"no_alert": 1}, 1))

    def test_a_city_with_few_confident_matches_cannot_decide(self):
        self.world = World()
        for n in range(1, 41):
            here = [cases.addr(str(100 + n), "EXAMPLE")]
            self.world.site(cases.site(n, parcels=("0709%08d" % n,), addresses=here))
            self.world.permit(cases.permit(n, parcels=("0709%08d" % n,) if n < 10 else (), addresses=here))
        self.rows = self.world.read()
        result = self.judge(self.RIGHT)
        self.assertEqual((result["confident_judged"], result["problems"]), (9, []))
        self.assertEqual(result["verdict"], "too few to decide: the city's data has fewer than 10 confident matches")

    def test_what_the_matcher_said_of_a_known_match_is_looked_up(self):
        """Nobody types it: every named pair is in the third file."""
        folder = self.pilot()
        kinds = {tuple(row[1:3]): row[3] for row in sa._table(os.path.join(folder, sa.LABELS))}
        named = [r for r in sa._table(os.path.join(folder, sa.NAMED)) if r[0] and r[1]]
        self.assertEqual({r[2] for r in named}, {"same_location", "possible"})
        self.assertEqual(len(named), 30, "every pair it named, not only the sampled ones")
        left = next(r for r in named if tuple(r[:2]) not in kinds)
        known = [("", left[0].lower(), left[1], "yes", "", "")] + [("", s, p, "yes", "", "") for s, p in (
            ("LNDUSE-2099-00001", "BLDNRC-2099-00005"), ("LNDUSE-2099-90000", "BLDNRC-2099-00005"), ("LNDUSE-2099-00001", "BLDNRC-2099-90000"))]
        result = self.judged_again(self.RIGHT, known)
        self.assertEqual(result["known_matches"], {left[2]: 1, "missed": 1, "site_plan_not_read": 1, "permit_not_approved_or_not_read": 1})
        self.assertEqual((result["missed"], result["problems"]), (1, []), "one never read was not missed")
        pair = next(iter(kinds))
        for extra in ([("", *pair, "yes", "", "")], [known[1], known[1]], [("", "LNDUSE-2099-00001", "", "yes", "", "")],
                      [("", "LNDUSE-2099-00001", "BLDNRC-2099-00005", "", "", "")]):
            self.assertEqual(len(self.judged_again(self.RIGHT, extra)["problems"]), 1, extra)

    def test_an_unfinished_or_changed_sheet_is_not_a_result(self):
        self.assertTrue(self.judge(lambda kind: ("", ""))["verdict"].startswith("not finished"))
        few = self.judged_again(lambda kind: ("yes", "yes") if kind == "same_location" else ("", ""))
        self.assertEqual((few["verdict"][:12], few["judged_yes_or_no"], few["problems"]), ("not finished", 16, []), "30 pairs are needed")
        folder = os.path.join(self.tmp.name, "trial")
        path = os.path.join(folder, sa.PAIRS)
        lines = text_of(path).splitlines()
        for changed in (lines[:-1], lines + [lines[1]], [lines[0], lines[1].replace("LNDUSE", "LNDMAP")] + lines[2:],
                        [lines[0], lines[1].replace(",,,", ",maybe,,")] + lines[2:]):
            with open(path, "w", encoding="utf-8-sig") as fh:
                fh.write("\n".join(changed))
            result = sa.score(folder)
            self.assertEqual(result["verdict"], "not finished")
            self.assertEqual(len(result["problems"]), 1, result)


class WhereItLives(unittest.TestCase):

    def test_the_draft_passes_the_checks_every_shipped_query_passes(self):
        for options in ((), ("range_end",), ("record_parcel",), BOTH, BOTH + ("work",)):
            for narrow in (False, True):
                self.assertEqual(sql_dev.sql_problems(sa.places_sql(options, narrow)), [])
                self.assertEqual(tuple(sql_dev.projection(sa.places_sql(options, narrow))), spa.COLUMNS)

    def test_no_branch_holds_a_null_without_a_type(self):
        """SQL Server makes a column int when the first branches hold a bare NULL
        there, then refuses the text of a later branch. SQLite does not, so this
        reads the text: every NULL has its type, the same one in every branch."""
        for options in ((), ("range_end",), ("record_parcel",), BOTH, BOTH + ("work",)):
            sql = sa.places_sql(options)
            self.assertEqual(re.findall(r"(?<!CAST\()\bNULL\b", sql), [])
            types = {}
            for kind, column in re.findall(r"CAST\(NULL AS (varchar\([0-9]+\))\) AS (\w+)", sql):
                types.setdefault(column, set()).add(kind)
            self.assertGreaterEqual(set(types), {"Parcel", "Task", "Active", "Complete", "RecordID", "HouseEnd"})
            self.assertEqual({c: k for c, k in types.items() if len(k) != 1}, {})
            # The parcel columns' own types are not confirmed: a number would win over text.
            self.assertEqual(re.findall(r"(?<!varchar\(100\), )\b[xr]\.\w+_PARCEL_NBR", sql), [])

    def test_the_trial_tool_is_in_the_developer_kit_and_in_nothing_staff_get(self):
        for name in ("tools/site_approvals.py", "site_plan_approvals.py", "location_match.py", "docs/SITE_PLAN_APPROVAL_TRIAL.md"):
            self.assertIn(name, kit.FILES)
        for name in list(make_release.VERSION_FILES) + list(make_release.STAGING_FILES):
            with open(os.path.join(ROOT, name), "rb") as fh:
                self.assertIsNone(re.search(rb"(?m)^\s*(import|from) (tools\.)?site_approvals", fh.read()), name)

    def test_staff_run_the_query_the_city_compared(self):
        """`compare` of December 27, 2026 showed the narrower query to give the whole one's results."""
        self.assertEqual(spa.PLACES_SQL, sa.places_sql(tuple(sa.OPTIONAL), True))
        self.assertIs(sa.sd.SITE_PLACES_SQL, spa.PLACES_SQL)


if __name__ == "__main__":
    unittest.main()
