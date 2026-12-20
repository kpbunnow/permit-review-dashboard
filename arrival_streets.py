"""Drive times over Madison's street network for the arrival model (6.74).

docs/PLAN_INSPECTION_ARRIVALS.md: drive time between two stops is
CALCULATED from the street network and the approved travel speeds, never
learned from inspectors' recorded times (those are approximate arrival times,
not start and stop times). This module reads the street map the maintainer
builds from OpenStreetMap (tools/make_street_map.py; the file lives in the
share's arrival_model folder, never in this repository) and answers "how
long is the drive from here to there at this time of day".

Stdlib only; never prints. Coordinates are Accela's (EPSG:7599 feet), the
same as route_day and inspection_actuals, so stops need no conversion.

How a drive is calculated:
  * each stop is placed on the nearest street (SNAP_FEET at most; a stop
    farther from every street is "off the map" and the caller falls back);
  * the quickest route obeying one-way streets is found over the network,
    each street at its class's approved speed (CLASS_MPH), or its posted
    limit when that is lower;
  * the time is multiplied by the slowdown for the time of day it starts
    (SLOWDOWNS: around noon and 3:30-5:30 PM), then TRIP_ALLOWANCE_MINUTES
    is added for leaving one site and parking at the next.
The speeds were approved by the maintainer as starting points (Madison
staff: residential 20 mph, collectors 25, arterials 30, Beltline and
highways 45-55). The slowdown factors await the maintainer's review; the
maintainer selected a three-minute transition allowance in 6.76. These are
written settings, changed
only by the maintainer's decision, never fitted to recorded times.
"""

import hashlib
import heapq
from functools import lru_cache
import json
import math
import os

import arrival_engine

FORMAT = "DashboardStreetMap"
SCHEMA = 1
MAP_NAME = "street_map.json"           # in the share's arrival_model folder
MAP_BYTES = 16 * 1024 * 1024
MAX_NODES = 250000
MAX_EDGES = 400000
CLASSES = ("motorway", "trunk", "primary", "secondary", "tertiary",
           "residential", "unclassified", "living_street", "ramp")
CLASS_MPH = {
    "motorway": 55.0,       # Beltline, Interstate
    "trunk": 45.0,          # Stoughton Rd, East Washington outside the core (posted limits lower it inside)
    "primary": 30.0,        # arterials
    "secondary": 30.0,
    "tertiary": 25.0,       # collectors
    "residential": 20.0,
    "unclassified": 20.0,
    "living_street": 20.0,
    "ramp": 30.0,
}
POSTED_FLOOR_MPH = 15        # a lower posted value is a parking aisle or a data slip
SLOWDOWNS = ((11 * 60 + 30, 13 * 60, 1.15),           # (from, until, factor) minutes after midnight
             (15 * 60 + 30, 17 * 60 + 30, 1.25))
TRIP_ALLOWANCE_MINUTES = 3.0  # maintainer: three-minute transition per leg (6.76)
SNAP_FEET = 1500.0
CELL_FEET = 1000.0
FEET_PER_MILE = 5280.0


def settings():
    """Written policy bound into each exported model, never fitted."""
    return {"class_mph": dict(CLASS_MPH), "posted_floor_mph": POSTED_FLOOR_MPH,
            "slowdowns": [list(v) for v in SLOWDOWNS], "transition_minutes": TRIP_ALLOWANCE_MINUTES,
            "snap_feet": SNAP_FEET}


class StreetMapError(ValueError):
    """The street map file cannot be used; the message says what to do."""


def _need(cond, message):
    if not cond:
        raise StreetMapError(message)


def _int(value):
    return isinstance(value, int) and not isinstance(value, bool)


def _in_box(x, y):
    box = arrival_engine.COORD_BOX
    return box["x_min"] <= x <= box["x_max"] and box["y_min"] <= y <= box["y_max"]


def parse_map(data, *, build=True):
    """A StreetMap from the file's bytes, checked strictly."""
    rebuild = " Rebuild it with tools/make_street_map.py."
    _need(isinstance(data, (bytes, bytearray)) and len(data) <= MAP_BYTES,
          "The street map is too large." + rebuild)
    try:
        doc = json.loads(data.decode("utf-8"))
    except (UnicodeDecodeError, ValueError):
        raise StreetMapError("The street map is not readable JSON." + rebuild) from None
    _need(isinstance(doc, dict) and doc.get("format") == FORMAT and _int(doc.get("schema"))
          and doc.get("schema") == SCHEMA,
          "This is not a street map this version can read." + rebuild)
    _need(doc.get("crs") == "EPSG:7599" and doc.get("units") == "US survey feet",
          "The street map is not on Accela's grid (EPSG:7599 feet)." + rebuild)
    _need(doc.get("classes") == list(CLASSES), "The street map's road classes are not the expected ones." + rebuild)
    for key in ("source", "attribution", "license", "built"):
        _need(isinstance(doc.get(key), str) and 0 < len(doc[key]) <= 200,
              "The street map has no %s." % key + rebuild)
    nodes, edges = doc.get("nodes"), doc.get("edges")
    _need(isinstance(nodes, list) and 2 <= len(nodes) <= MAX_NODES, "The street map has no junctions." + rebuild)
    _need(isinstance(edges, list) and 1 <= len(edges) <= MAX_EDGES, "The street map has no streets." + rebuild)
    for n in nodes:
        _need(isinstance(n, list) and len(n) == 2 and _int(n[0]) and _int(n[1]) and _in_box(n[0], n[1]),
              "A junction in the street map is not a point on the grid." + rebuild)
    count = len(nodes)
    for e in edges:
        ok = (isinstance(e, list) and len(e) == 7 and all(_int(v) for v in e[:6])
              and 0 <= e[0] < count and 0 <= e[1] < count and 0 <= e[2] < len(CLASSES)
              and e[3] in (0, 1) and 0 <= e[4] <= 80 and 0 < e[5] <= 200000
              and isinstance(e[6], list) and len(e[6]) % 2 == 0)
        _need(ok, "A street in the street map is malformed." + rebuild)
        for i in range(0, len(e[6]), 2):
            _need(_int(e[6][i]) and _int(e[6][i + 1]) and _in_box(e[6][i], e[6][i + 1]),
                  "A street's shape in the street map is not on the grid." + rebuild)
    return StreetMap(doc) if build else doc


def load_map(folder, *, pins=None):
    """The StreetMap in folder/street_map.json. Raises StreetMapError (what to
    do) when it is missing or unusable."""
    path = os.path.join(folder, MAP_NAME)
    try:
        with open(path, "rb") as fh:
            data = fh.read(MAP_BYTES + 1)
    except FileNotFoundError:
        raise StreetMapError("There is no %s in the model folder. Build it with tools/make_street_map.py "
                             "and copy it there." % MAP_NAME) from None
    except OSError:
        raise StreetMapError("The street map could not be read. Check the model folder is reachable.") from None
    street_map = parse_map(data)
    if pins is not None:
        pins["street_map"] = hashlib.sha256(data).hexdigest()
    return street_map


def slowdown(clock):
    """The time-of-day factor for a drive starting at clock (minutes after
    midnight); 1.0 when clock is None or outside every slowdown."""
    if clock is None:
        return 1.0
    for start, end, factor in SLOWDOWNS:
        if start <= clock < end:
            return factor
    return 1.0


def trip_arriving_at(base, arrival):
    """A free-flow Trip adjusted for a known arrival, using its inferred
    departure rather than the previous site's arrival. The written slowdown
    has only three factors: keep a factor only when arrival - drive falls
    inside its own departure interval. A discontinuous boundary can have
    zero or multiple solutions; refuse it instead of learning the ambiguity
    as time spent at a site. Speeds and factors are never fitted here.
    """
    allowance = base.minutes - base.drive_minutes
    choices = []
    for factor in sorted({1.0} | {factor for _a, _b, factor in SLOWDOWNS}):
        drive = base.drive_minutes * factor
        minutes = drive + allowance
        if slowdown(arrival - minutes) == factor:
            choices.append(Trip(minutes, base.road_feet, base.straight_feet, drive))
    return choices[0] if len(choices) == 1 else None


class Snap(object):
    """A stop placed on a street: the edge, how far along it (feet, in the
    edge's direction) and how far the stop is from the street."""
    __slots__ = ("edge", "along", "away")

    def __init__(self, edge, along, away):
        self.edge, self.along, self.away = edge, along, away


class Trip(object):
    """A calculated drive. minutes includes the slowdown and the allowance;
    road_feet is the length of the route driven; straight_feet the
    straight-line distance between the stops."""
    __slots__ = ("minutes", "road_feet", "straight_feet", "drive_minutes")

    def __init__(self, minutes, road_feet, straight_feet, drive_minutes):
        self.minutes, self.road_feet = minutes, road_feet
        self.straight_feet, self.drive_minutes = straight_feet, drive_minutes


class StreetMap(object):
    def __init__(self, doc):
        self.document = doc  # exact checked map exported with the trained model
        self.source, self.attribution = doc["source"], doc["attribution"]
        self.license, self.built = doc["license"], doc["built"]
        self.nodes = [tuple(n) for n in doc["nodes"]]
        self.edge_from, self.edge_to, self.edge_feet = [], [], []
        self.edge_oneway, self.edge_rate, self.edge_class = [], [], []
        self.shapes = []
        self.out = [[] for _ in self.nodes]     # node -> [(edge, other end, forward?)]
        self.grid = {}
        for i, (u, v, cls, oneway, posted, feet, flat) in enumerate(doc["edges"]):
            name = CLASSES[cls]
            mph = CLASS_MPH[name]
            if posted >= POSTED_FLOOR_MPH:
                mph = min(mph, float(posted))
            self.edge_from.append(u)
            self.edge_to.append(v)
            self.edge_feet.append(float(feet))
            self.edge_oneway.append(bool(oneway))
            self.edge_class.append(name)
            self.edge_rate.append(60.0 / (mph * FEET_PER_MILE))   # minutes per foot
            shape = [self.nodes[u]] + [(flat[k], flat[k + 1]) for k in range(0, len(flat), 2)] + [self.nodes[v]]
            self.shapes.append(shape)
            self.out[u].append((i, v, True))
            if not oneway:
                self.out[v].append((i, u, False))
            for k in range(len(shape) - 1):
                (ax, ay), (bx, by) = shape[k], shape[k + 1]
                for cx in range(int(min(ax, bx) // CELL_FEET), int(max(ax, bx) // CELL_FEET) + 1):
                    for cy in range(int(min(ay, by) // CELL_FEET), int(max(ay, by) // CELL_FEET) + 1):
                        self.grid.setdefault((cx, cy), []).append((i, k))
        # Bound caches to this immutable map instance. Route refreshes often
        # repeat the same legs; time-of-day factors are applied after caching
        # the free-flow path, never cached as a stale rush-hour drive.
        # Sized for training (6.77): one pass over ~30 approved days is
        # about 5,000 legs, and training walks them several times. A cache
        # smaller than one pass never hits (LRU evicts each leg before it
        # comes round again), which made a city training run take minutes.
        # An entry is two small tuples; 65,536 of them is a few MB.
        self.snap = lru_cache(maxsize=65536)(self.snap)
        self._path = lru_cache(maxsize=65536)(self._path)

    def summary(self):
        return {"junctions": len(self.nodes), "streets": len(self.edge_from),
                "one_way": sum(self.edge_oneway),
                "road_miles": round(sum(self.edge_feet) / FEET_PER_MILE),
                "source": self.source, "attribution": self.attribution,
                "license": self.license, "built": self.built}

    # ------------------------------------------------------------ placing stops

    def snap(self, x, y):
        """The nearest street to (x, y) within SNAP_FEET, or None."""
        cx, cy = int(x // CELL_FEET), int(y // CELL_FEET)
        reach = int(math.ceil(SNAP_FEET / CELL_FEET))
        best = None
        seen = set()
        for gx in range(cx - reach, cx + reach + 1):
            for gy in range(cy - reach, cy + reach + 1):
                for item in self.grid.get((gx, gy), ()):
                    if item in seen:
                        continue
                    seen.add(item)
                    edge, k = item
                    (ax, ay), (bx, by) = self.shapes[edge][k], self.shapes[edge][k + 1]
                    dx, dy = bx - ax, by - ay
                    seg = dx * dx + dy * dy
                    t = 0.0 if seg == 0 else max(0.0, min(1.0, ((x - ax) * dx + (y - ay) * dy) / seg))
                    d = math.hypot(x - (ax + t * dx), y - (ay + t * dy))
                    if best is None or d < best[0]:
                        best = (d, edge, k, t)
        if best is None or best[0] > SNAP_FEET:
            return None
        d, edge, k, t = best
        shape = self.shapes[edge]
        drawn = [math.hypot(shape[j + 1][0] - shape[j][0], shape[j + 1][1] - shape[j][1])
                 for j in range(len(shape) - 1)]
        total = sum(drawn)
        along = (sum(drawn[:k]) + t * drawn[k]) / total if total > 0 else 0.0
        return Snap(edge, along * self.edge_feet[edge], d)

    # ------------------------------------------------------------ routing

    def _quickest(self, a, b):
        """(free-flow minutes, road feet) from snap a to snap b, or None."""
        ea, eb = a.edge, b.edge
        best = None
        if ea == eb and (b.along >= a.along or not self.edge_oneway[ea]):
            feet = abs(b.along - a.along)
            best = (feet * self.edge_rate[ea], feet)
        # leave a's street at either end its direction allows
        starts = [(self.edge_to[ea], (self.edge_feet[ea] - a.along) * self.edge_rate[ea],
                   self.edge_feet[ea] - a.along)]
        if not self.edge_oneway[ea] or a.along <= 1e-6:
            starts.append((self.edge_from[ea], a.along * self.edge_rate[ea], a.along))
        # arrive on b's street from either end its direction allows
        ends = {self.edge_from[eb]: (b.along * self.edge_rate[eb], b.along)}
        if not self.edge_oneway[eb] or self.edge_feet[eb] - b.along <= 1e-6:
            back = (self.edge_feet[eb] - b.along)
            tail = (back * self.edge_rate[eb], back)
            node = self.edge_to[eb]
            if node not in ends or tail[0] < ends[node][0]:
                ends[node] = tail
        dist = {}
        heap = []
        for node, minutes, feet in starts:
            if node not in dist or minutes < dist[node][0]:
                dist[node] = (minutes, feet)
                heapq.heappush(heap, (minutes, feet, node))
        while heap:
            minutes, feet, node = heapq.heappop(heap)
            if best is not None and minutes >= best[0]:
                break
            if dist[node][0] < minutes:
                continue
            if node in ends:
                tail_min, tail_feet = ends[node]
                if best is None or minutes + tail_min < best[0]:
                    best = (minutes + tail_min, feet + tail_feet)
            for edge, other, _forward in self.out[node]:
                nm = minutes + self.edge_feet[edge] * self.edge_rate[edge]
                if other not in dist or nm < dist[other][0]:
                    dist[other] = (nm, feet + self.edge_feet[edge])
                    heapq.heappush(heap, (nm, feet + self.edge_feet[edge], other))
        return best

    def _path(self, start, end):
        a = self.snap(*start)
        b = self.snap(*end)
        if a is None or b is None:
            return None
        return self._quickest(a, b)

    def drive(self, start, end, clock=None):
        """The calculated Trip from start to end ((x, y) feet), leaving at
        clock (minutes after midnight, or None), or None without a path."""
        found = self._path(tuple(start), tuple(end))
        if found is None:
            return None
        free, feet = found
        drive = free * slowdown(clock)
        straight = math.hypot(end[0] - start[0], end[1] - start[1])
        return Trip(drive + TRIP_ALLOWANCE_MINUTES, feet, straight, drive)
