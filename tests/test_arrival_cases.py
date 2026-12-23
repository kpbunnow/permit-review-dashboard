"""DV6: inspection arrival decisions, end to end on synthetic cases.

tools/make_arrival_cases.py writes the cases (hand-written expectations
and a hand-written model) and the answers ROUTE_DAY_SQL and
INSPECTION_ACTUALS_SQL return for them. These tests run the registered
queries on SQLite (tools/sql_emulate.py), pass the answers through the
server's own route reader, arrival runtime, live progress and earlier-day
review, and compare every inspection, route and count with what staff must
see. Synthetic data only; no model is trained, published or activated.
See docs/DECISION_VERIFICATION.md.
"""

import no_city; no_city.on()  # no test may reach a city server
import datetime
import json
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tools"))

import arrival_service  # noqa: E402
import make_arrival_cases as mk  # noqa: E402
import report_scripts as rs  # noqa: E402
import serve_dashboard as sd  # noqa: E402
import sql_emulate  # noqa: E402

with open(mk.CASES_PATH, encoding="utf-8") as fh:
    DOC = json.load(fh)
CASES = DOC["cases"]
EXPECTED = DOC["expected"][0]


def full_key(case, inspection):
    return "|".join(case["key"] + [inspection])


def expectations():
    """{full inspection key: (case id, expectation)}."""
    out = {}
    for case in CASES:
        for inspection, want in case["expect"].items():
            out[full_key(case, inspection)] = (case["id"], want)
    return out


def morning(today):
    """{key: route-sheet projection} from the same rows without progress."""
    rt, patcher = mk.runtime(mk.answers(CASES))
    try:
        rows, meta = rt.route_source.fetch(mk.DAY)
        state = rt.pack_source.current()
        env = arrival_service.build_envelope(mk.DAY, rows, meta, state, rt._model_for(state), mk.STAMP)
    finally:
        patcher.stop()
    return dict((s["key"], s["prediction"]["projected"] if s["prediction"] else None) for s in env["stops"])


def compare_today(today, morning_times=None):
    """Every difference between today's answer and the hand expectations,
    as 'case key: field expected X, got Y'."""
    problems = []
    stops = dict((s["key"], s) for s in today["stops"])
    for key, (cid, want) in sorted(expectations().items()):
        if "listed" not in want:
            continue                             # yesterday's review cases
        got = stops.get(key)
        if not want["listed"]:
            if got is not None:
                problems.append("%s %s: listed today, expected absent" % (cid, key))
            continue
        if got is None:
            problems.append("%s %s: missing from today's routes" % (cid, key))
            continue
        p = got["prediction"] or {}
        actual = {"route": got["inspector_id"], "position": got["position"],
                  "projected": p.get("projected"), "method": p.get("distance_method"),
                  "progress": got["progress"], "flags": sorted(got["flags"]), "reasons": got["reasons"],
                  "entered": (got["entered"] or {}).get("time"), "status": (got["entered"] or {}).get("status"),
                  "note": (got["entered"] or {}).get("note"), "address": got["address"]}
        if morning_times is not None:
            actual["morning"] = morning_times.get(key)
        for field, value in actual.items():
            if want[field] != value:
                problems.append("%s %s: %s expected %r, got %r" % (cid, key, field, want[field], value))
    listed = set(k for k, (_c, w) in expectations().items() if w.get("listed"))
    for key in set(stops) - listed:
        problems.append("%s: listed today but no case expects it" % key)
    routes = dict((r["inspector_id"], r) for r in today["routes"])
    want_routes = EXPECTED["routes"]
    if sorted(routes) != sorted(want_routes):
        problems.append("routes: expected %s, got %s" % (sorted(want_routes), sorted(routes)))
    for who, want in want_routes.items():
        got = routes.get(who)
        if got is None:
            continue
        order = [k.rsplit("|", 1)[1] for k in got["stops"]]
        progress = got["progress"] and {"through": got["progress"]["through"],
                                        "completed": got["progress"]["completed"],
                                        "updated": got["progress"]["updated"]}
        actual = {"name": got["inspector_name"], "state": got["state"], "flags": sorted(got["flags"]),
                  "permits": got["permits"], "stops": order, "progress": progress}
        for field, value in actual.items():
            if want[field] != value:
                problems.append("route %s: %s expected %r, got %r" % (who, field, want[field], value))
    for field, value in EXPECTED["counts"].items():
        if today["counts"][field] != value:
            problems.append("counts: %s expected %r, got %r" % (field, value, today["counts"][field]))
    if today["progress"] != EXPECTED["progress"]:
        problems.append("progress: expected %r, got %r" % (EXPECTED["progress"], today["progress"]))
    return problems


def compare_review(review):
    problems = []
    rows = dict((r["key"], r) for r in review["rows"])
    unentered = sorted(u["inspection_id"] for u in review["unentered"])
    if unentered != EXPECTED["unentered"]:
        problems.append("unentered: expected %s, got %s" % (EXPECTED["unentered"], unentered))
    for key, (cid, want) in sorted(expectations().items()):
        if want.get("review") == "unentered":
            u = [x for x in review["unentered"] if x["key"] == key]
            got = [(x["position"], (x["projected"] or {}).get("projected")) for x in u]
            if got != [(want["position"], want["projected"])]:
                problems.append("%s %s: unentered expected %r, got %r" % (cid, key, want, got))
        if "review" not in want or want["review"] in ("unentered", "matched"):
            continue
        got = rows.get(key)
        if got is None:
            problems.append("%s %s: no review row" % (cid, key))
            continue
        actual = {"review": got["result"], "position": got["position"], "diff": got["diff"],
                  "reason": got["reason"], "type_changed": got["type_changed"], "projected_type": got["projected_type"],
                  "projected": (got["projected"] or {}).get("projected")}
        for field in want:
            if want[field] != actual[field]:
                problems.append("%s %s: %s expected %r, got %r" % (cid, key, field, want[field], actual[field]))
    summary = dict(review["summary"], order_cleared=review["source"]["order_cleared"])
    for field, value in EXPECTED["review"].items():
        if summary[field] != value:
            problems.append("review summary: %s expected %r, got %r" % (field, value, summary[field]))
    return problems


def vector_route_rows(vcase):
    """ROUTE_DAY_SQL's rows for one reference case: one inspection per
    sheet row (inspection numbers in sheet order, so a tie keeps the
    sheet's order), one synthetic parent per permit number, the whole
    sheet address as the street name."""
    cols = mk.COLUMNS
    db = mk.connect()
    try:
        parents = {}
        for i, r in enumerate(vcase["rows"]):
            permit = r["Permit_Number"]
            if permit not in parents:
                key = ["MADISON", "99VEC", "00000", "%05d" % (len(parents) + 1)]
                parents[permit] = (key, r["Site_Address"], r["Inspection_Category"])
                sql_emulate.insert(db, "B1PERMIT", [dict(zip(cols["B1PERMIT"], key + [
                    permit, "A", "Permitting", "Building", r["Inspection_Category"]])).get(c)
                    for c in cols["B1PERMIT"]])
                addr = dict(zip(mk.dc.KEY_COLUMNS, key), B1_ADDRESS_NBR=1, REC_STATUS="A", B1_PRIMARY_ADDR_FLG="Y",
                            B1_STR_NAME=r["Site_Address"])
                sql_emulate.insert(db, "B3ADDRES", [addr.get(c) for c in cols["B3ADDRES"]])
            key, site, category = parents[permit]
            # One permit is one parent: its inspections share its address and category.
            assert (site, category) == (r["Site_Address"], r["Inspection_Category"]), vcase["id"]
            g6 = dict(zip(mk.dc.KEY_COLUMNS, key), G6_ACT_NUM=1000 + i, REC_STATUS="A",
                      G6_ACT_DD=mk.DAY + " 08:00:00", GA_USERID=r["Inspector_ID"], G6_REC_TYP=r["Route_Order"],
                      G6_ACT_TYP=r["Inspection_Type"], G6_STATUS="Scheduled")
            sql_emulate.insert(db, "G6ACTION", [g6.get(c) for c in cols["G6ACTION"]])
        return sql_emulate.rows(db, rs.ROUTE_DAY_SQL, None, params=(mk.DAY,), address=True)
    finally:
        db.close()


class ArrivalCasesTest(unittest.TestCase):
    maxDiff = None

    @classmethod
    def setUpClass(cls):
        cls.xml = mk.answers(CASES)
        cls.today, cls.review = mk.server_answers(cls.xml)

    def test_fixtures_are_current(self):
        self.assertEqual(mk.main(["--check"]), 0)

    def test_every_inspection_matches_by_full_key(self):
        self.assertEqual(compare_today(self.today, morning(self.today)), [])

    def test_the_earlier_day_matches_on_the_same_parent(self):
        self.assertEqual(self.review["date"], mk.PRIOR, "the default is the previous working day")
        self.assertEqual(compare_review(self.review), [])

    def test_the_route_answer_lists_exactly_the_routed_inspections(self):
        rows = mk.run(CASES, rs.ROUTE_DAY_SQL, mk.DAY)
        listed = sorted("|".join([r["Agency"], r["AccelaID1"], r["AccelaID2"], r["AccelaID3"], r["InspectionId"]])
                        for r in rows)
        want = sorted(k for k, (_c, w) in expectations().items() if w.get("listed"))
        self.assertEqual(listed, want)
        by_id = dict((r["InspectionId"], r) for r in rows)
        # The primary, active address row, written as the route sheet writes it.
        self.assertEqual(by_id["1105"]["Address"], "100 EXAMPLE AVE")
        self.assertEqual(by_id["1104"]["Address"], "12 1/2 N EXAMPLE ST")
        self.assertIsNone(by_id["6101"]["Address"])
        self.assertEqual((by_id["1104"]["X"], by_id["1104"]["Y"]), (None, None))
        self.assertEqual(by_id["1101"]["RouteOrder"], "2", "the order is trimmed")
        self.assertIsNone(by_id["2301"]["RouteOrder"], "a blank order reads as none")
        self.assertIsNone(by_id["2101"]["ResultType"], "no result while Scheduled")

    def test_shuffled_loads_give_the_same_answers(self):
        extra = os.environ.get("ARRIVAL_CASE_SEED")
        for seed in list(range(1, 6)) + ([int(extra)] if extra else []):
            xml = mk.answers(CASES, seed)
            today, review = mk.server_answers(xml)
            self.assertEqual(today, self.today, "seed %d" % seed)
            self.assertEqual(review, self.review, "seed %d" % seed)

    def test_one_changed_fact_is_reported_with_its_case(self):
        # P2's result entered ten minutes later moves every stop after it.
        cases = json.loads(json.dumps(CASES))
        p2 = next(c for c in cases if c["id"] == "P2")
        cols = mk.COLUMNS["G6ACTION"]
        p2["rows"]["G6ACTION"][0][cols.index("G6_COMPL_T2")] = "9:30"
        today, _review = mk.server_answers(mk.answers(cases))
        problems = compare_today(today)
        self.assertTrue(any(p.startswith("P3 ") and "'9:20 AM'" in p for p in problems), problems)
        self.assertTrue(any(p.startswith("P4 ") and "'9:46 AM'" in p for p in problems), problems)
        # Restored, nothing differs.
        self.assertEqual(compare_today(self.today), [])
        # A rescheduled inspection put back on the schedule, and one that
        # should not be on the route made active.
        x1, x3 = (next(c for c in cases if c["id"] == n) for n in ("X1", "X3"))
        x1["rows"]["G6ACTION"][0][cols.index("G6_STATUS")] = "Scheduled"
        x3["rows"]["G6ACTION"][0][cols.index("REC_STATUS")] = "A"
        today, _review = mk.server_answers(mk.answers(cases))
        problems = compare_today(today)
        self.assertTrue(any(p.startswith("X1 ") and "rescheduled" in p for p in problems), problems)
        self.assertTrue(any(p.startswith("X3 ") and "expected absent" in p for p in problems), problems)

    def test_same_address_results_never_cross_parents(self):
        rows = dict((r["inspection_id"], r) for r in self.review["rows"])
        # R4 is another permit at R3's address: its own row, never R3's.
        self.assertIsNone(rows["9104"]["projected"])
        self.assertEqual(rows["9104"]["parent"]["id3"], "00094")
        self.assertIn("9103", [u["inspection_id"] for u in self.review["unentered"]])
        # R5's changed inspection is matched to R5's own planned stop.
        self.assertEqual(rows["9115"]["parent"]["id3"], "00095")
        # Today: two permits at one address are two stops with their own parents.
        stops = dict((s["inspection_id"], s) for s in self.today["stops"])
        self.assertNotEqual(stops["1101"]["parent"], stops["1103"]["parent"])
        self.assertEqual(stops["1101"]["address"], stops["1103"]["address"])

    def test_madison_dates_and_the_day_boundary(self):
        for utc, day in EXPECTED["dates"]:
            at = datetime.datetime.fromisoformat(utc.replace("Z", "+00:00"))
            self.assertEqual(arrival_service.operational_date(at), day, utc)
        late = datetime.datetime(2099, 3, 19, 4, 59, tzinfo=datetime.timezone.utc)
        rt, patcher = mk.runtime(self.xml, clock=late)
        try:
            status, body = rt.predictions()
            self.assertEqual((status, json.loads(body)["date"]), (200, mk.DAY), "11:59 PM is still today")
            self.assertEqual(rt.predictions(mk.NEXT)[0], 400, "only today's inspections")
        finally:
            patcher.stop()
        nxt = datetime.datetime(2099, 3, 19, 5, 0, tzinfo=datetime.timezone.utc)
        rt, patcher = mk.runtime(self.xml, clock=nxt)
        try:
            status, body = rt.predictions()
            answer = json.loads(body)
            self.assertEqual((status, answer["date"], answer["counts"]["stops"]), (200, mk.NEXT, 0))
        finally:
            patcher.stop()

    def test_the_answers_pass_the_servers_check(self):
        for (view, day), text in sorted(self.xml.items()):
            key = sd._SQL_REPORTS[view]["key"]
            self.assertEqual(sd._database_answer_problem(text.encode("utf-8"), False, key, view), "", (view, day))

    def test_the_probes_count_the_rows(self):
        db = mk.connect()
        try:
            import decision_cases as dc
            dc.load(db, CASES)
            probes = dict(rs.DB_PROBES)
            now = "2099-03-18 10:30:00"
            self.assertEqual(sql_emulate.count(db, probes["db_route_day_live"], now),
                             len(mk.run(CASES, rs.ROUTE_DAY_SQL, mk.DAY)))
            self.assertEqual(sql_emulate.count(db, probes["db_inspection_actuals_live"], now),
                             len(mk.run(CASES, rs.INSPECTION_ACTUALS_SQL, mk.PRIOR)))
        finally:
            db.close()

    def test_reference_vectors_through_the_route_query_and_server(self):
        """The model lab's independent vectors (tests/fixtures/arrival):
        each sheet row becomes an Accela inspection, read back by
        ROUTE_DAY_SQL and the server's route reader, projected by the
        runtime with the vector's pack, and compared with the lab's own
        times. No coordinates: legs come from the pack's geocodes, as in
        the lab."""
        import arrival_model
        fix = os.path.join(ROOT, "tests", "fixtures", "arrival")
        with open(os.path.join(fix, "reference_vectors.json"), encoding="utf-8") as fh:
            vectors = json.load(fh)
        states = {}
        for name, info in vectors["packs"].items():
            with open(os.path.join(fix, info["file"]), "rb") as fh:
                data = fh.read()
            with open(os.path.join(fix, info["file"] + ".sha256"), "rb") as fh:
                sidecar = fh.read()
            states[name] = mk.pack_state(arrival_model.parse_pack_bytes(data, sidecar, info["file"]), data)
        compared = 0
        for vcase in vectors["cases"]:
            with self.subTest(case=vcase["id"]):
                xml = {("route_day", mk.DAY): mk.dc.server_answer(
                    "route_day", vector_route_rows(vcase), "reference vector %s" % vcase["id"])}
                rt, patcher = mk.runtime(xml, state=states[vcase["pack"]])
                try:
                    status, body = rt.predictions()
                finally:
                    patcher.stop()
                self.assertEqual(status, 200)
                env = json.loads(body)
                self.assertEqual(env["counts"]["stops"], len(vcase["rows"]))
                stops = dict((s["key"], s) for s in env["stops"])
                routes = dict((r["inspector_id"], r) for r in env["routes"])
                for who, want in vcase["routes"].items():
                    route = routes[who.strip().upper()]
                    if who in vcase["dashboard_suspends"]:
                        self.assertEqual(route["state"], "incomplete", who)
                        continue
                    got = [stops[k] for k in route["stops"]]
                    self.assertEqual(len(got), len(want), who)
                    for g, w in zip(got, want):
                        p = g["prediction"]
                        self.assertEqual(g["parent"]["record_id"], w["permit"])
                        self.assertEqual((p["projected"], p["earliest"], p["latest"], p["low_confidence"]),
                                         (w["projected"], w["earliest"], w["latest"], w["low_confidence"]))
                        self.assertAlmostEqual(p["pred_min"], w["pred_min"], delta=1e-9)
                        self.assertAlmostEqual(p["pred_sd"], w["pred_sd"], delta=1e-9)
                        compared += 1
        self.assertGreater(compared, 250)

    def test_the_model_is_never_written_or_activated(self):
        # The pack exists only in memory; the runtime keeps no history.
        rt, patcher = mk.runtime(self.xml)
        try:
            self.assertIsNone(rt.history)
            self.assertFalse(hasattr(rt.pack_source, "activate"))
        finally:
            patcher.stop()
        self.assertEqual(self.today["model"]["identity"]["model_version"], "dv6-hand")


if __name__ == "__main__":
    unittest.main()
