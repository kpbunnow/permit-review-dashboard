"""Inspection arrival decision cases (DV6; development only).

Writes synthetic fixtures the decision audit reads:

  tests/fixtures/arrival_cases.json            every inspection: the table
                                               rows it puts in the database and
                                               what staff must see, written by
                                               hand from the documented rules
                                               (report_scripts.py ROUTE_DAY_SQL
                                               and INSPECTION_ACTUALS_SQL
                                               comments, arrival_service.py,
                                               arrival_progress.py,
                                               arrival_review.py,
                                               arrival_streets.py and
                                               arrival_train.py docstrings,
                                               docs/PLAN_INSPECTION_ARRIVALS.md),
                                               never derived from the code
                                               under test. Times are worked
                                               out on paper from the model
                                               below.
  tests/fixtures/arrival_cases_<view>_<day>.xml the answers ROUTE_DAY_SQL and
                                               INSPECTION_ACTUALS_SQL return
                                               for the day and the day before
  tests/fixtures/arrival_cases_today.json      /arrival_predictions.json, as
                                               the server's runtime answers it
                                               from those XML answers
  tests/fixtures/arrival_cases_review.json     /arrival_review.json for the
                                               previous working day
  tests/fixtures/arrival_cases_days.json       repeated reads through one day,
                                               and days beside a weekend clock
                                               change and a city closure
                                               (day_reads): what each read must
                                               show and the server's answers

The clock of the main cases is fixed: Wednesday 18 March 2099, 10:30 in Madison (15:30 UTC,
daylight time). The day before is Tuesday 17 March.

The model is written here by hand, never trained: a street-model pack
(arrival_street_model.py) whose tables give round numbers, and one straight
synthetic street (20 mph residential, so one mile is 3 minutes) on Accela's
grid. Each leg adds the written three-minute transition. Nothing is
published or activated; the pack exists only in memory.

  python tools/make_arrival_cases.py           rewrite the fixtures
  python tools/make_arrival_cases.py --check   exit 1 if any is out of date

tests/test_arrival_cases.py (SQL, server, runtime) and
tests/js/arrival-cases.test.js (reader, board, copy, review) read them.
Synthetic values only: 2099 record numbers, EXAMPLE streets.
"""

import argparse
import datetime
import json
import os
import sys
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tools"))

import decision_cases as dc  # noqa: E402
import report_scripts as rs  # noqa: E402
import sql_emulate  # noqa: E402

FIX = os.path.join(ROOT, "tests", "fixtures")
CASES_PATH = os.path.join(FIX, "arrival_cases.json")
TODAY_PATH = os.path.join(FIX, "arrival_cases_today.json")
REVIEW_PATH = os.path.join(FIX, "arrival_cases_review.json")
DAYS_PATH = os.path.join(FIX, "arrival_cases_days.json")
DAY, PRIOR, NEXT = "2099-03-18", "2099-03-17", "2099-03-19"
CLOCK = datetime.datetime(2099, 3, 18, 15, 30, tzinfo=datetime.timezone.utc)
STAMP = "2099-03-18T15:30:00Z"
FETCHED_EPOCH = 4077530940   # 2099-03-18T15:29:00Z: when the answers were read
KEY = dc.KEY
TABLES = {
    "B1PERMIT": KEY + ", B1_ALT_ID, REC_STATUS, B1_PER_GROUP, B1_PER_TYPE, B1_PER_CATEGORY",
    "G6ACTION": KEY + ", G6_ACT_NUM, REC_STATUS, G6_ACT_DD, G6_COMPL_DD, G6_COMPL_T1, G6_COMPL_T2, GA_USERID, "
                "GA_FNAME, GA_LNAME, G6_REC_TYP, G6_ACT_TYP, G6_STATUS, INSP_RESULT_TYPE",
    "B3ADDRES": KEY + ", B1_ADDRESS_NBR, REC_STATUS, B1_PRIMARY_ADDR_FLG, B1_HSE_NBR_START, B1_HSE_FRAC_NBR_START, "
                "B1_STR_DIR, B1_UNIT_START, B1_STR_NAME, B1_STR_SUFFIX, B1_STR_SUFFIX_DIR, B1_X_COORD, B1_Y_COORD",
    "BACTIVITY_COMMENT": KEY + ", G6_ACT_NUM, COMMENT_TYPE, REC_STATUS, TEXT, CLOBTEXT",
}
NUMERIC = {"G6_ACT_NUM", "B1_ADDRESS_NBR", "B1_HSE_NBR_START", "B1_X_COORD", "B1_Y_COORD"}
COLUMNS = {t: c.split(", ") for t, c in TABLES.items()}

# The synthetic street: Accela grid feet, one mile = 5,280 feet = 3 minutes
# at the residential 20 mph. A, B and C lie on it a mile apart; OFF is on
# the grid but more than SNAP_FEET from any street (no road route: the
# drive is the model's fallback); NONE has no coordinates at all.
SITES = {
    "A": (100, None, None, "Example", "Ave", 800000, 480000),
    "B": (200, None, None, "Example", "Ave", 805280, 480000),
    "C": (300, None, None, "Example", "Ave", 810560, 480000),
    "OFF": (400, None, None, "Example", "Ave", 900000, 590000),
    "NONE": (12, "1/2", "N", "Example", "St", None, None),
    "W": (150, None, None, "Example", "Ave", 810560, 480000),   # a non-primary address of P1
    "V": (160, None, None, "Example", "Ave", 810560, 480000),   # an inactive address of P1
}
ADDRESS = {"A": "100 EXAMPLE AVE", "B": "200 EXAMPLE AVE", "C": "300 EXAMPLE AVE", "OFF": "400 EXAMPLE AVE",
           "NONE": "12 1/2 N EXAMPLE ST"}
NAMES = {"BIZPA": ("Pat", "Example"), "BIZTI": ("Pat", "Example"), "BIZSL": ("Sam", "Test"),
         "EIZXX": ("Sam", "Test"), "BIZLT": ("Lee", "Placeholder"), "BIZOU": ("Lee", "Placeholder"),
         "BIZCL": ("Alex", "Sample"), "BIZNA": ("Alex", "Sample"), "BIZRV": ("Alex", "Sample"),
         "BIZEV": ("Lee", "Placeholder"), "BIZXD": ("Sam", "Test")}
# The inspectors of the cleared-order day (order_cases), one per example.
NAMES.update(("BIO%d" % n, ("Pat", "Example %s" % word)) for n, word in enumerate(
    ("One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
     "Eleven", "Twelve"), start=1))
# And of the called-off day (off_cases).
NAMES.update(("BIF%d" % n, ("Sam", "Test %s" % word)) for n, word in enumerate(
    ("One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"), start=1))
LONG_NOTE = ("Synthetic result note. " * 15).strip()           # 344 characters: the query keeps 297 and "..."


def model_pack():
    """The hand-written street-model pack (schema 1: the lab's fixed rules,
    no fitted day rules). First visit: 9:00 AM for anyone not listed, 8:30
    for BIZPA, 11:30 for BIZSL and 2:00 PM for BIZLT. Time at a site: 30
    minutes, 20 after BIZPA's Final inspections. A leg with no road route
    takes 10 minutes."""
    import arrival_streets
    import arrival_street_model
    import arrival_train
    road = {"format": arrival_streets.FORMAT, "schema": 1, "source": "synthetic road",
            "attribution": "Synthetic test map", "license": "none", "built": "2099-03-01",
            "crs": "EPSG:7599", "units": "US survey feet", "classes": list(arrival_streets.CLASSES),
            "nodes": [[800000, 480000], [810560, 480000]],
            "edges": [[0, 1, arrival_streets.CLASSES.index("residential"), 0, 0, 10560, []]]}
    gaps = dict.fromkeys(("gaps", "long_gap", "no_coordinates", "off_map", "too_short", "slowdown_ambiguous"), 0)
    model = {"format": arrival_train.FORMAT, "schema": 1, "settings": dict(arrival_train.SETTINGS_V1),
             "drive_settings": arrival_streets.settings(),
             "globals": {"first": [540.0, 15.0, 40], "site": [30.0, 5.0, 200], "drive_fallback": 10.0,
                         "z_early": 1.15, "z_late": 1.15},
             "tables": {"FL1": {}, "FL2": {"BIZPA": [510.0, 15.0, 20], "BIZSL": [690.0, 15.0, 20],
                                           "BIZLT": [840.0, 15.0, 20]},
                        "FL3": {}, "SL1": {"BIZPA|FINAL": [20.0, 5.0, 20]}, "SL2": {}, "SL3": {}},
             "trained_on": {"days": ["2099-02-27"], "first_visits": 40, "site_visits": 200, "gaps": gaps}}
    fingerprints = {"2099-02-27": [40, "0" * 64], "2099-03-02": [10, "0" * 64]}
    return {"format": arrival_street_model.FORMAT, "schema": 1,
            "engine_contract": arrival_street_model.ENGINE_CONTRACT,
            "normalization_contract": arrival_street_model.NORMALIZATION_CONTRACT,
            "model_version": "dv6-hand", "base_fingerprint": arrival_street_model.digest(fingerprints),
            "input_fingerprints": fingerprints,
            "provenance": {"exported_at": "2099-03-02T12:00:00Z", "calibrated_through": "2099-02-27",
                           "code_sha256": "0" * 64, "approvals_sha256": "0" * 64, "source_query_sha256": "0" * 64},
            "model": model, "map": road, "map_sha256": arrival_street_model.digest(road),
            "drive_settings": arrival_streets.settings(),
            "inspector_categories": {"BIZPA": "Building", "BIZTI": "Building", "BIZSL": "Plumbing",
                                     "BIZLT": "Building", "BIZCL": "Building", "BIZOU": "Building",
                                     "BIZNA": "Building", "BIZRV": "Building", "BIZEV": "Building",
                                     "BIZXD": "Building"},
            "validation": {"method": "recorded-order-holdout", "fidelity": "directional",
                           "date_from": "2099-03-02", "date_to": "2099-03-02", "samples": 10, "days": ["2099-03-02"],
                           "inspectors": 3, "coverage": 0.75, "bias": 0, "mae": 5}}


class Case(dc.Case):
    """One parent (permit) and its inspections. expect: {inspection id:
    what the board or the review must show}."""

    def __init__(self, n, cid, title, rec="A", ptype="Building", group="Permitting", category="Building",
                 agency=dc.AGENCY):
        super().__init__(COLUMNS, n, cid, title, "BLDNRC-2099-%05d" % n, "99ARR", agency)
        self.add("B1PERMIT", B1_ALT_ID=self.alt, REC_STATUS=rec, B1_PER_GROUP=group, B1_PER_TYPE=ptype,
                 B1_PER_CATEGORY=category)

    def site(self, name, nbr=1, primary="Y", rec="A"):
        num, frac, dirn, street, suffix, x, y = SITES[name]
        self.add("B3ADDRES", B1_ADDRESS_NBR=nbr, REC_STATUS=rec, B1_PRIMARY_ADDR_FLG=primary, B1_HSE_NBR_START=num,
                 B1_HSE_FRAC_NBR_START=frac, B1_STR_DIR=dirn, B1_STR_NAME=street, B1_STR_SUFFIX=suffix,
                 B1_X_COORD=x, B1_Y_COORD=y)
        return self

    def visit(self, num, who, order, typ="Rough", day=DAY, time="08:00:00", status="Scheduled", result=None,
              done=None, clock=None, half=None, rec="A", first=None, last=None, note=None):
        """One inspection (G6ACTION row). done: its completion date."""
        f, l_ = NAMES.get((who or "").strip().upper(), (None, None))
        self.add("G6ACTION", G6_ACT_NUM=num, REC_STATUS=rec, G6_ACT_DD=("%s %s" % (day, time)) if day else None,
                 G6_COMPL_DD=("%s 00:00:00" % done) if done else None, G6_COMPL_T1=half, G6_COMPL_T2=clock,
                 GA_USERID=who, GA_FNAME=first if first is not None else f,
                 GA_LNAME=last if last is not None else l_, G6_REC_TYP=order, G6_ACT_TYP=typ,
                 G6_STATUS=status, INSP_RESULT_TYPE=result)
        if note:
            self.add("BACTIVITY_COMMENT", G6_ACT_NUM=num, COMMENT_TYPE="Inspection Result Comment",
                     REC_STATUS="A", TEXT=note, CLOBTEXT=None)
        return self

    def expects(self, num, **what):
        self.expect[str(num)] = what
        return self


def stop(route, position=None, projected=None, method=None, progress=None, flags=(), reasons=(), entered=None,
         status=None, note=None, address=None, morning=None):
    """What today's board shows for one inspection. projected: the time
    shown now (after live progress); morning: the route-sheet projection, ""
    for none (a route with a cleared order has no morning time to show, D-08),
    when progress moved it."""
    return {"listed": True, "route": route, "position": position, "projected": projected, "method": method,
            "progress": progress, "flags": sorted(flags), "reasons": list(reasons), "entered": entered,
            "status": status, "note": note, "address": address,
            "morning": projected if morning is None else morning or None}


ABSENT = {"listed": False}


def hand_cases():
    out = []

    def case(*a, **k):
        c = Case(*a, **k)
        out.append(c)
        return c

    # -- BIZPA: route order, a same-address different-parent visit, live
    # progress from an entered result, fallback drives. Morning: P1 8:30
    # (BIZPA's first visit); P2 8:30 + 30 + 6 = 9:06; P3 shares P2's
    # address (one visit) 9:06; P4 9:06 + 20 (after a Final) + 6 = 9:32; P5
    # has no coordinates: 9:32 + 30 + 10 = 10:12; P6 is off the street map:
    # 10:12 + 30 + 10 = 10:52. P2's result was entered at 9:20 AM with its
    # route order kept (a web entry), so P1 is passed (probably done, not
    # entered) and the rest follow 9:20: P3 at the same address 9:20, P4
    # 9:20 + 20 + 6 = 9:46, P5 9:46 + 30 + 10 = 10:26, P6 10:26 + 30 + 10
    # = 11:06.
    case(1, "P1", "first stop; primary address chosen over a non-primary and an inactive one") \
        .site("V", nbr=0, primary="Y", rec="I").site("W", nbr=1, primary="N").site("A", nbr=2, primary="Y") \
        .visit(1105, "BIZPA", "1", "Footing") \
        .expects(1105, **stop("BIZPA", 1, "8:30 AM", None, "passed", address=ADDRESS["A"]))
    case(2, "P2", "result entered at 9:20 AM, route order kept; its note is shown") \
        .site("B").visit(1101, "bizpa ", " 2 ", "final ", status="Approved", result="Approved", done=DAY,
                         clock="9:20", half="AM", note="Footings poured to plan.") \
        .expects(1101, **stop("BIZPA", 2, "9:06 AM", "road_network", "done", entered="9:20 AM", status="Approved",
                              note="Footings poured to plan.", address=ADDRESS["B"]))
    case(3, "P3", "another permit at P2's address: one visit, its own parent") \
        .site("B").visit(1103, "BIZPA", "3") \
        .expects(1103, **stop("BIZPA", 3, "9:20 AM", None, "updated", morning="9:06 AM", address=ADDRESS["B"]))
    case(4, "P4", "after P2's Final: 20 minutes on site, then a mile") \
        .site("C").visit(1102, "BIZPA", "4") \
        .expects(1102, **stop("BIZPA", 4, "9:46 AM", "road_network", "updated", morning="9:32 AM",
                              address=ADDRESS["C"]))
    case(5, "P5", "no coordinates: the fallback drive; the address written from its parts") \
        .site("NONE").visit(1104, "BIZPA", "5") \
        .expects(1104, **stop("BIZPA", 5, "10:26 AM", "drive_fallback", "updated", morning="10:12 AM",
                              address=ADDRESS["NONE"]))
    case(6, "P6", "coordinates off every street: the fallback drive") \
        .site("OFF").visit(1106, "BIZPA", "6") \
        .expects(1106, **stop("BIZPA", 6, "11:06 AM", "drive_fallback", "updated", morning="10:52 AM",
                              address=ADDRESS["OFF"]))
    # Yesterday's BIZPA stop, its result entered this morning at 11:50: on
    # yesterday's route, not today's; a result dated off its scheduled day
    # is never today's anchor (else BIZPA would follow 11:50).
    case(7, "L1", "yesterday's stop whose result was entered today (a late result)") \
        .site("A").visit(1201, "BIZPA", "1", day=PRIOR, status="Approved", result="Approved", done=DAY,
                         clock="11:50", half="AM") \
        .expects(1201, **ABSENT)

    # -- BIZSL: the 11:30-1:00 slowdown (drives take 1.15 times as long).
    # S1 11:30; S2 leaves 12:00: 3 x 1.15 + 3 = 6.45, 12:06; S3 leaves
    # 12:36.45, 12:42.9 -> 12:43. S3 has a result whose time was entered
    # without AM/PM: shown as typed, finished, but no anchor (no times move);
    # S1 and S2 come before a finished stop, so they are passed (D-09).
    case(11, "S1", "first visit 11:30 AM; no record category (the inspector's own)", category="").site("A") \
        .visit(2101, "BIZSL", "1") \
        .expects(2101, **stop("BIZSL", 1, "11:30 AM", None, "passed", address=ADDRESS["A"]))
    case(12, "S2", "a drive starting in the midday slowdown").site("B").visit(2102, "BIZSL", "2") \
        .expects(2102, **stop("BIZSL", 2, "12:06 PM", "road_network", "passed", address=ADDRESS["B"]))
    case(13, "S3", "result entered with no AM/PM: finished, never an anchor").site("C") \
        .visit(2103, "BIZSL", "3", status="Approved", result="Approved", done=DAY, clock="10:15") \
        .expects(2103, **stop("BIZSL", 3, "12:43 PM", "road_network", "done", entered="10:15", status="Approved",
                              address=ADDRESS["C"]))

    # -- BIZLT: a route running past 3:15 PM is compressed into the day.
    # Uncompressed: 2:00, 2:36, 3:12, then a drive leaving 3:42 (the
    # afternoon slowdown, 1.25): 3.75 + 3 = 6.75, 3:48.75. Compressed so the
    # last is 3:15 (k = 75 / 108.75): 2:00, 2:24.8 -> 2:25, 2:49.7 -> 2:50,
    # 3:15.
    for n, (cid, site, order, shown) in enumerate([("C1", "A", "1", "2:00 PM"), ("C2", "B", "2", "2:25 PM"),
                                                    ("C3", "C", "3", "2:50 PM"), ("C4", "B", "4", "3:15 PM")]):
        case(21 + n, "LT" + cid[1], "compressed into the day (%s)" % shown).site(site) \
            .visit(2201 + n, "BIZLT", order) \
            .expects(2201 + n, **stop("BIZLT", n + 1, shown, None if n == 0 else "road_network", "planned",
                                      address=ADDRESS[site]))

    # -- BIZCL: two results whose route order Accela cleared when they were
    # saved (6.85): first, without a position or time, in the order their
    # results were entered (K1 9:40 before K2 10:05, although K2 has the
    # lower inspection number). C1 and C2 follow the
    # latest result (K2 at C, 10:05): C1 10:05 + 30 + 2 miles (6) + 3 =
    # 10:44, C2 10:44 + 30 + 6 = 11:20.
    case(31, "K1", "route order cleared, result entered 9:40 AM").site("NONE") \
        .visit(2302, "BIZCL", None, status="Approved", result="Approved", done=DAY, clock="9:40", half="AM") \
        .expects(2302, **stop("BIZCL", None, None, None, None, ["order_cleared"], entered="9:40 AM",
                              status="Approved", address=ADDRESS["NONE"]))
    case(32, "K2", "route order cleared, result entered 10:05 AM; a long note trimmed by the query").site("C") \
        .visit(2301, "BIZCL", "", status="Disapproved", result="Disapproved", done=DAY, clock="10:05", half="AM",
               note=LONG_NOTE) \
        .expects(2301, **stop("BIZCL", None, None, None, None, ["order_cleared"], entered="10:05 AM",
                              status="Disapproved", note=LONG_NOTE[:297] + "...", address=ADDRESS["C"]))
    case(33, "K3", "first planned stop, moved by the 10:05 result").site("A").visit(2303, "BIZCL", "1") \
        .expects(2303, **stop("BIZCL", 1, "10:44 AM", "road_network", "updated", morning="",
                              address=ADDRESS["A"]))
    case(34, "K4", "second planned stop").site("B").visit(2304, "BIZCL", "2") \
        .expects(2304, **stop("BIZCL", 2, "11:20 AM", "road_network", "updated", morning="",
                              address=ADDRESS["B"]))

    # -- BIZTI: a fractional order (2.5 reads as 2, the reference's
    # truncation) tied with an order 2 at another site: lowest inspection
    # number first, both noted. Two permits at one address share order 4:
    # one visit, no note. 9:00; T3 9:00 + 30 + 2 miles = 9:39; T2 9:39 + 30
    # + 6 = 10:15; T4 and T5 10:15 + 30 + 6 = 10:51.
    case(41, "T1", "order 1").site("A").visit(5005, "BIZTI", "1") \
        .expects(5005, **stop("BIZTI", 1, "9:00 AM", None, "planned", address=ADDRESS["A"]))
    case(42, "T2", "order 2, tied with T3 at another site").site("B").visit(5002, "BIZTI", "2") \
        .expects(5002, **stop("BIZTI", 3, "10:15 AM", "road_network", "planned", ["duplicate_order"],
                              address=ADDRESS["B"]))
    case(43, "T3", "order 2.5: read as 2, lower inspection number goes first").site("C") \
        .visit(5001, "BIZTI", "2.5") \
        .expects(5001, **stop("BIZTI", 2, "9:39 AM", "road_network", "planned",
                              ["duplicate_order", "fractional_order"], address=ADDRESS["C"]))
    case(44, "T4", "order 4 at one address with T5 (another permit)").site("C").visit(5003, "BIZTI", "4") \
        .expects(5003, **stop("BIZTI", 4, "10:51 AM", "road_network", "planned", address=ADDRESS["C"]))
    case(45, "T5", "order 4 at T4's address: same visit, no tie note").site("C").visit(5004, "BIZTI", "4") \
        .expects(5004, **stop("BIZTI", 5, "10:51 AM", None, "planned", address=ADDRESS["C"]))

    # -- BIZOU: orders the dashboard will not guess about. The route keeps
    # its order (0 first, unreadable last) and gets no times.
    case(51, "U1", "order 0: meaning not verified").site("A").visit(5101, "BIZOU", "0") \
        .expects(5101, **stop("BIZOU", 1, reasons=["order_not_positive"], address=ADDRESS["A"]))
    case(52, "U2", "a usable stop on a route that cannot be projected").site("B").visit(5102, "BIZOU", "1") \
        .expects(5102, **stop("BIZOU", 2, reasons=["route_incomplete"], address=ADDRESS["B"]))
    case(53, "U3", "order that is not a number goes last").site("C").visit(5103, "BIZOU", "abc") \
        .expects(5103, **stop("BIZOU", 3, reasons=["order_unusable"], address=ADDRESS["C"]))

    # -- BIZNA: missing inputs. No address row, no inspection type.
    case(61, "N1", "no address").visit(6101, "BIZNA", "1") \
        .expects(6101, **stop("BIZNA", 1, reasons=["address_unusable"]))
    case(62, "N2", "no inspection type").site("B").visit(6102, "BIZNA", "2", typ=None) \
        .expects(6102, **stop("BIZNA", 2, reasons=["type_unusable"], address=ADDRESS["B"]))
    case(63, "N3", "usable, but its route is incomplete").site("C").visit(6103, "BIZNA", "3") \
        .expects(6103, **stop("BIZNA", 3, reasons=["route_incomplete"], address=ADDRESS["C"]))

    # -- Not projected, unassigned, a late-evening stop.
    case(71, "E1", "an inspector code the model does not project (not BI)").site("A").visit(7101, "EIZXX", "1") \
        .expects(7101, **stop("EIZXX", 1, reasons=["inspector_not_modeled"], address=ADDRESS["A"]))
    case(72, "Q1", "no inspector").site("B").visit(7201, None, "1") \
        .expects(7201, **stop(None, reasons=["unassigned"], address=ADDRESS["B"]))
    case(73, "D1", "scheduled 11:59 PM: still today").site("A").visit(7301, "BIZEV", "1", time="23:59:00") \
        .expects(7301, **stop("BIZEV", 1, "9:00 AM", None, "planned", address=ADDRESS["A"]))

    # -- Rescheduled away: shown last on its inspector's list, without a
    # number or a time (D-39).
    case(81, "X1", "rescheduled (status in capitals)").site("A") \
        .visit(8101, "BIZPA", "7", status="RESCHEDULED") \
        .expects(8101, **stop("BIZPA", flags=["rescheduled"], address=ADDRESS["A"]))

    # -- Not on today's routes.
    case(82, "X2", "scheduled with no route order (spaces only)").site("A") \
        .visit(8201, "BIZPA", "  ").expects(8201, **ABSENT)
    case(83, "X3", "inspection row inactive").site("A").visit(8301, "BIZPA", "8", rec="I").expects(8301, **ABSENT)
    case(84, "X4", "a Zoning record", ptype="Zoning").site("A").visit(8401, "BIZPA", "9").expects(8401, **ABSENT)
    case(85, "X5", "scheduled tomorrow at midnight").site("A") \
        .visit(8501, "BIZPA", "10", day=NEXT, time="00:00:00").expects(8501, **ABSENT)
    case(86, "X6", "scheduled yesterday at 11:59 PM (on yesterday's route)").site("A") \
        .visit(8601, "BIZXD", "1", day=PRIOR, time="23:59:00").expects(8601, **ABSENT)
    case(87, "X7", "record inactive", rec="I").site("A").visit(8701, "BIZPA", "11").expects(8701, **ABSENT)
    case(88, "X8", "another agency", agency="OTHERCO").site("A").visit(8801, "BIZPA", "12").expects(8801, **ABSENT)

    # -- Yesterday (the earlier-day review). BIZRV's route: R1 at A 9:00
    # (result 9:10, order kept: within, +10); R2's order was cleared by its
    # result (no projection); R3 at C 9:00 + 30 + 2 miles = 9:39 (no
    # result); another permit at R3's address had its own inspection
    # entered at 10:30 (cleared order: no projection, never R3's); R5 at B
    # 9:39 + 30 + 6 = 10:15, and its permit's inspection with the type
    # changed on site (Final, no scheduled day) entered at 10:40: the same
    # parent, site and inspector, so it is R5's (+25, within). R6 at A
    # 10:15 + 30 + 6 = 10:51; its permit's Final was entered as a new
    # inspection scheduled that day (on the route, order cleared), so it is
    # no projection and R6 stays unentered (owner decision 2). The route
    # lost orders, so (D-23) R3 and R6 stay listed without their times and
    # R5's result, entered after R2's and R4's cleared ones, is not
    # compared; R1 was entered before them all and keeps its comparison.
    case(91, "R1", "result at 9:10, order kept").site("A") \
        .visit(9101, "BIZRV", "1", day=PRIOR, status="Approved", result="Approved", done=PRIOR, clock="9:10",
               half="AM") \
        .expects(9101, review="within", diff=10, position=1, projected="9:00 AM")
    case(92, "R2", "result at 9:45, order cleared").site("B") \
        .visit(9102, "BIZRV", None, day=PRIOR, status="Approved", result="Approved", done=PRIOR, clock="9:45",
               half="AM") \
        .expects(9102, review="no_projection", position=None)
    case(93, "R3", "no result entered").site("C").visit(9103, "BIZRV", "2", day=PRIOR) \
        .expects(9103, review="unentered", position=2, projected=None)
    case(94, "R4", "another permit at R3's address: its own result").site("C") \
        .visit(9104, "BIZRV", None, typ="Final", day=PRIOR, status="Approved", result="Approved", done=PRIOR,
               clock="10:30", half="AM") \
        .expects(9104, review="no_projection", position=None)
    case(95, "R5", "type changed on site: the result matches the planned stop").site("B") \
        .visit(9105, "BIZRV", "3", day=PRIOR) \
        .visit(9115, "BIZRV", None, typ="Final", day=None, status="Approved", result="Approved", done=PRIOR,
               clock="10:40", half="AM") \
        .expects(9105, review="matched") \
        .expects(9115, review="no_projection", diff=None, position=3, type_changed=True, projected_type="Rough",
                 projected=None, reason="orders_cleared")
    case(96, "R6", "a new inspection scheduled that day: not a replacement").site("A") \
        .visit(9106, "BIZRV", "4", day=PRIOR) \
        .visit(9116, "BIZRV", None, typ="Final", day=PRIOR, status="Approved", result="Approved", done=PRIOR,
               clock="11:30", half="AM") \
        .expects(9106, review="unentered", position=4, projected=None) \
        .expects(9116, review="no_projection", position=None)
    return out


def route_expectations():
    """Each route on today's board, in display order of its stops."""
    return {
        "BIZPA": {"name": "Pat Example", "state": "projected", "flags": [], "permits": 7,
                  "stops": ["1105", "1101", "1103", "1102", "1104", "1106", "8101"],
                  "progress": {"through": "9:20 AM", "completed": 1, "updated": 4}},
        "BIZSL": {"name": "Sam Test", "state": "projected", "flags": [], "permits": 3,
                  "stops": ["2101", "2102", "2103"], "progress": None},
        "BIZLT": {"name": "Lee Placeholder", "state": "projected", "flags": [], "permits": 4,
                  "stops": ["2201", "2202", "2203", "2204"], "progress": None},
        "BIZCL": {"name": "Alex Sample", "state": "projected", "flags": [], "permits": 4,
                  "stops": ["2302", "2301", "2303", "2304"],
                  "progress": {"through": "10:05 AM", "completed": 2, "updated": 2}},
        "BIZTI": {"name": "Pat Example", "state": "projected", "flags": ["duplicate_orders"], "permits": 5,
                  "stops": ["5005", "5001", "5002", "5003", "5004"], "progress": None},
        "BIZOU": {"name": "Lee Placeholder", "state": "incomplete", "flags": [], "permits": 3,
                  "stops": ["5101", "5102", "5103"], "progress": None},
        "BIZNA": {"name": "Alex Sample", "state": "incomplete", "flags": [], "permits": 3,
                  "stops": ["6101", "6102", "6103"], "progress": None},
        "EIZXX": {"name": "Sam Test", "state": "not_projected", "flags": ["single_stop"], "permits": 1,
                  "stops": ["7101"], "progress": None},
        "BIZEV": {"name": "Lee Placeholder", "state": "projected", "flags": ["single_stop"], "permits": 1,
                  "stops": ["7301"], "progress": None},
    }


# Counts staff see: inspections (stops) and permits (parents) apart.
TODAY_COUNTS = {"stops": 32, "routes": 9, "unassigned": 1, "permits": 32, "projected_routes": 6,
                "incomplete_routes": 2, "not_projected_routes": 1, "projected_stops": 21}
PROGRESS = {"state": "applied", "results": 3, "updated": 6}
# Yesterday's review: R1 is compared; R2, R4 and R6's new inspection have no
# projection and R5's changed one lost it (D-23); R3, R6 and the two single
# stops (BIZPA's late result and BIZXD's 11:59 PM stop) were not entered.
REVIEW_SUMMARY = {"completed": 5, "matched": 1, "within": 1, "outside": 0, "no_projection": 4, "not_usable": 0,
                  "unentered": 4, "projected": 3, "mean_abs": 10.0, "order_cleared": 3}
REVIEW_UNENTERED = ["1201", "8601", "9103", "9106"]
# The operational date in Madison (UTC instant -> day), written from the US
# rule: daylight time from 2:00 AM on the second Sunday in March (8 March
# 2099) to 2:00 AM on the first Sunday in November (1 November 2099).
DATES = [["2099-03-18T04:59:00Z", "2099-03-17"], ["2099-03-18T05:00:00Z", "2099-03-18"],
         ["2099-03-19T04:59:00Z", "2099-03-18"], ["2099-03-19T05:00:00Z", "2099-03-19"],
         ["2099-03-08T05:59:00Z", "2099-03-07"], ["2099-03-08T06:00:00Z", "2099-03-08"],
         ["2099-03-09T04:59:00Z", "2099-03-08"], ["2099-03-09T05:00:00Z", "2099-03-09"],
         ["2099-11-01T04:59:00Z", "2099-10-31"], ["2099-11-01T05:00:00Z", "2099-11-01"],
         ["2099-11-02T05:59:00Z", "2099-11-01"], ["2099-11-02T06:00:00Z", "2099-11-02"]]


# -- Repeated reads, and days beside a clock change or a closure ---------------
#
# Each read is one moment: the rows Accela holds then, today's board and
# (where given) the earlier-day review the section opens on. Reads of one
# sequence go through ONE runtime, in order, as a page left open all day
# makes them. Times use the same hand-written model: 9:00 AM first visit, 30
# minutes at a site, 6 minutes for one mile and 9 for two (3 a mile and the
# 3-minute transition).

SPRING_FRI, SPRING_MON = "2099-03-06", "2099-03-09"      # daylight time starts Sunday 8 March
CLOSED_WED, CLOSED_THU, CLOSED_MON, CLOSED_TUE = "2099-12-23", "2099-12-24", "2099-12-28", "2099-12-29"


def spring_cases(read):
    """Monday 9 March 2099 at 8:00 AM (read 1), 10:30 AM (2) and 1:00 PM (3)."""
    out = []

    def case(n, cid, title, site, **k):
        c = Case(n, cid, title, **k).site(site)
        out.append(c)
        return c

    def result(clock, order=None):
        """A saved result: Accela clears the route order unless one is given."""
        return {"order": order, "status": "Approved", "result": "Approved", "done": SPRING_MON, "clock": clock,
                "half": "AM"}

    def visit(c, num, who, order, entered=None, status="Scheduled"):
        given = dict(entered or {"order": order, "status": status})
        c.visit(num, who, given.pop("order"), day=SPRING_MON, **given)

    # BIZRV: results that clear the order. M1 is entered by read 2; by read
    # 3 M3 was entered at 9:50 and M2, planned before it, only at 10:40.
    visit(case(201, "M1", "result by the second read, order cleared", "A"), 3101, "BIZRV", "1",
          result("9:10") if read > 1 else None)
    visit(case(202, "M2", "entered after the stop planned behind it", "B"), 3102, "BIZRV", "2",
          result("10:40") if read > 2 else None)
    visit(case(203, "M3", "entered before the stop planned ahead of it", "C"), 3103, "BIZRV", "3",
          result("9:50") if read > 2 else None)
    visit(case(204, "M4", "still to do at every read", "A"), 3104, "BIZRV", "4")
    if read > 2:
        visit(case(205, "M5", "added to the route after the second read", "C"), 3105, "BIZRV", "5")
    # BIZEV: results that keep their order (a web entry), entered in the
    # opposite order: V3 at 9:50, then V2 at 10:20. V1 has none.
    visit(case(211, "V1", "no result, though later stops have one", "A"), 3201, "BIZEV", "1")
    visit(case(212, "V2", "second stop, entered last", "B"), 3202, "BIZEV", "2",
          result("10:20", "2") if read > 2 else None)
    visit(case(213, "V3", "third stop, entered first", "C"), 3203, "BIZEV", "3",
          result("9:50", "3") if read > 2 else None)
    visit(case(214, "V4", "follows the latest result, V2's", "A"), 3204, "BIZEV", "4")
    # BIZTI: the only stop is rescheduled between reads 1 and 2.
    visit(case(221, "O1", "an inspector's only stop, then rescheduled", "B"), 3301, "BIZTI", "1",
          status="Scheduled" if read == 1 else "Rescheduled")
    # BIZOU never has a Building stop: a Zoning result today is no route.
    if read > 1:
        visit(case(222, "Z1", "a Zoning result by an inspector with no routed stop", "C", ptype="Zoning"),
              3302, "BIZOU", None, result("9:30"))

    # Friday 6 March, the last working day in standard time.
    case(231, "F1", "Friday's first stop, entered 9:10 AM with its order kept", "A") \
        .visit(3401, "BIZRV", "1", day=SPRING_FRI, status="Approved", result="Approved", done=SPRING_FRI,
               clock="9:10", half="AM")
    case(232, "F2", "Friday's second stop, no result", "B").visit(3402, "BIZRV", "2", day=SPRING_FRI)
    case(233, "F3", "Friday: a Zoning result by an inspector with no routed stop", "C", ptype="Zoning") \
        .visit(3403, "BIZTI", None, day=SPRING_FRI, status="Approved", result="Approved", done=SPRING_FRI,
               clock="10:00", half="AM")
    return out


def closure_cases(read):
    """Offices are closed Thursday 24 and Friday 25 December 2099. Read on
    that Thursday (1), on Monday 28 (2) and on Tuesday 29 (3)."""
    late = read > 1                      # Wednesday's last two results, entered on Monday morning
    out = []

    def case(n, cid, title, site):
        c = Case(n, cid, title).site(site)
        out.append(c)
        return c

    def result(done, clock):
        return {"status": "Approved", "result": "Approved", "done": done, "clock": clock, "half": "AM"}

    case(301, "H1", "Wednesday's first stop, entered that day with its order kept", "A") \
        .visit(4101, "BIZRV", "1", day=CLOSED_WED, **result(CLOSED_WED, "9:10"))
    case(302, "H2", "Wednesday's second stop, entered on Monday with its order kept", "B") \
        .visit(4102, "BIZRV", "2", day=CLOSED_WED, **(result(CLOSED_MON, "8:15") if late else {}))
    case(303, "H3", "Wednesday's third stop, entered on Monday, order cleared", "C") \
        .visit(4103, "BIZRV", None if late else "3", day=CLOSED_WED, **(result(CLOSED_MON, "8:20") if late else {}))
    case(304, "H4", "Monday's first stop", "A") \
        .visit(4104, "BIZRV", "1", day=CLOSED_MON, **(result(CLOSED_MON, "9:05") if read > 2 else {}))
    case(305, "H5", "Monday's second stop", "B").visit(4105, "BIZRV", "2", day=CLOSED_MON)
    return out


ORDER_DAY, ORDER_PRIOR = "2099-04-15", "2099-04-14"      # a Wednesday and the Tuesday before
ORDER_SITES = ("A", "B", "C", "A")                      # the day's routes: 9:00, 9:36, 10:12, 10:51
SAME_SITE = ("A", "A", "C", "A")                        # two permits at the first address: one visit
# (inspector number, stop number): how its result was saved: (time, AM/PM,
# order kept). AM/PM left out: a time that cannot be read. Not listed: no
# result yet, still Scheduled.
ORDER_RESULTS = {
    1: {1: ("9:10", None, False), 2: ("9:50", None, False)},
    2: {1: ("9:10", "AM", False), 3: ("10:15", "AM", True)},
    3: {1: ("9:10", "AM", False), 2: ("9:50", "AM", False)},
    4: {1: ("9:10", "AM", True), 3: ("10:15", None, True)},
    5: {3: ("10:15", None, True)},
    6: {1: ("9:10", "AM", True), 3: ("10:15", "AM", True)},
    7: {1: ("9:10", "AM", False), 2: ("9:50", None, False)},
    8: {1: ("9:10", "AM", True), 2: ("9:50", "AM", False)},
    9: {1: ("9:10", "AM", True), 2: ("9:50", None, False)},
    10: {1: ("9:10", "AM", False), 3: ("10:15", None, True)},
    11: {1: ("9:36", "AM", False), 2: ("9:36", "AM", True)},
    12: {1: ("9:36", "AM", False), 2: ("9:36", "AM", True)},
}
ORDER_PRIOR_RESULTS = {
    1: {1: ("9:00", "AM", False), 2: ("9:36", "AM", False), 3: ("10:20", "AM", True)},
    2: {1: ("9:00", "AM", True), 2: ("9:36", "AM", True), 3: ("10:20", "AM", True)},
    3: {1: ("9:10", "AM", True), 2: ("9:50", "AM", False), 3: ("10:20", "AM", True)},
    4: {1: ("9:10", "AM", True), 2: ("9:50", None, False)},
    5: {1: ("9:36", "AM", False), 2: ("9:36", "AM", True)},
    6: {1: ("9:20", "AM", False), 2: ("9:20", "AM", True)},
}
ORDER_SAME_SITE = {(ORDER_DAY, 12), (ORDER_PRIOR, 6)}


def order_cases():
    """Accela cleared the route order of some stops, or a result's time
    cannot be read. Inspection 51nns is stop s of inspector BIOnn on the
    day, 52nns on the day before."""
    out = []
    for base, day, results in ((5100, ORDER_DAY, ORDER_RESULTS), (5200, ORDER_PRIOR, ORDER_PRIOR_RESULTS)):
        for who, entered in results.items():
            for n, site in enumerate(SAME_SITE if (day, who) in ORDER_SAME_SITE else ORDER_SITES, start=1):
                num = (base + who) * 10 + n
                c = Case(num, "O%d" % num, "BIO%d stop %d" % (who, n)).site(site)
                saved = {}
                if n in entered:
                    clock, half, _kept = entered[n]
                    saved = {"status": "Approved", "result": "Approved", "done": day, "clock": clock, "half": half}
                c.visit(num, "BIO%d" % who, str(n) if n not in entered or entered[n][2] else None, day=day, **saved)
                out.append(c)
    return out


def order_read():
    """The cleared-order day's one read. Decisions D-08, D-09, D-23 and D-24
    (maintainer, 2026-12-22; docs/DECISION_VERIFICATION.md, DV6)."""
    gone = dict(reasons=("orders_cleared",))
    first = ("9:00 AM", "done", "9:10 AM")
    want = {
        # 1: two cleared, no time can be read: nothing to follow, so no times.
        1: [cleared_at("9:10"), cleared_at("9:50"), shown(None, "planned", **gone), shown(None, "planned", **gone)],
        # 2: stop 2 passed; stop 3's time was worked out without stop 1,
        # entered before it. Stop 4: 10:15 at C + 30 + 9.
        2: [cleared_at("9:10 AM"), shown(None, "passed", **gone), shown(None, "done", "10:15 AM", **gone),
            shown("10:54 AM", "updated")],
        # 3: 9:50 at B + 30 + 6; + 30 + 9.
        3: [cleared_at("9:10 AM"), cleared_at("9:50 AM"), shown("10:26 AM", "updated"), shown("11:05 AM", "updated")],
        # 4: stop 3 is finished, so stop 2 is passed; stop 4 still counts
        # both: 9:10 + 36 = 9:46, + 36 = 10:22, + 39 = 11:01.
        4: [shown(*first), shown("9:36 AM", "passed"), shown("10:12 AM", "done", "10:15"), shown("11:01 AM", "updated")],
        # 5: no time to follow: the morning times stay.
        5: [shown("9:00 AM", "passed"), shown("9:36 AM", "passed"), shown("10:12 AM", "done", "10:15"),
            shown("10:51 AM", "planned")],
        6: [shown(*first), shown("9:36 AM", "passed"), shown("10:12 AM", "done", "10:15 AM"),
            shown("10:54 AM", "updated")],
        # 7 and 9: a finished stop with no place and no readable time could
        # have come before any stop left, so none of them has a time (D-38).
        7: [cleared_at("9:10 AM"), cleared_at("9:50"), shown(None, "planned", **gone), shown(None, "planned", **gone)],
        # 8 and 9: stop 1 keeps its 9:00 when the cleared stop was entered
        # after it, and not when that time cannot be read.
        8: [cleared_at("9:50 AM"), shown(*first), shown("10:26 AM", "updated"), shown("11:05 AM", "updated")],
        9: [cleared_at("9:50"), shown(None, "done", "9:10 AM", **gone), shown(None, "planned", **gone),
            shown(None, "planned", **gone)],
        # 10: the 9:10 result's place is unknown, so stops 2 and 3 are counted.
        10: [cleared_at("9:10 AM"), shown(None, "passed", **gone), shown(None, "done", "10:15", **gone),
             shown("11:01 AM", "updated")],
        # 11: two sites in one minute. Which came first cannot be known, so
        # stop 2 loses its time; such times are never followed either.
        11: [cleared_at("9:36 AM"), shown(None, "done", "9:36 AM", **gone), shown(None, "planned", **gone),
             shown(None, "planned", **gone)],
        # 12: the same minute at one address is one visit: stop 2 keeps its
        # 9:00, and the rest follow 9:36 at A: + 39, + 39.
        12: [cleared_at("9:36 AM"), shown("9:00 AM", "done", "9:36 AM"), shown("10:15 AM", "updated"),
             shown("10:54 AM", "updated")],
    }
    listed = {8: (2, 1, 3, 4), 9: (2, 1, 3, 4)}              # cleared stops come first
    routes, stops = {}, {}
    for who, items in want.items():
        nums = [str((5100 + who) * 10 + n) for n in listed.get(who, (1, 2, 3, 4))]
        routes["BIO%d" % who] = nums
        stops.update(zip(nums, items))
    none = ["no_projection", None, None]
    withheld = ["no_projection", None, "orders_cleared"]
    review = {"date": ORDER_PRIOR, "inspectors": ["BIO1", "BIO2", "BIO3", "BIO4", "BIO5", "BIO6"],
              "rows": {"52011": none, "52012": none, "52013": withheld,
                       "52021": ["within", 0, None], "52022": ["within", 0, None], "52023": ["within", 8, None],
                       "52031": ["within", 10, None], "52032": none, "52033": withheld,
                       "52041": withheld, "52042": ["not_usable", None, "time_unreadable"],
                       # One minute: at two sites (5), and at one (6).
                       "52051": none, "52052": withheld, "52061": none, "52062": ["within", 20, None]},
              "unentered": {"52014": None, "52024": "10:51 AM", "52034": None, "52043": None, "52044": None,
                            "52053": None, "52054": None, "52063": None, "52064": None}}
    return {"sequence": "orders", "id": "ORD1", "title": "Route orders cleared, and result times that cannot be read",
            "at": "2099-04-15T18:00:00Z", "local": "1:00 PM", "day": ORDER_DAY, "days": [ORDER_DAY, ORDER_PRIOR],
            "cases": order_cases(), "routes": routes, "stops": stops, "review": review,
            "attention": dict((n, ["no_result"]) for n in ("51022", "51042", "51051", "51052", "51062", "51102"))}


OFF_DAY, OFF_PRIOR = "2099-05-13", "2099-05-12"         # a Wednesday and the Tuesday before
CANCELLED = {"status": "Cancelled"}                    # Accela: no result type (docs/PLAN_ISSUED_CONTACTS_AND_INSPECTIONS.md)
RESCHEDULED = {"status": "Rescheduled"}


def _saved(clock, status="Approved", result="APPROVED", half="AM", **more):
    """A result entered on the visit's own day (off_cases fills in done)."""
    return dict({"status": status, "result": result, "clock": clock, "half": half, "done": True}, **more)


# {inspector number: {stop number: visit options}} on ORDER_SITES (9:00, 9:36,
# 10:12, 10:51). order None: blank. A stop not listed is Scheduled.
OFF_STOPS = {
    1: {2: CANCELLED},
    2: {2: dict(CANCELLED, status="CANCELLED", order=None)},
    3: {2: RESCHEDULED},
    4: {2: dict(RESCHEDULED, status="RESCHEDULED", order=None)},
    5: {1: _saved("9:10"), 2: _saved("9:50", "No Access", "DENIED", order=None)},
    6: {1: _saved("9:10"), 2: _saved("9:50", "Failed", "DENIED")},
    7: {1: _saved("9:10"), 3: _saved("10:15", "Cancelled", None)},
    8: {3: _saved("10:15", "Cancelled", None)},
}
OFF_PRIOR_STOPS = {
    1: {1: _saved("9:00"), 2: CANCELLED, 3: _saved("10:20")},
    2: {1: _saved("9:00"), 2: dict(CANCELLED, order=None)},
    3: {2: RESCHEDULED},
    4: {1: _saved("9:00"), 2: _saved("9:50", "Cancelled", None)},
    5: {2: _saved("9:50", "No Access", "DENIED")},
    6: {2: CANCELLED},
    7: {2: _saved("2:15", "Cancelled", None), 3: _saved("10:20", "Cancelled", None, half=None)},
}


def off_cases():
    """Cancelled and rescheduled inspections (D-39). Inspection 61nns is stop
    s of inspector BIFn on the day, 62nns on the day before."""
    out = []
    for base, day, stops in ((6100, OFF_DAY, OFF_STOPS), (6200, OFF_PRIOR, OFF_PRIOR_STOPS)):
        for who, given in stops.items():
            for n, site in enumerate(ORDER_SITES, start=1):
                num = (base + who) * 10 + n
                options = dict({"order": str(n)}, **given.get(n, {}))
                if options.get("done"):
                    options["done"] = day
                c = Case(num, "F%d" % num, "BIF%d stop %d" % (who, n)).site(site)
                c.visit(num, "BIF%d" % who, options.pop("order"), day=day, **options)
                if (day, who, n) == (OFF_PRIOR, 6, 2):
                    # The same permit's Final, entered that day with no order
                    # or scheduled day: a type changed on site.
                    c.visit(62069, "BIF6", None, typ="Final", day=None, status="Approved", result="APPROVED", done=day,
                            clock="9:50", half="AM")
                out.append(c)
    out.append(Case(61091, "F61091", "an inspector whose only inspection is cancelled").site("A")
               .visit(61091, "BIF9", None, day=OFF_DAY, **CANCELLED))
    out.append(Case(61101, "F61101", "cancelled, no inspector").site("B").visit(61101, None, None, day=OFF_DAY, **CANCELLED))
    out.append(Case(61102, "F61102", "rescheduled, no inspector").site("C")
               .visit(61102, None, "4", day=OFF_DAY, **RESCHEDULED))
    out.append(Case(62081, "F62081", "the day before: rescheduled, no inspector").site("B")
               .visit(62081, None, "4", day=OFF_PRIOR, **RESCHEDULED))
    out.append(Case(62082, "F62082", "the day before: scheduled, no inspector (not listed on that view)").site("C")
               .visit(62082, None, "5", day=OFF_PRIOR))
    return out


def off_read():
    """The called-off day's one read. D-39 (maintainer, 2026-12-22): "If an
    inspection is cancelled or rescheduled I want you to show this
    information but no longer project an arrival time for the day." """
    cancelled, rescheduled = shown(flags=("cancelled",)), shown(flags=("rescheduled",))
    plan = [shown("9:00 AM", "planned"), shown("9:36 AM", "planned"), shown("10:12 AM", "planned"),
            shown("10:51 AM", "planned")]
    # Without stop 2: 9:00 at A + 30 + 9 = 9:39 at C, + 39 = 10:18.
    without = [plan[0], shown("9:39 AM", "planned"), shown("10:18 AM", "planned")]
    first = shown("9:00 AM", "done", "9:10 AM")
    follow = [shown("10:26 AM", "updated"), shown("11:05 AM", "updated")]     # 9:50 at B + 36, + 39
    dated = shown(None, None, "10:15 AM", ("cancelled",))
    want = {
        # A cancelled stop with its order keeps its number. The later stops'
        # times skip its travel and work (D-50, maintainer).
        1: ((1, 2, 3, 4), [without[0], cancelled] + without[1:]),
        # No order, or rescheduled: last, without a number, and not counted.
        2: ((1, 3, 4, 2), without + [cancelled]),
        3: ((1, 3, 4, 2), without + [rescheduled]),
        4: ((1, 3, 4, 2), without + [rescheduled]),
        # The inspector was there: No Access and Failed are results.
        5: ((2, 1, 3, 4), [cleared_at("9:50 AM"), first] + follow),
        6: ((1, 2, 3, 4), [first, shown("9:36 AM", "done", "9:50 AM")] + follow),
        # A cancellation Accela dated: no result, and nothing follows it.
        7: ((1, 2, 3, 4), [first, shown("9:46 AM", "updated"), dated, shown("10:22 AM", "updated")]),
        # Without stop 3: stop 4 is 9:36 at B + 30 + 6.
        8: ((1, 2, 3, 4), [plan[0], plan[1], dated, shown("10:12 AM", "planned")]),
        9: ((1,), [cancelled]),
    }
    routes, stops = {}, {}
    for who, (order, items) in want.items():
        nums = [str((6100 + who) * 10 + n) for n in order]
        routes["BIF%d" % who] = nums
        stops.update(zip(nums, items))
    stops["61101"] = shown(flags=("cancelled",), reasons=("unassigned",))
    stops["61102"] = shown(flags=("rescheduled",), reasons=("unassigned",))
    off = ["not_usable", None, "cancelled"]
    review = {"date": OFF_PRIOR, "inspectors": ["BIF%d" % n for n in range(1, 8)],
              # 62013: 10:20 against 9:39, not the 10:12 through the cancelled stop.
              "rows": {"62011": ["within", 0, None], "62013": ["outside", 41, None], "62021": ["within", 0, None],
                       "62041": ["within", 0, None], "62042": off, "62052": ["within", 14, None],
                       # Not compared with the cancelled stop's time.
                       "62069": ["no_projection", None, None], "62072": off, "62073": off},
              # 62074 is at stop 1's address, with only cancelled stops between:
              # one visit, 9:00.
              "unentered": {"62012": "cancelled", "62014": "10:18 AM", "62022": "cancelled", "62023": "9:39 AM",
                            "62024": "10:18 AM", "62031": "9:00 AM", "62032": "rescheduled", "62033": "9:39 AM",
                            "62034": "10:18 AM", "62043": "9:39 AM", "62044": "10:18 AM", "62051": "9:00 AM",
                            "62053": "10:12 AM", "62054": "10:51 AM", "62061": "9:00 AM", "62062": "cancelled",
                            "62063": "9:39 AM", "62064": "10:18 AM", "62071": "9:00 AM", "62074": "9:00 AM",
                            "62081": "rescheduled"}}
    return {"sequence": "off", "id": "OFF1", "title": "Cancelled and rescheduled inspections, shown without a time",
            "at": "2099-05-13T18:00:00Z", "local": "1:00 PM", "day": OFF_DAY, "days": [OFF_DAY, OFF_PRIOR],
            "cases": off_cases(), "routes": routes, "stops": stops, "review": review, "unassigned": ["61101", "61102"],
            "attention": {}}


def cleared_at(entered):
    return shown(None, None, entered, ("order_cleared",))


def shown(projected=None, progress=None, entered=None, flags=(), reasons=()):
    """One stop on a read's board. Its number is not stated here: the stops
    left on a route count from 1 (tests/test_arrival_days.py)."""
    return {"projected": projected, "progress": progress, "entered": entered, "flags": sorted(flags),
            "reasons": list(reasons)}


def day_reads():
    """[{sequence, id, title, at, day, days, cases, routes, stops, attention,
    review}]: every expectation by hand from the documented rules."""
    cleared = ("order_cleared",)
    plan = {"3101": shown("9:00 AM", "planned"), "3102": shown("9:36 AM", "planned"),
            "3103": shown("10:12 AM", "planned"), "3104": shown("10:51 AM", "planned"),
            "3201": shown("9:00 AM", "planned"), "3202": shown("9:36 AM", "planned"),
            "3203": shown("10:12 AM", "planned"), "3204": shown("10:51 AM", "planned"),
            "3301": shown("9:00 AM", "planned")}
    # Read 2: 9:10 at A, then M2 9:10 + 30 + 6 = 9:46, M3 10:22, M4 10:22 +
    # 30 + 9 = 11:01. BIZEV has no result, so nothing of BIZEV's moves, although
    # 9:00, 9:36 and 10:12 have passed.
    second = dict(plan, **{"3101": shown(None, None, "9:10 AM", cleared), "3102": shown("9:46 AM", "updated"),
                           "3103": shown("10:22 AM", "updated"), "3104": shown("11:01 AM", "updated")})
    second["3301"] = shown(flags=("rescheduled",))       # shown, without a time (D-39)
    # Read 3: BIZRV's latest result is M2's, 10:40 at B, whatever the planned
    # order: M4 10:40 + 30 + 6 = 11:16; M5 leaves A at 11:46, inside the
    # midday slowdown: 6 x 1.15 + 3 = 9.9, 11:55.9. BIZEV's latest is V2's,
    # 10:20 at B: V4 10:20 + 30 + 6 = 10:56. V1 is passed and keeps 9:00.
    third = {"3101": shown(None, None, "9:10 AM", cleared), "3102": shown(None, None, "10:40 AM", cleared),
             "3103": shown(None, None, "9:50 AM", cleared), "3104": shown("11:16 AM", "updated"),
             "3105": shown("11:56 AM", "updated"), "3201": shown("9:00 AM", "passed"),
             "3202": shown("9:36 AM", "done", "10:20 AM"), "3203": shown("10:12 AM", "done", "9:50 AM"),
             "3204": shown("10:56 AM", "updated"), "3301": second["3301"]}
    ev = ["3201", "3202", "3203", "3204"]
    friday = {"date": SPRING_FRI, "rows": {"3401": ["within", 10, None], "3403": ["no_projection", None, None]},
              "unentered": {"3402": "9:36 AM"}, "inspectors": ["BIZRV", "BIZTI"]}
    wed = {"date": CLOSED_WED, "rows": {"4101": ["within", 10, None]}, "inspectors": ["BIZRV"]}
    spring, closed = [SPRING_MON, SPRING_FRI], [CLOSED_THU, CLOSED_WED, CLOSED_MON, CLOSED_TUE]
    return [
        {"sequence": "spring", "id": "MON1", "title": "Monday after daylight time starts, 8:00 AM: the morning plan",
         "at": "2099-03-09T13:00:00Z", "local": "8:00 AM", "day": SPRING_MON, "days": spring, "cases": spring_cases(1),
         "routes": {"BIZRV": ["3101", "3102", "3103", "3104"], "BIZEV": ev, "BIZTI": ["3301"]},
         "stops": plan, "attention": {}, "review": friday},
        {"sequence": "spring", "id": "MON2", "title": "10:30 AM: one result, and an inspector's only stop rescheduled",
         "at": "2099-03-09T15:30:00Z", "local": "10:30 AM", "day": SPRING_MON, "days": spring, "cases": spring_cases(2),
         "routes": {"BIZRV": ["3101", "3102", "3103", "3104"], "BIZEV": ev, "BIZTI": ["3301"]},
         "stops": second, "attention": {}, "review": friday},
        {"sequence": "spring", "id": "MON3", "title": "1:00 PM: results entered out of order, and a stop added",
         "at": "2099-03-09T18:00:00Z", "local": "1:00 PM", "day": SPRING_MON, "days": spring, "cases": spring_cases(3),
         "routes": {"BIZRV": ["3101", "3103", "3102", "3104", "3105"], "BIZEV": ev, "BIZTI": ["3301"]},
         "stops": third, "attention": {"3201": ["no_result"]}, "review": friday},
        {"sequence": "closure", "id": "XMAS1", "title": "Christmas Eve, offices closed: no stops, and Wednesday's results",
         "at": "2099-12-24T16:00:00Z", "local": "10:00 AM", "day": CLOSED_THU, "days": closed, "cases": closure_cases(1),
         "routes": {}, "stops": {}, "attention": {},
         "review": dict(wed, unentered={"4102": "9:36 AM", "4103": "10:12 AM"})},
        # The two results entered at 8:15 and 8:20 this morning are Wednesday's.
        # Monday's route is not moved by them: a result entered on a later day
        # is never an anchor (owner decision 4, still open). On Wednesday H2
        # stays "No result entered", without a time (D-23), because the comparison reads only the
        # results completed on that date (arrival_review.py docstring); H3 lost
        # its order, so nothing is projected or compared for it.
        {"sequence": "closure", "id": "XMAS2", "title": "Monday after the closure: Wednesday's late results move nothing",
         "at": "2099-12-28T16:30:00Z", "local": "10:30 AM", "day": CLOSED_MON, "days": closed, "cases": closure_cases(2),
         "routes": {"BIZRV": ["4104", "4105"]},
         "stops": {"4104": shown("9:00 AM", "planned"), "4105": shown("9:36 AM", "planned")}, "attention": {},
         "review": dict(wed, unentered={"4102": None})},
        {"sequence": "closure", "id": "XMAS3", "title": "Tuesday: Monday's results, with Wednesday's marked as another day's",
         "at": "2099-12-29T16:30:00Z", "local": "10:30 AM", "day": CLOSED_TUE, "days": closed, "cases": closure_cases(3),
         "routes": {}, "stops": {}, "attention": {},
         "review": {"date": CLOSED_MON, "inspectors": ["BIZRV"], "unentered": {"4105": "9:36 AM"},
                    "rows": {"4104": ["within", 5, None], "4102": ["not_usable", None, "date_not_scheduled"],
                             "4103": ["not_usable", None, "date_not_scheduled"]}}},
        order_read(),
        off_read(),
    ]


def connect():
    return sql_emulate.connect(TABLES, NUMERIC)


def run(cases, sql, day, seed=0):
    db = connect()
    try:
        dc.load(db, cases, seed)
        return sql_emulate.rows(db, sql, None, params=(day,), address=True)
    finally:
        db.close()


def answers(cases, seed=0, days=(DAY, PRIOR)):
    """{(view, day): the server's XML answer} for both views and these days."""
    comment = "DV6 arrival cases: the answer %s returns for %s (tools/make_arrival_cases.py)."
    out = {}
    for view, sql, name in (("route_day", rs.ROUTE_DAY_SQL, "ROUTE_DAY_SQL"),
                            ("inspection_actuals", rs.INSPECTION_ACTUALS_SQL, "INSPECTION_ACTUALS_SQL")):
        for day in days:
            out[(view, day)] = dc.server_answer(view, run(cases, sql, day, seed), comment % (name, day))
    return out


def answer_path(view, day):
    return os.path.join(FIX, "arrival_cases_%s_%s.xml" % ("routes" if view == "route_day" else "actuals",
                                                          "today" if day == DAY else "prior"))


class _Cache(object):
    def __init__(self, at=FETCHED_EPOCH):
        self.at = at

    def fetched_at_for(self, _data):
        return self.at


class _Packs(object):
    """A pack source that always holds the hand-written pack."""

    def __init__(self, state):
        self.state = state

    def current(self, refresh=False):
        return self.state


def pack_state(pack=None, data=None):
    """A ready pack state for the runtime: the hand-written pack, or a
    given pack and its bytes (already checked)."""
    import arrival_model
    import arrival_street_model
    if pack is None:
        pack = model_pack()
        data = arrival_street_model.canonical(pack)
        arrival_model.parse_pack_bytes(data)
    return {"pack": pack, "data": data, "identity": arrival_model.identity(pack, data), "origin": "share",
            "category": None}


def runtime(xml, clock=CLOCK, state=None, fetched=lambda: FETCHED_EPOCH):
    """The server's arrival runtime over these answers: the live route
    source reading the route_day and inspection_actuals views through the
    server's own reader (serve_dashboard._view_rows), answers fixed by
    (view, day) and read at fetched(). Returns (runtime, patcher); stop the
    patcher when done."""
    import arrival_service
    import serve_dashboard as sd
    state = state or pack_state()

    def fetch(view, request):
        day = dict(request.values)["date"] if hasattr(request, "values") else request.params["date"]
        if (view, day) not in xml:
            return dc.answer_xml([], sd._SQL_REPORTS[view]["ns"], sd._SQL_REPORTS[view]["tablix"],
                                 "no rows", name=sd._SQL_REPORTS[view]["name"]).encode("utf-8"), _Cache(fetched())
        return xml[(view, day)].encode("utf-8"), _Cache(fetched())
    patcher = mock.patch.object(sd, "fetch_database_view_with_cache", fetch)
    patcher.start()
    source = arrival_service.LiveRouteSource(sd._live_route_rows, sd._live_actual_rows)
    return arrival_service.ArrivalRuntime(_Packs(state), source, clock=lambda: clock, times=True), patcher


def server_answers(xml):
    """(today's /arrival_predictions.json, yesterday's /arrival_review.json)
    as parsed JSON. calculated_at is the fixed clock (the runtime stamps
    today's answer with the computer's time)."""
    rt, patcher = runtime(xml)
    try:
        status, body = rt.predictions()
        if status != 200:
            raise AssertionError("predictions answered %d" % status)
        today = json.loads(body)
        today["calculated_at"] = STAMP
        status, body = rt.review()
        if status != 200:
            raise AssertionError("review answered %d" % status)
        return today, json.loads(body)
    finally:
        patcher.stop()


def utc(text):
    return datetime.datetime.fromisoformat(text.replace("Z", "+00:00"))


def play(reads, history=None, seed=0):
    """One sequence's answers through one runtime, in order: [(today's
    /arrival_predictions.json, the default /arrival_review.json)]. Routes
    were read a minute before each moment. ``history``: the runtime's
    SnapshotStore (none by default)."""
    xml, now, out = {}, {}, []
    rt, patcher = runtime(xml, fetched=lambda: int(now["at"].timestamp()) - 60)
    rt._clock = lambda: now["at"]                               # pylint: disable=protected-access
    rt.history = history
    try:
        for read in reads:
            now["at"] = utc(read["at"])
            xml.clear()
            xml.update(answers([c.data() for c in read["cases"]], seed, read["days"]))
            pair = []
            for status, body in (rt.predictions(), rt.review()):
                if status != 200:
                    raise AssertionError("%s answered %d" % (read["id"], status))
                pair.append(json.loads(body))
            pair[0]["calculated_at"] = read["at"]
            out.append(tuple(pair))
        return out
    finally:
        patcher.stop()


def sequences():
    """{sequence: its reads, in order}."""
    out = {}
    for read in day_reads():
        out.setdefault(read["sequence"], []).append(read)
    return out


def days_text():
    reads = []
    for items in sequences().values():
        for read, (today, review) in zip(items, play(items)):
            keep = dict((k, v) for k, v in read.items() if k not in ("cases", "days"))
            keep["records"] = dict((num, c.alt) for c in read["cases"] for num in
                                   [str(row[COLUMNS["G6ACTION"].index("G6_ACT_NUM")]) for row in c.rows["G6ACTION"]])
            reads.append(dict(expected=keep, today=today, review=review))
    return dc.dump("DV6 repeated reads and days beside a clock change or a closure (tools/make_arrival_cases.py). "
                   "expected: written by hand from the documented rules; today and review: the server's answers. "
                   "Synthetic values only.", [("reads", reads)])


def build():
    cases = [c.data() for c in hand_cases()]
    note = ("DV6 inspection arrival cases (tools/make_arrival_cases.py). Expectations written by hand from the "
            "documented rules and the hand-written model on a fixed clock, Wednesday 18 March 2099 10:30 AM in "
            "Madison. Synthetic values only.")
    expected = [{"routes": route_expectations(), "counts": TODAY_COUNTS, "progress": PROGRESS,
                 "review": REVIEW_SUMMARY, "unentered": REVIEW_UNENTERED, "dates": DATES, "day": DAY,
                 "prior": PRIOR, "clock": STAMP, "fetched": "2099-03-18T15:29:00Z"}]
    xml = answers(cases)
    today, review = server_answers(xml)
    files = [(CASES_PATH, dc.dump(note, [("expected", expected), ("cases", cases)]))]
    files += [(answer_path(v, d), text) for (v, d), text in sorted(xml.items())]
    files += [(TODAY_PATH, json.dumps(today, indent=1, sort_keys=True) + "\n"),
              (REVIEW_PATH, json.dumps(review, indent=1, sort_keys=True) + "\n"),
              (DAYS_PATH, days_text())]
    return files


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--check", action="store_true", help="exit 1 if a fixture is out of date")
    args = ap.parse_args(argv)
    return dc.write_or_check(build(), args.check, "tools/make_arrival_cases.py")


if __name__ == "__main__":
    sys.exit(main())
