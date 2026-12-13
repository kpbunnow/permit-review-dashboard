"""Checked street-model packs and the staff prediction adapter (6.76).

One immutable JSON pack contains learned site times, the street map and the
written drive settings. Its checksum/last-good copy therefore covers them
together. Old combined-transit reference packs keep their original engine;
they are never relabelled as learned site time. No I/O during prediction.
"""

import datetime
import hashlib
import json
import math
import re

import arrival_engine
import arrival_streets
import arrival_train

FORMAT = "DashboardStreetArrivalModel"
ENGINE_CONTRACT = "arrival-street-engine-v1"
NORMALIZATION_CONTRACT = "arrival-street-input-v1"
MAX_BYTES = 24 * 1024 * 1024
MAX_TABLE_ROWS = 5000
# "recorded-order-holdout": the exported tables are those scored on the
# held-out days. "holdout-then-refit" (6.77, train --refit): scored the same
# way, then refitted on every approved day, the held-out ones included, so the
# staff model uses the most recent weeks; its scores describe the scored fit.
VALIDATION_METHODS = ("recorded-order-holdout", "holdout-then-refit")


def canonical(obj):
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=True, allow_nan=False).encode("ascii")


def digest(obj):
    return hashlib.sha256(canonical(obj)).hexdigest()


def _need(ok):
    if not ok:
        raise ValueError("The street model is invalid or needs a different dashboard. Export it again with this version.")


def _keys(obj, keys):
    _need(isinstance(obj, dict) and set(obj) == set(keys))


def _number(x, low, high):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x) and low <= x <= high


def _text(x, limit=200):
    return isinstance(x, str) and 0 < len(x) <= limit


def _hash(x):
    return isinstance(x, str) and re.fullmatch(r"[0-9a-f]{64}", x) is not None


def _day(x):
    if not isinstance(x, str) or re.fullmatch(r"\d{4}-\d{2}-\d{2}", x) is None:
        return False
    try:
        datetime.date.fromisoformat(x)
        return True
    except ValueError:
        return False


def validate(pack):
    """Strict, bounded data-only format; raises a safe ValueError."""
    _keys(pack, ("format", "schema", "engine_contract", "normalization_contract", "model_version",
                 "base_fingerprint", "provenance", "model", "map", "map_sha256",
                 "drive_settings", "inspector_categories", "validation", "input_fingerprints"))
    _need(pack["format"] == FORMAT and type(pack["schema"]) is int and pack["schema"] == 1)
    _need(pack["engine_contract"] == ENGINE_CONTRACT and pack["normalization_contract"] == NORMALIZATION_CONTRACT)
    _need(isinstance(pack["model_version"], str) and re.fullmatch(r"[A-Za-z0-9.-]{1,32}", pack["model_version"]) is not None)
    _need(_hash(pack["base_fingerprint"]) and _hash(pack["map_sha256"]))
    # A different speed/transition policy requires retraining, not a runtime
    # reinterpretation of learned site durations from another policy.
    _need(pack["drive_settings"] == arrival_streets.settings())
    _need(canonical(pack["drive_settings"]) == canonical(arrival_streets.settings()))
    _need(digest(pack["map"]) == pack["map_sha256"])
    arrival_streets.parse_map(canonical(pack["map"]), build=False)
    p = pack["provenance"]
    _keys(p, ("exported_at", "calibrated_through", "code_sha256", "approvals_sha256", "source_query_sha256"))
    _need(_day(p["calibrated_through"]) and _hash(p["code_sha256"]) and _hash(p["approvals_sha256"]))
    _need(_hash(p["source_query_sha256"]))
    _need(isinstance(p["exported_at"], str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z", p["exported_at"]) is not None)
    datetime.datetime.fromisoformat(p["exported_at"])
    m = pack["model"]
    _keys(m, ("format", "schema", "settings", "drive_settings", "globals", "tables", "trained_on"))
    _need(m["format"] == arrival_train.FORMAT and type(m["schema"]) is int and m["schema"] in arrival_train.SCHEMAS)
    # Schema 1 (6.76) packs keep running exactly as exported: the lab's
    # fixed rules, no fitted day rules. Schema 2 (6.77) adds the two.
    v1 = m["schema"] == 1
    _need(canonical(m["settings"]) == canonical(arrival_train.SETTINGS_V1 if v1 else arrival_train.SETTINGS)
          and canonical(m["drive_settings"]) == canonical(pack["drive_settings"]))
    g = m["globals"]
    base = ("first", "site", "drive_fallback", "z_early", "z_late")
    _keys(g, base if v1 else base + ("leg_extra", "end_max"))
    if not v1:
        limit = arrival_train.SETTINGS["LEG_EXTRA_LIMIT"]
        _need(_number(g["leg_extra"], -limit, limit))
        _need(type(g["end_max"]) is int and g["end_max"] in arrival_train.SETTINGS["END_MAX_CHOICES"])
    def stats(v):
        _need(isinstance(v, list) and len(v) == 3 and _number(v[0], -1440, 2880)
              and _number(v[1], 0, 1440) and type(v[2]) is int and 1 <= v[2] <= 10 ** 7)
    stats(g["first"])
    stats(g["site"])
    _need(_number(g["drive_fallback"], arrival_streets.TRIP_ALLOWANCE_MINUTES, 1440))
    _need(_number(g["z_early"], 0, 100) and _number(g["z_late"], 0, 100))
    _keys(m["tables"], arrival_train.TABLE_KEYS)
    for name, table in m["tables"].items():
        _need(isinstance(table, dict) and len(table) <= MAX_TABLE_ROWS)
        for key, value in table.items():
            _need(_text(key, 400) and key == key.strip().upper()
                  and len(key.split("|")) == len(arrival_train.TABLE_KEYS[name]))
            stats(value)
    t = m["trained_on"]
    _keys(t, ("days", "first_visits", "site_visits", "gaps"))
    _need(isinstance(t["days"], list) and 1 <= len(t["days"]) <= 20000
          and all(_day(d) for d in t["days"]) and sorted(set(t["days"])) == t["days"])
    for n in ("first_visits", "site_visits"):
        _need(type(t[n]) is int and 0 < t[n] <= 10 ** 8)
    _keys(t["gaps"], ("gaps", "long_gap", "no_coordinates", "off_map", "too_short", "slowdown_ambiguous"))
    _need(all(type(v) is int and 0 <= v <= 10 ** 8 for v in t["gaps"].values()))
    cats = pack["inspector_categories"]
    _need(isinstance(cats, dict) and len(cats) <= 500)
    _need(all(_text(k, 32) and k == k.strip().upper() and _text(v, 40) for k, v in cats.items()))
    v = pack["validation"]
    _keys(v, ("method", "fidelity", "date_from", "date_to", "days", "samples", "inspectors", "coverage", "bias", "mae"))
    _need(v["method"] in VALIDATION_METHODS and v["fidelity"] == "directional")
    _need(_day(v["date_from"]) and _day(v["date_to"]) and v["date_from"] <= v["date_to"]
          and p["calibrated_through"] == t["days"][-1])
    if v["method"] == "recorded-order-holdout":
        # The exported tables are exactly those scored: trained before the holdout.
        _need(t["days"][-1] < v["date_from"])
    else:
        # Scored on the holdout first, then refitted on every day including it.
        _need(not v1 and set(v["days"]) <= set(t["days"]))
    _need(type(v["samples"]) is int and 0 < v["samples"] <= 10 ** 8
          and type(v["inspectors"]) is int and 0 < v["inspectors"] <= 500)
    _need(_number(v["coverage"], 0, 1) and _number(v["mae"], 0, 2880) and _number(v["bias"], -2880, 2880))
    _need(isinstance(v["days"], list) and 1 <= len(v["days"]) <= 20000
          and all(_day(d) for d in v["days"]) and sorted(set(v["days"])) == v["days"]
          and v["days"][0] == v["date_from"] and v["days"][-1] == v["date_to"])
    inputs = pack["input_fingerprints"]
    _keys(inputs, set(t["days"]) | set(v["days"]))
    for item in inputs.values():
        _need(isinstance(item, list) and len(item) == 2 and type(item[0]) is int
              and 0 <= item[0] <= 10 ** 7 and _hash(item[1]))
    _need(pack["base_fingerprint"] == digest(inputs))


class Model:
    """Adapter for the existing complete-day service and stop envelope."""

    engine_contract = ENGINE_CONTRACT
    normalization_contract = NORMALIZATION_CONTRACT

    def __init__(self, pack):
        self.inspector_categories = pack["inspector_categories"]
        self.streets = arrival_streets.parse_map(canonical(pack["map"]))
        self.model = arrival_train.StreetModel(pack["model"], self.streets)

    def normalize_type(self, raw):
        value = arrival_train.type_key(raw)
        return value if value and value != "NAN" else None

    def category_for(self, raw, inspector, _typ):
        return str(raw or "").strip() or self.inspector_categories.get(inspector)

    def predict_route(self, stops):
        return self._route(stops)

    def predict_route_from(self, anchor, stops, total):
        """6.78 live progress: the remaining ``stops`` (same shape as
        predict_route's) projected from the inspector's latest recorded
        visit today, ``anchor`` = {"minutes", "type", "xy"}, instead of the
        morning's first-visit time. ``total`` is the whole route's size."""
        return self._route(stops, anchor, total)

    @staticmethod
    def _groups(stops):
        # The board keeps one row per inspection, while training learns
        # visits. Consecutive inspections at the same address share an
        # arrival: no invented drive/transition between tasks at one site.
        groups = []
        for s in stops:
            site = arrival_engine.address_key(s.get("site") or "")
            if groups and site and site == groups[-1][0]:
                groups[-1][1].append(s)
            else:
                groups.append((site, [s]))
        return groups

    def visit_count(self, stops):
        return len(self._groups(stops))

    def _route(self, stops, anchor=None, total=None):
        if not stops:
            return []
        groups = self._groups(stops)
        def representative(members):
            def order(s):
                number = s.get("key", "").rsplit("|", 1)[-1]
                return (0, int(number)) if number.isdecimal() else (1, number)
            return min(members, key=order)
        inputs = [{"type": representative(g)["type"], "xy": representative(g).get("xy")} for _site, g in groups]
        size = len(inputs) if total is None else total
        same_site = anchor is not None and groups[0][0] and groups[0][0] == anchor.get("site")
        predictions, legs = self.model.predict_with_legs(stops[0]["inspector"], inputs[1:] if same_site else inputs,
                                                         anchor=anchor, total=size)
        if same_site:
            # One entered result at this site already anchors the visit.
            # Other tasks there have no new drive or site-time before them.
            at = float(anchor["minutes"])
            predictions.insert(0, (at, 0.0, at, at))
            legs.insert(0, None)
        first_level = None if anchor is not None else self.model.first(stops[0]["inspector"], size)[2]
        out = []
        for i, (p, leg, (_site, members)) in enumerate(zip(predictions, legs, groups)):
            row = {"pred_min": p[0], "pred_sd": p[1], "earliest_min": p[2], "latest_min": p[3],
                   "projected": arrival_engine.format_minutes(p[0]), "earliest": arrival_engine.format_minutes(p[2]),
                   "latest": arrival_engine.format_minutes(p[3]), "rank": i + 1,
                   "low_confidence": arrival_engine.stop_band(size) in self.model.s["LOW_CONFIDENCE_BANDS"],
                   "first_level": first_level if i == 0 else None, "transit_level": None,
                   "distance_band": None, "distance_method": None if leg is None else leg["method"]}
            if leg is not None:
                row.update(leg)
                row.pop("method")
            for j, _stop in enumerate(members):
                item = dict(row, rank=len(out) + 1)
                if j:
                    item["distance_method"] = None
                    for field in ("travel_minutes", "transition_minutes", "drive_minutes", "road_feet"):
                        item.pop(field, None)
                out.append(item)
        return out
