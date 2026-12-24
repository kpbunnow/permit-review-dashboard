"""The derived arrival answer: today's routes with projected times (plan 11.1).

The page reads one derived source, ``arrivalPredictions``. This module
builds its versioned envelope from one validated route-day answer and one
pack state (arrival_model.PackSource), and owns the operational date the
envelope is about. The envelope builders are pure; ArrivalRuntime
(the endpoints' state) reads only through the route and pack sources it is
given, and this module itself opens no file, network or database.

Two modes share one envelope (11.1): **route-only** (IA1: model state
``not_enabled``, every prediction null) and **projected** (IA2b). The route
board, positions and flags are computed here for every route; the engine
then adds times to the routes it can calculate. An engine failure keeps the
routes and drops only the times (R-EN-4).

The raw column names in ROUTE_COLUMNS are what report_scripts.ROUTE_DAY_SQL
returns (IA1, 6.70). Their sources were verified in the IA0 intake
(docs/SQL_INTAKE_IA_ROUTE_DAY.md); the comparison of a live day with Accela's
Inspections screen (Q-7) is still pending, so the live source is off unless
a computer's settings turn it on (serve_dashboard.set_arrival_sources).

Standard library only, like the server.
"""

import datetime
import hashlib
import json
import threading

import arrival_accuracy
import arrival_actuals
import arrival_engine
import arrival_model
import arrival_progress
import arrival_review

FORMAT = "DashboardArrivalPredictions"
SCHEMA = 1

# Raw route-day columns (plan 7.2/7.3), as ROUTE_DAY_SQL returns them.
IDENTITY_COLUMNS = ("Agency", "AccelaID1", "AccelaID2", "AccelaID3", "InspectionId")
REQUIRED_COLUMNS = IDENTITY_COLUMNS + ("RecordID", "ScheduledDate")
NULLABLE_COLUMNS = ("InspectorId", "InspectorFirst", "InspectorLast", "RouteOrder", "Address",
                    "InspectionType", "InspectionCategory", "Status", "ResultType", "X", "Y")
ROUTE_COLUMNS = REQUIRED_COLUMNS + NULLABLE_COLUMNS

# Section 18 initial budgets; Q-9 replaces them with measured bounds.
BUDGETS = {"stops": 2000, "value_chars": 400, "answer_bytes": 4 * 1024 * 1024}

MODEL_STATES = ("not_enabled", "ready", "unavailable", "engine_failed")
SOURCE_STATES = ("complete", "failed")


class RouteError(ValueError):
    """The route answer cannot be used at all (fail the whole answer,
    R-RD-8). ``category`` is a stable code; the message names no value."""

    def __init__(self, category, message):
        super().__init__(message)
        self.category = category


# -- Operational date (plan 7.5) ---------------------------------------------
#
# The dashboard's day is America/Chicago, whatever the workstation's zone.
# A bare Windows Python has no IANA database (zoneinfo needs the tzdata
# package, which staff do not have), and "the workstation's zone" is the
# wrong answer on a PC set to another zone. So the US rule in force since
# 2007 is applied directly: Central Standard Time is UTC-6; daylight time
# (UTC-5) runs from 2:00 a.m. on the second Sunday in March to 2:00 a.m. on
# the first Sunday in November. tests/test_arrival_service.py checks this
# against the system's IANA data, where it has one, for 2007-2037. If
# Congress changes the rule, change it here, and the page's Intl date and
# this one will disagree only within an hour of midnight until then.

RULE_FIRST_YEAR = 2007
RULE_LAST_YEAR = 2099


def _nth_sunday(year, month, n):
    first = datetime.date(year, month, 1)
    return first + datetime.timedelta(days=(6 - first.weekday()) % 7 + 7 * (n - 1))


def central_offset_hours(utc):
    """-5 in daylight time, -6 otherwise, for an aware or naive-UTC datetime."""
    if utc.tzinfo is not None:
        utc = utc.astimezone(datetime.timezone.utc).replace(tzinfo=None)
    year = utc.year
    start = datetime.datetime.combine(_nth_sunday(year, 3, 2), datetime.time(8))   # 2:00 CST
    end = datetime.datetime.combine(_nth_sunday(year, 11, 1), datetime.time(7))    # 2:00 CDT
    return -5 if start <= utc < end else -6


def operational_date(utc=None):
    """Today's date in Madison as YYYY-MM-DD, or None when it cannot be
    resolved (outside the years the rule above is known to cover): the
    caller then reports that state and makes no claim about today."""
    if utc is None:
        utc = datetime.datetime.now(datetime.timezone.utc)
    if utc.tzinfo is not None:
        utc = utc.astimezone(datetime.timezone.utc).replace(tzinfo=None)
    if not RULE_FIRST_YEAR <= utc.year <= RULE_LAST_YEAR:
        return None
    local = utc + datetime.timedelta(hours=central_offset_hours(utc))
    return local.date().isoformat()


def valid_date(text):
    """A bound request date: exactly YYYY-MM-DD and a real day."""
    if not isinstance(text, str) or len(text) != 10:
        return False
    try:
        return datetime.date.fromisoformat(text).isoformat() == text
    except ValueError:
        return False


# -- Route answer --------------------------------------------------------------

def _clean(value):
    """Blank text is None (a nullable column); other text is trimmed."""
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def stop_key(row):
    """The composite inspection key (7.4): agency, CAP tuple, inspection ID."""
    return "|".join(row[name] for name in IDENTITY_COLUMNS)


def _permit_count(stops):
    # Validated stop keys are agency, three CAP parts and inspection ID.
    # Only the last component varies between inspections of one permit.
    return len({s["key"].rsplit("|", 1)[0] for s in stops})


def check_rows(rows, date):
    """Validate one route-day answer for ``date`` and return clean rows.

    Structural identity and the scheduled date are required; any missing,
    over-long or duplicated identity, or a row for another date, fails the
    whole answer: no synthetic identity is invented and nothing is dropped
    quietly (7.2, R-RD-8). Projection inputs may be blank."""
    if not valid_date(date):
        raise RouteError("date", "the requested date is not a valid YYYY-MM-DD date")
    if not isinstance(rows, list):
        raise RouteError("invalid", "route answer is not a list of rows")
    if len(rows) > BUDGETS["stops"]:
        raise RouteError("too_large", "route answer exceeds its row budget")
    clean, seen = [], set()
    for row in rows:
        if not isinstance(row, dict) or set(row) - set(ROUTE_COLUMNS):
            raise RouteError("invalid", "a route row has unexpected columns")
        out = {}
        for name in ROUTE_COLUMNS:
            value = _clean(row.get(name))
            if value is not None and len(value) > BUDGETS["value_chars"]:
                raise RouteError("too_large", "a route value exceeds its length budget")
            out[name] = value
        if any(out[name] is None for name in REQUIRED_COLUMNS):
            raise RouteError("identity", "a route row is missing its inspection identity or date")
        if any("|" in out[name] for name in IDENTITY_COLUMNS):
            raise RouteError("identity", "an inspection identity contains its key separator")
        if out["ScheduledDate"][:10] != date:
            raise RouteError("date", "a route row belongs to another date")
        key = stop_key(out)
        if key in seen:
            raise RouteError("identity", "two route rows share one inspection identity")
        seen.add(key)
        clean.append(out)
    # Both the route board and engine use stable sorting for tied orders.
    # Canonical input makes those ties independent of SQL/fixture row order,
    # matching the order-independent snapshot hash (R-RD-7). Maintainer
    # decision, December 13, 2026: tied stops go lowest inspection number
    # first, so a refresh never swaps them.
    return sorted(clean, key=_tie_key)


def _tie_key(row):
    ident = row["InspectionId"]
    return (0, int(ident), stop_key(row)) if ident.isdigit() and ident.isascii() else (1, 0, stop_key(row))


def snapshot_hash(rows):
    """Identity of the route content, independent of row order."""
    canon = sorted(json.dumps([row[name] for name in ROUTE_COLUMNS], ensure_ascii=True) for row in rows)
    return hashlib.sha256("\n".join(canon).encode("ascii")).hexdigest()


def _inspector(row):
    raw = row["InspectorId"]
    return raw.upper() if raw else None


def _name(row):
    parts = [p for p in (row["InspectorFirst"], row["InspectorLast"]) if p]
    return " ".join(parts) or None


def _route_name(names):
    """One display name for an inspector's route (6.82). The names come
    from each stop's Accela record, which can spell one person more than
    one way ("Patricia Example", "Pat Example", "Example") or leave it
    blank; before 6.82 any disagreement showed only the inspector code.
    The rule is arrival_review.route_name, so both views agree."""
    return arrival_review.route_name(names)


def order_cleared(row):
    """6.85 (maintainer): a resulted inspection whose route order Accela
    cleared when the result was saved (report_scripts.ROUTE_DAY_SQL). It is
    on the inspector's day but has no place on the planned route, so it gets
    no stop number and is left out of the projection (a route with an
    unusable stop would lose every time, arrival_engine.project_day)."""
    return row["RouteOrder"] is None and arrival_actuals.inspection_resulted(row["Status"], row["ResultType"])


def called_off(row, entered=None):
    """("cancelled", "rescheduled" or "", the status that says so) for one route
    row (D-39). The route and the entered results are two reads: either one
    is enough, so an entered result read earlier never hides that the
    inspection was called off since."""
    for status in ((entered or {}).get("status"), row["Status"]):
        off = arrival_actuals.inspection_called_off(status)
        if off:
            return off, status
    return "", None


def route_board(rows, entered_minutes=None, entered=None):
    """Group, order and flag every route without a model (route-only mode).

    Positions follow the verified route order with the reference's
    truncation and stable source-order tie-break; unreadable orders go last
    (R-RD-7). A resulted stop whose order was cleared (order_cleared) comes
    first, without a position, in the order its result was entered
    (``entered_minutes``: {stop key: minutes}, from today's entered
    results), then by inspection number.

    A cancelled or rescheduled inspection (called_off; ``entered``: {stop key:
    entered result}) stays on its inspector's list with that flag (D-39). A
    cancelled one that kept its route order keeps its place and number; the
    others have no place left on the route, so they come last, without a
    number. Nothing is missing from such a stop: it gets no reason or order
    note. Returns (routes, stops, unassigned) in the envelope's shape."""
    entered_minutes, entered = entered_minutes or {}, entered or {}
    stops, groups, unassigned = {}, {}, []
    for row in rows:
        key = stop_key(row)
        order, fractional = arrival_engine.parse_route_order(row["RouteOrder"])
        stop = {
            "key": key,
            "parent": {"agency": row["Agency"], "id1": row["AccelaID1"], "id2": row["AccelaID2"],
                       "id3": row["AccelaID3"], "record_id": row["RecordID"]},
            "inspection_id": row["InspectionId"], "inspector_id": _inspector(row),
            "inspector_name": _name(row), "route_order": row["RouteOrder"], "position": None,
            "address": row["Address"], "inspection_type": row["InspectionType"],
            "inspection_category": row["InspectionCategory"], "status": row["Status"],
            "result": row["ResultType"], "flags": ["fractional_order"] if fractional else [],
            "reasons": [], "prediction": None,
            # 6.78 live progress (arrival_progress): the recorded result
            # time, and the stop's place in the day; None until applied.
            "actual": None, "progress": None,
        }
        stops[key] = stop
        off, status = called_off(row, entered.get(key))
        cleared = not off and order_cleared(row)
        if off:
            stop["flags"], stop["status"] = [off], status
        elif cleared:
            stop["flags"].append("order_cleared")
        if stop["inspector_id"] is None:
            stop["reasons"].append(arrival_engine.REASON_UNASSIGNED)
            unassigned.append(key)
            continue
        if off:
            kept = off == "cancelled" and order is not None and order > 0
            groups.setdefault(stop["inspector_id"], []).append((order if kept else None, stop))
            continue
        # Reasons visible without a model (U-4); the engine adds the rest
        # (type, and the route-wide suspension) when it runs.
        if cleared:
            groups.setdefault(stop["inspector_id"], []).append((None, stop))
            continue
        if order is None:
            stop["reasons"].append(arrival_engine.REASON_ORDER)
        elif order <= 0:
            stop["reasons"].append(arrival_engine.REASON_ORDER_NOT_POSITIVE)
        if row["Address"] is None:
            stop["reasons"].append(arrival_engine.REASON_ADDRESS)
        groups.setdefault(stop["inspector_id"], []).append((order, stop))
    routes = []
    for inspector in sorted(groups):
        members = groups[inspector]
        off = [m for m in members if arrival_actuals.stop_called_off(m[1])]
        usable = [m for m in members if m[0] is not None]
        cleared = [m for m in members if "order_cleared" in m[1]["flags"]]
        cleared.sort(key=lambda m: (entered_minutes.get(m[1]["key"]) is None,
                                    entered_minutes.get(m[1]["key"]) or 0))
        ordered = sorted(usable, key=lambda m: m[0]) + \
            [m for m in members if m[0] is None and m not in cleared and m not in off]
        dupes = _different_site_ties([m for m in usable if m not in off])
        flags = []
        if dupes:
            flags.append("duplicate_orders")
        if len(members) - len(off) == 1:
            flags.append("single_stop")
        name = _route_name([m[1]["inspector_name"] for m in members])
        for position, (order, stop) in enumerate(ordered, start=1):
            stop["position"] = position
            if order in dupes and not arrival_actuals.stop_called_off(stop):
                stop["flags"].append("duplicate_order")
        ordered = cleared + ordered + [m for m in off if m[0] is None]
        routes.append({
            "inspector_id": inspector, "inspector_name": name,
            "state": "not_projected", "flags": flags, "unknown_inspector": None, "home_category": None,
            "stops": [m[1]["key"] for m in ordered],
            "permits": _permit_count(stop for _, stop in members),
            "progress": None,
        })
    return routes, stops, unassigned


def _different_site_ties(usable):
    """The route orders shared by stops at different sites. Over four weeks,
    54 of 70 tied groups were several inspections at one site (one visit, no
    travel between them), which need no note; the other 16 were at different
    sites, where nobody knows which comes first (IA0, December 13, 2026).
    Sites compare by the model's own address key."""
    sites = {}
    for order, stop in usable:
        sites.setdefault(order, set()).add(arrival_engine.address_key(stop["address"] or ""))
    counts = {}
    for order, _ in usable:
        counts[order] = counts.get(order, 0) + 1
    return set(o for o, n in counts.items() if n > 1 and len(sites[o]) > 1)


# -- Envelope ------------------------------------------------------------------

def _model_block(pack_state):
    if pack_state is None:
        return {"state": "not_enabled", "origin": None, "category": None, "identity": None}
    ident = pack_state.get("identity")
    if ident is None:
        return {"state": "unavailable", "origin": None, "category": pack_state.get("category"),
                "identity": None}
    keep = ("model_version", "short_hash", "sha256", "calibrated_through",
            "engine_contract", "normalization_contract")
    return {"state": "ready", "origin": pack_state.get("origin"), "category": pack_state.get("category"),
            "identity": dict((k, ident[k]) for k in keep)}


def _engine_rows(rows, stops):
    """The planned route stops the engine projects: every row except the
    resulted ones whose order was cleared (order_cleared, 6.85) and the
    cancelled and rescheduled ones. Without those, the stops after them count
    neither their work nor the travel to them (D-50, maintainer)."""
    return [{"key": stop_key(row), "inspector_id": row["InspectorId"], "route_order": row["RouteOrder"],
             "address": row["Address"], "inspection_type": row["InspectionType"],
             "inspection_category": row["InspectionCategory"],
             # 6.71: Accela's address coordinates; the engine measures a leg
             # with them when both stops have usable ones.
             "x": row.get("X"), "y": row.get("Y")} for row in rows
            if not order_cleared(row) and not arrival_actuals.stop_called_off(stops[stop_key(row)])]


def _apply_projection(routes, stops, day, model):
    by_id = dict((r["inspector"], r) for r in day["routes"])
    for route in routes:
        calc = by_id.get(route["inspector_id"])
        if calc is None:                 # only cleared or called-off stops: nothing planned left
            continue
        route["state"] = calc["state"]
        route["unknown_inspector"] = calc["unknown_inspector"]
        # The model's home category for this inspector groups the board
        # (plan 10.3); stops keep their own raw category for filtering.
        route["home_category"] = model.inspector_categories.get(route["inspector_id"])
        for flag in calc["flags"]:
            # The board decides which ties deserve a note (same-site ties
            # do not); the engine flags every tie.
            if flag == "duplicate_orders":
                continue
            if flag not in route["flags"]:
                route["flags"].append(flag)
    for key, stop in stops.items():
        calc = day["stops"].get(key)
        if calc is None:                 # an order_cleared or called-off stop
            continue
        for reason in calc["reasons"]:
            if reason not in stop["reasons"]:
                stop["reasons"].append(reason)
        stop["prediction"] = calc["prediction"]


def _usable_minutes(actual_rows, minutes):
    """{stop key: entered minutes, or None when they cannot be used} from
    the times _entered already read. As in the earlier-day review, a minute
    shared with another site can be used."""
    out = {}
    for row in actual_rows or []:
        ident = [_clean(row.get(name)) for name in IDENTITY_COLUMNS]
        key = "|".join(ident) if all(ident) else None
        if key is None or key in out:
            continue
        got = minutes.get(key)
        bad = arrival_actuals.time_reason(got, _clean(row.get("ScheduledDate")), _clean(row.get("CompletedDate")))
        out[key] = None if bad or arrival_actuals.inspection_cancelled(row.get("Status")) else got
    return out


def _drop_restarted(routes, stops, progress, minutes):
    """D-08 (maintainer, 2026-12-22): no time instead of a wrong one. Accela
    cleared the order of a stop on the route, so the engine projected the
    rest as if the day had not started (arrival_review.restarted_stops).
    A stop that followed a result and lost its time is planned again, and
    the counts of moved stops say so."""
    by_id = dict((r["inspector_id"], r) for r in routes)
    for key in arrival_review.restarted_stops(list(stops.values()), minutes):
        stop = stops[key]
        stop["prediction"] = None
        stop["reasons"].append(arrival_review.ORDERS_CLEARED)
        if stop["progress"] == "updated":
            stop["progress"] = "planned"
            by_id[stop["inspector_id"]]["progress"]["updated"] -= 1
            progress["updated"] -= 1


def _followed(actual_rows, stops):
    """The completed rows progress may follow: not a result entered for a stop
    the route read has since found cancelled or rescheduled."""
    off = set(key for key, stop in stops.items() if arrival_actuals.stop_called_off(stop))
    # A cancelled entry is not a visit. Exclude it before the same-minute
    # check, or a valid result at another site will also lose its time.
    return [r for r in actual_rows if not arrival_actuals.inspection_called_off(r.get("Status"))
            and "|".join(_clean(r.get(name)) or "" for name in IDENTITY_COLUMNS) not in off]


def _apply_progress(routes, stops, clean, actual_rows, model):
    """arrival_progress.apply, all or nothing: a failure keeps the morning
    projection and says progress is unavailable."""
    saved = dict((k, s["prediction"]) for k, s in stops.items())
    try:
        return arrival_progress.apply(routes, stops, dict((stop_key(r), r) for r in clean),
                                      _followed(actual_rows, stops), model)
    except Exception:                                        # pylint: disable=broad-except
        for key, stop in stops.items():
            stop.update(prediction=saved[key], actual=None, progress=None)
        for route in routes:
            route["progress"] = None
        return {"state": "unavailable", "results": None, "updated": None}


NOTE_MAX_CHARS = 300


def entered_results(actual_rows):
    """6.84 (maintainer): {route stop key: what the inspector entered}: the
    result time as entered ("10:35 AM"; normalized when it can be read), the
    result status and the result note. Every completed row counts, including
    the ones training leaves out (a time with no AM/PM is shown as typed),
    because this is what staff see, not what the model learns from."""
    return _entered(actual_rows)[0]


def _entered(actual_rows):
    """(entered_results, {stop key: entered minutes when readable}), from
    one pass over the rows (6.89: each time was read twice before)."""
    out, minutes = {}, {}
    for row in actual_rows or []:
        ident = [_clean(row.get(name)) for name in IDENTITY_COLUMNS]
        if not all(ident):
            continue
        key = "|".join(ident)
        if key in out:
            continue
        clock, half = _clean(row.get("CompletedClock")), _clean(row.get("CompletedAmPm"))
        got = arrival_actuals.parse_minutes(clock, half)
        text = " ".join(x for x in (clock, half) if x) or None
        note = _clean(row.get("ResultComment"))
        if note and len(note) > NOTE_MAX_CHARS:
            note = note[:NOTE_MAX_CHARS - 3].rstrip() + "..."
        # The first row of an inspection wins, for its time as for the rest.
        out[key] = {"time": arrival_engine.format_minutes(got) if got is not None else text,
                    "status": _clean(row.get("Status")), "note": note}
        if got is not None:
            minutes[key] = got
    return out, minutes


def build_envelope(date, rows, source, pack_state=None, model=None, calculated_at=None,
                   actual_rows=None, actuals_failed=False, keep_restarted=False):
    """The derived answer for ``date``.

    ``rows``: the raw route-day rows (validated here). ``source``: safe raw
    source metadata {"schema", "query_hash", "fetched_at", "freshness"}.
    ``pack_state``: None in route-only mode, else PackSource.current();
    ``model``: the arrival_engine.Model built from that state's pack (the
    caller caches it by hash). ``actual_rows`` (6.78): the day's completed
    inspections so far (None: not read); ``actuals_failed``: they could not
    be read. ``keep_restarted``: keep the times a cleared route order made
    wrong, for the earlier-day review, which matches results to their stops
    by them and then drops them itself (arrival_review.compare). Raises
    RouteError for an unusable answer."""
    clean = check_rows(rows, date)
    # 6.84: what was entered for each finished stop (time, status, note),
    # whether or not times are projected; 6.85: it also orders the stops
    # whose route order was cleared.
    entered, entered_min = _entered(actual_rows)
    routes, stops, unassigned = route_board(clean, entered_min, entered)
    model_block = _model_block(pack_state)
    for key, stop in stops.items():
        stop["entered"] = entered.get(key)
    progress = {"state": "unavailable" if actuals_failed else "not_read", "results": None, "updated": None}
    if model_block["state"] == "ready":
        if model is None:
            raise ValueError("a ready pack state needs its Model")
        try:
            _apply_projection(routes, stops, arrival_engine.project_day(model, _engine_rows(clean, stops)), model)
        except Exception:                                    # pylint: disable=broad-except
            # R-EN-4: keep the routes, drop every time, say so safely.
            for stop in stops.values():
                stop["prediction"] = None
            for route in routes:
                route["state"] = "not_projected"
                route["home_category"] = None
            model_block["state"] = "engine_failed"
        if model_block["state"] == "ready" and not actuals_failed and actual_rows is not None:
            progress = _apply_progress(routes, stops, clean, actual_rows, model)
        if not keep_restarted:
            _drop_restarted(routes, stops, progress, _usable_minutes(actual_rows, entered_min))
    if calculated_at is None:
        calculated_at = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    # 6.83: the four categories staff sort inspections by (Building,
    # Plumbing, Electric, HVAC), from the record category, the type and the
    # inspector's home category; the raw record category stays beside it.
    homes = dict((r["inspector_id"], r["home_category"]) for r in routes)
    for stop in stops.values():
        stop["category"] = arrival_review.category_group(stop["inspection_category"], stop["inspection_type"],
                                                         homes.get(stop["inspector_id"]))
    ordered = [stops[key] for route in routes for key in route["stops"]] + [stops[k] for k in unassigned]
    counts = {
        "stops": len(ordered), "routes": len(routes), "unassigned": len(unassigned),
        "projected_routes": sum(1 for r in routes if r["state"] == "projected"),
        "incomplete_routes": sum(1 for r in routes if r["state"] == "incomplete"),
        "not_projected_routes": sum(1 for r in routes if r["state"] == "not_projected"),
        "projected_stops": sum(1 for s in ordered if s["prediction"] is not None),
        "permits": _permit_count(ordered),
    }
    return {
        "format": FORMAT, "schema": SCHEMA, "date": date,
        "source": {"state": "complete", "schema": source.get("schema"),
                   "query_hash": source.get("query_hash"), "fetched_at": source.get("fetched_at"),
                   "freshness": source.get("freshness"), "rows": len(clean),
                   "snapshot_hash": snapshot_hash(clean)},
        "model": model_block,
        "engine": {"engine_contract": getattr(model, "engine_contract", arrival_engine.ENGINE_CONTRACT),
                   "normalization_contract": getattr(model, "normalization_contract", arrival_engine.NORMALIZATION_CONTRACT)},
        "calculated_at": calculated_at, "counts": counts, "routes": routes, "progress": progress,
        # 7.22 (INSP1): whether today's entered results were read at all,
        # with or without a model. "progress" says only whether they moved
        # times; Needs attention must not read "no result" when none were read.
        "entered_results": {"state": "unavailable" if actuals_failed else
                            ("read" if actual_rows is not None else "not_read")},
        "unassigned": unassigned, "stops": ordered,
    }


def failed_envelope(date, category, calculated_at=None):
    """The answer when the route source failed: no stops, no predictions,
    a safe category (10.5 "Source failed"). Never an empty complete day."""
    if calculated_at is None:
        calculated_at = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    return {"format": FORMAT, "schema": SCHEMA, "date": date,
            "source": {"state": "failed", "category": category},
            "model": None, "engine": None, "calculated_at": calculated_at,
            "counts": None, "routes": [], "unassigned": [], "stops": [],
            "progress": {"state": "not_read", "results": None, "updated": None},
            "entered_results": {"state": "not_read"}}


def cache_key(date, source, rows_hash, pack_state, actuals_hash=None):
    """Derived answers are cached by every identity they depend on (11.1),
    never by date or model label alone."""
    ident = (pack_state or {}).get("identity") or {}
    # The cache holds the entire response, including its trust labels. A fresh
    # read or a share-to-last-good transition must never reuse old provenance.
    state = pack_state or {}
    return (date, source.get("schema"), source.get("query_hash"), rows_hash,
            source.get("fetched_at"), source.get("freshness"),
            ident.get("sha256"), state.get("origin"), state.get("category"),
            arrival_engine.ENGINE_CONTRACT, arrival_engine.NORMALIZATION_CONTRACT, actuals_hash)


def actuals_hash(rows):
    """A digest of the completed rows the progress step reads (order-free)."""
    if rows is None:
        return None
    lines = sorted(json.dumps(r, sort_keys=True, default=str) for r in rows)
    return hashlib.sha256("\n".join(lines).encode("utf-8")).hexdigest()


def encode(envelope):
    """Bytes for the response, refused when over the answer budget."""
    data = json.dumps(envelope, sort_keys=True, allow_nan=False, separators=(",", ":")).encode("utf-8")
    if len(data) > BUDGETS["answer_bytes"]:
        raise RouteError("too_large", "the derived answer exceeds its size budget")
    return data


# -- Route sources -------------------------------------------------------------
#
# Where one day's raw route rows come from. A source returns
# (rows, source_meta) for a date or raises RouteError. The live source
# (ROUTE_DAY_SQL through the existing ERDBPROD path, plan 7.1) is used only
# where a computer's settings turn it on (arrival_routes = live) until the
# Q-7 comparison with Accela is accepted; otherwise the server uses
# UnverifiedRouteSource, so the page shows no Inspections section at all.

ROUTE_SOURCE_STATES = ("not_verified", "synthetic", "live")


class UnverifiedRouteSource(object):
    """PLACEHOLDER for the IA1 route-day query (plan section 6/7). Always
    reports that no verified source exists; never guesses a query."""
    state = "not_verified"

    def fetch(self, date):
        raise RouteError("not_verified", "the inspection route source has not been verified yet")


class FixtureRouteSource(object):
    """Developer-only synthetic routes (PERMIT_DASH_ARRIVAL_FIXTURE): a JSON
    file {"rows": [...]} in the draft route-day shape, answered for any
    requested date (each row's ScheduledDate becomes that date). Its
    freshness is "synthetic", which the page labels on every view. Never a
    staff setting: settings.ini cannot turn it on."""
    state = "synthetic"

    def __init__(self, data):
        try:
            doc = json.loads(data.decode("utf-8"))
        except (UnicodeDecodeError, ValueError):
            raise RouteError("invalid", "the synthetic route file is not valid JSON")
        if not isinstance(doc, dict) or not isinstance(doc.get("rows"), list):
            raise RouteError("invalid", "the synthetic route file has no rows list")
        self._rows = doc["rows"]
        # 6.78: optional synthetic completed inspections ("actuals", the
        # inspection_actuals shape) for live progress and accuracy. Absent:
        # none are recorded yet. A string value is a failure category the
        # read reports (to exercise the "unavailable" state).
        self._actuals = doc.get("actuals", [])
        if not isinstance(self._actuals, (list, str)):
            raise RouteError("invalid", "the synthetic route file's actuals are not a list")

    def fetch(self, date):
        rows = []
        for row in self._rows:
            if not isinstance(row, dict):
                raise RouteError("invalid", "a synthetic route row is not an object")
            copy = dict(row)
            copy["ScheduledDate"] = date
            rows.append(copy)
        meta = {"schema": 1, "query_hash": "synthetic", "freshness": "synthetic",
                "fetched_at": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}
        return rows, meta

    def fetch_actuals(self, date):
        if isinstance(self._actuals, str):
            raise RouteError(self._actuals, "the synthetic completed inspections could not be read")
        rows = []
        for row in self._actuals:
            if not isinstance(row, dict):
                raise RouteError("invalid", "a synthetic completed row is not an object")
            rows.append(dict(row, ScheduledDate=date, CompletedDate=date))
        return rows


class LiveRouteSource(object):
    """Today's routes from live Accela (ROUTE_DAY_SQL). ``fetch_rows`` is the
    server's reader: date -> (rows, source_meta), raising RouteError; this
    module itself opens no database. ``fetch_actuals`` (6.78): date -> the
    day's completed-inspection rows so far, raising RouteError; None: live
    progress and accuracy are not read."""
    state = "live"

    def __init__(self, fetch_rows, fetch_actuals=None):
        self._fetch_rows = fetch_rows
        if fetch_actuals is not None:
            self.fetch_actuals = fetch_actuals

    def fetch(self, date):
        return self._fetch_rows(date)


# -- The two endpoints (plan 8.1 R-MP-5, 11.1, R-SV-8) ---------------------------

class ArrivalRuntime(object):
    """What /arrival_status.json and /arrival_predictions.json answer.

    ``pack_source`` is an arrival_model.PackSource (or None: no model is
    configured anywhere, so the answer is route-only); ``route_source`` one
    of the sources above. One calculation runs at a time; answers are cached
    by every identity they depend on (cache_key), so a repeated request for
    an unchanged route and model reuses the bytes. ``clock`` returns the
    current UTC datetime (tests pin it).

    ``times`` (6.70, plan IA1 step 4): False keeps every answer route-only
    even when a usable model is configured, so publishing a model can never
    turn on projected times by itself; the maintainer approves a model by
    setting arrival_times = on. The model is still read and checked, so the
    status (and the connection checks) say whether it would be usable.

    ``last_read`` is the outcome of the latest route read, for the
    connection checks: None before the first, else {"at": UTC datetime,
    "outcome": "ok" or a RouteError category, "stops": count or None}.

    6.78: when the route source can read completed inspections
    (``fetch_actuals``) and times are projected, today's answer follows each
    inspector's latest recorded result (arrival_progress). ``history`` (an
    arrival_accuracy.SnapshotStore, or None) keeps the times this computer
    showed, for /arrival_accuracy.json."""

    def __init__(self, pack_source, route_source, clock=None, times=True, history=None):
        self.pack_source = pack_source
        self.route_source = route_source
        self.times = bool(times)
        self.history = history
        self._reviews = {}           # date -> (cache key, bytes): past days (6.79)
        self.last_read = None
        self._clock = clock or (lambda: datetime.datetime.now(datetime.timezone.utc))
        self._lock = threading.Lock()
        self._model_lock = threading.Lock()
        self._review_lock = threading.Lock()
        self._accuracy_lock = threading.Lock()
        self._models = {}            # pack sha256 -> arrival_engine.Model
        self._answers = {}           # date -> (cache key, bytes, leg_methods)

    def today(self):
        return operational_date(self._clock())

    def last_read_summary(self):
        """The latest route read for the connection checks: None before the
        first, else its outcome code, stop count, age in whole minutes, how
        its legs were measured and whether completed inspections were read
        for live progress ("read", "unavailable", or None when not asked)."""
        read = self.last_read
        if read is None:
            return None
        minutes = max(0, int((self._clock() - read["at"]).total_seconds() // 60))
        return {"outcome": read["outcome"], "stops": read["stops"], "minutes_ago": minutes,
                "legs": read.get("legs"), "progress": read.get("progress")}

    def status(self):
        """(http_status, body) for /arrival_status.json."""
        today = self.today()
        if self.pack_source is not None and today is not None:
            body = self.pack_source.status(today)
        else:
            body = {"format": "DashboardArrivalStatus", "schema": 1, "available": False,
                    "origin": None, "category": "not_configured" if self.pack_source is None else "date_unresolved",
                    "model": None, "stale": None, "validation": None}
        body["route_source"] = self.route_source.state
        body["times"] = "on" if self.times else "off"
        body["today"] = today
        return 200, json.dumps(body, sort_keys=True, allow_nan=False).encode("ascii")

    def _model_for(self, state):
        ident = state.get("identity")
        if ident is None:
            return None
        sha = ident["sha256"]
        with self._model_lock:
            if sha not in self._models:
                self._models.clear()             # keep one: packs are megabytes
                self._models[sha] = arrival_model.make_model(state["pack"])
            return self._models[sha]

    def _usable_model(self, state):
        """(model, state) for a pack state: no model without a pack, and a
        pack the engine cannot load reads as incompatible (never an error
        answer: the board still shows the route order)."""
        if state is None:
            return None, None
        try:
            return self._model_for(state), state
        except Exception:                                    # pylint: disable=broad-except
            return None, {"identity": None, "category": "incompatible"}

    def predictions(self, date=None):
        """(http_status, body) for /arrival_predictions.json?date=."""
        today = self.today()
        if today is None:
            return 503, _error("date_unresolved", "Today's date in Madison could not be worked out on this computer.")
        if date in (None, ""):
            date = today
        if not valid_date(date):
            return 400, _error("date", "The date must be YYYY-MM-DD.")
        if date != today and self.route_source.state != "synthetic":
            # Today only for staff (7.5): an earlier date is not an as-of view.
            return 400, _error("date", "Only today's inspections can be shown.")
        with self._lock:
            try:
                rows, meta = self.route_source.fetch(date)
                clean = check_rows(rows, date)
            except RouteError as exc:
                self.last_read = {"at": self._clock(), "outcome": exc.category, "stops": None}
                return 200, encode(failed_envelope(date, exc.category))
            read = {"at": self._clock(), "outcome": "ok", "stops": len(clean), "legs": None}
            self.last_read = read
            # A pack state without identity (unavailable) still gives routes,
            # without times; None (no model configured, or times switched
            # off) is route-only.
            state = self.pack_source.current() if self.pack_source is not None and self.times else None
            actual_rows, actuals_failed = None, False
            fetch_actuals = getattr(self.route_source, "fetch_actuals", None)
            # 6.84: read whenever the source offers them (not only with a
            # model): Today's routes shows each entered time, status and note.
            if fetch_actuals is not None:
                try:
                    actual_rows = fetch_actuals(date)
                except RouteError:
                    actuals_failed = True
            read["progress"] = "unavailable" if actuals_failed else ("read" if actual_rows is not None else None)
            key = cache_key(date, meta, snapshot_hash(clean), state,
                            "failed" if actuals_failed else actuals_hash(actual_rows))
            cached = self._answers.get(date)
            if cached is not None and cached[0] == key:
                read["legs"] = cached[2]
                if self.history is not None:
                    self._record_history(json.loads(cached[1]))
                return 200, cached[1]
            model, state = self._usable_model(state)
            env = build_envelope(date, clean, meta, state, model, actual_rows=actual_rows,
                                 actuals_failed=actuals_failed)
            read["legs"] = leg_methods(env)
            body = encode(env)
            self._answers = {date: (key, body, read["legs"])}
            self._record_history(env)
            return 200, body

    def review(self, date=None):
        """(http_status, body) for /arrival_review.json?date= (6.79): an
        earlier day's route sheet projected again with today's model, beside
        that day's entered results. Default: the previous working day
        (weekends and city holidays skipped, 6.80)."""
        today = self.today()
        if today is None:
            return 503, _error("date_unresolved", "Today's date in Madison could not be worked out on this computer.")
        if date in (None, ""):
            date = arrival_review.previous_working_day(today)
        if not valid_date(date):
            return 400, _error("date", "The date must be YYYY-MM-DD.")
        back = (datetime.date.fromisoformat(today) - datetime.date.fromisoformat(date)).days
        if not 1 <= back <= arrival_review.MAX_DAYS_BACK:
            return 400, _error("date", "Choose a day from the last %d days, before today." % arrival_review.MAX_DAYS_BACK)
        stamp = self._clock().strftime("%Y-%m-%dT%H:%M:%SZ")
        fetch_actuals = getattr(self.route_source, "fetch_actuals", None)
        if fetch_actuals is None:
            return 200, encode(arrival_review.failed(date, today, "not_verified", stamp))
        if not self._review_lock.acquire(blocking=False):
            return 503, _error("busy", "Another earlier-day read is running. Try again shortly.")
        try:
            try:
                rows, meta = self.route_source.fetch(date)
                clean = check_rows(rows, date)
                actual_rows = fetch_actuals(date)
            except RouteError as exc:
                return 200, encode(arrival_review.failed(date, today, exc.category, stamp))
            state = self.pack_source.current() if self.pack_source is not None and self.times else None
            key = (today, cache_key(date, dict(meta, fetched_at=None), snapshot_hash(clean), state, actuals_hash(actual_rows)))
            cached = self._reviews.get(date)
            if cached is not None and cached[0] == key:
                return 200, cached[1]
            model, state = self._usable_model(state)
            env = build_envelope(date, clean, meta, state, model, calculated_at=stamp, keep_restarted=True)
            body = encode(arrival_review.answer(date, env, actual_rows, today, stamp))
            if len(self._reviews) >= 5:
                self._reviews.clear()
            self._reviews[date] = (key, body)
            return 200, body
        finally:
            self._review_lock.release()

    def _record_history(self, env):
        # A bounded SQL read can still cross midnight. Never timestamp an
        # old day's answer with the new day's minute zero as an early forecast.
        if self.history is None:
            return
        at = self._clock()
        if env.get("date") == operational_date(at):
            self.history.record(env, self._chicago_minutes(at))

    def _chicago_minutes(self, utc=None):
        utc = utc or self._clock()
        local = utc + datetime.timedelta(hours=central_offset_hours(utc))
        return local.hour * 60 + local.minute

    def accuracy(self):
        """(http_status, body) for /arrival_accuracy.json: how the times this
        computer showed compared with the recorded times, latest days first."""
        today = self.today()
        if today is None:
            return 503, _error("date_unresolved", "Today's date in Madison could not be worked out on this computer.")
        fetch_actuals = getattr(self.route_source, "fetch_actuals", None)
        if self.history is None or fetch_actuals is None:
            body = {"format": arrival_accuracy.ANSWER_FORMAT, "schema": 1, "today": today,
                    "state": "not_kept", "days": [], "totals": arrival_accuracy.totals([])}
            return 200, json.dumps(body, sort_keys=True, allow_nan=False).encode("ascii")
        if not self._accuracy_lock.acquire(blocking=False):
            return 503, _error("busy", "The accuracy read is already running. Try again shortly.")
        try:
            body = self.history.report(today, fetch_actuals)
        finally:
            self._accuracy_lock.release()
        body["state"] = "kept"
        return 200, json.dumps(body, sort_keys=True, allow_nan=False).encode("ascii")


LEG_METHODS = ("coords", "geocode", "street", "none", "road_network", "drive_fallback")


def leg_methods(env):
    """How the projected travel legs in one answer measured distance (6.70,
    for the connection checks): a count for every LEG_METHODS entry, or
    None when nothing was projected. "coords" = both stops had Accela's own
    address coordinates (6.71); "geocode" = both addresses were in the
    model pack's geocode table (straight-line miles); "street" = the
    house-number difference, the reference model's fallback; "none" =
    neither, so the leg is treated as far. "road_network" identifies the
    street model's calculated path; "drive_fallback" its explicit typical
    calculated drive when a path is unavailable. A first/same-visit stop
    has no incoming leg."""
    counts = dict((m, 0) for m in LEG_METHODS)
    seen = False
    for stop in env.get("stops") or []:
        pred = stop.get("prediction")
        if not isinstance(pred, dict):
            continue
        seen = True
        method = pred.get("distance_method")
        if method in counts:
            counts[method] += 1
    return counts if seen else None


def _error(category, message):
    return json.dumps({"error": category, "message": message}, sort_keys=True).encode("ascii")
