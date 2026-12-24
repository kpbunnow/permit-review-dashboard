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
  * A projection a cleared route order made wrong is not shown or compared
    (D-23, maintainer, 2026-12-22; restarted_stops): the result is "no
    projection" with the reason ORDERS_CLEARED and stays out of the
    figures; a stop with no result stays listed without a time.
  * An entered time that cannot be used (unreadable, an AM/PM slip, dated
    off its scheduled day; arrival_actuals.training_stops) is listed with
    its reason and left out of the figures.
  * A cancelled or rescheduled inspection (D-39, maintainer, 2026-12-22) has
    no projection and is never compared, whatever time was entered for it:
    a result row with the reason "cancelled" when Accela dated it, else in
    the "called_off" list with the reason "cancelled" or "rescheduled".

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

# Accela clears a stop's route order when its result is saved, and the day
# is then projected without that stop: the stops left start the day over
# (D-08 on today's board, D-23 here).
ORDERS_CLEARED = "orders_cleared"

# 6.82: every row shows one of four inspection categories (maintainer,
# 2026-12-14). Accela's category is the RECORD's (docs/SQL_INTAKE_IA_ROUTE_DAY.md),
# spelt many ways; this is the model lab's consolidation (the reference
# pack's vocabulary.category_consolidation), read case-insensitively.
CATEGORIES = ("Building", "Plumbing", "Electric", "HVAC")
CATEGORY_GROUPS = {"BUILDING": "Building", "CONSTRUCTION": "Building", "EARLY START PROGRAM": "Building",
                   "RAZE": "Building", "ELECTRIC": "Electric", "ELECTRICAL": "Electric",
                   "NEW ELECTRICAL": "Electric", "HVAC": "HVAC", "NEW HVAC": "HVAC",
                   "PLUMBING": "Plumbing", "NEW PLUMBING": "Plumbing"}


def category_group(raw, inspection_type, home=None):
    """One of CATEGORIES for a row. Accela's category through the
    consolidation; a spelling it does not list by the trade it names; a
    blank one by the inspection type (the reference engine's rule: HVAC or
    gas, sewer or new plumbing, new electrical), then the inspector's home
    category from the model, else Building (the consolidation's default)."""
    text = " ".join(str(raw or "").split()).upper()
    if text:
        if text in CATEGORY_GROUPS:
            return CATEGORY_GROUPS[text]
        for word, group in (("ELECTRIC", "Electric"), ("PLUMB", "Plumbing"), ("SEWER", "Plumbing"),
                            ("HVAC", "HVAC"), ("MECHANICAL", "HVAC"), ("HEATING", "HVAC")):
            if word in text:
                return group
        return "Building"
    typ = " ".join(str(inspection_type or "").split()).lower()
    if typ in ("hvac", "new hvac") or "gas" in typ:
        return "HVAC"
    if typ in ("sewer", "new plumbing"):
        return "Plumbing"
    if typ == "new electrical":
        return "Electric"
    return home if home in CATEGORIES else "Building"


def _key(stop):
    agency, id1, id2, id3, _record = stop["identity"]
    return "|".join((agency, id1, id2, id3, stop["inspection"]))


def entered_minutes(every, reasons):
    """{route stop key: entered minutes, or None when that time cannot be
    used} for one day's results (restarted_stops reads it)."""
    out = {}
    for s in every:
        if s["inspection"]:
            out.setdefault(_key(s), None if id(s) in reasons else s["minutes"])
    return out


def _first_visits(stops):
    """{inspector: (site, last stop number)}: the stops at one address that
    a route's numbered stops start with."""
    out, ended = {}, set()
    numbered = (s for s in stops if s["position"] and not arrival_actuals.stop_called_off(s))
    for stop in sorted(numbered, key=lambda s: s["position"]):
        who, site = stop["inspector_id"], arrival_engine.address_key(stop["address"] or "")
        if who in ended:
            continue
        if site and out.get(who, (site,))[0] == site:
            out[who] = (site, stop["position"])
        else:
            ended.add(who)
    return out


def restarted_stops(stops, minutes):
    """The keys of the stops whose morning projection is wrong because
    Accela cleared the order of another stop on their inspector's route.
    ``stops``: the envelope's; ``minutes``: {stop key: entered minutes, None
    when that time cannot be used} for the results entered that day.

    Nobody knows where a cleared stop was on the route, so a stop with no
    result has no usable morning time on such a route. A finished one keeps
    its time unless a cleared stop was entered before it, in the same minute
    at another address, or that day at a time that cannot be used; a cleared
    stop with no result that day was entered later. One minute at one address
    is one visit, but only when no numbered stop elsewhere comes before the
    finished one: otherwise its time still left the cleared stop out. Times
    that follow a result (progress) are not morning times and stay, unless
    a cleared stop's time cannot be used: it may have been visited after
    that result, and nothing says when (D-38, maintainer, 2026-12-22)."""
    cleared = {}                 # inspector -> [(minutes, site)] of that day's cleared stops
    for stop in stops:
        # A called-off inspection is never "order_cleared": it removes no other time.
        if "order_cleared" in stop["flags"] and stop["inspector_id"]:
            entered = cleared.setdefault(stop["inspector_id"], [])
            if stop["key"] in minutes:
                entered.append((minutes[stop["key"]], arrival_engine.address_key(stop["address"] or "")))
    first, ties = {}, {}
    for who, entered in cleared.items():
        # None: with an unusable time, no stop is known to come first.
        times = [m for m, _site in entered]
        first[who] = None if None in times else min(times, default=math.inf)
        for m, site in entered:
            ties.setdefault((who, m), set()).add(site)
    out, starts = set(), _first_visits(stops)
    for stop in stops:
        p, who = stop["prediction"], stop["inspector_id"]
        if p is None or who not in first:
            continue
        if p.get("basis") == "progress" and first[who] is not None:
            continue
        at = minutes.get(stop["key"])
        # Entered in the same minute as a cleared stop: nobody knows which
        # came first, unless both are the visit the route starts with.
        site, last = starts.get(who, ("", 0))
        tied = ties.get((who, at), set()) - ({site} if stop["position"] and stop["position"] <= last else set())
        if at is None or first[who] is None or first[who] < at or tied:
            out.add(stop["key"])
    return out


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


def route_name(names):
    """One display name from several spellings (6.82 rule, shared with
    arrival_service.route_board): prefer a full first-and-last name, then
    the most common spelling, then the alphabetically first."""
    counts = {}
    for n in names:
        if n:
            counts[n] = counts.get(n, 0) + 1
    if not counts:
        return None
    return min(counts, key=lambda n: (-min(len(n.split()), 2), -counts[n], n))


def _remaining_projections(projected, used):
    """Group unused stops by the fields a changed inspection must share."""
    groups = {}
    for key, stop in projected.items():
        if key in used:
            continue
        parent = stop["parent"]
        record = (parent["agency"], parent["id1"], parent["id2"], parent["id3"])
        site = arrival_engine.address_key(stop["address"] or "")
        kind = " ".join((stop["inspection_type"] or "").split()).upper()
        if site and kind:
            groups.setdefault((stop["inspector_id"], record, site), []).append((key, kind))
    return groups


def _projection(p):
    """The projected time a row shows (the engine's prediction, unchanged)."""
    return {"pred_min": p["pred_min"], "earliest_min": p["earliest_min"],
            "latest_min": p["latest_min"], "projected": p["projected"],
            "earliest": p["earliest"], "latest": p["latest"],
            "low_confidence": p["low_confidence"]}


def _inspector_names(env, every, raw_by_id):
    """Each inspector code's display name. 6.83 (maintainer): the inspector
    is the one on the inspection itself: its code and name come from the
    entered result; the day's route sheet names only inspectors with no
    entered result."""
    from_results = {}
    for s in every:
        raw = raw_by_id[id(s)]
        full = " ".join(" ".join([raw.get("InspectorFirst") or "", raw.get("InspectorLast") or ""]).split())
        if s["inspector"]:
            from_results.setdefault(s["inspector"], []).append(full or None)
    names = dict((r["inspector_id"], r["inspector_name"]) for r in env["routes"])
    for who, given in from_results.items():
        names[who] = route_name(given) or names.get(who)
    return names


def _match_results(every, env, projected, reasons):
    """Pair each entered result with the projection it answers:
    (result, projected stop or None, type changed), and the projection keys
    used. A result not on the route sheet may answer one planned inspection
    whose type was changed, only when that match is unambiguous."""
    route_keys = {s["key"] for s in env["stops"]}
    used = set()
    pairs = []
    late = []
    for s in every:
        key = _key(s)
        if key in projected and key not in used:
            used.add(key)
            pairs.append((s, projected[key], False))
        elif key in route_keys:
            # A known stop without a time (e.g. cleared order) cannot be
            # a replacement for another inspection on the same permit.
            pairs.append((s, None, False))
        else:
            late.append(s)
    remaining = _remaining_projections(projected, used) if late else {}
    candidate_sets, references = {}, {}
    for s in late:
        if id(s) in reasons:
            continue
        new_type = " ".join(s["type"].split()).upper()
        if not new_type:
            continue
        site = arrival_engine.address_key(s["address"] or "")
        group = (s["inspector"] or None, s["identity"][:4], site)
        candidates = [key for key, old_type in remaining.get(group, ()) if old_type != new_type]
        for key in candidates:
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
    return pairs, used


def _scored(row, minutes, p):
    """Set the row's result (and, when it has a projection, how far the
    entered time fell from it)."""
    if row["reason"] is not None:
        row["result"] = "not_usable"
    elif p is None:
        row["result"] = "no_projection"
    else:
        row["diff"] = int(round(minutes - p["pred_min"]))
        below, above = p["earliest_min"] - minutes, minutes - p["latest_min"]
        outside = max(below, above, 0)
        row["outside_by"] = int(math.ceil(outside))
        row["result"] = "within" if below <= 0 and above <= 0 else "outside"
        row["flag"] = outside > FLAG_MINUTES
    return row


def compare(env, actual_rows):
    """The comparison for ``env`` (arrival_service.build_envelope for the
    day, without progress) and that day's completed rows. Returns the
    answer's "rows", "unentered", "called_off", "summary" and "inspectors" blocks."""
    every, reasons = arrival_actuals.stop_reasons(actual_rows)
    raw_by_id = dict(zip([id(s) for s in every], actual_rows))
    # 6.83 (maintainer): a result entered in the same minute as one at
    # another site is still compared with its projection here; the entered
    # time is what staff see. Training keeps leaving such stops out
    # (arrival_actuals.training_stops), and the row says it shared a minute.
    same_minute = set(k for k, v in reasons.items() if v == "same_time_apart")
    for k in same_minute:
        del reasons[k]
    for s in every:
        # Whatever time was entered, there was no visit to compare (D-39).
        if arrival_actuals.inspection_cancelled(s["status"]):
            reasons[id(s)] = "cancelled"
    projected = {s["key"]: s for s in env["stops"] if s["prediction"] is not None}
    names = _inspector_names(env, every, raw_by_id)
    homes = dict((r["inspector_id"], r.get("home_category")) for r in env["routes"])
    pairs, used = _match_results(every, env, projected, reasons)
    # A type changed on site answers its planned stop: its time is that stop's.
    minutes = entered_minutes(every, reasons)
    for s, stop, changed in pairs:
        if changed:
            minutes[stop["key"]] = None if id(s) in reasons else s["minutes"]
    restarted = restarted_stops(env["stops"], minutes)
    rows = []
    for s, stop, changed in pairs:
        raw = raw_by_id.get(id(s)) or {}
        wrong = stop is not None and stop["key"] in restarted
        p = stop["prediction"] if stop is not None and not wrong else None
        row = {"key": _key(s), "inspector_id": s["inspector"] or None,
               "inspector_name": names.get(s["inspector"] or None),
               "parent": {"agency": s["identity"][0], "id1": s["identity"][1], "id2": s["identity"][2],
                          "id3": s["identity"][3], "record_id": s["identity"][4]},
               "inspection_id": s["inspection"], "address": s["address"] or None,
               "inspection_type": s["type"] or None, "projected_type": stop["inspection_type"] if changed else None,
               "inspection_category": (raw.get("InspectionCategory") or "").strip() or None,
               "category": category_group(raw.get("InspectionCategory"), s["type"], homes.get(s["inspector"] or None)),
               "record_type": (raw.get("RecordType") or "").strip() or None,
               "status": s["status"] or None, "result_type": (raw.get("ResultType") or "").strip() or None,
               "route_order": s["route_order"] or None, "position": stop["position"] if stop is not None else None,
               "actual": None if s["minutes"] is None else {"minutes": s["minutes"],
                                                           "time": arrival_engine.format_minutes(s["minutes"])},
               "actual_text": s["time_text"] or None,
               "projected": None if p is None else _projection(p), "diff": None, "outside_by": None, "flag": False,
               "type_changed": changed, "reason": reasons.get(id(s)), "same_minute": id(s) in same_minute}
        rows.append(_scored(row, s["minutes"], p))
        if wrong and row["reason"] is None:
            row["reason"] = ORDERS_CLEARED

    def order(r):
        return (r["result"] in ("no_projection", "not_usable"), r["inspector_id"] or "~",
                r["actual"]["minutes"] if r["actual"] else 1e9, r["inspection_id"])
    rows.sort(key=order)
    def missing(key, stop):
        return {"key": key, "inspector_id": stop["inspector_id"],
                "inspector_name": names.get(stop["inspector_id"]) or stop["inspector_name"],
                "parent": stop["parent"], "inspection_id": stop["inspection_id"],
                "address": stop["address"], "inspection_type": stop["inspection_type"],
                "inspection_category": stop["inspection_category"], "status": stop["status"],
                "category": category_group(stop["inspection_category"], stop["inspection_type"],
                                           homes.get(stop["inspector_id"])),
                "position": stop["position"], "projected": None}
    unentered = []
    for key, stop in projected.items():
        if key in used:
            continue
        entry = missing(key, stop)
        if key in restarted:
            entry["reason"] = ORDERS_CLEARED
        else:
            entry["projected"] = _projection(stop["prediction"])
        unentered.append(entry)
    unentered.sort(key=lambda u: (u["inspector_id"] or "~", projected[u["key"]]["prediction"]["pred_min"]))
    # The called-off stops with no dated result: their own list, in route
    # order, those with no inspector last (they are on the day's board too),
    # with or without a model. They are no part of
    # the summary, which counts projections and results.
    answered = set(_key(s) for s in every)
    called_off = [dict(missing(s["key"], s), reason=arrival_actuals.stop_called_off(s)) for s in env["stops"]
                  if s["key"] not in answered and arrival_actuals.stop_called_off(s)]
    inspectors = []
    by_inspector, outstanding = {}, {}
    for r in rows:
        if r["inspector_id"]:
            by_inspector.setdefault(r["inspector_id"], []).append(r)
    for u in unentered:
        who = u["inspector_id"]
        if who:
            outstanding[who] = outstanding.get(who, 0) + 1
    for who in sorted(by_inspector.keys() | outstanding.keys()):
        inspectors.append(dict(_summary(by_inspector.get(who, [])), inspector_id=who,
                               inspector_name=names.get(who), unentered=outstanding.get(who, 0)))
    summary = dict(_summary(rows), unentered=len(unentered),
                   projected=len(projected) - len(restarted))
    answer = {"rows": rows, "unentered": unentered, "summary": summary, "inspectors": inspectors}
    if called_off:               # only on a day that has some
        answer["called_off"] = called_off
    return answer


def previous_working_day(today):
    """The working day before ``today`` (YYYY-MM-DD): Friday on a Monday,
    and city holidays skipped (6.80; arrival_actuals.city_holidays)."""
    return arrival_actuals.previous_working_day(today)


def answer(date, env, actual_rows, today, calculated_at):
    """The whole /arrival_review.json answer for one past day."""
    body = {"format": FORMAT, "schema": SCHEMA, "date": date, "today": today, "state": "complete",
            "calculated_at": calculated_at, "model": env["model"], "engine": env["engine"],
            "source": {"routes": env["source"]["rows"], "snapshot_hash": env["source"]["snapshot_hash"],
                       "order_cleared": sum("order_cleared" in s["flags"] for s in env["stops"]),
                       "freshness": env["source"]["freshness"], "actuals": len(actual_rows)},
            "flag_minutes": FLAG_MINUTES}
    if env["model"]["state"] != "ready":
        body["state"] = "no_projection"
    body.update(compare(env, actual_rows))
    return body


def failed(date, today, category, calculated_at):
    return {"format": FORMAT, "schema": SCHEMA, "date": date, "today": today, "state": "failed",
            "category": category, "calculated_at": calculated_at}
