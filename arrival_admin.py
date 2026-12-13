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
"""

import argparse
import datetime
import io
import os
import sys
import urllib.parse
import xml.etree.ElementTree as ET

import arrival_actuals
import arrival_engine
import arrival_service
import arrival_streets

VIEW = "inspection_actuals"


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
    _out("Approved days: %d (%d usable for training, %d excluded)"
         % (len(data["days"]), len(days), len(data["excluded"])))
    for day, note in sorted(data["excluded"].items()):
        _out("  excluded %s %s" % (day, note))
    if args.recheck:
        changed = [d for d in days if arrival_actuals.day_state(data, d, reader(d)) == "changed"]
        _out("Re-read %d day(s): %d changed in Accela since approval." % (len(days), len(changed)))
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
    Stops recorded in the same minute at the same site are one visit."""
    kept, _skipped = arrival_actuals.training_stops(rows)
    by_who = {}
    for stop in kept:
        by_who.setdefault(stop["inspector"], []).append(stop)
    out = []
    for who in sorted(by_who):
        visits = []
        for stop in sorted(by_who[who], key=lambda s: s["minutes"]):
            if visits and visits[-1]["minutes"] == stop["minutes"] and arrival_actuals.same_visit(visits[-1], stop):
                continue
            visits.append(stop)
        for a, b in zip(visits, visits[1:]):
            pa = arrival_engine.parse_coords(a["x"], a["y"])
            pb = arrival_engine.parse_coords(b["x"], b["y"])
            trip = street_map.drive(pa, pb, a["minutes"]) if pa and pb else None
            out.append((who, a, b, b["minutes"] - a["minutes"], trip))
    return out


def cmd_drives(args, reader):
    if not arrival_actuals.valid_day(args.day):
        raise arrival_actuals.ApprovalError("Give dates as YYYY-MM-DD.")
    street_map = arrival_streets.load_map(_folder(args))
    hops = day_drives(reader(args.day), street_map)
    timed = [(gap, trip) for _w, _a, _b, gap, trip in hops if trip is not None]
    _out("%s: %d drives between consecutive visits, %d with both stops on the map."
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
            _out("    %s -> %s  gap %3d   no drive (a stop has no coordinates or is off the map)"
                 % (_clock(a["minutes"]), _clock(b["minutes"]), gap))
        else:
            _out("    %s -> %s  gap %3d   drive %4.1f (%.2f road mi, %.2f straight)  leaves %3.0f%s"
                 % (_clock(a["minutes"]), _clock(b["minutes"]), gap, trip.minutes,
                    trip.road_feet / arrival_streets.FEET_PER_MILE,
                    trip.straight_feet / arrival_streets.FEET_PER_MILE, gap - trip.minutes,
                    "  shorter than the drive" if gap < trip.minutes else ""))
    return 0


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
    return p


def main(argv=None, reader=read_day, today=None):
    args = build_parser().parse_args(argv)
    today = today or arrival_service.operational_date()
    try:
        if args.command == "review":
            return cmd_review(args, reader)
        if args.command == "approve":
            return cmd_approve(args, reader, today)
        if args.command == "exclude":
            return cmd_exclude(args)
        if args.command == "include":
            return cmd_include(args)
        if args.command == "streets":
            return cmd_streets(args)
        if args.command == "drives":
            return cmd_drives(args, reader)
        return cmd_status(args, reader)
    except arrival_actuals.ApprovalError as exc:
        _out(str(exc))
        _out("Nothing was saved.")
        return 2
    except arrival_streets.StreetMapError as exc:
        _out(str(exc))
        return 2
    except OSError:
        _out("The approvals file could not be written. Check the folder exists and you may write to it.")
        _out("Nothing was saved.")
        return 2


if __name__ == "__main__":
    sys.exit(main())
