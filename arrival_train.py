"""Training the arrival model from approved days, with street-network drives (6.75).

docs/PLAN_INSPECTION_ARRIVALS.md, "Drive time is calculated, never learned
from actual times": an inspector's recorded time marks roughly when they
reached a site. So the time between two recorded visits is split into the
CALCULATED drive (arrival_streets.py, the approved speeds) and the rest,
which is learned: how long a visit of that kind takes that inspector,
including parking, paperwork and short breaks. Recorded times train only:

  * the first visit's time, by inspector and how many visits the day has
    (the model lab's FL tables, same minimum counts);
  * the time at a site before leaving for the next one, by inspector and
    the inspection type there (gap minus calculated drive);
  * the projection window (how far actual times fall from the projection,
    fitted so about three in four land inside, the model lab's 1.15 z).

Only days the maintainer approved and that still match their fingerprint
are read, and only the stops arrival_actuals.training_stops keeps. Stops
added during the day count: they are how the day went.

`evaluate` holds out the most recent approved days, trains on the rest and
scores both this model and the published pack on the held-out days, each
projecting the recorded order of visits (the route sheet is the plan; the
results are what happened). Nothing is published here: the published pack
keeps serving staff until the maintainer decides.

Stdlib only; never prints (arrival_admin.py reports).
"""

import math

import arrival_actuals
import arrival_engine
import arrival_streets

FORMAT = "DashboardStreetModel"
SCHEMA = 2
SCHEMAS = (1, 2)             # 1: 6.76 packs, still read and run exactly as before

# The model lab's operating rules, unchanged (core/domain.py, core/tuning.py).
# Schema 1 packs carry exactly these.
SETTINGS_V1 = {
    "START_MIN": 480,          # 8:00 AM: no projection earlier
    "END_MAX": 915,            # 3:15 PM: a route running later is compressed into the day
    "EARLIEST_FLOOR": 480,
    "LATEST_CAP": 975,         # 4:15 PM
    "MIN_FIRST_STD": 15.0,
    "MIN_SITE_STD": 5.0,
    "VARIANCE_DAMPEN": 0.7,
    "SHRINK_K": 8.0,           # bucket spread shrunk toward its parent: n / (n + k)
    "MAX_GAP": 120,            # the lab's TRANSIT_MAX: a longer gap is lunch, a meeting or the office
    "MIN_SITE": -15.0,         # a visit "shorter" than this means the times are off; left out
    "COVERAGE": 0.75,          # share of actual times the window should hold
    "LOW_CONFIDENCE_BANDS": ["1-5"],
    "LOW_CONFIDENCE_WIDEN": 1.5,
}

# Schema 2 (6.77): two day rules are fitted on the training days instead of
# fixed. The first city run (6.76, 2026-12-13) projected 17 minutes early on
# average over ten held-out days. Two fixed rules pull projections early:
#   * site times are learned only from gaps the trainer can split (under
#     MAX_GAP, with coordinates, ...), so lunch, long meetings and visits
#     without coordinates never reach a table, and every leg comes out short;
#   * the lab's fixed 3:15 PM end compressed any longer route into the day,
#     although recorded days often run to 3:30-3:45 PM.
# "leg_extra" is extra time per leg (minutes) and "end_max" the end-of-day
# compression point (one of END_MAX_CHOICES): both chosen for the lowest
# average error on the training days, measured the way the morning board
# projects (route-sheet visits only: inspections added during the day are
# unknown at 8 AM but still take time). fit_day_rules says why.
SETTINGS = dict(SETTINGS_V1, END_MAX_CHOICES=[915, 930, 945, 960, 975], LEG_EXTRA_LIMIT=30.0)

MIN_COUNTS = {"FL1": 3, "FL2": 1, "FL3": 3, "SL1": 5, "SL2": 3, "SL3": 5}
MAD_K, MAD_SCALE, MAD_MIN = 2.5, 1.4826, 5
TABLE_KEYS = {"FL1": ("inspector", "band"), "FL2": ("inspector",), "FL3": ("band",),
              "SL1": ("inspector", "type"), "SL2": ("inspector",), "SL3": ("type",)}


def type_key(raw):
    """One inspection type spelling: trimmed, single spaces, upper case.
    The route sheet and the results read the same Accela field."""
    return " ".join(str(raw or "").split()).upper()


def day_visits(rows):
    """{inspector: [visit, ...]} in recorded time order for one day's rows:
    only BI inspectors (the modelled ones), only the stops training keeps,
    and stops recorded at the same minute at one site counted once."""
    out = {}
    for who, stops in arrival_actuals.visits_by_inspector(rows).items():
        if not who.startswith("BI"):
            continue
        visits = []
        for stop in stops:
            visits.append({"minutes": stop["minutes"], "type": type_key(stop["type"]),
                           "raw_type": stop["type"], "address": stop["address"],
                           "xy": arrival_engine.parse_coords(stop["x"], stop["y"]),
                           "routed": arrival_actuals._order_number(stop["route_order"]) is not None, "stop": stop})
        out[who] = visits
    return out


def site_groups(stops):
    """Consecutive inspections at one address form one arrival. Used for
    board stops (site/key) and recorded visits (address/stop) alike."""
    groups = []
    for stop in stops:
        site = arrival_engine.address_key(stop.get("site") or stop.get("address") or "")
        if groups and site and site != "NAN" and site == groups[-1][0]:
            groups[-1][1].append(stop)
        else:
            groups.append((site, [stop]))
    return groups


def inspection_number(stop):
    return stop.get("key", "").rsplit("|", 1)[-1] or stop.get("stop", stop).get("inspection", "")


def representative(members):
    """Use the same task type and coordinates as the deployed board."""
    def order(stop):
        number = inspection_number(stop)
        return (0, int(number)) if number.isdecimal() else (1, number)
    return min(members, key=order)


def site_visits(visits):
    """Use the first entered minute at each site. Time between tasks there
    belongs to the visit, never to a trip to the same site."""
    return [dict(representative(group), minutes=group[0]["minutes"])
            for _site, group in site_groups(visits)]


def samples(days, street_map):
    """(first, site, drives, counts) from [(day, {inspector: visits})]."""
    first, site, drives = [], [], []
    counts = {"gaps": 0, "long_gap": 0, "no_coordinates": 0, "off_map": 0, "too_short": 0,
              "slowdown_ambiguous": 0}
    for day, visits_by in days:
        for who, visits in visits_by.items():
            if not visits:
                continue
            # Match the morning board's load band and first arrival target.
            # Keep all visits for learning gaps, including added work.
            board = board_visits(visits)
            visits = site_visits(visits)
            planned = site_visits(board) if board else visits
            first.append({"inspector": who, "band": arrival_engine.stop_band(len(planned)),
                          "value": float(planned[0]["minutes"]), "day": day})
            for a, b in zip(visits, visits[1:]):
                counts["gaps"] += 1
                gap = b["minutes"] - a["minutes"]
                if gap > SETTINGS["MAX_GAP"]:
                    counts["long_gap"] += 1
                    continue
                if a["xy"] is None or b["xy"] is None:
                    counts["no_coordinates"] += 1
                    continue
                base = street_map.drive(a["xy"], b["xy"], None)
                if base is None:
                    counts["off_map"] += 1
                    continue
                trip = arrival_streets.trip_arriving_at(base, b["minutes"])
                if trip is None:
                    counts["slowdown_ambiguous"] += 1
                    continue
                left = gap - trip.minutes
                if left < SETTINGS["MIN_SITE"]:
                    counts["too_short"] += 1
                    continue
                drives.append(trip.minutes)
                site.append({"inspector": who, "type": a["type"], "value": left, "day": day})
    return first, site, drives, counts


def _median(values):
    values = sorted(values)
    n = len(values)
    if not n:
        return None
    return values[n // 2] if n % 2 else (values[n // 2 - 1] + values[n // 2]) / 2.0


def _quantile(values, q):
    values = sorted(values)
    if not values:
        return None
    pos = q * (len(values) - 1)
    lo = int(math.floor(pos))
    hi = min(lo + 1, len(values) - 1)
    return values[lo] + (values[hi] - values[lo]) * (pos - lo)


def robust_stats(values, min_std):
    """(mean, std, count) the model lab's way: the mean of everything (atypical
    days included), the spread after trimming points beyond 2.5 scaled MADs
    from the median (normal-day spread), never below min_std."""
    n = len(values)
    mean = sum(values) / n
    keep = list(values)
    if n >= MAD_MIN:
        med = _median(values)
        mad = _median([abs(v - med) for v in values])
        if mad > 0:
            trimmed = [v for v in values if abs(v - med) <= MAD_K * MAD_SCALE * mad]
            if len(trimmed) >= 2:
                keep = trimmed
    if len(keep) > 1:
        m = sum(keep) / len(keep)
        std = math.sqrt(sum((v - m) ** 2 for v in keep) / (len(keep) - 1))
    else:
        std = 20.0
    return mean, max(std, min_std), n


def _table(rows, keys, min_count, min_std):
    groups = {}
    for r in rows:
        groups.setdefault("|".join(r[k] for k in keys), []).append(r["value"])
    out = {}
    for key, values in groups.items():
        if len(values) >= min_count:
            mean, std, n = robust_stats(values, min_std)
            out[key] = [round(mean, 3), round(std, 3), n]
    return out


def build(first, site, drives, trained_on):
    """The model dict from training samples; window z still neutral."""
    _need_samples(first, site)
    fmean, fstd, fn = robust_stats([r["value"] for r in first], SETTINGS["MIN_FIRST_STD"])
    smean, sstd, sn = robust_stats([r["value"] for r in site], SETTINGS["MIN_SITE_STD"])
    tables = {}
    for name, keys in TABLE_KEYS.items():
        rows, floor = (first, SETTINGS["MIN_FIRST_STD"]) if name.startswith("F") else (site, SETTINGS["MIN_SITE_STD"])
        tables[name] = _table(rows, keys, MIN_COUNTS[name], floor)
    return {
        "format": FORMAT, "schema": SCHEMA, "settings": dict(SETTINGS),
        "drive_settings": arrival_streets.settings(),
        "globals": {"first": [round(fmean, 3), round(fstd, 3), fn], "site": [round(smean, 3), round(sstd, 3), sn],
                    "drive_fallback": round(_median(drives) if drives else 10.0, 3),
                    "z_early": 1.15, "z_late": 1.15,
                    "leg_extra": 0.0, "end_max": SETTINGS["END_MAX"]},
        "tables": tables,
        "trained_on": trained_on,
    }


def _need_samples(first, site):
    if len(first) < 5 or len(site) < 20:
        raise arrival_actuals.ApprovalError(
            "Too few usable visits to train (%d first visits, %d visits followed by another). "
            "Approve more days first." % (len(first), len(site)))


class StreetModel(object):
    """Projections from a model dict and the street map."""

    def __init__(self, model, street_map):
        self.m = model
        self.s = model["settings"]
        self.streets = street_map
        g = model["globals"]
        # Schema 1 has neither: no extra time per leg, the lab's fixed end.
        self.leg_extra = g.get("leg_extra", 0.0)
        self.end_max = g.get("end_max", self.s["END_MAX"])

    def _walk(self, levels, glob, floor):
        tables = self.m["tables"]
        for i, (name, key) in enumerate(levels):
            hit = tables[name].get(key)
            if hit is None:
                continue
            parent = glob[1]
            for pname, pkey in levels[i + 1:]:
                if pkey in tables[pname]:
                    parent = tables[pname][pkey][1]
                    break
            w = hit[2] / (hit[2] + self.s["SHRINK_K"])
            return hit[0], max(w * hit[1] + (1 - w) * parent, floor), name
        return glob[0], max(glob[1], floor), "global"

    def first(self, inspector, n):
        band = arrival_engine.stop_band(n)
        return self._walk((("FL1", inspector + "|" + band), ("FL2", inspector), ("FL3", band)),
                          self.m["globals"]["first"], self.s["MIN_FIRST_STD"])

    def site(self, inspector, typ):
        return self._walk((("SL1", inspector + "|" + typ), ("SL2", inspector), ("SL3", typ)),
                          self.m["globals"]["site"], self.s["MIN_SITE_STD"])

    def drive(self, a, b, clock):
        leg = self.travel(a, b, clock)
        return leg["travel_minutes"], "streets" if leg["method"] == "road_network" else "fallback"

    def travel(self, a, b, clock):
        trip = self.streets.drive(a, b, clock) if a is not None and b is not None else None
        minutes = trip.minutes if trip is not None else self.m["globals"]["drive_fallback"]
        return {"method": "road_network" if trip is not None else "drive_fallback",
                "travel_minutes": minutes, "transition_minutes": arrival_streets.TRIP_ALLOWANCE_MINUTES,
                "drive_minutes": max(0.0, minutes - arrival_streets.TRIP_ALLOWANCE_MINUTES),
                "road_feet": trip.road_feet if trip is not None else None}

    def predict(self, inspector, stops, z=None, compress=True):
        """[(minutes, sd, earliest, latest)] for stops in order; each stop a
        dict with "type" (type_key) and "xy" (or None)."""
        groups = site_groups(stops)
        inputs = [representative(g) for _site, g in groups]
        predictions = self.predict_with_legs(inspector, inputs, z, compress)[0]
        # Keep each eligible recorded observation for paired scoring.
        return [p for p, (_site, group) in zip(predictions, groups) for _ in group]

    def predict_with_legs(self, inspector, stops, z=None, compress=True, anchor=None, total=None):
        """The same projections plus travel provenance for the staff API.
        Each transition appears exactly once, including fallback legs.

        ``anchor`` (6.78, live progress): the inspector's latest recorded
        visit today, {"minutes", "type", "xy"}. The stops then follow it
        (its learned site time, then the drive) instead of the first-visit
        table, and their spread grows from zero at the anchor. ``total`` is
        the whole route's size, which sets the low-confidence band.
        """
        s = self.s
        n = len(stops)
        if not n:
            return [], []
        size = total or n
        widen = s["LOW_CONFIDENCE_WIDEN"] if arrival_engine.stop_band(size) in s["LOW_CONFIDENCE_BANDS"] else 1.0
        if anchor is None:
            mean, sd, _level = self.first(inspector, size)
            mean = max(mean, s["START_MIN"])
            var = (sd * widen) ** 2
            chain = stops
        else:
            mean, var = float(anchor["minutes"]), 0.0
            chain = [anchor] + list(stops)
        out = [[mean, math.sqrt(var)]]
        legs = [None]
        for prev, stop in zip(chain, chain[1:]):
            smean, ssd, _level = self.site(inspector, prev["type"])
            leave = out[-1][0] + max(smean + self.leg_extra, 0.0)
            leg = self.travel(prev["xy"], stop["xy"], leave)
            minutes = leg["travel_minutes"]
            legs.append(leg)
            var += ((ssd * widen) ** 2) * s["VARIANCE_DAMPEN"]
            out.append([max(leave + minutes, out[-1][0]), math.sqrt(var)])
        end = self.end_max
        # The fitted finish and window cap describe a morning plan. Once
        # anchored, preserve the actual clock, all site and travel minutes
        # and their uncertainty, even one minute before the planned finish.
        if anchor is None and compress and out[-1][0] > end:
            f0 = out[0][0]
            if f0 < end:
                k = (end - f0) / (out[-1][0] - f0)
                for p in out:
                    p[0] = f0 + (p[0] - f0) * k
                    p[1] *= k
            else:
                for p in out:
                    p[0] = end
        if anchor is not None:
            out, legs = out[1:], legs[1:]
        ze, zl = z or (self.m["globals"]["z_early"], self.m["globals"]["z_late"])
        windows = []
        earliest_trip = mean
        for (center, sd), leg in zip(out, legs):
            lower, upper = center - sd * ze, center + sd * zl
            if anchor is None:
                upper = min(upper, s["LATEST_CAP"])
            else:
                # Even with zero site work, the route still entails travel.
                earliest_trip += leg["travel_minutes"]
                lower = max(lower, earliest_trip)
            windows.append((center, sd, min(max(lower, s["EARLIEST_FLOOR"]), center), max(upper, center)))
        return windows, legs


def board_visits(visits):
    """The visits the morning board would project: those on the route sheet
    (a route order), in recorded order. Inspections added during the day are
    unknown at 8 AM; their time shows up as later arrivals for the rest."""
    return [v for v in visits if v["routed"]]


def _board_days(days):
    for _day, visits_by in days:
        for who, visits in visits_by.items():
            board = board_visits(visits)
            if board:
                yield who, board


def _board_mae(model, street_map, boards):
    sm = StreetModel(model, street_map)
    total, count = 0.0, 0
    for who, inputs, groups in boards:
        projections, _legs = sm.predict_with_legs(who, inputs, z=(0.0, 0.0))
        for prediction, (_site, members) in zip(projections, groups):
            for visit in members:
                total += abs(prediction[0] - visit["minutes"])
                count += 1
    return total / count


def fit_day_rules(model, street_map, days):
    """Set globals leg_extra and end_max from the training days (schema 2):
    the values that give the lowest average error on the training days'
    route-sheet visits, as the morning board projects them.

    leg_extra is a whole number of minutes from -10 to LEG_EXTRA_LIMIT;
    end_max one of END_MAX_CHOICES; two rounds, one rule at a time (ties go
    to the smaller value). Lowest average error, not zero bias, on purpose:
    on a synthetic rehearsal (2026-12-13) fitting the mean leg residual
    removed the bias but made the typical error worse, because delays are
    lopsided (most days run to plan, a few lose an hour to added work or a
    meeting). The window carries those late days."""
    g = model["globals"]
    s = model["settings"]
    g["leg_extra"], g["end_max"] = 0.0, max(s["END_MAX_CHOICES"])
    # Every trial uses the same stops. Normalize each address and choose
    # each site's representative once, outside the parameter search.
    boards = []
    for who, visits in _board_days(days):
        groups = site_groups(visits)
        boards.append((who, [representative(g) for _site, g in groups], groups))
    if not boards:
        g["end_max"] = s["END_MAX"]
        return model
    choices = {"leg_extra": [float(x) for x in range(-10, int(s["LEG_EXTRA_LIMIT"]) + 1)],
               "end_max": list(s["END_MAX_CHOICES"])}
    for _round in range(2):
        for rule in ("leg_extra", "end_max"):
            best = None
            for value in choices[rule]:
                g[rule] = value
                key = (round(_board_mae(model, street_map, boards), 6), value)
                if best is None or key < best:
                    best = key
            g[rule] = best[1]
    return model


def fit_window(model, street_map, days):
    """Set z_early / z_late so SETTINGS["COVERAGE"] of the training days'
    actual times fall inside the window, split evenly above and below.
    Measured on route-sheet visits, as the board projects them."""
    sm = StreetModel(model, street_map)
    ratios = []
    for who, visits in _board_days(days):
        for v, p in zip(visits, sm.predict(who, visits, z=(0.0, 0.0))):
            if p[1] > 0:
                ratios.append((v["minutes"] - p[0]) / p[1])
    if len(ratios) >= 20:
        tail = (1.0 - SETTINGS["COVERAGE"]) / 2.0
        model["globals"]["z_early"] = round(max(0.0, -_quantile(ratios, tail)), 3)
        model["globals"]["z_late"] = round(max(0.0, _quantile(ratios, 1.0 - tail)), 3)
    return model


def train(days, street_map):
    """A fitted model from [(day, {inspector: visits})] (oldest first)."""
    first, site, drives, counts = samples(days, street_map)
    model = build(first, site, drives, {"days": [d for d, _v in days], "first_visits": len(first),
                                        "site_visits": len(site), "gaps": counts})
    fit_day_rules(model, street_map, days)
    return fit_window(model, street_map, days)


# -- Scoring -------------------------------------------------------------------

def empty_score():
    return {"stops": 0, "abs": [], "signed": 0.0, "inside": 0, "first_abs": [], "routes": 0, "added": 0}


def add_score(score, visits, predictions, routed_only=False):
    score["routes"] += int(not routed_only or any(v["routed"] for v in visits))
    for i, (v, p) in enumerate(zip(visits, predictions)):
        if not v["routed"]:
            score["added"] += 1
            if routed_only:
                continue
        err = p[0] - v["minutes"]
        score["stops"] += 1
        score["abs"].append(abs(err))
        score["signed"] += err
        if p[2] <= v["minutes"] <= p[3]:
            score["inside"] += 1
        if i == 0:
            score["first_abs"].append(abs(err))


def summary(score):
    """Plain numbers for a score: mean and median absolute error (minutes),
    share within 15 and 30 minutes, share inside the window, bias (positive
    = projected later than actual), first-stop mean error."""
    n = score["stops"]
    if not n:
        return None
    return {"stops": n, "routes": score["routes"], "added": score["added"],
            "mae": sum(score["abs"]) / n, "median": _median(score["abs"]),
            "within15": sum(1 for e in score["abs"] if e <= 15) / float(n),
            "within30": sum(1 for e in score["abs"] if e <= 30) / float(n),
            "inside": score["inside"] / float(n), "bias": score["signed"] / n,
            "first_mae": sum(score["first_abs"]) / len(score["first_abs"]) if score["first_abs"] else None}


def pack_predictions(pack_model, who, visits):
    """The published pack's projections for the recorded order of visits, or
    None when it cannot project them (a type it cannot read)."""
    stops = []
    for v in visits:
        typ = pack_model.normalize_type(v["raw_type"])
        site = (v["address"] or "").strip().upper()
        if typ is None or not site or site == "NAN":
            return None
        stops.append({"inspector": who, "key": inspection_number(v), "site": site, "type": typ, "xy": v["xy"]})
    return [(r["pred_min"], r["pred_sd"], r["earliest_min"], r["latest_min"])
            for r in pack_model.predict_route(stops)]


def evaluate(days, street_map, holdout, pack_model=None):
    """Train on all but the last `holdout` days and score both models on
    those. Returns {"model", "train_days", "test_days", "street", "pack"}
    where street/pack are summary() dicts over the same inspector-days (a
    route the pack cannot project is left out of both, so they compare)."""
    empty_days = [d for d, by in days if not any(by.values())]
    days = [(d, by) for d, by in days if any(by.values())]
    if holdout < 1 or len(days) <= holdout:
        raise arrival_actuals.ApprovalError(
            "Hold out fewer days than are approved (%d usable approved days)." % len(days))
    train_part, test_part = days[:-holdout], days[-holdout:]
    model = train(train_part, street_map)
    sm = StreetModel(model, street_map)
    street, pack, all_street = empty_score(), empty_score(), empty_score()
    routed_street, routed_pack = empty_score(), empty_score()
    board_street, board_pack = empty_score(), empty_score()
    coverage = {"empty_days": empty_days, "pack_unprojectable_routes": 0, "pack_unprojectable_stops": 0}
    paired_inspectors = set()
    for _day, visits_by in test_part:
        for who in sorted(visits_by):
            visits = visits_by[who]
            if not visits:
                continue
            ours = sm.predict(who, visits)
            add_score(all_street, visits, ours)
            # As the morning board projects: route-sheet visits only, so
            # time spent on inspections added during the day is not known.
            board = board_visits(visits)
            board_theirs = pack_predictions(pack_model, who, board) if pack_model is not None and board else None
            if board and (pack_model is None or board_theirs is not None):
                add_score(board_street, board, sm.predict(who, board))
                if board_theirs is not None:
                    add_score(board_pack, board, board_theirs)
            theirs = None
            if pack_model is not None:
                theirs = pack_predictions(pack_model, who, visits)
                if theirs is None:
                    coverage["pack_unprojectable_routes"] += 1
                    coverage["pack_unprojectable_stops"] += len(visits)
                    continue
                add_score(pack, visits, theirs)
                add_score(routed_pack, visits, theirs, routed_only=True)
            add_score(street, visits, ours)
            add_score(routed_street, visits, ours, routed_only=True)
            if any(v["routed"] for v in visits):
                paired_inspectors.add(who)
    coverage["paired_inspectors"] = sorted(paired_inspectors)
    return {"model": model, "train_days": [d for d, _v in train_part], "test_days": [d for d, _v in test_part],
            "street": summary(street), "pack": summary(pack) if pack_model is not None else None,
            "routed_street": summary(routed_street),
            "routed_pack": summary(routed_pack) if pack_model is not None else None,
            "all_street": summary(all_street), "coverage": coverage,
            "board_street": summary(board_street),
            "board_pack": summary(board_pack) if pack_model is not None else None}


def train_all(days, street_map):
    """The final model on every usable day (the scored holdout included),
    for `train --refit`: scored first, then refitted on everything."""
    return train([(d, by) for d, by in days if any(by.values())], street_map)
