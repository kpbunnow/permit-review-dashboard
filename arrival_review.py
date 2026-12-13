"""A past day's inspections: projected against entered (6.79).

Replaces the maintainer's morning spreadsheet ("Inspection Projection
Comparison"): for one earlier Madison day, the morning projection the active
model makes from that day's route sheet, beside each inspection's entered
result time.

  * The projection is calculated again now, from the day's route rows (the
    route_day view read for that date) and the model in use today. Every
    computer therefore shows the same numbers, whether or not anyone had the
    board open that morning. The answer names the model it used. It is the
    morning projection: no progress from results (arrival_progress).
  * Completed inspections are the inspection_actuals rows for that date (the
    trainer's source). Their time is when the result was entered, which can
    be after the arrival.
  * Matching: first the exact inspection (agency, record ids, inspection
    number). An entered result still unmatched is then paired with a still
    unmatched projected stop of the same inspector, Accela parent and site,
    with a different type and a unique candidate on both sides. Added work
    at another permit and ambiguous pairings stay unmatched.
  * Window: "within" when the entered time is inside earliest..latest;
    "outside_by" is the minutes past the nearer edge; "flag" when that is
    more than FLAG_MINUTES. Difference = entered - projected (positive:
    later than projected).
  * An entered time that cannot be used (unreadable, an AM/PM slip, dated
    off its scheduled day, cancelled; arrival_actuals.training_stops) is
    listed with its reason and left out of the figures.

Pure: the caller supplies the rows and the model. Standard library only.
"""


import math

import arrival_actuals
import arrival_engine

FORMAT = "DashboardArrivalReview"
SCHEMA = 1
FLAG_MINUTES = 45
MAX_DAYS_BACK = 62
RESULTS = ("within", "outside", "no_projection", "not_usable")


def _key(stop):
    agency, id1, id2, id3, _record = stop["identity"]
    return "|".join((agency, id1, id2, id3, stop["inspection"]))


def _summary(rows):
    matched = [r for r in rows if r["result"] in ("within", "outside")]
    n = len(matched)
    within = sum(1 for r in matched if r["result"] == "within")
    out = {"completed": len(rows), "matched": n, "within": within, "outside": n - within,
           "within_share": round(within / float(n), 3) if n else None,
           "mean_diff": round(sum(r["diff"] for r in matched) / float(n), 1) if n else None,
           "mean_abs": round(sum(abs(r["diff"]) for r in matched) / float(n), 1) if n else None,
           "flagged": sum(1 for r in matched if r["flag"]),
           "no_projection": sum(1 for r in rows if r["result"] == "no_projection"),
           "not_usable": sum(1 for r in rows if r["result"] == "not_usable")}
    return out


def compare(env, actual_rows, actual_raw=None):
    """The comparison for ``env`` (arrival_service.build_envelope for the
    day, without progress) and that day's completed rows. Returns the
    answer's "rows", "unentered", "summary" and "inspectors" blocks."""
    actual_raw = actual_raw or {}
    every, reasons = arrival_actuals.stop_reasons(actual_rows)
    raw_by_id = dict(zip([id(s) for s in every], actual_rows))
    projected = dict((s["key"], s) for s in env["stops"] if s["prediction"] is not None)
    names = dict((r["inspector_id"], r["inspector_name"]) for r in env["routes"])
    used = set()
    pairs = []
    late = []
    for s in every:
        key = _key(s)
        if key in projected and key not in used:
            used.add(key)
            pairs.append((s, projected[key], False))
        else:
            late.append(s)
    candidate_sets, references = {}, {}
    for s in late:
        if id(s) in reasons:
            continue
        site = arrival_engine.address_key(s["address"] or "")
        candidates = []
        for key, stop in projected.items():
            if key in used or stop["inspector_id"] != (s["inspector"] or None):
                continue
            parent = stop["parent"]
            same_parent = (parent["agency"], parent["id1"], parent["id2"], parent["id3"]) == s["identity"][:4]
            old_type = " ".join((stop["inspection_type"] or "").split()).upper()
            new_type = " ".join(s["type"].split()).upper()
            if (same_parent and site and arrival_engine.address_key(stop["address"] or "") == site
                    and old_type and new_type and old_type != new_type):
                candidates.append(key)
                references[key] = references.get(key, 0) + 1
        candidate_sets[id(s)] = candidates
    for s in late:
        candidates = candidate_sets.get(id(s), [])
        # A changed inspection type cannot move to another permit. When
        # either side has multiple candidates, source row order cannot
        # choose which result belongs to which planned inspection.
        found = candidates[0] if len(candidates) == 1 and references[candidates[0]] == 1 else None
        if found is not None:
            used.add(found)
            pairs.append((s, projected[found], True))
        else:
            pairs.append((s, None, False))
    rows = []
    for s, stop, changed in pairs:
        raw = raw_by_id.get(id(s)) or {}
        p = stop["prediction"] if stop is not None else None
        row = {"key": _key(s), "inspector_id": s["inspector"] or None,
               "inspector_name": names.get(s["inspector"] or None),
               "parent": {"agency": s["identity"][0], "id1": s["identity"][1], "id2": s["identity"][2],
                          "id3": s["identity"][3], "record_id": s["identity"][4]},
               "inspection_id": s["inspection"], "address": s["address"] or None,
               "inspection_type": s["type"] or None, "projected_type": stop["inspection_type"] if changed else None,
               "inspection_category": (raw.get("InspectionCategory") or "").strip() or None,
               "record_type": (raw.get("RecordType") or "").strip() or None,
               "status": s["status"] or None, "result_type": (raw.get("ResultType") or "").strip() or None,
               "route_order": s["route_order"] or None, "position": stop["position"] if stop is not None else None,
               "actual": None if s["minutes"] is None else {"minutes": s["minutes"],
                                                           "time": arrival_engine.format_minutes(s["minutes"])},
               "actual_text": s["time_text"] or None,
               "projected": None, "diff": None, "outside_by": None, "flag": False,
               "type_changed": changed, "reason": reasons.get(id(s))}
        if p is not None:
            row["projected"] = {"pred_min": p["pred_min"], "earliest_min": p["earliest_min"],
                                "latest_min": p["latest_min"], "projected": p["projected"],
                                "earliest": p["earliest"], "latest": p["latest"],
                                "low_confidence": p["low_confidence"]}
        if row["reason"] is not None:
            row["result"] = "not_usable"
        elif p is None:
            row["result"] = "no_projection"
        else:
            t = s["minutes"]
            row["diff"] = int(round(t - p["pred_min"]))
            below, above = p["earliest_min"] - t, t - p["latest_min"]
            outside = max(below, above, 0)
            row["outside_by"] = int(math.ceil(outside))
            row["result"] = "within" if below <= 0 and above <= 0 else "outside"
            row["flag"] = outside > FLAG_MINUTES
        rows.append(row)

    def order(r):
        return (r["result"] in ("no_projection", "not_usable"), r["inspector_id"] or "~",
                r["actual"]["minutes"] if r["actual"] else 1e9, r["inspection_id"])
    rows.sort(key=order)
    unentered = []
    for key, stop in projected.items():
        if key in used:
            continue
        p = stop["prediction"]
        unentered.append({"key": key, "inspector_id": stop["inspector_id"], "inspector_name": stop["inspector_name"],
                          "parent": stop["parent"], "inspection_id": stop["inspection_id"],
                          "address": stop["address"], "inspection_type": stop["inspection_type"],
                          "inspection_category": stop["inspection_category"], "status": stop["status"],
                          "position": stop["position"],
                          "projected": {"pred_min": p["pred_min"], "earliest_min": p["earliest_min"],
                                        "latest_min": p["latest_min"], "projected": p["projected"],
                                        "earliest": p["earliest"], "latest": p["latest"],
                                        "low_confidence": p["low_confidence"]}})
    unentered.sort(key=lambda u: (u["inspector_id"] or "~", u["projected"]["pred_min"]))
    inspectors = []
    owners = {r["inspector_id"] for r in rows + unentered if r["inspector_id"]}
    for who in sorted(owners):
        mine = [r for r in rows if r["inspector_id"] == who]
        inspectors.append(dict(_summary(mine), inspector_id=who, inspector_name=names.get(who),
                               unentered=sum(1 for u in unentered if u["inspector_id"] == who)))
    summary = dict(_summary(rows), unentered=len(unentered), projected=len(projected))
    return {"rows": rows, "unentered": unentered, "summary": summary, "inspectors": inspectors}


def previous_working_day(today):
    """The working day before ``today`` (YYYY-MM-DD): Friday on a Monday,
    and city holidays skipped (6.80; arrival_actuals.city_holidays)."""
    return arrival_actuals.previous_working_day(today)


def answer(date, env, actual_rows, today, calculated_at):
    """The whole /arrival_review.json answer for one past day."""
    body = {"format": FORMAT, "schema": SCHEMA, "date": date, "today": today, "state": "complete",
            "calculated_at": calculated_at, "model": env["model"], "engine": env["engine"],
            "source": {"routes": env["source"]["rows"], "snapshot_hash": env["source"]["snapshot_hash"],
                       "freshness": env["source"]["freshness"], "actuals": len(actual_rows)},
            "flag_minutes": FLAG_MINUTES}
    if env["model"]["state"] != "ready":
        body["state"] = "no_projection"
    body.update(compare(env, actual_rows))
    return body


def failed(date, today, category, calculated_at):
    return {"format": FORMAT, "schema": SCHEMA, "date": date, "today": today, "state": "failed",
            "category": category, "calculated_at": calculated_at}
