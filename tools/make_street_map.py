"""Build the Inspections street map from OpenStreetMap (via Overture Maps).

MAINTAINER TOOL, not part of the staff runtime and never shipped. It writes
``street_map.json``, the drivable street network the arrival model reads to
calculate drive times (docs/PLAN_INSPECTION_ARRIVALS.md: drive time comes
from the street network, never from recorded inspection times). The map is
NOT committed to this repository (it is OpenStreetMap data under the ODbL;
like a model pack it goes in the share's arrival_model folder) and it carries
its own attribution: "(c) OpenStreetMap contributors".

Needs, in a throwaway virtual environment (never on staff computers):
    pip install pyarrow pyproj

    python tools/make_street_map.py --out street_map.json
    python tools/make_street_map.py --segments roads.parquet --out street_map.json

Without --segments it reads Overture's public transportation segments
(anonymous S3, release RELEASE) inside BBOX and can keep a copy with
--save-segments so a rebuild needs no download.

What it does:
  * keeps public drivable roads (CLASSES; ramps are their own class),
    skipping any segment closed to all traffic;
  * splits each segment at its connectors, so every street junction is a
    node; one-way streets (an access restriction denying travel "backward"
    or "forward" for every vehicle) become directed edges;
  * keeps the largest strongly connected part (every node can reach every
    other obeying one-ways), so a route always exists;
  * merges runs of edges through nodes that are not junctions when the class,
    posted speed and one-way status match;
  * projects to Accela's grid (EPSG:7599, NAD83(2011) WISCRS Dane, US survey
    feet) so stop coordinates need no conversion, and keeps each edge's shape
    simplified to SIMPLIFY_FEET for snapping stops onto the nearest street.
"""

import argparse
import datetime
import json
import math
import os
import struct
import sys

FORMAT = "DashboardStreetMap"
SCHEMA = 1
RELEASE = "2026-11-18.0"
BUCKET = "overturemaps-us-west-2"
# lon/lat box around Madison: the city, its neighbours and the roads around
# the lakes (a route between two Madison stops can leave the city).
BBOX = {"xmin": -89.60, "xmax": -89.22, "ymin": 42.98, "ymax": 43.18}
CLASSES = ("motorway", "trunk", "primary", "secondary", "tertiary",
           "residential", "unclassified", "living_street", "ramp")
SIMPLIFY_FEET = 10.0
ATTRIBUTION = "(c) OpenStreetMap contributors, ODbL 1.0; via Overture Maps"
COLUMNS = ["id", "class", "subclass", "geometry", "connectors",
           "speed_limits", "access_restrictions"]


# ---------------------------------------------------------------- reading

def read_overture(release, bbox):
    import pyarrow.compute as pc
    import pyarrow.dataset as ds
    from pyarrow import fs
    proxy = os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")
    s3 = fs.S3FileSystem(anonymous=True, region="us-west-2",
                         **({"proxy_options": proxy} if proxy else {}))
    data = ds.dataset("%s/release/%s/theme=transportation/type=segment/" % (BUCKET, release),
                      filesystem=s3, format="parquet")
    f = pc.field
    flt = ((f("bbox", "xmin") > bbox["xmin"]) & (f("bbox", "xmax") < bbox["xmax"])
           & (f("bbox", "ymin") > bbox["ymin"]) & (f("bbox", "ymax") < bbox["ymax"])
           & (f("subtype") == "road"))
    return data.to_table(filter=flt, columns=COLUMNS)


def read_segments(path):
    import pyarrow.parquet as pq
    return pq.read_table(path, columns=COLUMNS)


# ---------------------------------------------------------------- geometry

def wkb_linestring(blob):
    """[(lon, lat), ...] from a 2-D WKB LineString."""
    order = "<" if blob[0] == 1 else ">"
    kind, = struct.unpack(order + "I", blob[1:5])
    if kind != 2:
        raise ValueError("not a LineString")
    n, = struct.unpack(order + "I", blob[5:9])
    vals = struct.unpack(order + "%dd" % (2 * n), blob[9:9 + 16 * n])
    return list(zip(vals[0::2], vals[1::2]))


def cumulative(points):
    out = [0.0]
    for (ax, ay), (bx, by) in zip(points, points[1:]):
        out.append(out[-1] + math.hypot(bx - ax, by - ay))
    return out


def cut(points, cum, start, end):
    """The part of a polyline between distances start and end along it."""
    def at(d):
        for i in range(1, len(cum)):
            if cum[i] >= d - 1e-9:
                span = cum[i] - cum[i - 1]
                s = (d - cum[i - 1]) / span if span > 0 else 0.0
                (ax, ay), (bx, by) = points[i - 1], points[i]
                return i, (ax + s * (bx - ax), ay + s * (by - ay))
        return len(points), points[-1]
    i, a = at(start)
    j, b = at(end)
    return [a] + points[i:j] + [b]


def simplify(points, tol):
    """Douglas-Peucker, iterative; keeps both ends."""
    if len(points) < 3:
        return list(points)
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        i, j = stack.pop()
        (ax, ay), (bx, by) = points[i], points[j]
        dx, dy = bx - ax, by - ay
        seg = dx * dx + dy * dy
        best, at = -1.0, -1
        for k in range(i + 1, j):
            px, py = points[k]
            if seg == 0:
                d = math.hypot(px - ax, py - ay)
            else:
                t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / seg))
                d = math.hypot(px - (ax + t * dx), py - (ay + t * dy))
            if d > best:
                best, at = d, k
        if best > tol:
            keep[at] = True
            stack.append((i, at))
            stack.append((at, j))
    return [p for p, k in zip(points, keep) if k]


# ---------------------------------------------------------------- attributes

def road_class(row):
    cls = row.get("class")
    if row.get("subclass") == "link" and cls in ("motorway", "trunk", "primary",
                                                 "secondary", "tertiary"):
        return "ramp"
    return cls if cls in CLASSES else None


def _for_every_vehicle(when):
    when = when or {}
    return not any(when.get(k) for k in ("during", "mode", "recognized", "using", "vehicle"))


def direction(row):
    """'both', 'forward' (only along the geometry), 'backward' or None
    (closed to all traffic)."""
    allowed_fwd = allowed_back = True
    for rule in row.get("access_restrictions") or []:
        if rule.get("access_type") != "denied":
            continue
        when = rule.get("when") or {}
        if not _for_every_vehicle(when):
            continue
        heading = when.get("heading")
        if heading == "backward":
            allowed_back = False
        elif heading == "forward":
            allowed_fwd = False
        elif heading is None:
            return None
    if allowed_fwd and allowed_back:
        return "both"
    if allowed_fwd:
        return "forward"
    if allowed_back:
        return "backward"
    return None


def posted_mph(row):
    """The segment's posted maximum speed in mph when it applies to the
    whole segment at all times; 0 when not known."""
    for rule in row.get("speed_limits") or []:
        top = rule.get("max_speed")
        if not top or rule.get("when") or rule.get("between"):
            continue
        value, unit = top.get("value"), top.get("unit")
        if not value:
            continue
        mph = value if unit == "mph" else value / 1.609344
        return int(round(mph))
    return 0


# ---------------------------------------------------------------- graph

def pieces_from(rows, project):
    """(a, b, cls, oneway, mph, points_ft, length_ft) per connector-to-
    connector piece; oneway pieces run a -> b."""
    out = []
    skipped = {"class": 0, "closed": 0}
    for row in rows:
        cls = road_class(row)
        if cls is None:
            skipped["class"] += 1
            continue
        way = direction(row)
        if way is None:
            skipped["closed"] += 1
            continue
        lonlat = wkb_linestring(row["geometry"])
        xs, ys = project([p[0] for p in lonlat], [p[1] for p in lonlat])
        pts = list(zip(xs, ys))
        cum = cumulative(pts)
        total = cum[-1]
        mph = posted_mph(row)
        cons = sorted(row.get("connectors") or [], key=lambda c: c["at"])
        for a, b in zip(cons, cons[1:]):
            start, end = a["at"] * total, b["at"] * total
            if end - start <= 0 or a["connector_id"] == b["connector_id"]:
                continue
            shape = cut(pts, cum, start, end)
            u, v = a["connector_id"], b["connector_id"]
            if way == "backward":
                u, v, shape = v, u, shape[::-1]
            out.append([u, v, cls, way != "both", mph, shape, end - start])
    return out, skipped


def strongly_connected_largest(pieces):
    """Node ids in the largest strongly connected component."""
    fwd, back = {}, {}
    for u, v, _c, one, *_ in pieces:
        fwd.setdefault(u, []).append(v)
        back.setdefault(v, []).append(u)
        fwd.setdefault(v, [])
        back.setdefault(u, [])
        if not one:
            fwd[v].append(u)
            back[u].append(v)
    order, seen = [], set()
    for s in fwd:
        if s in seen:
            continue
        seen.add(s)
        stack = [(s, iter(fwd[s]))]
        while stack:
            node, it = stack[-1]
            nxt = next(it, None)
            if nxt is None:
                stack.pop()
                order.append(node)
            elif nxt not in seen:
                seen.add(nxt)
                stack.append((nxt, iter(fwd[nxt])))
    comp, best = {}, None
    for s in reversed(order):
        if s in comp:
            continue
        members = [s]
        comp[s] = s
        stack = [s]
        while stack:
            node = stack.pop()
            for nxt in back[node]:
                if nxt not in comp:
                    comp[nxt] = s
                    members.append(nxt)
                    stack.append(nxt)
        if best is None or len(members) > len(best):
            best = members
    return set(best or [])


def contract(pieces):
    """Merge pieces through nodes that join exactly two matching pieces."""
    alive = dict(enumerate(pieces))
    at = {}
    for i, p in alive.items():
        at.setdefault(p[0], set()).add(i)
        at.setdefault(p[1], set()).add(i)
    changed = True
    while changed:
        changed = False
        for node in list(at):
            ids = at.get(node)
            if not ids or len(ids) != 2:
                continue
            i, j = sorted(ids)
            p, q = alive[i], alive[j]
            if p[0] == p[1] or q[0] == q[1] or p[2:5] != q[2:5]:
                continue
            # orient so p ends at node and q starts there
            if p[1] != node:
                if p[3]:
                    p, q = q, p
                    i, j = j, i
                else:
                    p = [p[1], p[0], p[2], p[3], p[4], p[5][::-1], p[6]]
            if p[1] != node:
                continue
            if q[0] != node:
                if q[3]:
                    continue  # two one-ways pointing at (or away from) each other
                q = [q[1], q[0], q[2], q[3], q[4], q[5][::-1], q[6]]
            if q[0] != node or p[0] == q[1]:
                continue  # keep loops as two edges
            merged = [p[0], q[1], p[2], p[3], p[4], p[5] + q[5][1:], p[6] + q[6]]
            del alive[i], alive[j]
            at[p[0]].discard(i)
            at[q[1]].discard(j)
            del at[node]
            alive[i] = merged
            at[merged[0]].add(i)
            at[merged[1]].add(i)
            changed = True
    return list(alive.values())


def build(rows, project, release, today=None):
    pieces, skipped = pieces_from(rows, project)
    keep = strongly_connected_largest(pieces)
    pieces = [p for p in pieces if p[0] in keep and p[1] in keep]
    pieces = contract(pieces)
    index, nodes, edges = {}, [], []
    for p in pieces:
        for end, xy in ((p[0], p[5][0]), (p[1], p[5][-1])):
            if end not in index:
                index[end] = len(nodes)
                nodes.append([round(xy[0]), round(xy[1])])
    for u, v, cls, one, mph, shape, length in pieces:
        inner = simplify(shape, SIMPLIFY_FEET)[1:-1]
        flat = [round(c) for xy in inner for c in xy]
        edges.append([index[u], index[v], CLASSES.index(cls), 1 if one else 0,
                      mph, max(1, round(length)), flat])
    return {
        "format": FORMAT,
        "schema": SCHEMA,
        "source": "Overture Maps transportation segments, release %s" % release,
        "attribution": ATTRIBUTION,
        "license": "ODbL-1.0",
        "crs": "EPSG:7599",
        "units": "US survey feet",
        "built": (today or datetime.date.today()).isoformat(),
        "classes": list(CLASSES),
        "nodes": nodes,
        "edges": edges,
    }, skipped


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--out", required=True)
    ap.add_argument("--segments", help="an Overture segment extract (parquet) to use instead of downloading")
    ap.add_argument("--save-segments", help="keep the downloaded extract here (parquet)")
    ap.add_argument("--release", default=RELEASE)
    args = ap.parse_args(argv)
    from pyproj import Transformer
    to_grid = Transformer.from_crs(4326, 7599, always_xy=True)
    if args.segments:
        table = read_segments(args.segments)
    else:
        table = read_overture(args.release, BBOX)
        if args.save_segments:
            import pyarrow.parquet as pq
            pq.write_table(table, args.save_segments)
    street_map, skipped = build(table.to_pylist(), to_grid.transform, args.release)
    data = json.dumps(street_map, separators=(",", ":")).encode("utf-8")
    tmp = args.out + ".new"
    with open(tmp, "wb") as fh:
        fh.write(data)
    os.replace(tmp, args.out)
    print("Wrote %s: %d junctions, %d street edges (%d one-way), %.1f MB. "
          "Skipped %d non-drivable and %d closed segments."
          % (args.out, len(street_map["nodes"]), len(street_map["edges"]),
             sum(1 for e in street_map["edges"] if e[3]), len(data) / 1e6,
             skipped["class"], skipped["closed"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
