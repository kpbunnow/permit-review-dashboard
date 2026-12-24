"""How good were the arrival windows staff saw? (TRIAL-114; a developer tool)

    python tools/arrival_windows.py --history FOLDER --folder MODEL_FOLDER --live [--out report.json]

--history is one computer's saved forecasts (arrival_history in the installed
dashboard's folder), --folder the model folder with the approvals. Results are read
from Accela for the maintainer's APPROVED days only, with your Windows sign-in, and
only days that still match their approval count. It trains, publishes and activates
nothing. The report holds counts, minutes and model versions: no record, address or
inspector.

What is compared: for one stop, the last window from the morning plan and the last
window from live progress, each saved strictly before the result was entered. The
basis is the saved one: the first saved forecast can already be a progress update.

Judge it with care: a result's time is when it was ENTERED. Two results at different
places within a few minutes were not both visited then, so such stops are counted
apart. What cannot be seen in the times is said under "not_in_the_histories".

evaluate() is pure. Standard library only.
"""

import argparse
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import arrival_accuracy  # noqa: E402
import arrival_actuals  # noqa: E402
import arrival_admin  # noqa: E402
import arrival_progress  # noqa: E402

FORMAT = "DashboardArrivalWindows"
SCHEMA = 1
MIXED = "Mixed models"
TOGETHER_MINUTES = 3        # results at two places this close were entered later, not at the visit
SMALL = 30                  # a group under this is marked
MIN_DAYS, MIN_PAIRS = 5, 200        # as arrival_calibration.THRESHOLDS: less is no evidence
CLEAR_GAIN = 2.0            # minutes of median error
CLEAR_SHARE = 0.05
LEADS = ((60, "under 1 hour before"), (120, "1 to 2 hours before"), (240, "2 to 4 hours before"), (None, "over 4 hours before"))
TIMES = ((540, "before 9 AM"), (660, "9 to 11 AM"), (780, "11 AM to 1 PM"), (None, "1 PM or later"))
NOT_IN_HISTORIES = (
    "trade and route position: not saved, so no breakdown by them",
    "stops that never got a projection: not saved, so how often a window was withheld is not known",
    "earlier revisions of a stop beyond its first and last 16",
    "what other computers showed: this is one computer, and only while the dashboard was open",
    "when the inspector arrived: only when the result was entered",
)


def _band(bands, value):
    return next(name for limit, name in bands if limit is None or value < limit)


def _median(values):
    values = sorted(values)
    if not values:
        return None
    mid = len(values) // 2
    return values[mid] if len(values) % 2 else (values[mid - 1] + values[mid]) / 2.0


def measure(items):
    """One group's numbers. items: [(entry, recorded minute)]."""
    if not items:
        return None
    n = float(len(items))
    out = {"n": len(items),
           "median_absolute_error": round(_median([abs(e[0] - t) for e, t in items]), 1),
           "median_error": round(_median([e[0] - t for e, t in items]), 1),          # positive: projected later than entered
           "inside": round(sum(1 for e, t in items if e[1] <= t <= e[2]) / n, 3),
           "entered_before_window": round(sum(1 for e, t in items if t < e[1]) / n, 3),
           "entered_after_window": round(sum(1 for e, t in items if t > e[2]) / n, 3),
           "median_width": round(_median([e[2] - e[1] for e, _t in items]), 1)}
    if len(items) < SMALL:
        out["small"] = True
    return out


def forecasts(record, minutes):
    """{basis: the last forecast of that basis saved before the result}."""
    out = {}
    seen = [record["first"]] + list(record.get("updates") or []) + [record["last"]]
    for entry in sorted((e for e in seen if e[3] < minutes), key=lambda e: e[3]):       # stable: ties keep their order
        out[entry[4]] = entry
    return out


def entered_together(actual_rows):
    """The stop keys whose result was entered within TOGETHER_MINUTES of the
    same inspector's result at another place."""
    rows = [r for r in actual_rows if not arrival_actuals.inspection_called_off(r.get("Status"))]
    kept, _skipped = arrival_actuals.training_stops(rows)
    out, by_inspector = set(), {}
    for stop in kept:
        if stop["inspector"]:
            by_inspector.setdefault(stop["inspector"], []).append(stop)
    for found in by_inspector.values():
        found.sort(key=lambda s: s["minutes"])
        for i, stop in enumerate(found):
            for other in found[i + 1:]:
                if other["minutes"] - stop["minutes"] > TOGETHER_MINUTES:
                    break
                if not arrival_actuals.same_visit(stop, other):
                    out |= {arrival_progress._key(stop), arrival_progress._key(other)}
    return out


def result_keys(rows):
    """(called-off stop keys, every stop key with a row)."""
    def keys(some):
        return {arrival_progress._key(s) for s in arrival_actuals.stops(some)}
    return keys([r for r in rows if arrival_actuals.inspection_called_off(r.get("Status"))]), keys(rows)


def evaluate(days):
    """The report for [(day, history, actual rows)]. Pure."""
    counts = dict.fromkeys(("saved_stops", "called_off", "result_set_aside", "no_result", "only_saved_after_the_result", "measured",
                            "entered_together", "results_without_a_saved_forecast"), 0)
    pairs, single, by_day, models = [], [], [], {}
    for day, history, rows in days:
        times, _visits = arrival_progress.results_today(rows)
        together = entered_together(rows)
        called_off, known = result_keys(rows)
        mixed = (history.get("model") or {}).get("version") == MIXED
        model = "mixed models" if mixed else str((history.get("model") or {}).get("version") or "not recorded")
        here = []
        counts["results_without_a_saved_forecast"] += len(set(times) - set(history["stops"]))
        for key, record in history["stops"].items():
            counts["saved_stops"] += 1
            if key not in times:
                counts["called_off" if key in called_off else "result_set_aside" if key in known else "no_result"] += 1
                continue
            found = forecasts(record, times[key])
            if not found:
                counts["only_saved_after_the_result"] += 1
                continue
            if key in together:
                counts["entered_together"] += 1
            counts["measured"] += 1
            last = max(found.values(), key=lambda e: (e[3], e[4] == "progress"))
            item = {"minutes": times[key], "together": key in together, "found": found, "last": last}
            single.append(item)
            models.setdefault(model, []).append(item)
            if len(found) == 2 and key not in together:
                here.append(item)
            if len(found) == 2:
                pairs.append(item)
        if here:
            by_day.append([_median([abs(i["found"][basis][0] - i["minutes"]) for i in here]) for basis in ("plan", "progress")])
    clean = [i for i in pairs if not i["together"]]
    alone = [i for i in single if not i["together"]]
    report = {
        "format": FORMAT, "schema": SCHEMA, "days": len(days),
        "counts": counts,
        "plan_and_progress_on_the_same_stops": {basis: measure([(i["found"][basis], i["minutes"]) for i in clean]) for basis in ("plan", "progress")},
        "the_same_with_results_entered_together": {basis: measure([(i["found"][basis], i["minutes"]) for i in pairs]) for basis in ("plan", "progress")},
        "last_window_shown": {
            "all": measure([(i["last"], i["minutes"]) for i in alone]),
            "by_basis": _groups(alone, lambda i: i["last"][4]),
            "by_time_before_the_result": _groups(alone, lambda i: _band(LEADS, i["minutes"] - i["last"][3])),
            "by_projected_time": _groups(alone, lambda i: _band(TIMES, i["last"][0]))},
        # A day on which the model changed belongs to no model.
        "by_model": {name: measure([(i["last"], i["minutes"]) for i in items if not i["together"]])
                     for name, items in sorted(models.items()) if name != "mixed models"},
        "days_with_mixed_models": sum(1 for _d, h, _r in days if (h.get("model") or {}).get("version") == MIXED),
        "days_progress_was_closer": sum(1 for plan, progress in by_day if progress < plan),
        "days_compared": len(by_day),
        "not_in_the_histories": list(NOT_IN_HISTORIES)}
    report["reading"] = reading(report)
    return report


def _groups(items, name_of):
    groups = {}
    for item in items:
        groups.setdefault(name_of(item), []).append((item["last"], item["minutes"]))
    return {name: measure(found) for name, found in sorted(groups.items())}


def reading(report):
    """Plain sentences the numbers support, and no more. Never a decision about
    the model: that needs held-out days (arrival_admin.py calibrate)."""
    both = report["plan_and_progress_on_the_same_stops"]
    plan, progress = both["plan"], both["progress"]
    if report["days_compared"] < MIN_DAYS or not plan or plan["n"] < MIN_PAIRS:
        return ["Not enough evidence: %d days and %d stops with both windows; at least %d days and %d stops are needed."
                % (report["days_compared"], plan["n"] if plan else 0, MIN_DAYS, MIN_PAIRS)]
    out = []
    gain = plan["median_absolute_error"] - progress["median_absolute_error"]
    share = progress["inside"] - plan["inside"]
    wider = progress["median_width"] - plan["median_width"]
    most = report["days_progress_was_closer"] * 2 > report["days_compared"]
    if gain >= CLEAR_GAIN and most and share >= -CLEAR_SHARE:
        out.append("Progress windows were closer than the plan by %.1f minutes (median), on %d of %d days."
                   % (gain, report["days_progress_was_closer"], report["days_compared"]))
    elif gain <= -CLEAR_GAIN:
        out.append("Progress windows were further off than the plan by %.1f minutes (median). Look at this before anything else." % -gain)
    else:
        out.append("No clear difference between plan and progress windows.")
    if share >= CLEAR_SHARE and wider > 5:
        out.append("More results fell inside the progress windows, but these were also %.0f minutes wider." % wider)
    whole = report["last_window_shown"]["all"]
    if whole["inside"] < 0.65:
        out.append("Only %d%% of results fell inside the last window shown; the windows aim for about 75%%." % round(whole["inside"] * 100))
    for title, groups in (("time before the result", report["last_window_shown"]["by_time_before_the_result"]),
                          ("projected time", report["last_window_shown"]["by_projected_time"])):
        weak = [name for name, m in groups.items() if not m.get("small") and m["inside"] < whole["inside"] - 0.1]
        if weak:
            out.append("Least reliable by %s: %s." % (title, "; ".join(weak)))
    out.append("These numbers do not say which model change would help. Compare a candidate on held-out days: arrival_admin.py calibrate.")
    return out


def gather(store, approvals, reader, say):
    """[(day, history, rows)] for the approved days this computer has saved."""
    out, skipped = [], {"not saved here": 0, "changed since approval": 0, "could not be read": 0}
    for day in arrival_actuals.training_days(approvals):
        history = store.load(day)
        if history is None or not history["stops"]:
            skipped["not saved here"] += 1
            continue
        try:
            rows = reader(day)
        except Exception:                                    # pylint: disable=broad-except
            skipped["could not be read"] += 1                # never the message: it can name hosts or logins
            continue
        if arrival_actuals.day_state(approvals, day, rows) != "usable":
            skipped["changed since approval"] += 1
            continue
        out.append((day, history, rows))
        say("read day %d" % len(out))
    return out, skipped


def main(argv=None, reader=arrival_admin.read_day, out=print):
    parser = argparse.ArgumentParser(description="Measure the saved arrival windows against entered results.")
    parser.add_argument("--history", required=True, help="one computer's arrival_history folder")
    parser.add_argument("--folder", required=True, help="the model folder, for the approved days")
    parser.add_argument("--live", action="store_true", help="read the results of the approved days from Accela")
    parser.add_argument("--out", help="also write the report to this file")
    args = parser.parse_args(argv)
    if not args.live:
        out("Nothing was read. Add --live on an authorized city PC.")
        return 1
    try:
        approvals = arrival_actuals.load_approvals(args.folder)
        days, skipped = gather(arrival_accuracy.SnapshotStore(args.history), approvals, reader, out)
    except (arrival_actuals.ApprovalError, OSError):
        out("The approvals or the history folder could not be read. Check both folders.")
        return 1
    if not days:
        out("No approved day has saved forecasts here: %s." % json.dumps(skipped))
        return 1
    report = dict(evaluate(days), days_left_out=skipped)
    text = json.dumps(report, indent=2, sort_keys=True)
    out(text)
    for line in report["reading"]:
        out("- " + line)
    if args.out:
        with open(args.out, "w", encoding="utf-8") as fh:
            fh.write(text + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
