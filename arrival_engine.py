"""Projected inspector arrival times: the dashboard's one calculation engine.

Plan: docs/archive/INSPECTION_ARRIVALS_DESIGN_2026-12-12.md (9.1-9.6, D-11).
This module is a standard-library port of the model lab's reference
``Predictor`` (kpbunnow/inspector-arrival-prediction, core/predictor.py,
core/utils.py and the route-sheet loader's normalization). It reads one
validated model pack (arrival_model.py checks it first) and a day's route
rows, and returns route-based projections: they use the inspector's Accela
route order and the calibrated model, never actual progress.

Pure by design (R-EN-1): no file, network, DOM or clock access, and no
pandas/numpy. Each step keeps the reference's operation order, because
floating point is not associative and the parity vectors compare minutes to
1e-9 and text exactly. Where pandas behaviour had to be reproduced by hand
(DataFrame lookups, missing cells), the comment says how. Changing a rule
here needs a new engine contract and regenerated reference vectors
(tests/fixtures/arrival/), never an edited expectation.

Standard library only, like the server. Not yet used by the server: the
derived prediction service arrives in phase IA2b.
"""

import math
import re

ENGINE_CONTRACT = "arrival-engine-v1"
NORMALIZATION_CONTRACT = "arrival-input-v1"

TABLE_FILTERS = {
    "TL1": ("Inspector_ID", "PT", "DB"),
    "TL2": ("Inspector_ID", "DB"),
    "TL3": ("PT", "DB"),
    "TL4": ("Inspector_ID",),
    "FL1": ("Inspector_ID", "SB"),
    "FL2": ("Inspector_ID",),
    "FL3": ("SB",),
}
BANDS = ("1-5", "6-8", "9-11", "12-14", "15-17", "18+")

# Why a stop has no projected time. Stable codes: the page words them.
REASON_UNASSIGNED = "unassigned"            # no inspector on the inspection
REASON_NOT_MODELED = "inspector_not_modeled"  # not a BI inspector code
REASON_ORDER = "order_unusable"             # route order missing or not a number
REASON_ORDER_NOT_POSITIVE = "order_not_positive"  # zero/negative: meaning unverified (Q-2)
REASON_ADDRESS = "address_unusable"
REASON_TYPE = "type_unusable"
REASON_ROUTE_INCOMPLETE = "route_incomplete"  # another stop on this route is unusable


class EngineError(Exception):
    """A prediction could not be produced from inputs that passed validation.

    Expected input defects never raise: they become reasons. This means a
    programming or pack fault, which the service reports as a sanitized
    category while keeping the routes without times (R-EN-4)."""


# -- Address and distance (reference core/utils.py) ---------------------------

def address_key(addr):
    """Canonical geocode key for an address; the reference's address_key.

    One function for every path: the model lab's geocoder writes keys with
    it and a projection looks them up with it (its R-011: when the two
    differed, every stop silently used the street-number fallback)."""
    if not addr:
        return ""
    a = str(addr).strip().upper()
    # A comma between the house number (with optional directional) and the
    # street, as the actuals export writes "415 N, LAKE ST".
    a = re.sub(r"^(\d+)(\s+[NSEW])?\s*,\s*", r"\1\2 ", a)
    a = re.sub(r"\s{2,}", " ", a).strip()
    # A leading unit number between the street number and the street name.
    m = re.match(r"^(\d+)\s+\d+\s+([A-Z]{2,}.*)", a)
    if m:
        a = "%s %s" % (m.group(1), m.group(2))
    # A leading unit LETTER, but never a directional: N/S/E/W are part of
    # Madison street names ("1 E DAYTON ST").
    m = re.match(r"^(\d+)\s+(?![NSEW]\s)[A-Z]\s+([A-Z]{2,}.*)", a)
    if m:
        a = "%s %s" % (m.group(1), m.group(2))
    return a


def street_number(addr):
    """Leading house number, or None. Python's \\d matches any Unicode digit,
    as the reference's does."""
    m = re.match(r"^(\d+)", str(addr).strip())
    return int(m.group(1)) if m else None


def haversine_miles(lat1, lon1, lat2, lon2, radius):
    """Straight-line miles; the reference formula in its operation order."""
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = (math.sin(dlat / 2) ** 2 +
         math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) *
         math.sin(dlon / 2) ** 2)
    return radius * 2 * math.asin(math.sqrt(a))


# Accela's own address coordinates (6.71). B3ADDRES.B1_X_COORD/B1_Y_COORD
# are a local flat grid in US survey feet covering the city (Dane County's
# coordinate system; four weeks of routed stops spanned X 771k-859k and Y
# 456k-516k, about 17 by 11 miles: docs/SQL_INTAKE_IA_ROUTE_DAY.md). Inside
# one city, distance on that grid is plain geometry, so no geocoder and no
# address list is needed. A value outside this generous box is not from that
# system (a zero, a typo, another projection) and is treated as missing.
COORD_FEET_PER_MILE = 5280.0
COORD_BOX = {"x_min": 700000.0, "x_max": 950000.0, "y_min": 400000.0, "y_max": 600000.0}


def parse_coords(x, y):
    """(x, y) feet on Accela's grid, or None when either is missing,
    unreadable or outside COORD_BOX."""
    try:
        fx, fy = float(x), float(y)
    except (TypeError, ValueError):
        return None
    if not (math.isfinite(fx) and math.isfinite(fy)):
        return None
    if not (COORD_BOX["x_min"] <= fx <= COORD_BOX["x_max"] and COORD_BOX["y_min"] <= fy <= COORD_BOX["y_max"]):
        return None
    return fx, fy


def stop_band(n):
    """Workload band for a route of n stops (the reference's sband)."""
    try:
        n = int(float(n))
    except (ValueError, TypeError):
        n = 10
    if n <= 5:
        return "1-5"
    if n <= 8:
        return "6-8"
    if n <= 11:
        return "9-11"
    if n <= 14:
        return "12-14"
    if n <= 17:
        return "15-17"
    return "18+"


def format_minutes(m):
    """'10:05 AM' from minutes after midnight (the reference's min_to_str).

    Python's round() rounds half to even (600.5 -> 600, 601.5 -> 602); the
    value is then clamped to the day. Missing or NaN gives "-"."""
    if m is None or (isinstance(m, float) and math.isnan(m)):
        return "-"
    m = max(0, min(1439, round(m)))
    h, mn = divmod(int(m), 60)
    suffix = "AM" if h < 12 else "PM"
    return "%d:%02d %s" % (h % 12 or 12, mn, suffix)


# -- The model ---------------------------------------------------------------

class _Table(object):
    """One lookup table with the reference's DataFrame lookup semantics.

    The reference builds a DataFrame from the records and keeps rows where
    every filter column that EXISTS in the table equals the filter value,
    then takes the first. So: a filter on a column the table lacks is
    ignored; a missing cell (NaN) never equals a value; an empty table has
    no columns and matches nothing. The pack states the columns (their
    union over records) and writes a missing cell as null.

    The scan is replaced by an index of first rows per value tuple, built
    once per filter shape. A row whose cell is null is left out of that
    shape's index, as NaN never matches. Same answer, no per-stop scan."""

    def __init__(self, table):
        self.columns = tuple(table["columns"])
        self.rows = [dict(zip(self.columns, row)) for row in table["rows"]]
        self.has_count = "count" in self.columns
        self._index = {}

    def lookup(self, filters):
        """(mean, std, count) of the first matching row, or None."""
        active = tuple(k for k, _ in filters if k in self.columns)
        values = tuple(v for k, v in filters if k in self.columns)
        index = self._index.get(active)
        if index is None:
            index = {}
            for row in self.rows:
                key = tuple(row[k] for k in active)
                if None in key:
                    continue
                if key not in index:
                    index[key] = row
            self._index[active] = index
        row = index.get(values)
        if row is None:
            return None
        count = int(row["count"]) if self.has_count else 1
        return float(row["mean"]), float(row["std"]), count


class Model(object):
    """A validated pack, prepared for calculation. Build it once per pack."""

    def __init__(self, pack):
        c = pack["constants"]
        self.c = dict(c)
        self.low_bands = frozenset(c["LOW_CONFIDENCE_BANDS"])
        voc = pack["vocabulary"]
        self.inspector_categories = dict(voc["inspector_categories"])
        self.type_map = dict(voc["type_map"])
        self.category_consolidation = dict(voc["category_consolidation"])
        g = pack["globals"]
        self.gTm, self.gTs = float(g["gTm"]), float(g["gTs"])
        self.gFm, self.gFs = float(g["gFm"]), float(g["gFs"])
        self.confidence_z = float(g["confidence_z"])
        self.tables = dict((name, _Table(pack["tables"][name])) for name in TABLE_FILTERS)
        self.calibration = pack["calibration"]
        self.geocodes = pack["geocodes"]

    # -- Normalization (reference loader and utils) --

    def normalize_type(self, raw):
        """Inspection type for calculation, or None when unusable.

        The loader's _clean_type (blank or "nan" in any case is unusable),
        then norm_type: the upper-case spelling's TYPE_MAP entry, else
        Python's str.title() of the trimmed text."""
        if raw is None:
            return None
        s = str(raw).strip()
        if not s or s.lower() == "nan":
            return None
        return self.type_map.get(s.upper(), s.title())

    def consolidate_category(self, cat):
        return self.category_consolidation.get(cat, "Building")

    def derive_category(self, inspector, type_str):
        t = str(type_str).lower().strip()
        if t in ("hvac", "new hvac") or "gas" in t:
            raw = "HVAC"
        elif t in ("sewer", "new plumbing"):
            raw = "Plumbing"
        elif t == "new electrical":
            raw = "Electric"
        else:
            raw = self.inspector_categories.get(str(inspector).upper().strip(), "Building")
        return self.consolidate_category(raw)

    def category_for(self, raw, inspector, type_str):
        """The source's category through consolidation when it has one,
        otherwise derived from type and inspector (the loader's rule).
        Consolidation is case-sensitive, as in the reference."""
        if raw is not None:
            s = str(raw).strip()
            if s and s.lower() != "nan":
                return self.consolidate_category(s)
        return self.derive_category(inspector, type_str)

    # -- Distance and lookups (reference utils.dband and Predictor) --

    def distance_band(self, addr1, addr2, xy1=None, xy2=None):
        """(band, method): Accela's own coordinates when both stops have
        them ("coords", 6.71), else geocoded miles when both addresses are in
        the pack's table, else the house-number difference, else "far". The
        same mile thresholds apply to both kinds of coordinates; the
        reference vectors carry no coordinates, so they never reach the
        first branch."""
        c = self.c
        if xy1 is not None and xy2 is not None:
            d = math.hypot(xy1[0] - xy2[0], xy1[1] - xy2[1]) / COORD_FEET_PER_MILE
            if d <= c["GEO_NEAR_MILES"]:
                return "near", "coords"
            return ("mid" if d <= c["GEO_MID_MILES"] else "far"), "coords"
        if self.geocodes:
            c1 = self.geocodes.get(address_key(addr1))
            c2 = self.geocodes.get(address_key(addr2))
            if c1 and c2:
                d = haversine_miles(c1[0], c1[1], c2[0], c2[1], c["EARTH_RADIUS_MILES"])
                if d <= c["GEO_NEAR_MILES"]:
                    return "near", "geocode"
                return ("mid" if d <= c["GEO_MID_MILES"] else "far"), "geocode"
        n1, n2 = street_number(addr1), street_number(addr2)
        if n1 is None or n2 is None:
            return "far", "none"
        d = abs(n1 - n2)
        if d <= c["STREET_NEAR"]:
            return "near", "street"
        return ("mid" if d <= c["STREET_MID"] else "far"), "street"

    def _shrink(self, child_std, child_n, parent_std):
        if parent_std is None or parent_std <= 0:
            return child_std
        weight = child_n / (child_n + self.c["BUCKET_STD_SHRINK_K"])
        return weight * child_std + (1.0 - weight) * parent_std

    def _walk(self, levels, global_std):
        """First hit in a lookup chain, its std shrunk toward the next
        level that hits (else the global std). Returns
        (mean, std, level name) or None."""
        for i, (name, filters) in enumerate(levels):
            hit = self.tables[name].lookup(filters)
            if hit is None:
                continue
            mean, std, count = hit
            parent_std = None
            for pname, pfilters in levels[i + 1:]:
                parent = self.tables[pname].lookup(pfilters)
                if parent is not None:
                    parent_std = parent[1]
                    break
            if parent_std is None:
                parent_std = global_std
            return mean, self._shrink(std, count, parent_std), name
        return None

    def first_estimate(self, inspector, total_stops):
        """(mean, std, level) for the day's first stop. The mean is not
        clipped at zero here (the reference clips only transits)."""
        sb = stop_band(total_stops)
        hit = self._walk((("FL1", (("Inspector_ID", inspector), ("SB", sb))),
                          ("FL2", (("Inspector_ID", inspector),)),
                          ("FL3", (("SB", sb),))), self.gFs)
        if hit is None:
            return self.gFm, max(self.gFs, self.c["MIN_FIRST_STD"]), "global"
        return hit[0], max(hit[1], self.c["MIN_FIRST_STD"]), hit[2]

    def transit_estimate(self, inspector, prev_type, addr_from, addr_to, xy_from=None, xy_to=None):
        """(mean, std, level, band, method) for one leg of the route."""
        db, method = self.distance_band(addr_from, addr_to, xy_from, xy_to)
        hit = self._walk((("TL1", (("Inspector_ID", inspector), ("PT", prev_type), ("DB", db))),
                          ("TL2", (("Inspector_ID", inspector), ("DB", db))),
                          ("TL3", (("PT", prev_type), ("DB", db))),
                          ("TL4", (("Inspector_ID", inspector),))), self.gTs)
        floor = self.c["MIN_TRANSIT_STD"]
        if hit is None:
            return max(self.gTm, 0), max(self.gTs, floor), "global", db, method
        return max(hit[0], 0), max(hit[1], floor), hit[2], db, method

    def calibration_params(self, inspector):
        """The inspector's corrections, neutral when absent (Predictor._cal_params)."""
        cal = self.calibration.get(inspector, {})
        z = self.confidence_z
        return {
            "first_offset": float(cal.get("first_stop_offset", 0.0)),
            "drift_offset": float(cal.get("drift_offset", 0.0)),
            "transit_alpha": float(cal.get("per_transit_alpha", 0.0)),
            "transit_offset": float(cal.get("per_transit_offset", 0.0)),
            "var_dampen": float(cal.get("var_dampen", self.c["VARIANCE_DAMPEN"])),
            "load_coef": float(cal.get("load_coef", 0.0)),
            "load_ref": float(cal.get("load_ref", 0.0)),
            "z_early": float(cal.get("z_early", z)),
            "z_late": float(cal.get("z_late", z)),
        }

    # -- The route (Predictor.predict_route) --

    def predict_route(self, stops):
        """Projections for one inspector's stops, already in route order.

        ``stops`` are dicts with "inspector", "site" (the upper-cased
        calculation address), "type" (normalized) and optionally "xy"
        (parse_coords, 6.71). Returns one dict per
        stop with the numbers, the formatted times and which lookup level
        and distance method each estimate used."""
        if not stops:
            return []
        c = self.c
        cal = self.calibration_params(stops[0]["inspector"])  # first stop's inspector (E-11)
        scale = 1.0 + cal["transit_alpha"]
        n_stops = len(stops)
        low_conf = stop_band(n_stops) in self.low_bands
        widen = c["LOW_CONFIDENCE_WIDEN"] if low_conf else 1.0

        mean0_raw, std0_raw, level0 = self.first_estimate(stops[0]["inspector"], n_stops)
        # The floor applies after both offsets, before any transit (its R-007).
        mean0 = max(mean0_raw + cal["first_offset"] + cal["drift_offset"], c["START_MIN"])
        std0 = std0_raw * widen
        results = [{"pred_min": mean0, "pred_sd": std0, "rank": 1, "first_level": level0,
                    "transit_level": None, "distance_band": None, "distance_method": None}]
        cum_var = std0 ** 2
        for rank, stop in enumerate(stops[1:], start=2):
            prev_stop = stops[rank - 2]
            tm, tsd, level, db, method = self.transit_estimate(
                stop["inspector"], prev_stop["type"], prev_stop["site"], stop["site"],
                prev_stop.get("xy"), stop.get("xy"))
            mean = results[-1]["pred_min"] + tm * scale + cal["transit_offset"]
            tsd_eff = tsd * widen
            cum_var += ((tsd_eff * scale) ** 2) * cal["var_dampen"]
            results.append({"pred_min": mean, "pred_sd": math.sqrt(cum_var), "rank": rank,
                            "first_level": None, "transit_level": level,
                            "distance_band": db, "distance_method": method})

        # Daily load: heavier days start earlier, fading over the first
        # LOAD_DECAY_RANKS stops; added after the chain so it does not propagate.
        load_coef = cal["load_coef"]
        if load_coef:
            load_dev = n_stops - cal["load_ref"]
            for p in results:
                w = max(0.0, 1.0 - (p["rank"] - 1) / c["LOAD_DECAY_RANKS"])
                p["pred_min"] += load_coef * load_dev * w

        # Invariants of the output, after every mean adjustment: nothing
        # before START_MIN and never earlier than the stop before (its F-009).
        prev = None
        for p in results:
            p["pred_min"] = max(p["pred_min"], c["START_MIN"])
            if prev is not None and p["pred_min"] < prev:
                p["pred_min"] = prev
            prev = p["pred_min"]

        self._compress_to_end(results)
        for p in results:
            self._window(p, cal, low_conf)
        return results

    def _compress_to_end(self, results):
        """Scale the route into END_MAX when the last stop runs past it."""
        end_max = self.c["END_MAX"]
        if not results or results[-1]["pred_min"] <= end_max:
            return
        f0 = results[0]["pred_min"]
        if f0 >= end_max:
            for p in results:
                p["pred_min"] = end_max
            return
        span = results[-1]["pred_min"] - f0
        if span <= 0:
            return
        k = (end_max - f0) / span
        for p in results:
            p["pred_min"] = f0 + (p["pred_min"] - f0) * k
            p["pred_sd"] *= k

    def _window(self, p, cal, low_conf):
        c = self.c
        early_delta = p["pred_sd"] * cal["z_early"]
        late_delta = p["pred_sd"] * cal["z_late"]
        earliest = max(p["pred_min"] - early_delta, c["EARLIEST_FLOOR"])
        latest = min(p["pred_min"] + late_delta, c["LATEST_CAP"])
        for value in (p["pred_min"], p["pred_sd"], earliest, latest):
            if not math.isfinite(value):
                raise EngineError("non-finite prediction")
        p["earliest_min"] = earliest
        p["latest_min"] = latest
        p["projected"] = format_minutes(p["pred_min"])
        p["earliest"] = format_minutes(earliest)
        p["latest"] = format_minutes(latest)
        p["low_confidence"] = low_conf


# -- A day's routes (plan 9.3) ------------------------------------------------

def parse_route_order(raw):
    """(order, fractional) the way the reference loader reads it, or
    (None, False) when it cannot be read: float(str(value)), then truncation
    toward zero (2.9 -> 2). NaN and infinity are unusable."""
    try:
        value = float(str(raw))
        order = int(value)
    except (ValueError, TypeError, OverflowError):
        return None, False
    return order, value != order


def _stop_inputs(model, row, inspector):
    """Calculation inputs and reasons for one row of a BI inspector."""
    reasons = []
    order, fractional = parse_route_order(row.get("route_order"))
    if order is None:
        reasons.append(REASON_ORDER)
    elif order <= 0:
        # The reference sorts zero/negative orders first. Their Accela
        # meaning (unset? first?) is unverified (Q-2), so never assume one.
        reasons.append(REASON_ORDER_NOT_POSITIVE)
    raw_site = row.get("address")
    site = "" if raw_site is None else str(raw_site).strip().upper()
    if not site or site == "NAN":
        reasons.append(REASON_ADDRESS)
    typ = model.normalize_type(row.get("inspection_type"))
    if typ is None:
        reasons.append(REASON_TYPE)
    category = None
    if typ is not None:
        category = model.category_for(row.get("inspection_category"), inspector, typ)
    return {"order": order, "fractional": fractional, "site": site, "type": typ,
            "category": category, "reasons": reasons, "xy": parse_coords(row.get("x"), row.get("y"))}


def project_day(model, rows):
    """Project every route in one day's rows.

    ``rows`` are the complete day in source order (the order breaks route
    ties, R-RD-7), each a dict with "key" (the composite inspection key),
    "inspector_id", "route_order", "address", "inspection_type" and
    "inspection_category" (raw source values; None when blank), and
    optionally "x" and "y" (Accela's address coordinates, 6.71).

    Every row comes back once (R-EN-5: the whole inspector-day is
    calculated before any display filter). A route with any row it cannot
    calculate gets no times at all (plan 7.2): skipping a stop would
    invent a different workload band and travel leg. Returns
    {"stops": {key: stop}, "routes": [route, ...]} with routes sorted by
    inspector ID and stops in calculation order."""
    groups = {}
    order_seen = []
    stops = {}
    for row in rows:
        key = row["key"]
        if key in stops:
            raise EngineError("duplicate inspection key")
        raw_insp = row.get("inspector_id")
        inspector = "" if raw_insp is None else str(raw_insp).strip().upper()
        stop = {"key": key, "inspector": inspector or None, "position": None,
                "route_order": None, "site": None, "type": None, "category": None,
                "flags": [], "reasons": [], "prediction": None}
        stops[key] = stop
        if not inspector:
            stop["reasons"].append(REASON_UNASSIGNED)
            continue
        if inspector not in groups:
            groups[inspector] = []
            order_seen.append(inspector)
        groups[inspector].append((row, stop))
    routes = [_project_route(model, inspector, groups[inspector]) for inspector in sorted(order_seen)]
    return {"stops": stops, "routes": routes}


def _project_route(model, inspector, members):
    route = {"inspector": inspector, "state": "projected", "stops": [], "flags": [],
             "unknown_inspector": inspector not in model.inspector_categories}
    if not inspector.startswith("BI"):
        route["state"] = "not_projected"
        for _, stop in members:
            stop["reasons"].append(REASON_NOT_MODELED)
            route["stops"].append(stop["key"])
        return route
    prepared = []
    for row, stop in members:
        inputs = _stop_inputs(model, row, inspector)
        stop["route_order"] = inputs["order"]
        stop["site"] = inputs["site"] or None
        stop["type"] = inputs["type"]
        stop["category"] = inputs["category"]
        stop["reasons"].extend(inputs["reasons"])
        if inputs["fractional"]:
            stop["flags"].append("fractional_order")
        prepared.append((inputs, stop))
    usable = [p for p in prepared if p[0]["order"] is not None]
    # Python's sort is stable: equal orders keep source order, as the
    # reference's sorted() keeps sheet order. Unreadable orders go last.
    ordered = sorted(usable, key=lambda p: p[0]["order"]) + [p for p in prepared if p[0]["order"] is None]
    orders = [p[0]["order"] for p in usable]
    if len(set(orders)) != len(orders):
        route["flags"].append("duplicate_orders")
        dupes = set(o for o in orders if orders.count(o) > 1)
        for inputs, stop in usable:
            if inputs["order"] in dupes:
                stop["flags"].append("duplicate_order")
    if len(prepared) == 1:
        route["flags"].append("single_stop")
    for position, (_, stop) in enumerate(ordered, start=1):
        stop["position"] = position
        route["stops"].append(stop["key"])
    if any(p[0]["reasons"] for p in prepared):
        route["state"] = "incomplete"
        for inputs, stop in prepared:
            if not inputs["reasons"]:
                stop["reasons"].append(REASON_ROUTE_INCOMPLETE)
        return route
    calc = [{"inspector": inspector, "site": inputs["site"], "type": inputs["type"], "xy": inputs["xy"],
             "key": stop["key"]} for inputs, stop in ordered]
    for (_, stop), result in zip(ordered, model.predict_route(calc)):
        stop["prediction"] = result
    return route
