"""Prediction accuracy calibration (7.24, roadmap INSP3): a maintainer's report.

Where do arrival estimates run early or late, and would a candidate model
guide staff better than the one they see? This compares the published model
("current") with a candidate trained only on the earlier approved days, both
replaying the same held-out days, scored before any refit (`train --refit`
is a separate, later step). Nothing is published or activated here:
activation needs its own approval (`arrival_admin.py activate`).

  * Replays. The primary replay is the routed visits (those with a route
    order) in recorded order: the closest replay of the morning route sheet.
    The all-visit replay (added inspections too) is reported separately.
    Both are replays of what happened, not what staff saw: only the original
    snapshots (each computer's arrival_history folder) can show that.
  * The three-minute transition per leg (arrival_streets.
    TRIP_ALLOWANCE_MINUTES) is the baseline and is not tuned here; the
    report states it and flags any other value.
  * Numbers, overall and by trade, time of day and route position: sample
    size, mean, median and 90th-percentile absolute error (minutes), signed
    bias (predicted minus actual: positive means projected later than the
    inspector arrived), window width and the share inside the window.
  * Exclusions and coverage are counted; days or routes without original
    route orders and groups under the small-sample size are flagged.
  * The training and held-out days never overlap (checked, not assumed).
  * The decision is "keep", "change" or "insufficient_evidence", against
    thresholds the maintainer and source owner agree (THRESHOLDS; pass the
    agreed ones). "change" only says the candidate met them.

Reproducible: the report has no clock time, its JSON is canonical, and
`report_hash` covers everything else, including the pinned inputs (each
day's approval fingerprint, the street map and the published pack hashes).

Pure and standard library only; never prints (arrival_admin.py reports).
"""

import hashlib
import json

import arrival_engine
import arrival_review
import arrival_streets
import arrival_train

FORMAT = "DashboardArrivalCalibration"
SCHEMA = 1

# Defaults until the maintainer and source owner agree real ones
# (docs/ROADMAP.md INSP3: "agree on sample sizes and promotion thresholds
# before evaluating a candidate").
THRESHOLDS = {
    "min_test_days": 5,          # held-out days with routed visits
    "min_visits": 200,           # paired routed visits in the primary replay
    "min_group_visits": 30,      # a breakdown row under this is flagged small
    "min_mae_gain": 2.0,         # minutes the candidate's mean error must improve
    "max_p90_worse": 0.0,        # minutes its 90th percentile may get worse
    "max_bias_worse": 2.0,       # minutes its absolute bias may get worse
    "max_inside_drop": 0.05,     # share inside the window it may lose
}

TIME_BANDS = ((0, 540, "before 9 AM"), (540, 660, "9 to 11 AM"), (660, 780, "11 AM to 1 PM"),
              (780, 1440, "1 PM or later"))
POSITION_BANDS = ((1, 1, "1st stop"), (2, 3, "2nd to 3rd"), (4, 6, "4th to 6th"), (7, 10 ** 6, "7th or later"))
BASELINE_TRANSITION_MINUTES = 3.0


def _band(bands, value):
    for low, high, label in bands:
        if low <= value <= high if bands is POSITION_BANDS else low <= value < high:
            return label
    return bands[-1][2]


def _quantile(values, q):
    """Linear-interpolated quantile of a non-empty list."""
    xs = sorted(values)
    if len(xs) == 1:
        return float(xs[0])
    pos = q * (len(xs) - 1)
    lo = int(pos)
    hi = min(lo + 1, len(xs) - 1)
    return xs[lo] + (xs[hi] - xs[lo]) * (pos - lo)


def metrics(points):
    """Numbers for [(predicted, actual, earliest, latest), ...]; None if empty.
    bias is predicted minus actual (positive: projected later)."""
    if not points:
        return None
    errs = [p - a for p, a, _e, _l in points]
    absd = [abs(e) for e in errs]
    n = len(points)
    # Central 75% interval score. Each minute outside costs 2 / .25
    # minutes on top of the width, so widening alone cannot win.
    interval = sum(l - e + 8 * max(e - a, a - l, 0) for _p, a, e, l in points)
    return {"n": n, "mean_abs": round(sum(absd) / n, 2), "median_abs": round(_quantile(absd, 0.5), 2),
            "p90_abs": round(_quantile(absd, 0.9), 2), "bias": round(sum(errs) / n, 2),
            "window": round(sum(l - e for _p, _a, e, l in points) / n, 2),
            "before_window": sum(a < e for _p, a, e, _l in points),
            "after_window": sum(a > l for _p, a, _e, l in points),
            "interval75": round(interval / n, 2),
            "inside": round(sum(1 for p, a, e, l in points if e <= a <= l) / float(n), 4)}


def _breakdown(rows, which, small):
    """{"overall", "by_trade", "by_time", "by_position"} for one model."""
    def group(key):
        out = {}
        for r in rows:
            out.setdefault(r[key], []).append(r[which])
        return dict((k, dict(metrics(v), small=len(v) < small)) for k, v in sorted(out.items()))
    overall = metrics([r[which] for r in rows])
    if overall is not None:
        overall["small"] = overall["n"] < small
    return {"overall": overall, "by_trade": group("trade"), "by_time": group("time"),
            "by_position": group("position")}


def split_days(days, holdout):
    """(training days, held-out days) from [(day, visits_by)] oldest first;
    days with no usable visits are left out first. Raises ValueError when
    there is nothing to train on or the two would overlap."""
    usable = [(d, by) for d, by in days if any(by.values())]
    if holdout < 1 or len(usable) <= holdout:
        raise ValueError("Hold out fewer days than are approved (%d usable approved days)." % len(usable))
    train, test = usable[:-holdout], usable[-holdout:]
    overlap = sorted(set(d for d, _v in train) & set(d for d, _v in test))
    if overlap:
        raise ValueError("Training and held-out days overlap: %s." % ", ".join(overlap))
    if any(a[0] >= b[0] for a, b in zip(usable, usable[1:])):
        raise ValueError("Usable days must be distinct and ordered oldest first.")
    return train, test


def _ordered_route(visits):
    """Conservative diagnostic only. The surviving results must follow
    increasing sheet order, with distinct visit times and no added stops.
    Skip repeated tasks at a site (they share one arrival)."""
    groups = arrival_train.site_groups(visits)
    if len(groups) != len(visits) or not all(site and site != "NAN" for site, _g in groups):
        return False
    previous = 0
    for v in visits:
        order, fractional = arrival_engine.parse_route_order(v["stop"]["route_order"])
        if not v["routed"] or fractional or order is None or order <= previous:
            return False
        previous = order
    return all(a["minutes"] < b["minutes"] for a, b in zip(visits, visits[1:]))


def _compare_next(points, model, who, visits, plan):
    """One-step replay. Pass only the previous entered visit and next
    scheduled site's features. Never supply the target time to the model."""
    for i in range(1, len(visits)):
        target = visits[i]
        stop = {"type": target["type"], "xy": target["xy"]}
        updated = model.predict_with_legs(who, [stop], anchor=visits[i - 1], total=len(visits))[0][0]
        for label, p in (("morning", plan[i]), ("updated", updated)):
            points[label].append((p[0], target["minutes"], p[2], p[3]))


def calibrate(days, street_map, holdout, current_model, pins=None, thresholds=None, candidate=None):
    """The calibration report (a dict). ``days``: [(day, arrival_train.
    day_visits(rows))] oldest first; ``current_model``: the published pack's
    engine Model (or None: then the decision is insufficient evidence);
    ``pins``: the inputs' identities (fingerprints and hashes) to record;
    ``candidate``: a candidate street model dict already trained (tests),
    else one is trained here on the training days only."""
    limits = dict(THRESHOLDS, **(thresholds or {}))
    train_part, test_part = split_days(days, holdout)
    train_days = [d for d, _v in train_part]
    test_days = [d for d, _v in test_part]
    if candidate is None:
        candidate = arrival_train.train(train_part, street_map)
    seen = set((candidate.get("trained_on") or {}).get("days") or [])
    if seen & set(test_days):
        raise ValueError("The candidate was trained on held-out days: %s." % ", ".join(sorted(seen & set(test_days))))
    sm = arrival_train.StreetModel(candidate, street_map)
    homes = dict(getattr(current_model, "inspector_categories", None) or {})
    exclusions = {"routes_current_cannot_project": 0, "visits_current_cannot_project": 0,
                  "added_visits_primary": 0, "routes_without_route_order": 0, "visits_without_route_order": 0}
    replays = {"primary": [], "all_visits": []}
    active = getattr(current_model, "model", None)
    next_stops = {"candidate": {"morning": [], "updated": []}}
    if isinstance(active, arrival_train.StreetModel):
        next_stops["current"] = {"morning": [], "updated": []}
    possible = 0
    held_visits = {"primary": 0, "all_visits": 0}
    days_with_order, paired_days = set(), set()
    # Street packs retain their training dates. Legacy packs have no such field.
    published = getattr(getattr(current_model, "model", None), "m", {})
    current_days = (published.get("trained_on") or {}).get("days") or []
    current_overlap = sorted(set(current_days).intersection(test_days))
    for day, visits_by in test_part:
        for who in sorted(visits_by):
            visits = visits_by[who]
            if not visits:
                continue
            possible += len(visits) - 1
            routed = arrival_train.board_visits(visits)
            if routed:
                days_with_order.add(day)
            else:
                exclusions["routes_without_route_order"] += 1
                exclusions["visits_without_route_order"] += len(visits)
            exclusions["added_visits_primary"] += len(visits) - len(routed)
            for name, seq in (("primary", routed), ("all_visits", visits)):
                if not seq:
                    continue
                held_visits[name] += len(seq)
                theirs = arrival_train.pack_predictions(current_model, who, seq) if current_model is not None else None
                if current_model is not None and theirs is None:
                    if name == "primary":
                        exclusions["routes_current_cannot_project"] += 1
                        exclusions["visits_current_cannot_project"] += len(seq)
                    continue
                if name == "primary" and theirs is not None:
                    paired_days.add(day)
                ours = sm.predict(who, seq)
                if name == "primary" and len(seq) == len(visits) and _ordered_route(seq):
                    _compare_next(next_stops["candidate"], sm, who, seq, ours)
                    if "current" in next_stops:
                        _compare_next(next_stops["current"], active, who, seq, theirs)
                for i, v in enumerate(seq):
                    row = {"trade": arrival_review.category_group("", v["raw_type"], homes.get(who)),
                           "time": _band(TIME_BANDS, v["minutes"]), "position": _band(POSITION_BANDS, i + 1),
                           "candidate": (ours[i][0], v["minutes"], ours[i][2], ours[i][3])}
                    if theirs is not None:
                        row["current"] = (theirs[i][0], v["minutes"], theirs[i][2], theirs[i][3])
                    replays[name].append(row)
    small = limits["min_group_visits"]
    report_replays = {}
    for name, rows in replays.items():
        entry = {"candidate": _breakdown(rows, "candidate", small),
                 "coverage": round(len(rows) / float(held_visits[name]), 4) if held_visits[name] else None,
                 "scored_visits": len(rows), "held_out_visits": held_visits[name]}
        entry["current"] = _breakdown(rows, "current", small) if current_model is not None else None
        report_replays[name] = entry
    paired = len(next_stops["candidate"]["morning"])
    diagnostic = {"possible_pairs": possible, "scored_pairs": paired, "small": paired < small}
    for name, series in next_stops.items():
        diagnostic[name] = {key: metrics(points) for key, points in series.items()}
    transition = float(arrival_streets.TRIP_ALLOWANCE_MINUTES)
    flags = []
    if transition != BASELINE_TRANSITION_MINUTES:
        flags.append("transition_not_baseline")
    if exclusions["routes_without_route_order"]:
        flags.append("missing_original_orders")
    missing_days = sorted(set(test_days) - days_with_order)
    if missing_days:
        flags.append("days_without_route_orders")
    primary = report_replays["primary"]
    if primary["scored_visits"] < limits["min_visits"] or len(paired_days) < limits["min_test_days"]:
        flags.append("small_sample")
    if current_overlap:
        flags.append("current_training_overlap")
    if current_model is None:
        flags.append("no_current_model")
    report = {
        "format": FORMAT, "schema": SCHEMA,
        "pins": dict(pins or {}),
        "baseline": {"transition_minutes": transition, "expected_transition_minutes": BASELINE_TRANSITION_MINUTES},
        "train_days": train_days, "test_days": test_days, "days_overlap": [],
        "days_without_route_orders": missing_days, "paired_days": sorted(paired_days),
        "current_training_overlap": current_overlap if current_days else None,
        "scored_before_refit": True,
        "next_stop": diagnostic,
        "replays": report_replays, "exclusions": exclusions, "flags": flags, "thresholds": limits,
        "decision": decide(primary, limits, flags),
        "note": ("Replays of recorded visits, not what staff saw when the forecast was made (only the original "
                 "snapshots show that). Nothing was published; activation needs separate approval."),
    }
    report["report_hash"] = report_hash(report)
    return report


def decide(primary, limits, flags):
    """{"verdict", "reasons"}: keep, change or insufficient_evidence."""
    reasons = []
    if "no_current_model" in flags:
        return {"verdict": "insufficient_evidence", "reasons": ["There is no published model to compare."]}
    if "current_training_overlap" in flags:
        return {"verdict": "insufficient_evidence",
                "reasons": ["The published model trained on held-out days. Use later comparison days."]}
    if "transition_not_baseline" in flags:
        return {"verdict": "insufficient_evidence",
                "reasons": ["The transition per leg is not the three-minute baseline."]}
    if "small_sample" in flags:
        return {"verdict": "insufficient_evidence",
                "reasons": ["Fewer than %d paired routed visits or %d held-out days with paired routed visits."
                            % (limits["min_visits"], limits["min_test_days"])]}
    cur, cand = primary["current"]["overall"], primary["candidate"]["overall"]
    gain = round(cur["mean_abs"] - cand["mean_abs"], 2)
    if gain < limits["min_mae_gain"]:
        reasons.append("Mean error improves by %.1f minutes; %.1f are needed." % (gain, limits["min_mae_gain"]))
    if round(cand["p90_abs"] - cur["p90_abs"], 2) > limits["max_p90_worse"]:
        reasons.append("The 90th-percentile error gets worse by %.1f minutes." % (cand["p90_abs"] - cur["p90_abs"]))
    if round(abs(cand["bias"]) - abs(cur["bias"]), 2) > limits["max_bias_worse"]:
        reasons.append("The bias gets worse by %.1f minutes." % (abs(cand["bias"]) - abs(cur["bias"])))
    if round(cur["inside"] - cand["inside"], 4) > limits["max_inside_drop"]:
        reasons.append("The share inside the window drops by %d points." % round(100 * (cur["inside"] - cand["inside"])))
    if reasons:
        return {"verdict": "keep", "reasons": reasons}
    return {"verdict": "change", "reasons": ["The candidate met every agreed threshold on the primary replay. "
                                             "Activation still needs separate approval."]}


def canonical(report):
    return json.dumps(report, sort_keys=True, separators=(",", ":"), ensure_ascii=True)


def report_hash(report):
    body = dict((k, v) for k, v in report.items() if k != "report_hash")
    return hashlib.sha256(canonical(body).encode("ascii")).hexdigest()
