"""Completed inspections for the arrival model: reading, checking, approving.

Standard library only; no network, no database. The rows come from the
server-read database view ``inspection_actuals`` (report_scripts.
INSPECTION_ACTUALS_SQL, 6.72); arrival_admin.py fetches them and this module
decides what they mean.

The maintainer's rules (docs/PLAN_INSPECTION_ARRIVALS.md, 2026-12-13):

- An inspector's recorded time marks roughly when they were at the site,
  give or take a few minutes. It is never read as a start or finish stamp,
  and the drive between two stops is calculated from the street network,
  never from the gap between recorded times.
- Each day's results are reviewed by the maintainer (AM/PM slips, results
  entered on the wrong date) and corrected in Accela first. Only days the
  maintainer has approved train or score the model. Approving a day records
  a fingerprint of its rows; if Accela's rows for that day change later, the
  day is refused until it is approved again, so what trains the model is
  exactly what was checked.

The approvals live in one small JSON file beside the published model pack
(APPROVALS_FILE in the arrival_model folder), written only by an explicit
maintainer command and replaced whole (written beside it, then renamed).
"""

import datetime
from contextlib import contextmanager
import hashlib
import math
import json
import os
import re
import tempfile

import arrival_engine

APPROVALS_FILE = "approved_days.json"
APPROVALS_FORMAT = "DashboardArrivalApprovals"
APPROVALS_SCHEMA = 1
NOTE_MAX_CHARS = 120
MAX_APPROVAL_DAYS = 400         # one command approves at most this many days
MAX_APPROVAL_BYTES = 4 * 1024 * 1024
FINGERPRINT_FIELDS = ("Agency", "AccelaID1", "AccelaID2", "AccelaID3", "RecordID", "InspectionId",
                      "CompletedDate", "CompletedClock", "CompletedAmPm", "InspectorId",
                      "ScheduledDate", "RouteOrder", "InspectionType", "RecordType",
                      "InspectionCategory", "Status", "Address", "X", "Y")

# -- What an inspection's state means (6.89) --------------------------------
# ONE definition each, read by every module that sorts inspections into
# completed, outstanding or cancelled (arrival_review, arrival_service and
# the checks below), and held by tests/test_work_states.py to the fixed
# queries' own predicates (report_scripts INSPECTION_*_SQL). Accela's words:
# a status of Scheduled is still to be done, Rescheduled was moved (neither
# is a result), and a result type (APPROVED or DENIED) is what records one.
INSPECTION_SCHEDULED = "Scheduled"
INSPECTION_RESCHEDULED = "Rescheduled"


def inspection_completed(status, result_type):
    """A result was recorded and the inspection was not moved: what Full
    details lists and the issued-permit summary counts (INSPECTIONS_SQL)."""
    return bool(_clean(result_type)) and _clean(status) != INSPECTION_RESCHEDULED


def inspection_outstanding(status, result_type):
    """Still to be done: Scheduled, with no result."""
    return not _clean(result_type) and _clean(status) == INSPECTION_SCHEDULED


def inspection_resulted(status, result_type):
    """A route stop whose result is in (ROUTE_DAY_SQL keeps its result type
    only once its status has left Scheduled); case is not significant."""
    return bool(_clean(result_type)) and _clean(status).upper() != INSPECTION_SCHEDULED.upper()


def inspection_cancelled(status):
    """Its status says cancelled ("Cancelled", "Insp Cancelled", ...)."""
    return "CANCEL" in _clean(status).upper()


def inspection_called_off(status):
    """"cancelled", "rescheduled" or "" (D-39, maintainer, 2026-12-22): such an
    inspection stays on its day's board and has no projected time. By the
    status only, never the result type or a disposition: Accela files No
    Access, Not Ready and Failed under a disposition "Insp Cancelled",
    and those are results."""
    if inspection_cancelled(status):
        return "cancelled"
    return "rescheduled" if _clean(status).upper() == INSPECTION_RESCHEDULED.upper() else ""


def stop_called_off(stop):
    """A route stop's own flag (arrival_service.route_board): "cancelled",
    "rescheduled" or ""."""
    return next((name for name in ("cancelled", "rescheduled") if name in stop["flags"]), "")


# What a recorded time may look like: the clock ("10:35", "1035") and AM/PM
# as Accela keeps them (G6_COMPL_T2 and G6_COMPL_T1). The report used T1
# alone when T2 was blank, so T1 may hold the whole time.
_TIME = re.compile(r"^(\d{1,2}):?(\d{2})(?::[0-5]\d)?\s*(?:([AaPp])\.?\s*[Mm]?\.?)?$")

# Suspect-entry rules for the maintainer's daily review. Each is a hint for a
# person to check, never a correction made here.
REVIEW_EARLIEST = 7 * 60          # before 7:00 AM is unusual
REVIEW_LATEST = 17 * 60 + 30      # after 5:30 PM is unusual
AM_PM_SLIP_BEFORE = 6 * 60        # before 6:00 AM: probably PM entered as AM
AM_PM_SLIP_AFTER = 19 * 60        # 7:00 PM or later: probably AM entered as PM
LONG_GAP_MINUTES = 150            # between one inspector's consecutive sites
# Two stops recorded at the same minute this close together (Accela grid
# feet) are one visit: two permits at one building or next door (maintainer,
# 2026-12-13). The same address counts as one visit too.
SAME_VISIT_FEET = 500.0

FLAGS = {
    "time_unreadable": "the recorded time cannot be read",
    "am_pm": "the time looks like an AM/PM slip",
    "early_or_late": "the time is before 7:00 AM or after 5:30 PM",
    "date_not_scheduled": "the recorded date differs from the scheduled date",
    "same_time": "another stop by the same inspector has the same time",
    "long_gap": "more than %d minutes after the inspector's previous site" % LONG_GAP_MINUTES,
    "cancelled": "the status says cancelled; check the inspector was on site",
}


class ApprovalError(ValueError):
    """A request the approvals cannot carry out; the message says what to do."""


def _clean(value):
    return "" if value is None else str(value).strip()


def parse_minutes(clock, am_pm):
    """Minutes after midnight for a recorded time, or None when it cannot be
    read without guessing (no AM/PM on a 1-12 o'clock time, out of range)."""
    clock, am_pm = _clean(clock), _clean(am_pm)
    text = (clock + " " + am_pm).strip() if clock else am_pm
    m = _TIME.match(text)
    if not m:
        return None
    hour, minute, half = int(m.group(1)), int(m.group(2)), (m.group(3) or "").upper()
    if minute > 59:
        return None
    if half:
        if not 1 <= hour <= 12:
            return None
        hour = hour % 12 + (12 if half == "P" else 0)
    elif not 13 <= hour <= 23:
        return None          # "9:30" alone could be morning or evening
    return hour * 60 + minute


def valid_day(text):
    try:
        return datetime.date.fromisoformat(_clean(text)).isoformat() == _clean(text)
    except ValueError:
        return False


def fingerprint(rows):
    """Bind approval to the identity, eligibility and inputs actually used.

    ResultType still does not affect training (maintainer's rule). All other
    checked fields do: changing a site/type/date/cancellation can change the
    visits even when its recorded clock has not changed. Structured values
    avoid separator collisions. Old five-field approvals remain readable but
    do not match this v2 digest: review and explicitly approve them again.
    """
    frozen = sorted([_clean(r.get(k)) for k in FINGERPRINT_FIELDS] for r in rows)
    data = json.dumps(["arrival-approval-input-v2", frozen], ensure_ascii=True, separators=(",", ":"))
    return len(frozen), hashlib.sha256(data.encode("ascii")).hexdigest()


def stops(rows):
    """The rows as stops: dicts with the parsed minutes (None if unreadable)
    and the fields the review and the trainer read."""
    out = []
    for r in rows:
        out.append({
            "identity": tuple(_clean(r.get(k)) for k in ("Agency", "AccelaID1", "AccelaID2", "AccelaID3", "RecordID")),
            "inspection": _clean(r.get("InspectionId")),
            "record": _clean(r.get("RecordID")),
            "date": _clean(r.get("CompletedDate")),
            "minutes": parse_minutes(r.get("CompletedClock"), r.get("CompletedAmPm")),
            "time_text": (" ".join(x for x in (_clean(r.get("CompletedClock")), _clean(r.get("CompletedAmPm"))) if x)),
            "inspector": _clean(r.get("InspectorId")).upper(),
            "type": _clean(r.get("InspectionType")),
            "status": _clean(r.get("Status")),
            "scheduled": _clean(r.get("ScheduledDate")),
            "route_order": _clean(r.get("RouteOrder")),
            "address": _clean(r.get("Address")),
            "x": _clean(r.get("X")),
            "y": _clean(r.get("Y")),
        })
    return out


def apart_feet(a, b):
    """Feet between two stops by Accela coordinates, or None without them."""
    pa = arrival_engine.parse_coords(a["x"], a["y"])
    pb = arrival_engine.parse_coords(b["x"], b["y"])
    if pa is None or pb is None:
        return None
    return math.hypot(pa[0] - pb[0], pa[1] - pb[1])


def same_visit(a, b):
    """True when two stops are one visit: the same address, or Accela
    coordinates within SAME_VISIT_FEET of each other."""
    if a["address"] and a["address"] == b["address"]:
        return True
    feet = apart_feet(a, b)
    return feet is not None and feet <= SAME_VISIT_FEET


def _order_number(text):
    try:
        value = float(text)
    except ValueError:
        return None
    return value if math.isfinite(value) and value > 0 else None


def review(rows):
    """The day's suspect entries for the maintainer: [(stop, [flag, ...])],
    by inspector and recorded time. Only entries with at least one flag."""
    flagged = {}
    all_stops = stops(rows)

    def flag(stop, name):
        flagged.setdefault(id(stop), (stop, []))[1].append(name)

    by_inspector = {}
    for s in all_stops:
        m = s["minutes"]
        if m is None:
            flag(s, "time_unreadable")
        elif m < AM_PM_SLIP_BEFORE or m >= AM_PM_SLIP_AFTER:
            flag(s, "am_pm")
        elif m < REVIEW_EARLIEST or m > REVIEW_LATEST:
            flag(s, "early_or_late")
        if s["scheduled"] and s["date"] and s["scheduled"] != s["date"]:
            flag(s, "date_not_scheduled")
        if inspection_cancelled(s["status"]):
            flag(s, "cancelled")
        by_inspector.setdefault(s["inspector"], []).append(s)
    for inspector, own in by_inspector.items():
        # A time already flagged as an AM/PM slip is left out of the
        # sequence, so one slip is reported once, not as gaps around it.
        timed = sorted((s for s in own if s["minutes"] is not None
                        and "am_pm" not in flagged.get(id(s), (None, []))[1]),
                       key=lambda s: (s["minutes"], s["inspection"]))
        for prev, cur in zip(timed, timed[1:]):
            if cur["minutes"] == prev["minutes"] and not same_visit(cur, prev):
                flag(cur, "same_time")
                feet = apart_feet(cur, prev)
                cur["apart"] = "no coordinates" if feet is None else "%s ft apart" % format(int(round(feet)), ",")
                if "same_time" not in flagged.get(id(prev), (None, []))[1]:
                    flag(prev, "same_time")
                    prev.setdefault("apart", cur["apart"])
            elif cur["minutes"] - prev["minutes"] > LONG_GAP_MINUTES:
                flag(cur, "long_gap")
        # No check against the route order: inspectors are diverted and add
        # inspections during the day, so the recorded day often differs from
        # the route sheet (maintainer, 2026-12-13). That is not an error.
    order = sorted(flagged.values(), key=lambda pair: (pair[0]["inspector"],
                                                       pair[0]["minutes"] if pair[0]["minutes"] is not None else -1,
                                                       pair[0]["inspection"]))
    return [(s, names) for s, names in order]


# Why training leaves a stop out even on an approved day (maintainer's
# choice B, 2026-12-13). On these the recorded time is probably when the
# result was entered, not when the inspector was there: results dated on a
# Sunday they were typed in, several sites given one minute at the end of
# the day. A stop without a route order is NOT left out: inspectors are
# diverted and add inspections during the day, and those visits took real
# time, so the recorded day (not the route sheet) is what training follows.
SKIP_REASONS = {
    "time_unreadable": "the recorded time cannot be read",
    "am_pm": "the time looks like an AM/PM slip",
    "date_not_scheduled": "recorded on a different day from the scheduled day",
    "same_time_apart": "the same minute as another site of the inspector's",
    "cancelled": "cancelled",
}


def not_routed_summary(rows):
    """{(inspector, record type): count} of stops without a route order
    (added or diverted during the day), for the maintainer's information."""
    out = {}
    for r, s in zip(rows, stops(rows)):
        if _order_number(s["route_order"]) is None:
            key = (s["inspector"] or "-", _clean(r.get("RecordType")) or "-")
            out[key] = out.get(key, 0) + 1
    return out


def time_reason(minutes, scheduled, date):
    """Why one entered time cannot be used, looking at that result alone, or
    None (SKIP_REASONS)."""
    if minutes is None:
        return "time_unreadable"
    if minutes < AM_PM_SLIP_BEFORE or minutes >= AM_PM_SLIP_AFTER:
        return "am_pm"
    if scheduled and scheduled != date:
        return "date_not_scheduled"
    return None


def stop_reasons(rows):
    """(every stop, {id(stop): reason}) for the stops a model may not learn
    from; training_stops and the earlier-day review (arrival_review) both
    read it, so they give a stop the same reason."""
    all_stops = stops(rows)
    clash = set()
    by_key = {}
    for s in all_stops:
        if s["minutes"] is not None:
            by_key.setdefault((s["inspector"], s["minutes"]), []).append(s)
    for group in by_key.values():
        for i, a in enumerate(group):
            for b in group[i + 1:]:
                if not same_visit(a, b):
                    clash.add(id(a))
                    clash.add(id(b))
    reasons = {}
    for s in all_stops:
        why = time_reason(s["minutes"], s["scheduled"], s["date"])
        if why is not None:
            reasons[id(s)] = why
        elif id(s) in clash:
            reasons[id(s)] = "same_time_apart"
        elif inspection_cancelled(s["status"]):
            reasons[id(s)] = "cancelled"
    return all_stops, reasons


def training_stops(rows):
    """(stops a model may learn from, {reason: count of stops left out}).

    Applied to every approved day. A stop is left out when its time cannot
    be read or looks like an AM/PM slip, when its recorded date differs from
    its scheduled date, when the same inspector recorded another site more
    than SAME_VISIT_FEET away at the same minute, or when its status says
    cancelled. The first reason found is counted. Stops with or without a
    route order are treated alike."""
    all_stops, reasons = stop_reasons(rows)
    kept, skipped = [], {}
    for s in all_stops:
        reason = reasons.get(id(s))
        if reason is None:
            kept.append(s)
        else:
            skipped[reason] = skipped.get(reason, 0) + 1
    return kept, skipped


def visits_by_inspector(rows, kept=None):
    """One deterministic visit per same-minute/site group, for both the
    trainer and drive review. SQL row order cannot choose the learned type.
    ``kept`` (6.89): training_stops(rows)[0] when the caller already has it,
    so the day's rows are checked once, not once per use."""
    if kept is None:
        kept, _skipped = training_stops(rows)
    groups = {}
    for stop in kept:
        if not stop["inspector"]:
            continue  # unknown people cannot be combined into one route
        groups.setdefault(stop["inspector"], []).append(stop)

    def order(stop):
        n = stop["inspection"]
        inspection = (0, int(n)) if n.isdecimal() else (1, n)
        return stop["minutes"], inspection, stop["identity"], stop["type"], stop["address"]

    out = {}
    for who in sorted(groups):
        visits = []
        for stop in sorted(groups[who], key=order):
            if visits and visits[-1]["minutes"] == stop["minutes"] and same_visit(visits[-1], stop):
                continue
            visits.append(stop)
        out[who] = visits
    return out


# -- The approvals file ----------------------------------------------------

def empty_approvals():
    return {"format": APPROVALS_FORMAT, "schema": APPROVALS_SCHEMA,
            "checked_through": None, "days": {}, "excluded": {}}


def check_approvals(data):
    """The approvals as read, or ApprovalError naming what is wrong. Strict:
    a damaged file must never widen what trains the model."""
    def need(ok, what):
        if not ok:
            raise ApprovalError("The approvals file is damaged (%s). Restore it from a backup, or "
                                "start again by approving checked days." % what)
    need(isinstance(data, dict) and set(data) == {"format", "schema", "checked_through", "days", "excluded"},
         "unexpected fields")
    need(data["format"] == APPROVALS_FORMAT and type(data["schema"]) is int
         and data["schema"] == APPROVALS_SCHEMA, "unknown format")
    through = data["checked_through"]
    need(through is None or (isinstance(through, str) and valid_day(through)), "checked_through")
    need(isinstance(data["days"], dict) and isinstance(data["excluded"], dict), "day lists")
    for day, entry in data["days"].items():
        need(valid_day(day) and through is not None and day <= through, "an approved day after checked_through")
        need(isinstance(entry, dict) and set(entry) == {"rows", "fingerprint", "approved_at"}, "a day entry")
        need(isinstance(entry["rows"], int) and not isinstance(entry["rows"], bool) and entry["rows"] >= 0,
             "a row count")
        need(isinstance(entry["fingerprint"], str) and re.match(r"^[0-9a-f]{64}$", entry["fingerprint"]),
             "a fingerprint")
        need(isinstance(entry["approved_at"], str), "an approval time")
    for day, note in data["excluded"].items():
        need(valid_day(day) and isinstance(note, str) and len(note) <= NOTE_MAX_CHARS, "an excluded day")
    return data


def approvals_path(folder):
    return os.path.join(folder, APPROVALS_FILE)


def load_approvals(folder):
    """The folder's approvals, or empty ones when there is no file yet."""
    path = approvals_path(folder)
    try:
        with open(path, "rb") as fh:
            raw = fh.read(MAX_APPROVAL_BYTES + 1)
    except FileNotFoundError:
        return empty_approvals()
    def distinct(pairs):
        out = {}
        for key, value in pairs:
            if key in out:
                raise ValueError("duplicate key")
            out[key] = value
        return out
    try:
        if len(raw) > MAX_APPROVAL_BYTES:
            raise ValueError("too large")
        data = json.loads(raw.decode("utf-8"), object_pairs_hook=distinct)
    except (UnicodeDecodeError, ValueError):
        raise ApprovalError("The approvals file cannot be read. Restore it from a backup, or start "
                            "again by approving checked days.") from None
    return check_approvals(data)


def check_folder(folder):
    """Refuse before any day is read when the approvals cannot be saved:
    the folder must exist and accept a new file."""
    if not os.path.isdir(folder):
        raise ApprovalError("The model folder %r does not exist. Check the folder name, or create the "
                            "arrival_model folder (unzip the model pack there)." % folder)
    probe = approvals_path(folder) + ".check"
    try:
        with open(probe, "w", encoding="utf-8") as fh:
            fh.write("ok\n")
        os.remove(probe)
    except OSError:
        raise ApprovalError("This account cannot save files in %r. Ask for write access to that folder." % folder) from None


def save_approvals(folder, data):
    """Replace the approvals file whole: write beside it, then rename."""
    check_approvals(data)
    if not os.path.isdir(folder):
        raise ApprovalError("The model folder %r does not exist. Check the folder name." % folder)
    path = approvals_path(folder)
    raw = (json.dumps(data, indent=1, sort_keys=True) + "\n").encode("utf-8")
    if len(raw) > MAX_APPROVAL_BYTES:
        raise ApprovalError("The approvals exceed their size limit. Archive old approvals before adding more.")
    temp = None
    try:
        with tempfile.NamedTemporaryFile(mode="wb", dir=folder, prefix="approved_days.", suffix=".new", delete=False) as fh:
            temp = fh.name
            fh.write(raw)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(temp, path)
    finally:
        if temp is not None:
            try:
                os.remove(temp)
            except FileNotFoundError:
                pass


@contextmanager
def approval_writer(folder):
    """One CLI read/modify/write at a time, including shared Windows folders.
    OS locks release on process exit; a crashed command leaves no stale lock.
    The small lock file stays in place to avoid unlink/recreate races.
    """
    if not os.path.isdir(folder):
        check_folder(folder)
    with open(approvals_path(folder) + ".lock", "a+b") as fh:
        fh.seek(0, os.SEEK_END)
        if fh.tell() == 0:
            fh.write(b"\0")
            fh.flush()
        fh.seek(0)
        if os.name == "nt":
            import msvcrt
            lock = lambda: msvcrt.locking(fh.fileno(), msvcrt.LK_NBLCK, 1)
            unlock = lambda: msvcrt.locking(fh.fileno(), msvcrt.LK_UNLCK, 1)
        else:
            import fcntl
            lock = lambda: fcntl.flock(fh, fcntl.LOCK_EX | fcntl.LOCK_NB)
            unlock = lambda: fcntl.flock(fh, fcntl.LOCK_UN)
        try:
            lock()
        except OSError:
            raise ApprovalError("Another command is updating these approvals. Let it finish, then try again.") from None
        try:
            yield
        finally:
            fh.seek(0)
            unlock()


def days_between(first, last):
    a, b = datetime.date.fromisoformat(first), datetime.date.fromisoformat(last)
    if b < a:
        raise ApprovalError("The first day (%s) is after the last (%s)." % (first, last))
    count = (b - a).days + 1
    if count > MAX_APPROVAL_DAYS:
        raise ApprovalError("Approve at most %d days at a time." % MAX_APPROVAL_DAYS)
    return [(a + datetime.timedelta(days=i)).isoformat() for i in range(count)]


# City of Madison office closures: the same rules as cityHolidays() in the
# page (src/js/20-helpers.js; tests/fixtures/city_holidays.json holds both to
# the same answer). A fixed-date holiday on a Sunday is observed on Monday;
# on a Saturday it closes no weekday (staff get a floating day instead).
_HOLIDAY_CACHE = {}


def _nth_weekday(year, month, weekday, n):
    """The nth (1-based) `weekday` (Monday 0) of a month."""
    first = datetime.date(year, month, 1)
    return first + datetime.timedelta(days=(weekday - first.weekday()) % 7 + 7 * (n - 1))


def _last_weekday(year, month, weekday):
    last = datetime.date(year + month // 12, month % 12 + 1, 1) - datetime.timedelta(days=1)
    return last - datetime.timedelta(days=(last.weekday() - weekday) % 7)


def city_holidays(year):
    """The set of YYYY-MM-DD days City offices are closed in `year`."""
    if year in _HOLIDAY_CACHE:
        return _HOLIDAY_CACHE[year]
    days = set()

    def fixed(month, day):
        d = datetime.date(year, month, day)
        if d.weekday() == 6:
            days.add((d + datetime.timedelta(days=1)).isoformat())
        elif d.weekday() != 5:
            days.add(d.isoformat())

    thanksgiving = _nth_weekday(year, 11, 3, 4)
    fixed(1, 1)                                               # New Year's Day
    days.add(_nth_weekday(year, 1, 0, 3).isoformat())         # Martin Luther King Jr. Day
    days.add(_last_weekday(year, 5, 0).isoformat())           # Memorial Day
    fixed(6, 19)                                              # Juneteenth
    fixed(7, 4)                                               # Independence Day
    days.add(_nth_weekday(year, 9, 0, 1).isoformat())         # Labor Day
    days.add(thanksgiving.isoformat())                        # Thanksgiving
    days.add((thanksgiving + datetime.timedelta(days=1)).isoformat())  # Ho-Chunk Day
    fixed(12, 24)                                             # Christmas Eve
    fixed(12, 25)                                             # Christmas Day
    fixed(12, 31)                                             # New Year's Eve
    _HOLIDAY_CACHE[year] = frozenset(days)
    return _HOLIDAY_CACHE[year]


def is_working_day(d):
    """True for a Monday-to-Friday date (datetime.date) that is not a city holiday."""
    return d.weekday() < 5 and d.isoformat() not in city_holidays(d.year)


def next_working_day(day):
    """The next working day after `day` (YYYY-MM-DD): weekends and city
    holidays skipped (6.80; before, holidays counted)."""
    d = datetime.date.fromisoformat(day) + datetime.timedelta(days=1)
    while not is_working_day(d):
        d += datetime.timedelta(days=1)
    return d.isoformat()


def previous_working_day(day):
    """The working day before `day` (YYYY-MM-DD): weekends and city holidays
    skipped, so the Monday after Christmas gives the 23rd in 2026."""
    d = datetime.date.fromisoformat(day) - datetime.timedelta(days=1)
    while not is_working_day(d):
        d -= datetime.timedelta(days=1)
    return d.isoformat()


def approval_range(data, through, first=None, today=None, recent=False):
    """The days one approval covers: from `first`, or the day after
    checked_through; through `through`, which must be before `today`.

    Results are often entered on the next working day (a Friday's on
    Monday; maintainer, 2026-12-13), so unless `recent` says the maintainer
    has seen the day complete, `through` must be a day whose next working
    day is also over."""
    if not valid_day(through) or (first is not None and not valid_day(first)):
        raise ApprovalError("Give dates as YYYY-MM-DD.")
    if today is not None and through >= today:
        raise ApprovalError("Only past days can be approved; %s is not over yet." % through)
    if today is not None and not recent and next_working_day(through) >= today:
        raise ApprovalError("Results for %s are often entered on %s. Approve it from the day after that, or "
                            "add --recent if you have checked that every result is in."
                            % (through, next_working_day(through)))
    if first is None:
        if data["checked_through"] is None:
            raise ApprovalError("Nothing is approved yet. Say where the checked days start "
                                "(--from YYYY-MM-DD).")
        first = (datetime.date.fromisoformat(data["checked_through"]) + datetime.timedelta(days=1)).isoformat()
    return days_between(first, through)


def approve(data, rows_by_day, approved_at):
    """New approvals with each day in rows_by_day recorded (count and
    fingerprint of its rows as read now). Re-approving a day replaces its
    fingerprint. checked_through moves forward only."""
    out = json.loads(json.dumps(data))
    for day, rows in rows_by_day.items():
        count, digest = fingerprint(rows)
        out["days"][day] = {"rows": count, "fingerprint": digest, "approved_at": approved_at}
        if out["checked_through"] is None or day > out["checked_through"]:
            out["checked_through"] = day
    # Every day up to checked_through must have been approved: a gap would be
    # a day nobody checked inside the checked range.
    if out["days"]:
        ordered = sorted(out["days"])
        for previous, following in zip(ordered, ordered[1:]):
            next_day = (datetime.date.fromisoformat(previous) + datetime.timedelta(days=1)).isoformat()
            if next_day != following:
                raise ApprovalError("Days inside the checked range were never approved (first: %s). "
                                    "Approve from that day." % next_day)
    return check_approvals(out)


def exclude(data, day, note):
    if not valid_day(day):
        raise ApprovalError("Give dates as YYYY-MM-DD.")
    note = " ".join(_clean(note).split())
    if len(note) > NOTE_MAX_CHARS:
        raise ApprovalError("Keep the note under %d characters." % NOTE_MAX_CHARS)
    out = json.loads(json.dumps(data))
    out["excluded"][day] = note
    return check_approvals(out)


def include(data, day):
    out = json.loads(json.dumps(data))
    if out["excluded"].pop(day, None) is None:
        raise ApprovalError("%s was not excluded." % day)
    return check_approvals(out)


def day_state(data, day, rows=None):
    """One day's standing for training: "usable", "changed" (Accela's rows
    differ from the approved fingerprint), "excluded" or "not_approved".
    Without rows, an approved day is "approved" (not yet re-checked)."""
    if day in data["excluded"]:
        return "excluded"
    entry = data["days"].get(day)
    if entry is None:
        return "not_approved"
    if rows is None:
        return "approved"
    count, digest = fingerprint(rows)
    return "usable" if (count, digest) == (entry["rows"], entry["fingerprint"]) else "changed"


def training_days(data, first=None, last=None):
    """The approved, not excluded days in [first, last], oldest first."""
    return [d for d in sorted(data["days"])
            if d not in data["excluded"] and (first is None or d >= first) and (last is None or d <= last)]
