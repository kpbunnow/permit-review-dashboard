"""Write the synthetic derived arrival answers the page tests read.

    python tools/make_arrival_envelope_fixture.py           # rewrite them
    python tools/make_arrival_envelope_fixture.py --check   # fail if stale
    python tools/make_arrival_envelope_fixture.py --routes routes.json
        # the same synthetic day as a route file for the developer-only
        # PERMIT_DASH_ARRIVAL_FIXTURE (the server sets each row to today)

The page (src/js/59f-arrivals.js) must read exactly what arrival_service.py
builds, so its tests use answers built by that code, not hand-written JSON:
one projected day with the synthetic fixture pack and the same day in
route-only mode (IA1). Every value is synthetic (BIZ* inspectors, SAMPLE /
EXAMPLE streets, SYN- permits). tests/test_arrival_service.py checks the
files are current. Standard library only.
"""

import argparse
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import arrival_engine  # noqa: E402
import arrival_model  # noqa: E402
import arrival_review  # noqa: E402
import arrival_service  # noqa: E402
import arrival_street_model  # noqa: E402
import arrival_streets  # noqa: E402
import arrival_train  # noqa: E402

FIXTURES = os.path.join(ROOT, "tests", "fixtures", "arrival")
DAY = "2026-12-14"
SOURCE = {"schema": 1, "query_hash": "0123456789abcdef", "fetched_at": "2026-12-14T14:00:00Z",
          "freshness": "live"}
STAMP = "2026-12-14T14:00:05Z"
OUTPUTS = {"derived_projected.json": "projected", "derived_route_only.json": "route_only",
           "derived_street.json": "street", "derived_progress.json": "progress",
           "derived_review.json": "review", "derived_review_empty.json": "review_empty"}


def _row(n, inspector, order, address, typ, record, first="Pat", last="Example", category="",
         status="Scheduled", result=None, id3=None):
    return {"Agency": "MADISON", "AccelaID1": "26SYN", "AccelaID2": "00000",
            "AccelaID3": id3 or "%05d" % (70000 + n), "InspectionId": str(810000 + n), "RecordID": record,
            "ScheduledDate": DAY, "InspectorId": inspector, "InspectorFirst": first if inspector else None,
            "InspectorLast": last if inspector else None, "RouteOrder": order, "Address": address,
            "InspectionType": typ, "InspectionCategory": category, "Status": status, "ResultType": result}


def route_rows():
    """One synthetic day covering the board's states."""
    return [
        # BIZAA (Building): five stops, one finished, two on one permit.
        _row(1, "BIZAA", "1", "100 SAMPLE CT", "Footing", "SYN-2026-01001", result="Approved", status="Resulted"),
        _row(2, "BIZAA", "2", "101 SAMPLE CT", "Rough", "SYN-2026-01002"),
        _row(3, "BIZAA", "3", "103 SAMPLE CT", "Final", "SYN-2026-01003", id3="70003"),
        _row(4, "BIZAA", "4", "103 SAMPLE CT", "Framing", "SYN-2026-01003", id3="70003"),
        _row(5, "BIZAA", "5", "120 SAMPLE CT", "Final", "SYN-2026-01005"),
        # BIZBB (Electric): one stop has no address, so no times for the route.
        _row(6, "BIZBB", "1", "400 EXAMPLE AVE", "Rough", "SYN-2026-02001", first="Lee", last="Sample",
             category="Electrical"),
        _row(7, "BIZBB", "2", None, "Final", "SYN-2026-02002", first="Lee", last="Sample",
             category="Electrical"),
        # BIZCC (Plumbing): duplicate route orders, kept in source order.
        _row(8, "BIZCC", "1", "415 N FIXTURE LN", "Rough", "SYN-2026-03001", first="Sam", last="Test",
             category="Plumbing"),
        _row(9, "BIZCC", "1", "2 E PLACEHOLDER ST", "Final", "SYN-2026-03002", first="Sam", last="Test",
             category="Plumbing"),
        # A code the model does not project, and an unassigned inspection.
        _row(10, "EIZXX", "1", "900 SAMPLE CT", "Final", "SYN-2026-04001", first="Kim", last="Sample"),
        _row(11, None, None, "1702 TESTVILLE RD", "Final", "SYN-2026-05001"),
    ]


def actual_rows():
    """6.78: synthetic completed inspections for live progress. BIZAA has
    entered results for stops 1 and 3 (so stop 2 is passed, probably done
    and not yet entered); the rest of the route follows the 9:50 result."""
    keep = ("Agency", "AccelaID1", "AccelaID2", "AccelaID3", "RecordID", "InspectionId", "InspectorId",
            "InspectorFirst", "InspectorLast",
            "ScheduledDate", "RouteOrder", "InspectionType", "InspectionCategory", "Address")

    def done(row, clock, am_pm, note=None):
        return dict([(k, row.get(k)) for k in keep],
                    CompletedDate=DAY, CompletedClock=clock, CompletedAmPm=am_pm, Status="Approved",
                    RecordType="Building", X=row.get("X"), Y=row.get("Y"), ResultComment=note)
    street = street_rows()
    # 6.84: result notes as an inspector might enter them (synthetic).
    return [done(street[0], "8:42", "AM", "Footings poured to plan. Rebar spacing checked."),
            done(street[2], "9:50", "AM")]


def cleared_row():
    """6.85: a resulted BIZAA inspection whose route order Accela cleared
    when the result was saved (arrival_service.order_cleared)."""
    return _row(12, "BIZAA", None, "140 SAMPLE CT", "Insulation", "SYN-2026-01012", status="Approved",
                result="Approved")


def progress_actual_rows():
    """The progress day's results: actual_rows plus the cleared stop's,
    entered at 8:20 AM."""
    row = cleared_row()
    keep = dict((k, row[k]) for k in ("Agency", "AccelaID1", "AccelaID2", "AccelaID3", "RecordID", "InspectionId",
                                      "InspectorId", "InspectorFirst", "InspectorLast", "ScheduledDate",
                                      "RouteOrder", "InspectionType", "InspectionCategory", "Address"))
    return actual_rows() + [dict(keep, CompletedDate=DAY, CompletedClock="8:20", CompletedAmPm="AM",
                                 Status="Approved", RecordType="Building", X=None, Y=None, ResultComment=None)]


def review_actual_rows():
    """6.79: a finished synthetic day for the earlier-day results view: the
    two progress results, an inspection whose type was changed on site, one
    on no projected route (a Zoning inspector), one entered without AM/PM,
    and one far outside its window; 6.82: one more than five hours from its
    projection, and one entered with no inspector; 6.83: one entered in the
    same minute as a result at another site."""
    rows = actual_rows()
    first = rows[0]
    changed = dict(first, InspectionId="819001", InspectionType="Rough", Address="120 SAMPLE CT",
                   AccelaID3="70005", RecordID="SYN-2026-01005", CompletedClock="11:30", CompletedAmPm="AM", X=None, Y=None)
    zoning = dict(first, InspectionId="819002", InspectorId="ZIZQQ", InspectorFirst="Jo", InspectorLast="Sample",
                  Address="5 EXAMPLE RD", AccelaID3="79002",
                  RecordID="SYN-2026-09002", RecordType="Zoning", InspectionCategory="", CompletedClock="1:10",
                  CompletedAmPm="PM", X=None, Y=None)
    unreadable = dict(first, InspectionId="819003", AccelaID3="79003", RecordID="SYN-2026-09003",
                      CompletedClock="9:15", CompletedAmPm="")
    late = dict(first, InspectionId=str(810008), InspectorId="BIZCC", InspectorFirst="Sam", InspectorLast="Test",
                Address="415 N FIXTURE LN",
                AccelaID3="70008", RecordID="SYN-2026-03001", InspectionType="Rough", InspectionCategory="Plumbing",
                CompletedClock="10:40", CompletedAmPm="AM", Status="Disapproved", X=None, Y=None)
    far = dict(late, InspectionId="810009", Address="2 E PLACEHOLDER ST", AccelaID3="70009",
               RecordID="SYN-2026-03002", InspectionType="Final", CompletedClock="3:10", CompletedAmPm="PM",
               Status="Approved")
    nobody = dict(first, InspectionId="819004", InspectorId=None, InspectorFirst=None, InspectorLast=None,
                  Address="1702 TESTVILLE RD", AccelaID3="79004",
                  RecordID="SYN-2026-05001", InspectionType="Final", InspectionCategory="Electrical",
                  CompletedClock="2:05", CompletedAmPm="PM", X=None, Y=None)
    # 6.83: entered at 9:50 AM like the stop at 103 SAMPLE CT: both still
    # compared with their projections, and marked as sharing a minute.
    street = street_rows()
    shared = dict(first, **dict((k, street[1].get(k)) for k in ("InspectionId", "AccelaID3", "RecordID", "Address",
                                                                 "InspectionType", "X", "Y")))
    shared.update(CompletedClock="9:50", CompletedAmPm="AM", X=None, Y=None)
    return rows + [changed, zoning, unreadable, late, far, nobody, shared]


def build():
    rows = route_rows()
    name = "pack_main.json"
    with open(os.path.join(FIXTURES, name), "rb") as f:
        data = f.read()
    with open(os.path.join(FIXTURES, name + ".sha256"), "rb") as f:
        sidecar = f.read()
    pack = arrival_model.parse_pack_bytes(data, sidecar, name)
    state = {"pack": pack, "data": data, "identity": arrival_model.identity(pack, data),
             "origin": "share", "name": name, "category": None}
    out = {}
    out["derived_projected.json"] = arrival_service.build_envelope(
        DAY, rows, SOURCE, state, arrival_engine.Model(pack), calculated_at=STAMP)
    out["derived_route_only.json"] = arrival_service.build_envelope(DAY, rows, SOURCE, calculated_at=STAMP)
    out["derived_street.json"] = street_envelope()
    out["derived_review_empty.json"] = arrival_review.answer(DAY, street_envelope(), [], "2026-12-15", STAMP)
    out["derived_progress.json"] = street_envelope(progress_actual_rows(), [cleared_row()])
    out["derived_review.json"] = arrival_review.answer(DAY, street_envelope(), review_actual_rows(), "2026-12-15", STAMP)
    return dict((k, json.dumps(v, indent=1, sort_keys=True, allow_nan=False) + "\n") for k, v in out.items())


def street_rows():
    rows = route_rows()
    for i, row in enumerate(rows[:4]):
        row.update(X=str(800100 + 200 * i), Y="480000")
    return rows


def street_envelope(actuals=None, extra=()):
    """Synthetic site-time tables plus a synthetic road, through the real
    pack checker, engine factory and service. No downloaded map or city rows.
    """
    road = {"format": arrival_streets.FORMAT, "schema": 1, "source": "synthetic road",
            "attribution": "Synthetic test map", "license": "none", "built": "2026-12-13",
            "crs": "EPSG:7599", "units": "US survey feet", "classes": list(arrival_streets.CLASSES),
            "nodes": [[800000, 480000], [802000, 480000]],
            "edges": [[0, 1, arrival_streets.CLASSES.index("residential"), 0, 0, 2000, []]]}
    first = [{"inspector": "BIZAA", "band": "1-5", "value": 510} for _ in range(5)]
    site = [{"inspector": "BIZAA", "type": "FINAL", "value": 20} for _ in range(20)]
    gaps = dict.fromkeys(("gaps", "long_gap", "no_coordinates", "off_map", "too_short", "slowdown_ambiguous"), 0)
    model = arrival_train.build(first, site, [5], {"days": ["2026-12-10"], "first_visits": 5,
                                                "site_visits": 20, "gaps": gaps})
    fingerprints = {"2026-12-10": [20, "0" * 64], "2026-12-11": [5, "0" * 64]}
    pack = {"format": arrival_street_model.FORMAT, "schema": 1,
            "engine_contract": arrival_street_model.ENGINE_CONTRACT,
            "normalization_contract": arrival_street_model.NORMALIZATION_CONTRACT,
            "model_version": "synthetic-street", "base_fingerprint": arrival_street_model.digest(fingerprints),
            "input_fingerprints": fingerprints,
            "provenance": {"exported_at": STAMP, "calibrated_through": "2026-12-10",
                           "code_sha256": "0" * 64, "approvals_sha256": "0" * 64, "source_query_sha256": "0" * 64},
            "model": model, "map": road, "map_sha256": arrival_street_model.digest(road),
            "drive_settings": arrival_streets.settings(), "inspector_categories": {"BIZAA": "Building"},
            "validation": {"method": "recorded-order-holdout", "fidelity": "directional",
                           "date_from": "2026-12-11", "date_to": "2026-12-11", "samples": 5,
                           "days": ["2026-12-11"],
                           "inspectors": 1, "coverage": 0.8, "bias": 0, "mae": 2}}
    data = arrival_street_model.canonical(pack)
    arrival_model.parse_pack_bytes(data)
    state = {"pack": pack, "data": data, "identity": arrival_model.identity(pack, data), "origin": "share", "category": None}
    return arrival_service.build_envelope(DAY, street_rows() + list(extra), SOURCE, state,
                                          arrival_model.make_model(pack), STAMP, actual_rows=actuals)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="fail if the files are not current")
    parser.add_argument("--routes", metavar="FILE", help="write the synthetic route file for PERMIT_DASH_ARRIVAL_FIXTURE instead")
    args = parser.parse_args(argv)
    if args.routes:
        with open(args.routes, "w", encoding="utf-8", newline="\n") as f:
            json.dump({"rows": street_rows(), "actuals": actual_rows()}, f, indent=1, sort_keys=True)
            f.write("\n")
        print("wrote %s" % args.routes)
        return 0
    stale = []
    for name, text in sorted(build().items()):
        path = os.path.join(FIXTURES, name)
        try:
            with open(path, encoding="utf-8", newline="") as f:
                current = f.read()
        except OSError:
            current = None
        if current == text:
            continue
        if args.check:
            stale.append(name)
        else:
            with open(path, "w", encoding="utf-8", newline="\n") as f:
                f.write(text)
            print("wrote tests/fixtures/arrival/%s" % name)
    if stale:
        print("out of date: %s (run python tools/make_arrival_envelope_fixture.py)" % ", ".join(stale))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
