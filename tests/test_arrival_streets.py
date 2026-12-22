"""Street-network drive times (6.74): the strict street-map reader, placing
stops on streets, one-way streets, the approved speeds and slowdowns
(arrival_streets.py), the map builder's own steps (tools/make_street_map.py,
without its download and projection) and the maintainer's `streets` and
`drives` commands. Synthetic maps only: the real map is OpenStreetMap data and
is never committed."""

import no_city; no_city.on()  # no test may reach a city server
import datetime
import io
import json
import os
import struct
import sys
import tempfile
import unittest
from contextlib import redirect_stdout

ROOT = os.path.join(os.path.dirname(__file__), "..")
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tools"))
import arrival_admin  # noqa: E402
import arrival_streets as st  # noqa: E402
import make_street_map as msm  # noqa: E402

X0, Y0 = 800000, 480000
RES, TER, PRI, MOT = (st.CLASSES.index(c) for c in ("residential", "tertiary", "primary", "motorway"))


def grid_map(**over):
    """A 3 x 2 block grid, 1000 ft blocks:

        3 ---- 4 ---- 5        y0 + 1000
        |      |      |
        0 ---- 1 ---- 2        y0
    plus a motorway 6 -> 7 two blocks south, joined at both ends.
    Edge 0->1 is one-way eastbound."""
    nodes = [[X0, Y0], [X0 + 1000, Y0], [X0 + 2000, Y0],
             [X0, Y0 + 1000], [X0 + 1000, Y0 + 1000], [X0 + 2000, Y0 + 1000],
             [X0, Y0 - 2000], [X0 + 2000, Y0 - 2000]]
    edges = [[0, 1, RES, 1, 0, 1000, []],
             [1, 2, RES, 0, 0, 1000, []],
             [3, 4, RES, 0, 0, 1000, []],
             [4, 5, RES, 0, 0, 1000, []],
             [0, 3, RES, 0, 0, 1000, []],
             [1, 4, RES, 0, 0, 1000, []],
             [2, 5, RES, 0, 0, 1000, []],
             [0, 6, TER, 0, 0, 2000, []],
             [6, 7, MOT, 0, 0, 2000, []],
             [7, 2, TER, 0, 0, 2000, []]]
    doc = {"format": st.FORMAT, "schema": st.SCHEMA, "source": "synthetic", "attribution": "synthetic test map",
           "license": "none", "crs": "EPSG:7599", "units": "US survey feet", "built": "2026-12-13",
           "classes": list(st.CLASSES), "nodes": nodes, "edges": edges}
    doc.update(over)
    return doc


def as_bytes(doc):
    return json.dumps(doc).encode("utf-8")


def minutes(feet, mph):
    return feet / 5280.0 / mph * 60.0


class ReaderTests(unittest.TestCase):
    def test_a_good_map_reads(self):
        m = st.parse_map(as_bytes(grid_map()))
        self.assertEqual(m.summary()["junctions"], 8)
        self.assertEqual(m.summary()["one_way"], 1)

    def test_anything_unexpected_is_refused_with_what_to_do(self):
        bad = [
            b"not json",
            as_bytes(dict(grid_map(), format="Other")),
            as_bytes(dict(grid_map(), schema=2)),
            as_bytes(dict(grid_map(), crs="EPSG:4326")),
            as_bytes(dict(grid_map(), classes=["residential"])),
            as_bytes(dict(grid_map(), attribution="")),
            as_bytes(dict(grid_map(), nodes=[[1, 2], [3, 4]])),                      # off the grid
            as_bytes(dict(grid_map(), edges=[[0, 99, RES, 0, 0, 1000, []]])),       # no such junction
            as_bytes(dict(grid_map(), edges=[[0, 1, RES, 2, 0, 1000, []]])),        # one-way is 0 or 1
            as_bytes(dict(grid_map(), edges=[[0, 1, RES, 0, 0, 1000, [X0]]])),      # half a point
            as_bytes(dict(grid_map(), edges=[[0, 1, RES, 0, 0, 1000, [5, 5]]])),    # shape off the grid
            as_bytes(dict(grid_map(), edges=[[0, 1, RES, 0, 0, True, []]])),
            b" " * (st.MAP_BYTES + 1),
        ]
        for data in bad:
            with self.assertRaises(st.StreetMapError) as ctx:
                st.parse_map(data)
            self.assertIn("make_street_map", str(ctx.exception))

    def test_missing_file_says_where_it_goes(self):
        with tempfile.TemporaryDirectory() as folder:
            with self.assertRaises(st.StreetMapError) as ctx:
                st.load_map(folder)
            self.assertIn(st.MAP_NAME, str(ctx.exception))
            with open(os.path.join(folder, st.MAP_NAME), "wb") as fh:
                fh.write(as_bytes(grid_map()))
            self.assertEqual(st.load_map(folder).summary()["streets"], 10)


class DriveTests(unittest.TestCase):
    def setUp(self):
        self.m = st.parse_map(as_bytes(grid_map()))

    def test_stops_go_on_the_nearest_street(self):
        snap = self.m.snap(X0 + 1500, Y0 + 40)
        self.assertEqual(snap.edge, 1)
        self.assertAlmostEqual(snap.along, 500.0)
        self.assertAlmostEqual(snap.away, 40.0)
        self.assertIsNone(self.m.snap(X0 + 1000, Y0 + 9000))              # off the map
        self.assertIsNone(self.m.drive((X0 + 100, Y0), (X0 + 1000, Y0 + 9000)))

    def test_a_residential_block_at_20_mph_plus_the_allowance(self):
        trip = self.m.drive((X0 + 1100, Y0 + 30), (X0 + 1900, Y0 - 30))
        self.assertAlmostEqual(trip.drive_minutes, minutes(800, 20))
        self.assertAlmostEqual(trip.minutes, minutes(800, 20) + st.TRIP_ALLOWANCE_MINUTES)
        self.assertAlmostEqual(trip.road_feet, 800.0)
        self.assertAlmostEqual(trip.straight_feet, (800 ** 2 + 60 ** 2) ** 0.5)

    def test_one_way_streets_are_obeyed(self):
        east = self.m.drive((X0 + 200, Y0), (X0 + 800, Y0))
        self.assertAlmostEqual(east.road_feet, 600.0)
        west = self.m.drive((X0 + 800, Y0), (X0 + 200, Y0))              # around the block
        self.assertAlmostEqual(west.road_feet, 200 + 1000 + 1000 + 1000 + 200)

    def test_the_quicker_route_wins_even_when_longer(self):
        # 0 -> 2: 2,000 ft of residential at 20 mph (6.0 min) against
        # 2,000 tertiary + 2,000 motorway + 2,000 tertiary (4.8 + 2.2 + 4.8 = 11.8): streets win;
        # make the residential blocks a parking-lot crawl and the highway wins.
        self.assertAlmostEqual(self.m.drive((X0, Y0), (X0 + 2000, Y0)).road_feet, 2000.0)
        doc = grid_map()
        for e in doc["edges"][:2]:
            e[5] = 9000
        self.assertAlmostEqual(st.parse_map(as_bytes(doc)).drive((X0, Y0), (X0 + 2000, Y0)).road_feet, 6000.0)

    def test_posted_limits_only_lower_the_class_speed(self):
        doc = grid_map()
        doc["edges"][1][4] = 15                       # posted 15 on a 20 mph street: 15
        doc["edges"][2][4] = 35                       # posted 35 on a 20 mph street: still 20
        doc["edges"][3][4] = 5                        # below the floor: a data slip, ignored
        m = st.parse_map(as_bytes(doc))
        self.assertAlmostEqual(m.drive((X0 + 1000, Y0), (X0 + 2000, Y0)).drive_minutes, minutes(1000, 15))
        self.assertAlmostEqual(m.drive((X0, Y0 + 1000), (X0 + 1000, Y0 + 1000)).drive_minutes, minutes(1000, 20))
        self.assertAlmostEqual(m.drive((X0 + 1000, Y0 + 1000), (X0 + 2000, Y0 + 1000)).drive_minutes,
                               minutes(1000, 20))

    def test_noon_and_late_afternoon_slow_the_drive(self):
        a, b = (X0 + 1100, Y0), (X0 + 1900, Y0)
        base = self.m.drive(a, b, 10 * 60).drive_minutes
        self.assertAlmostEqual(self.m.drive(a, b, None).drive_minutes, base)
        self.assertAlmostEqual(self.m.drive(a, b, 12 * 60).drive_minutes, base * 1.15)
        self.assertAlmostEqual(self.m.drive(a, b, 16 * 60 + 45).drive_minutes, base * 1.25)
        self.assertAlmostEqual(self.m.drive(a, b, 17 * 60 + 30).drive_minutes, base)

    def test_both_stops_on_one_street(self):
        two_way = self.m.drive((X0 + 1900, Y0), (X0 + 1100, Y0))
        self.assertAlmostEqual(two_way.road_feet, 800.0)
        same = self.m.drive((X0 + 1500, Y0), (X0 + 1500, Y0 + 20))
        self.assertAlmostEqual(same.road_feet, 0.0)
        self.assertAlmostEqual(same.minutes, st.TRIP_ALLOWANCE_MINUTES)


def wkb(points):
    return struct.pack("<BII", 1, 2, len(points)) + b"".join(struct.pack("<dd", x, y) for x, y in points)


def segment(seg_id, cls, points, connectors, subclass=None, access=None, speed=None):
    return {"id": seg_id, "class": cls, "subclass": subclass, "geometry": wkb(points),
            "connectors": [{"connector_id": c, "at": at} for c, at in connectors],
            "access_restrictions": access, "speed_limits": speed}


BACKWARD = [{"access_type": "denied", "when": {"heading": "backward", "mode": None, "vehicle": None}}]


class BuilderTests(unittest.TestCase):
    """The builder's own steps on synthetic segments; coordinates are given
    in feet already, so projection is the identity."""

    def build(self, rows):
        doc, skipped = msm.build(rows, lambda xs, ys: (xs, ys), "test", today=datetime.date(2026, 12, 13))
        return st.parse_map(as_bytes(doc)), doc, skipped

    def square(self):
        a, b, c, d = (X0, Y0), (X0 + 1000, Y0), (X0 + 1000, Y0 + 1000), (X0, Y0 + 1000)
        return [
            # one street split by a connector mid-way that joins nothing else: merged into one edge
            segment("s1", "residential", [a, (X0 + 500, Y0 + 3), b], [("A", 0.0), ("M", 0.5), ("B", 1.0)]),
            segment("s2", "residential", [b, c], [("B", 0.0), ("C", 1.0)],
                    speed=[{"max_speed": {"value": 40, "unit": "km/h"}, "when": None, "between": None}]),
            segment("s3", "residential", [c, d], [("C", 0.0), ("D", 1.0)], access=BACKWARD),
            segment("s4", "residential", [d, a], [("D", 0.0), ("A", 1.0)]),
            segment("ramp", "primary", [b, (X0 + 1000, Y0 - 500)], [("B", 0.0), ("R", 1.0)], subclass="link"),
            segment("back", "primary", [(X0 + 1000, Y0 - 500), b], [("R", 0.0), ("B", 1.0)], subclass="link",
                    access=BACKWARD),
            segment("trail", "footway", [a, d], [("A", 0.0), ("D", 1.0)]),
            segment("closed", "residential", [a, c], [("A", 0.0), ("C", 1.0)],
                    access=[{"access_type": "denied", "when": {}}]),
            segment("west", "residential", [a, (X0 - 1000, Y0)], [("A", 0.0), ("W", 1.0)]),   # A is a junction
            # a one-way stub you can drive into but never leave: dropped
            segment("trap", "residential", [d, (X0 - 800, Y0 + 1000)], [("D", 0.0), ("T", 1.0)], access=BACKWARD),
        ]

    def test_build_keeps_drivable_connected_streets_and_their_directions(self):
        m, doc, skipped = self.build(self.square())
        self.assertEqual(skipped, {"class": 1, "closed": 1})
        self.assertEqual(doc["attribution"], msm.ATTRIBUTION)
        classes = sorted(m.edge_class)
        self.assertEqual(classes.count("ramp"), 2)
        self.assertEqual(classes.count("residential"), 5)               # s1's two pieces merged; trap dropped
        s1 = [i for i in range(len(m.edge_feet)) if m.edge_feet[i] == 1000 and not m.edge_oneway[i]
              and m.edge_class[i] == "residential"]
        self.assertTrue(s1)
        one_way = [i for i in range(len(m.edge_oneway)) if m.edge_oneway[i] and m.edge_class[i] == "residential"]
        self.assertEqual(len(one_way), 1)
        self.assertEqual(m.nodes[m.edge_from[one_way[0]]], (X0 + 1000, Y0 + 1000))    # runs C -> D
        self.assertEqual(sorted(e[4] for e in doc["edges"] if e[4]), [25])           # 40 km/h posted
        self.assertNotIn((X0 - 800, Y0 + 1000), m.nodes)

    def test_backward_one_way_reverses_the_drawing(self):
        m, _doc, _skipped = self.build(self.square())
        # from C toward D is allowed (the drawing runs C -> D and backward is denied)
        self.assertAlmostEqual(m.drive((X0 + 900, Y0 + 1000), (X0 + 100, Y0 + 1000)).road_feet, 800.0)
        # D toward C must go round by A and B
        self.assertAlmostEqual(m.drive((X0 + 100, Y0 + 1000), (X0 + 900, Y0 + 1000)).road_feet,
                               100 + 1000 + 1000 + 1000 + 100, delta=1)

    def test_rules_for_other_traffic_do_not_close_a_street(self):
        bikes = [{"access_type": "denied", "when": {"heading": "backward", "mode": ["bicycle"]}}]
        trucks = [{"access_type": "denied", "when": {"mode": ["hgv"]}}]
        self.assertEqual(msm.direction({"access_restrictions": bikes}), "both")
        self.assertEqual(msm.direction({"access_restrictions": trucks}), "both")
        self.assertEqual(msm.direction({"access_restrictions": BACKWARD}), "forward")
        self.assertIsNone(msm.direction({"access_restrictions": [{"access_type": "denied", "when": None}]}))

    def test_simplify_keeps_the_ends_and_the_bends(self):
        line = [(0, 0), (100, 2), (200, 0), (200, 300)]
        self.assertEqual(msm.simplify(line, 10), [(0, 0), (200, 0), (200, 300)])


class CommandTests(unittest.TestCase):
    def run_main(self, argv, rows=None):
        out = io.StringIO()
        with redirect_stdout(out):
            code = arrival_admin.main(argv, reader=lambda day: rows or [], today="2026-12-13")
        return code, out.getvalue()

    def test_streets_and_drives(self):
        def row(n, clock, x, y, inspector="BIZAA"):
            return {"InspectionId": str(3900000 + n), "RecordID": "SYN-2026-%05d" % n,
                    "CompletedDate": "2026-12-10", "CompletedClock": clock, "CompletedAmPm": "AM",
                    "InspectorId": inspector, "Status": "Approved", "ScheduledDate": "2026-12-10",
                    "RouteOrder": str(n), "Address": "%d EXAMPLE ST" % n, "X": str(x), "Y": str(y)}
        rows = [row(1, "9:00", X0 + 1100, Y0), row(2, "9:00", X0 + 1120, Y0),     # one visit
                row(3, "9:20", X0 + 1900, Y0), row(4, "9:21", X0 + 1100, Y0 + 1000),
                row(5, "10:00", "", "")]
        with tempfile.TemporaryDirectory() as folder:
            code, text = self.run_main(["streets", "--folder", folder])
            self.assertEqual(code, 2)
            self.assertIn("make_street_map", text)
            with open(os.path.join(folder, st.MAP_NAME), "wb") as fh:
                fh.write(as_bytes(grid_map()))
            code, text = self.run_main(["streets", "--folder", folder])
            self.assertEqual(code, 0)
            self.assertIn("8 junctions, 10 streets (1 one-way)", text)
            self.assertIn("synthetic test map", text)
            code, text = self.run_main(["drives", "--folder", folder, "2026-12-10"], rows)
            self.assertEqual(code, 0)
            self.assertIn("3 drives between consecutive visits, 2 with usable street drives", text)
            self.assertIn("Gaps shorter than the calculated drive: 1 of 2", text)
            self.assertIn("no drive (missing coordinates", text)


if __name__ == "__main__":
    unittest.main()
