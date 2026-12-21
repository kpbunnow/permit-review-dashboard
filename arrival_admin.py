"""Maintainer commands for the arrival model's actual times (6.73).

Run on a city computer from the installed dashboard's version folder, in a
console (never by staff, never by the desktop app):

    python arrival_admin.py review 2026-12-11
    python arrival_admin.py approve --folder "F:\\...\\arrival_model" --from 2026-11-03 --through 2026-12-11
    python arrival_admin.py approve --folder "F:\\...\\arrival_model" --through 2026-12-12
    python arrival_admin.py exclude --folder "F:\\...\\arrival_model" 2026-12-05 --note "training day"
    python arrival_admin.py include --folder "F:\\...\\arrival_model" 2026-12-05
    python arrival_admin.py status  --folder "F:\\...\\arrival_model" [--recheck]
    python arrival_admin.py streets --folder "F:\\...\\arrival_model"
    python arrival_admin.py drives  --folder "F:\\...\\arrival_model" 2026-12-10
    python arrival_admin.py train   --folder "F:\\...\\arrival_model" [--holdout 10] [--export V [--refit]]
    python arrival_admin.py calibrate --folder "F:\\...\\arrival_model" [--holdout 10] [--out report.json] [--expect HASH]

`review` lists a day's suspect entries (AM/PM slips, a result dated off its
scheduled day, ...) to support the maintainer's daily check; it changes
nothing. `approve` records the checked days with a fingerprint of each
(arrival_actuals.py says why). The rows are read live from Accela through
the inspection_actuals database view (report_scripts.INSPECTION_ACTUALS_SQL)
with the signed-in user's Windows account; nothing else is contacted.
--folder may be left out when PERMIT_DASH_ARRIVAL_MODEL names the folder.

Prints to the console: record and inspection numbers are shown to the
maintainer here and never written to a file other than the approvals file,
which holds only dates, counts and fingerprints.

`streets` checks the street map (street_map.json, arrival_streets.py) and
`drives` shows, for one day, the drive each inspector's next stop needed by
the street network beside the recorded gap: a check of the approved speeds,
never a way of learning drive times from recorded times.

`train` reads every approved day that still matches its fingerprint, trains
the street-based model (arrival_train.py) on all but the most recent
--holdout days and scores it beside the published pack on those days, first
on routed visits in recorded order (added visits omitted), then as a replay of
every recorded visit. It publishes nothing. --export writes a checked pack
of the scored model; with --refit (6.77), of the model refitted afterwards on
every usable day, held-out ones included.

`calibrate` (7.24, roadmap INSP3) is the accuracy evaluation that comes
before any model change: the published model beside a candidate trained on
the earlier days only, both scored on the same held-out days before any
refit, overall and by trade, time of day and route position
(arrival_calibration.py). It decides keep, change or insufficient evidence
against the agreed thresholds and publishes nothing; --out writes the
report (no record numbers: counts, errors and the inputs' hashes), and
--expect HASH checks it reproduces an earlier report from the same inputs.
"""

import argparse
import datetime
import hashlib
import io
import os
import re
import sys
import urllib.parse
import xml.etree.ElementTree as ET

import arrival_actuals
import arrival_calibration
import arrival_engine
import arrival_model
import arrival_service
import arrival_streets
import arrival_street_model
import arrival_train

VIEW = "inspection_actuals"


def export_street_model(folder, version, result, days, fingerprints, approvals, street_map, categories,
                        refit=None):
    """Write immutable checked artifacts. current.txt is deliberately untouched.
    The exported tables are exactly those scored (holdout days not refitted),
    unless `refit` (6.77, train --refit) is the model refitted on every day
    after scoring; the validation block then says so.
    """
    import report_scripts
    score = result["routed_street"]
    fingerprints = {d: fingerprints[d] for d in result["train_days"] + result["test_days"]}
    model = refit if refit is not None else result["model"]
    method = "holdout-then-refit" if refit is not None else "recorded-order-holdout"
    code = hashlib.sha256()
    for name in ("arrival_engine.py", "arrival_actuals.py", "arrival_streets.py", "arrival_train.py", "arrival_street_model.py", "arrival_admin.py"):
        with open(os.path.join(os.path.dirname(__file__), name), "rb") as fh:
            code.update(name.encode("ascii") + b"\0" + fh.read())
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    pack = {"format": arrival_street_model.FORMAT, "schema": 1,
            "engine_contract": arrival_street_model.ENGINE_CONTRACT,
            "normalization_contract": arrival_street_model.NORMALIZATION_CONTRACT,
            "model_version": version, "base_fingerprint": arrival_street_model.digest(fingerprints),
            "provenance": {"exported_at": stamp, "calibrated_through": model["trained_on"]["days"][-1],
                           "code_sha256": code.hexdigest(), "approvals_sha256": arrival_street_model.digest(approvals),
                           "source_query_sha256": hashlib.sha256(report_scripts.INSPECTION_ACTUALS_SQL.encode("utf-8")).hexdigest()},
            "input_fingerprints": fingerprints,
            "model": model, "map": street_map.document,
            "map_sha256": arrival_street_model.digest(street_map.document),
            "drive_settings": arrival_streets.settings(), "inspector_categories": categories,
            "validation": {"method": method, "fidelity": "directional",
                           "date_from": result["test_days"][0], "date_to": result["test_days"][-1],
                           "days": result["test_days"],
                           "samples": score["stops"], "inspectors": len(result["coverage"]["paired_inspectors"]),
                           "coverage": score["inside"], "bias": score["bias"], "mae": score["mae"]}}
    data = arrival_street_model.canonical(pack)
    arrival_model.parse_pack_bytes(data)             # same check as staff
    sha = hashlib.sha256(data).hexdigest()
    name = "arrival_model_%s_%s_%s.json" % (version, stamp[:10].replace("-", ""), sha[:12])
    sidecar = (sha + "  " + name + "\n").encode("ascii")
    # Exclusive creation: existing immutable exports are never overwritten.
    with open(os.path.join(folder, name), "xb") as fh:
        fh.write(data)
        fh.flush()
        os.fsync(fh.fileno())
    with open(os.path.join(folder, name + ".sha256"), "xb") as fh:
        fh.write(sidecar)
        fh.flush()
        os.fsync(fh.fileno())
    return name


def cmd_activate(args):
    folder = _folder(args)
    name = arrival_model.read_pointer(args.name.encode("ascii"))
    data = arrival_model._read_limited(os.path.join(folder, name), arrival_street_model.MAX_BYTES, "too_large")
    sidecar = arrival_model._read_limited(os.path.join(folder, name + ".sha256"), arrival_model.SIDECAR_BYTES, "checksum")
    arrival_model.parse_pack_bytes(data, sidecar, name)
    arrival_model._atomic_write(os.path.join(folder, arrival_model.POINTER_NAME), (name + "\n").encode("ascii"))
    _out("Active model updated. Use Refresh after one minute; check the model version and travel method in Inspections.")
    _out("To roll back, activate the previous checked pack's basename.")
    return 0


def _out(text=""):
    stream = sys.stdout
    if stream is not None:
        stream.write(text + "\n")


def read_day(day):
    """One completed day's rows, read live through the database view (its
    budget and answer checks). Raises arrival_actuals.ApprovalError with what
    to do when the database cannot be read."""
    import serve_dashboard as sd
    try:
        request = sd.parse_view_request(VIEW, urllib.parse.urlencode([("date", day)]))
        data, _cache = sd.fetch_database_view_with_cache(VIEW, request)
    except sd.ParameterError:
        raise arrival_actuals.ApprovalError("Give dates as YYYY-MM-DD.") from None
    except sd.SSRSError as exc:
        raise arrival_actuals.ApprovalError(
            "Completed inspections for %s could not be read (%s). Check this computer can run the "
            "SQL Developer Kit's inspection_actuals check, then try again." % (day, getattr(exc, "http_code", "error"))) from None
    rows = []
    for _event, el in ET.iterparse(io.BytesIO(data), events=("end",)):
        if el.tag.rsplit("}", 1)[-1] == "Details":
            rows.append(dict(el.attrib))
            el.clear()
    return rows


def _folder(args):
    folder = (args.folder or os.environ.get("PERMIT_DASH_ARRIVAL_MODEL", "")).strip().strip('"')
    if not folder:
        raise arrival_actuals.ApprovalError("Say which model folder holds the approvals (--folder).")
    return folder


def _clock(minutes):
    if minutes is None:
        return "?"
    h, m = divmod(minutes, 60)
    return "%d:%02d %s" % ((h - 1) % 12 + 1, m, "AM" if h < 12 else "PM")


def cmd_review(args, reader):
    if not arrival_actuals.valid_day(args.day):
        raise arrival_actuals.ApprovalError("Give dates as YYYY-MM-DD.")
    rows = reader(args.day)
    found = arrival_actuals.review(rows)
    kept, skipped = arrival_actuals.training_stops(rows)
    _out("%s: %d completed inspections, %d to check." % (args.day, len(rows), len(found)))
    _out("Training would use %d of them%s." % (len(kept), "".join(
        "; leave out %d %s" % (n, arrival_actuals.SKIP_REASONS[r]) for r, n in sorted(skipped.items()))))
    for stop, names in found:
        _out("  %-8s %-18s insp %-10s recorded %s %-9s sched %-10s order %-4s %s"
             % (stop["inspector"] or "-", stop["record"], stop["inspection"], stop["date"],
                stop["time_text"] or "-", stop["scheduled"] or "-", stop["route_order"] or "-",
                "; ".join(arrival_actuals.FLAGS[n] + (" (%s)" % stop["apart"] if n == "same_time" and stop.get("apart") else "")
                          for n in names)))
    unrouted = arrival_actuals.not_routed_summary(rows)
    if unrouted:
        _out("Added or diverted during the day (no route order; kept), by inspector and record type: " + ", ".join(
            "%s %s %d" % (who, kind, n) for (who, kind), n in sorted(unrouted.items())))
    return 0


def cmd_approve(args, reader, today):
    folder = _folder(args)
    arrival_actuals.check_folder(folder)            # before minutes of reading
    data = arrival_actuals.load_approvals(folder)
    days = arrival_actuals.approval_range(data, args.through, args.first, today, args.recent)
    rows_by_day = {}
    for day in days:
        rows = reader(day)
        rows_by_day[day] = rows
        kept, _skipped = arrival_actuals.training_stops(rows)
        _out("  %s  %4d inspections, %d to check, %d usable for training"
             % (day, len(rows), len(arrival_actuals.review(rows)), len(kept)))
    at = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    data = arrival_actuals.approve(data, rows_by_day, at)
    arrival_actuals.save_approvals(folder, data)
    _out("Approved %d day(s); checked through %s." % (len(days), data["checked_through"]))
    return 0


def cmd_exclude(args):
    folder = _folder(args)
    data = arrival_actuals.exclude(arrival_actuals.load_approvals(folder), args.day, args.note or "")
    arrival_actuals.save_approvals(folder, data)
    _out("%s will not be used for training." % args.day)
    return 0


def cmd_include(args):
    folder = _folder(args)
    data = arrival_actuals.include(arrival_actuals.load_approvals(folder), args.day)
    arrival_actuals.save_approvals(folder, data)
    _out("%s may be used again (if approved)." % args.day)
    return 0


def cmd_status(args, reader):
    folder = _folder(args)
    data = arrival_actuals.load_approvals(folder)
    days = arrival_actuals.training_days(data)
    _out("Checked through: %s" % (data["checked_through"] or "nothing approved yet"))
    _out("Approved days: %d (%d eligible before recheck, %d excluded)"
         % (len(data["days"]), len(days), len(data["excluded"])))
    for day, note in sorted(data["excluded"].items()):
        _out("  excluded %s %s" % (day, note))
    if args.recheck:
        changed = [d for d in days if arrival_actuals.day_state(data, d, reader(d)) == "changed"]
        _out("Re-read %d day(s): %d need reapproval (data or approval input checks changed)." % (len(days), len(changed)))
        for day in changed:
            _out("  changed %s: review it, then approve it again (--from %s --through %s)" % (day, day, day))
    return 0


def cmd_streets(args):
    info = arrival_streets.load_map(_folder(args)).summary()
    _out("Street map: %(junctions)d junctions, %(streets)d streets (%(one_way)d one-way), "
         "%(road_miles)d road miles; built %(built)s." % info)
    _out("Source: %s. %s (%s)." % (info["source"], info["attribution"], info["license"]))
    return 0


def _median(values):
    values = sorted(values)
    if not values:
        return 0.0
    mid = len(values) // 2
    return values[mid] if len(values) % 2 else (values[mid - 1] + values[mid]) / 2.0


def day_drives(rows, street_map):
    """(inspector, from stop, to stop, gap minutes, Trip or None) for each
    inspector's consecutive visits that training would use, in time order.
    Consecutive tasks at the same site share one arrival."""
    out = []
    for who, visits in arrival_actuals.visits_by_inspector(rows).items():
        visits = arrival_train.site_visits(visits)
        for a, b in zip(visits, visits[1:]):
            pa = arrival_engine.parse_coords(a["x"], a["y"])
            pb = arrival_engine.parse_coords(b["x"], b["y"])
            base = street_map.drive(pa, pb, None) if pa and pb else None
            trip = arrival_streets.trip_arriving_at(base, b["minutes"]) if base is not None else None
            out.append((who, a, b, b["minutes"] - a["minutes"], trip))
    return out


def cmd_drives(args, reader):
    if not arrival_actuals.valid_day(args.day):
        raise arrival_actuals.ApprovalError("Give dates as YYYY-MM-DD.")
    street_map = arrival_streets.load_map(_folder(args))
    hops = day_drives(reader(args.day), street_map)
    timed = [(gap, trip) for _w, _a, _b, gap, trip in hops if trip is not None]
    _out("%s: %d drives between consecutive visits, %d with usable street drives."
         % (args.day, len(hops), len(timed)))
    if timed:
        _out("Median recorded gap %.0f min; median calculated drive %.1f min (%.2f road miles, %.2f straight)."
             % (_median([g for g, _t in timed]), _median([t.minutes for _g, t in timed]),
                _median([t.road_feet for _g, t in timed]) / arrival_streets.FEET_PER_MILE,
                _median([t.straight_feet for _g, t in timed]) / arrival_streets.FEET_PER_MILE))
        short = sum(1 for g, t in timed if g < t.minutes)
        _out("Gaps shorter than the calculated drive: %d of %d (recorded times are approximate; "
             "many would mean the speeds are too slow)." % (short, len(timed)))
    who_now = None
    for who, a, b, gap, trip in hops:
        if who != who_now:
            _out("  %s" % (who or "-"))
            who_now = who
        if trip is None:
            _out("    %s -> %s  gap %3d   no drive (missing coordinates, off map or ambiguous slowdown boundary)"
                 % (_clock(a["minutes"]), _clock(b["minutes"]), gap))
        else:
            _out("    %s -> %s  gap %3d   drive %4.1f (%.2f road mi, %.2f straight)  leaves %3.0f%s"
                 % (_clock(a["minutes"]), _clock(b["minutes"]), gap, trip.minutes,
                    trip.road_feet / arrival_streets.FEET_PER_MILE,
                    trip.straight_feet / arrival_streets.FEET_PER_MILE, gap - trip.minutes,
                    "  shorter than the drive" if gap < trip.minutes else ""))
    return 0


def _published_model(folder, *, pins=None):
    """The published pack as an engine Model, or None (with why)."""
    try:
        _name, data, sidecar = arrival_model.read_share(folder)
        model = arrival_model.make_model(arrival_model.parse_pack_bytes(data, sidecar, _name))
        if pins is not None:
            pins["current_model"] = hashlib.sha256(data).hexdigest()
        return model, None
    except arrival_model.PackError as exc:
        return None, getattr(exc, "category", "invalid")


def cmd_train(args, reader):
    folder = _folder(args)
    if args.holdout < 1:
        raise arrival_actuals.ApprovalError("Hold out at least one usable day (--holdout 1 or more).")
    if args.refit and not args.export:
        raise arrival_actuals.ApprovalError("--refit only changes what --export writes; add --export VERSION.")
    if args.export and re.fullmatch(r"[A-Za-z0-9.-]{1,32}", args.export) is None:
        raise arrival_actuals.ApprovalError("Use a model version of 1-32 letters, numbers, dots or hyphens (--export).")
    approvals = arrival_actuals.load_approvals(folder)
    street_map = arrival_streets.load_map(folder)
    wanted = arrival_actuals.training_days(approvals)
    if not wanted:
        raise arrival_actuals.ApprovalError("No approved days to train on. Approve checked days first.")
    days, changed = [], []
    fingerprints = {}
    categories = {}
    for day in wanted:
        rows = reader(day)
        if arrival_actuals.day_state(approvals, day, rows) != "usable":
            changed.append(day)
            continue
        days.append((day, arrival_train.day_visits(rows)))
        fingerprints[day] = arrival_actuals.fingerprint(rows)
        for row in rows:
            who = str(row.get("InspectorId") or "").strip().upper()
            cat = str(row.get("InspectionCategory") or "").strip()
            if who.startswith("BI"):
                old = categories.get(who)
                categories[who] = cat if old is None and cat else old or "Unknown"
                if cat and old and old != cat:
                    categories[who] = "Mixed"
        _out("  read %s: %d inspections" % (day, len(rows)))
    _out("Read %d approved day(s): %d usable." % (len(wanted), len(days)))
    for day in changed:
        _out("  left out %s: data or approval input checks changed; review it and approve it again" % day)
    pack_model, why = _published_model(folder)
    if pack_model is not None:
        # Preserve the accepted home-category mapping for known inspectors;
        # observed categories only supply new codes, never replace lab policy.
        categories.update(pack_model.inspector_categories)
    result = arrival_train.evaluate(days, street_map, args.holdout, pack_model)
    coverage = result["coverage"]
    if coverage["empty_days"]:
        _out("Left out %d approved day(s) with no usable BI visits; holdout counts days with visits."
             % len(coverage["empty_days"]))
    info = result["model"]["trained_on"]
    gaps = info["gaps"]
    _out("Trained on %d day(s), %s to %s: %d first visits, %d visits followed by another with a calculated drive."
         % (len(result["train_days"]), result["train_days"][0], result["train_days"][-1],
            info["first_visits"], info["site_visits"]))
    _out("  Gaps left out: %d over %d minutes (lunch, meetings), %d without coordinates, %d off the street map, "
         "%d shorter than the drive by over %d minutes." % (
             gaps["long_gap"], arrival_train.SETTINGS["MAX_GAP"], gaps["no_coordinates"], gaps["off_map"],
             gaps["too_short"], -int(arrival_train.SETTINGS["MIN_SITE"])))
    _out("  Gaps left out at an ambiguous slowdown boundary: %d." % gaps["slowdown_ambiguous"])
    all_score = result["all_street"]
    if all_score is not None:
        _out("Candidate on all held-out visits: %d visits, average error %.1f minutes."
             % (all_score["stops"], all_score["mae"]))
    if coverage["pack_unprojectable_routes"]:
        _out("Paired comparison left out %d inspector-days / %d visits the published pack could not project."
             % (coverage["pack_unprojectable_routes"], coverage["pack_unprojectable_stops"]))
    street, pack = result["routed_street"], result["routed_pack"]
    if street is None:
        _out("No common routed visits to score. Nothing was published.")
        return 2
    _out("Scored on the %d most recent day(s), %s to %s: %d routed visits in %d inspector-days (%d added visits excluded from errors)."
         % (len(result["test_days"]), result["test_days"][0], result["test_days"][-1],
            street["stops"], street["routes"], street["added"]))
    if pack is None:
        _out("  (no published pack to compare: %s)" % why if why else "  (no published pack to compare)")
    _out("Routed visits replayed in recorded order (added visits omitted):")
    _score_table(result["board_street"], result["board_pack"])
    _out("Replay of every recorded visit, added ones included (errors on route-sheet visits):")
    _score_table(street, pack)
    _out("Retrospective replays of recorded visit order; not live route-sheet forecast accuracy.")
    g = result["model"]["globals"]
    _out("Fitted on the training days: %+.1f minutes per visit beyond learned site time and drive; "
         "routes compressed to end by %s." % (g["leg_extra"], arrival_engine.format_minutes(g["end_max"])))
    _out("Window fitted on the training days: %.2f sd early, %.2f sd late." % (g["z_early"], g["z_late"]))
    if args.export:
        refit = None
        if args.refit:
            refit = arrival_train.train_all(days, street_map)
            rg = refit["globals"]
            _out("Refitted on all %d usable day(s) through %s for export: %+.1f minutes per visit; end by %s."
                 % (len(refit["trained_on"]["days"]), refit["trained_on"]["days"][-1], rg["leg_extra"],
                    arrival_engine.format_minutes(rg["end_max"])))
        name = export_street_model(folder, args.export, result, days, fingerprints, approvals, street_map, categories,
                                   refit=refit)
        _out("Exported a checked street-model pack: %s" % name)
        _out("Review its held-out scores, then activate it with: arrival_admin.py activate --folder MODEL_FOLDER " + name)
    _out("Nothing was published.")
    return 0


def cmd_calibrate(args, reader):
    folder = _folder(args)
    approvals = arrival_actuals.load_approvals(folder)
    pins = {"holdout": args.holdout}
    street_map = arrival_streets.load_map(folder, pins=pins)
    wanted = arrival_actuals.training_days(approvals)
    if not wanted:
        raise arrival_actuals.ApprovalError("No approved days to calibrate on. Approve checked days first.")
    days, pins_days = [], {}
    for day in wanted:
        rows = reader(day)
        if arrival_actuals.day_state(approvals, day, rows) != "usable":
            _out("  left out %s: data or approval input checks changed; review it and approve it again" % day)
            continue
        days.append((day, arrival_train.day_visits(rows)))
        pins_days[day] = arrival_actuals.fingerprint(rows)
    pins["days"] = pins_days
    current, why = _published_model(folder, pins=pins)
    try:
        report = arrival_calibration.calibrate(days, street_map, args.holdout, current, pins=pins)
    except ValueError as exc:
        raise arrival_actuals.ApprovalError(str(exc)) from None
    _out("Held out %d day(s), %s to %s; candidate trained on %d earlier day(s) only (none overlap); scored before any refit."
         % (len(report["test_days"]), report["test_days"][0], report["test_days"][-1], len(report["train_days"])))
    if current is None:
        _out("  (no published model to compare: %s)" % why)
    _out("Transition per leg: %.0f minutes (baseline %.0f)." % (report["baseline"]["transition_minutes"],
                                                                report["baseline"]["expected_transition_minutes"]))
    for name, title in (("primary", "Routed visits in recorded order (primary)"),
                        ("all_visits", "Every recorded visit, added ones included")):
        part = report["replays"][name]
        _out("%s: %d of %d visits scored." % (title, part["scored_visits"], part["held_out_visits"]))
        _calibration_table(part)
    pairs = report["next_stop"]
    _out("Next stop after an entered result (diagnostic only). %d of %d pairs with usable order%s." %
         (pairs["scored_pairs"], pairs["possible_pairs"], " (small sample)" if pairs["small"] else ""))
    for name in ("current", "candidate"):
        for label, m in pairs.get(name, {}).items():
            if m:
                _out("  %s %s    mean error %.1f min    inside %.1f%%    width %.1f min    interval score %.1f" %
                     (name, label, m["mean_abs"], 100 * m["inside"], m["window"], m["interval75"]))
    _out("  Lower interval scores are better. Each minute outside costs eight extra minutes.")
    ex = report["exclusions"]
    _out("Left out: %d inspector-days the published model could not project, %d added visits (primary), "
         "%d inspector-days with no route order." % (ex["routes_current_cannot_project"], ex["added_visits_primary"],
                                                     ex["routes_without_route_order"]))
    for flag in report["flags"]:
        _out("  Flag: %s" % flag.replace("_", " "))
    verdict = report["decision"]["verdict"].replace("_", " ")
    _out("Decision: %s." % verdict)
    for reason in report["decision"]["reasons"]:
        _out("  " + reason)
    _out(report["note"])
    _out("Report hash: %s" % report["report_hash"])
    if args.expect:
        _out("The report %s the expected report." % (
            "matches" if args.expect.strip().lower() == report["report_hash"] else "does NOT match"))
    if args.out:
        try:
            with open(args.out, "x", encoding="utf-8", newline="\n") as fh:
                fh.write(arrival_calibration.canonical(report) + "\n")
        except FileExistsError:
            raise arrival_actuals.ApprovalError("Choose a new --out file. The existing file was left unchanged.") from None
        _out("Wrote the report.")
    _out("Nothing was published.")
    return 0 if not args.expect or args.expect.strip().lower() == report["report_hash"] else 1


def _calibration_table(part):
    """Overall numbers for both models, then each breakdown for the candidate
    and current side by side (minutes; bias + = projected later)."""
    def line(label, cur, cand):
        def cell(m):
            if not m:
                return "%44s" % ""
            return "%5d %6.1f %6.1f %6.1f %+6.1f %6.1f %4d%%%s" % (m["n"], m["mean_abs"], m["median_abs"], m["p90_abs"],
                                                                m["bias"], m["window"], round(100 * m["inside"]),
                                                                " *" if m.get("small") else "  ")
        _out("  %-16s %s   %s" % (label, cell(cur), cell(cand)))
    head = "    n   mean median    p90   bias window  in  "
    _out("  %-16s %-44s   %s" % ("", "current", "candidate"))
    _out("  %-16s %s   %s" % ("", head, head))
    cur, cand = part["current"], part["candidate"]
    line("overall", cur and cur["overall"], cand["overall"])
    for name, series in (("current", cur), ("candidate", cand)):
        if series and series["overall"]:
            m = series["overall"]
            _out("  %s    entered before window %d    after window %d    75%% interval score %.1f" %
                 (name, m["before_window"], m["after_window"], m["interval75"]))
    for key in ("by_trade", "by_time", "by_position"):
        for group in sorted(cand[key]):
            line(group, cur and cur[key].get(group), cand[key][group])
    _out("  (minutes; bias + = projected later than result entry; in = share inside the window;"
         " * fewer visits than the small-sample size)")


def _score_table(street, pack):
    rows = (("average error (minutes)", "mae", "%.1f"), ("median error (minutes)", "median", "%.1f"),
            ("within 15 minutes", "within15", "pct"), ("within 30 minutes", "within30", "pct"),
            ("inside the window", "inside", "pct"), ("bias (+ = projected later)", "bias", "%+.1f"),
            ("first visit average error", "first_mae", "%.1f"))
    _out("  %-30s %14s %16s" % ("", "street model", "published pack" if pack else ""))
    for label, key, fmt in rows:
        def cell(score):
            if score is None:
                return ""
            if score[key] is None:
                return "not scored"
            return "%d%%" % round(100 * score[key]) if fmt == "pct" else fmt % score[key]
        _out("  %-30s %14s %16s" % (label, cell(street), cell(pack)))


def build_parser():
    p = argparse.ArgumentParser(prog="arrival_admin.py",
                                description="Review and approve completed-inspection days for the arrival model, and check its street map.")
    sub = p.add_subparsers(dest="command", required=True)
    r = sub.add_parser("review", help="list a day's suspect entries (changes nothing)")
    r.add_argument("day")
    a = sub.add_parser("approve", help="approve checked days through a date")
    a.add_argument("--folder")
    a.add_argument("--from", dest="first")
    a.add_argument("--through", required=True)
    a.add_argument("--recent", action="store_true",
                   help="approve a day whose next working day is not over (only when every result is in)")
    e = sub.add_parser("exclude", help="leave one day out of training")
    e.add_argument("--folder")
    e.add_argument("day")
    e.add_argument("--note")
    i = sub.add_parser("include", help="undo an exclusion")
    i.add_argument("--folder")
    i.add_argument("day")
    s = sub.add_parser("status", help="show what is approved")
    s.add_argument("--folder")
    s.add_argument("--recheck", action="store_true", help="re-read each approved day and report changes")
    m = sub.add_parser("streets", help="check the street map in the model folder")
    m.add_argument("--folder")
    d = sub.add_parser("drives", help="show one day's calculated drives beside the recorded gaps (changes nothing)")
    d.add_argument("--folder")
    d.add_argument("day")
    t = sub.add_parser("train", help="train the street model on approved days and score it (publishes nothing)")
    t.add_argument("--folder")
    t.add_argument("--holdout", type=int, default=10, help="most recent approved days kept out of training to score on")
    t.add_argument("--export", metavar="VERSION", help="write a checked model/map pack and checksum; does not activate it")
    t.add_argument("--refit", action="store_true",
                   help="with --export: after scoring, refit on every usable day (the held-out ones included) and export that")
    c = sub.add_parser("calibrate", help="compare the published model and a candidate on held-out days (publishes nothing)")
    c.add_argument("--folder")
    c.add_argument("--holdout", type=int, default=10, help="most recent approved days kept out of training to score on")
    c.add_argument("--out", help="write the report to a new file as JSON (counts, errors and input hashes only)")
    c.add_argument("--expect", metavar="HASH", help="check the report reproduces this report hash")
    act = sub.add_parser("activate", help="activate a checked exported pack, or roll back to an older compatible pack")
    act.add_argument("--folder")
    act.add_argument("name", help="immutable arrival_model_*.json basename")
    return p


def main(argv=None, reader=read_day, today=None):
    args = build_parser().parse_args(argv)
    today = today or arrival_service.operational_date()
    try:
        if args.command == "review":
            return cmd_review(args, reader)
        if args.command in ("approve", "exclude", "include"):
            with arrival_actuals.approval_writer(_folder(args)):
                if args.command == "approve":
                    return cmd_approve(args, reader, today)
                if args.command == "exclude":
                    return cmd_exclude(args)
                return cmd_include(args)
        if args.command == "streets":
            return cmd_streets(args)
        if args.command == "drives":
            return cmd_drives(args, reader)
        if args.command == "train":
            if args.export:
                with arrival_actuals.approval_writer(_folder(args)):
                    return cmd_train(args, reader)
            return cmd_train(args, reader)
        if args.command == "calibrate":
            return cmd_calibrate(args, reader)
        if args.command == "activate":
            with arrival_actuals.approval_writer(_folder(args)):
                return cmd_activate(args)
        return cmd_status(args, reader)
    except arrival_actuals.ApprovalError as exc:
        _out(str(exc))
        _out("Nothing was saved.")
        return 2
    except arrival_streets.StreetMapError as exc:
        _out(str(exc))
        return 2
    except (arrival_model.PackError, UnicodeError) as exc:
        _out("The model was not activated or exported. Check its version, basename and checksum, then try again.")
        if isinstance(exc, arrival_model.PackError):
            _out(str(exc))
        return 2
    except OSError:
        _out("The model or approvals files could not be read or written. Check the folder, file names and your access.")
        _out("Nothing was saved.")
        return 2


if __name__ == "__main__":
    sys.exit(main())
