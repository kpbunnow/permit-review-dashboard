"""Live progress on today's board (6.78): projections that follow the day.

The morning board projects each route from the first-visit table. Once an
inspector has entered a result today, that result is better evidence than
the morning's guess: the stops still ahead of them are projected again from
their latest recorded visit (its learned site time, then the calculated
drive), while finished stops show their recorded time.

Inputs are today's completed inspections, read by the server through the
same checked inspection_actuals query the trainer uses (report_scripts.
INSPECTION_ACTUALS_SQL): no new query, nothing the page names. A recorded
time is when the result was entered, which is usually at the site but can
be later (sometimes the next morning). So:

  * no wall clock is used: a stop is never moved because time has passed,
    only because a result was recorded. A route whose results are entered
    late keeps its morning projection rather than inventing a delay;
  * the anchor is the inspector's latest recorded visit today, on or off
    the route sheet (an added inspection is real time on their day);
  * a route stop without a result before the furthest route position that
    has one is "passed": probably done and not yet entered. It keeps its
    morning projection and is not projected again. A result whose time
    cannot be read counts here too (D-09, maintainer, 2026-12-22): it
    cannot anchor, but the inspector was there;
  * a cancelled or rescheduled inspection (arrival_actuals.stop_called_off) is not
    part of any of this (D-39, D-50, maintainer, 2026-12-22): it is no
    entered result, marks no stop as passed, and the stops after it count
    neither its work nor the travel to it;
  * the stops ahead still count the work and travel of the stops in
    between (D-24): those with a stop number after the furthest one whose
    result has a readable time, whether passed or finished at a time that
    cannot be read. The latest result may belong to a stop whose order
    Accela cleared: its place on the route is unknown, and the same stops
    are counted. A cleared stop has no number and never is: when its time
    cannot be read either, no stop left shows a time (D-38,
    arrival_review.restarted_stops);
  * only street-model packs (arrival_street_model.Model.predict_route_from)
    can project from an anchor. The lab's reference engine keeps the
    morning projection and the answer says progress is not supported.

Pure: the caller supplies the rows and the model. Standard library only.
"""

import arrival_actuals
import arrival_engine

# Envelope "progress.state" values.
STATES = ("applied", "not_supported", "unavailable", "not_read")
# A stop's place in the day ("progress" on each stop of a projected route).
STOP_STATES = ("planned", "done", "passed", "updated")


def _key(stop):
    agency, id1, id2, id3, _record = stop["identity"]
    return "|".join(str(v) for v in (agency, id1, id2, id3, stop["inspection"]))


def finished(stop):
    """A result ends the visit even when its time cannot anchor the route."""
    return bool(stop.get("actual") or stop.get("entered") or stop.get("result"))


def results_today(actual_rows):
    """({route stop key: recorded minutes}, {inspector: [visit, ...]}) from
    today's completed rows, using the trainer's checks (unreadable times,
    AM/PM slips, results dated off their scheduled day, cancelled)."""
    # Neither live progress nor retrospective scoring can use a called-off
    # stop as a visit. Remove it before testing for simultaneous visits.
    actual_rows = [r for r in actual_rows if not arrival_actuals.inspection_called_off(r.get("Status"))]
    kept, _skipped = arrival_actuals.training_stops(actual_rows)
    times = {}
    for stop in kept:
        if stop["inspection"] and all(stop["identity"][:4]):
            times.setdefault(_key(stop), stop["minutes"])
    # 6.89: the visits come from the same checked stops (they were checked
    # twice before: every row parsed and every same-minute pair compared again).
    return times, arrival_actuals.visits_by_inspector(actual_rows, kept)


def apply(routes, stops, rows_by_key, actual_rows, model):
    """Mark finished stops and project the rest from each inspector's latest
    recorded visit. ``routes`` and ``stops`` (key -> stop) are the envelope's,
    already projected from the morning plan; ``rows_by_key`` the checked
    route rows. Mutates them; returns the envelope's progress block."""
    times, visits = results_today(actual_rows)
    supported = hasattr(model, "predict_route_from")
    updated = 0
    for key, stop in stops.items():
        minutes = times.get(key)
        stop["actual"] = None if minutes is None else {
            "minutes": minutes, "time": arrival_engine.format_minutes(minutes)}
    for route in routes:
        route["progress"] = None
        members = [s for s in (stops[k] for k in route["stops"]) if not arrival_actuals.stop_called_off(s)]
        for stop in members:
            if stop["prediction"] is not None:
                stop["progress"] = "done" if finished(stop) else "planned"
        done = [s for s in members if finished(s)]
        seen = visits.get(route["inspector_id"]) or []
        if route["state"] != "projected":
            continue
        visited = [s for s in done if s["position"]]
        through = max([s["position"] for s in visited] or [0])
        timed = max([s["position"] for s in done if s["actual"] and s["position"]] or [0])
        ahead = [s for s in members if not finished(s) and s["position"] and s["position"] > through]
        between = [s for s in members if s["position"] and timed < s["position"] <= through
                   and (s in visited or not finished(s))]
        for stop in members:
            # 6.85: a stop without a position is a resulted one whose route
            # order Accela cleared (arrival_service.order_cleared): finished,
            # never "passed".
            if not finished(stop) and stop["position"] and stop["position"] <= through:
                stop["progress"] = "passed"
        if not seen:
            continue
        anchor_visit = seen[-1]
        route["progress"] = {"through": arrival_engine.format_minutes(anchor_visit["minutes"]),
                             "through_min": anchor_visit["minutes"], "completed": len(done),
                             "updated": 0}
        if not supported or not ahead:
            continue
        anchor = {"minutes": anchor_visit["minutes"],
                  "type": model.normalize_type(anchor_visit["type"]) or "",
                  "site": arrival_engine.address_key(anchor_visit["address"] or ""),
                  "xy": arrival_engine.parse_coords(anchor_visit["x"], anchor_visit["y"])}
        all_calc = []
        for stop in members:
            row = rows_by_key[stop["key"]]
            all_calc.append({"inspector": route["inspector_id"], "key": stop["key"],
                         "site": arrival_engine.address_key(row["Address"] or ""),
                         "type": model.normalize_type(row["InspectionType"]),
                         "xy": arrival_engine.parse_coords(row.get("X"), row.get("Y"))})
        keys = {stop["key"] for stop in between + ahead}
        calc = [s for s in all_calc if s["key"] in keys]
        total = model.visit_count(all_calc) if hasattr(model, "visit_count") else len(members)
        results = dict(zip([s["key"] for s in calc], model.predict_route_from(anchor, calc, total)))
        for stop in ahead:
            result = results[stop["key"]]
            result["basis"] = "progress"
            stop["prediction"] = result
            stop["progress"] = "updated"
        route["progress"]["updated"] = len(ahead)
        updated += len(ahead)
    return {"state": "applied" if supported else "not_supported", "results": len(times),
            "updated": updated}
