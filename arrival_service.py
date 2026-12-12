"""The derived arrival answer: today's routes with projected times (plan 11.1).

The page reads one derived source, ``arrivalPredictions``. This module
builds its versioned envelope from one validated route-day answer and one
pack state (arrival_model.PackSource), and owns the operational date the
envelope is about. It is pure: no file, network or database access. The
server will wire it to ``/arrival_predictions.json?date=`` in IA2b.

Two modes share one envelope (11.1): **route-only** (IA1: model state
``not_enabled``, every prediction null) and **projected** (IA2b). The route
board, positions and flags are computed here for every route; the engine
then adds times to the routes it can calculate. An engine failure keeps the
routes and drops only the times (R-EN-4).

The raw column names in ROUTE_COLUMNS are the plan's DRAFT (section 7.2).
IA0 has not verified any of them; the live query will be written only after
it does, and this table changes with it. Synthetic tests only until then.

Standard library only, like the server.
"""

import datetime
import hashlib
import json

import arrival_engine

FORMAT = "DashboardArrivalPredictions"
SCHEMA = 1

# Draft raw route-day columns (plan 7.2/7.3), UNVERIFIED until IA0.
IDENTITY_COLUMNS = ("Agency", "AccelaID1", "AccelaID2", "AccelaID3", "InspectionId")
REQUIRED_COLUMNS = IDENTITY_COLUMNS + ("RecordID", "ScheduledDate")
NULLABLE_COLUMNS = ("InspectorId", "InspectorFirst", "InspectorLast", "RouteOrder", "Address",
                    "InspectionType", "InspectionCategory", "Status", "ResultType")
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
        if out["ScheduledDate"][:10] != date:
            raise RouteError("date", "a route row belongs to another date")
        key = stop_key(out)
        if key in seen:
            raise RouteError("identity", "two route rows share one inspection identity")
        seen.add(key)
        clean.append(out)
    return clean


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


def route_board(rows):
    """Group, order and flag every route without a model (route-only mode).

    Positions follow the verified route order with the reference's
    truncation and stable source-order tie-break; unreadable orders go last
    (R-RD-7). Returns (routes, stops) in the envelope's shape."""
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
        }
        stops[key] = stop
        if stop["inspector_id"] is None:
            stop["reasons"].append(arrival_engine.REASON_UNASSIGNED)
            unassigned.append(key)
            continue
        # Reasons visible without a model (U-4); the engine adds the rest
        # (type, and the route-wide suspension) when it runs.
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
        usable = [m for m in members if m[0] is not None]
        ordered = sorted(usable, key=lambda m: m[0]) + [m for m in members if m[0] is None]
        orders = [m[0] for m in usable]
        dupes = set(o for o in orders if orders.count(o) > 1)
        flags = []
        if dupes:
            flags.append("duplicate_orders")
        if len(members) == 1:
            flags.append("single_stop")
        names = sorted(set(m[1]["inspector_name"] for m in members if m[1]["inspector_name"]))
        for position, (order, stop) in enumerate(ordered, start=1):
            stop["position"] = position
            if order in dupes:
                stop["flags"].append("duplicate_order")
        routes.append({
            "inspector_id": inspector, "inspector_name": names[0] if len(names) == 1 else None,
            "state": "not_projected", "flags": flags, "unknown_inspector": None, "home_category": None,
            "stops": [m[1]["key"] for m in ordered],
            "permits": len(set(m[1]["parent"]["record_id"] for m in members)),
        })
    return routes, stops, unassigned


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


def _engine_rows(rows):
    return [{"key": stop_key(row), "inspector_id": row["InspectorId"], "route_order": row["RouteOrder"],
             "address": row["Address"], "inspection_type": row["InspectionType"],
             "inspection_category": row["InspectionCategory"]} for row in rows]


def _apply_projection(routes, stops, day, model):
    by_id = dict((r["inspector"], r) for r in day["routes"])
    for route in routes:
        calc = by_id[route["inspector_id"]]
        route["state"] = calc["state"]
        route["unknown_inspector"] = calc["unknown_inspector"]
        # The model's home category for this inspector groups the board
        # (plan 10.3); stops keep their own raw category for filtering.
        route["home_category"] = model.inspector_categories.get(route["inspector_id"])
        for flag in calc["flags"]:
            if flag not in route["flags"]:
                route["flags"].append(flag)
    for key, stop in stops.items():
        calc = day["stops"][key]
        for reason in calc["reasons"]:
            if reason not in stop["reasons"]:
                stop["reasons"].append(reason)
        stop["prediction"] = calc["prediction"]


def build_envelope(date, rows, source, pack_state=None, model=None, calculated_at=None):
    """The derived answer for ``date``.

    ``rows``: the raw route-day rows (validated here). ``source``: safe raw
    source metadata {"schema", "query_hash", "fetched_at", "freshness"}.
    ``pack_state``: None in route-only mode, else PackSource.current();
    ``model``: the arrival_engine.Model built from that state's pack (the
    caller caches it by hash). Raises RouteError for an unusable answer."""
    clean = check_rows(rows, date)
    routes, stops, unassigned = route_board(clean)
    model_block = _model_block(pack_state)
    if model_block["state"] == "ready":
        if model is None:
            raise ValueError("a ready pack state needs its Model")
        try:
            _apply_projection(routes, stops, arrival_engine.project_day(model, _engine_rows(clean)), model)
        except Exception:                                    # pylint: disable=broad-except
            # R-EN-4: keep the routes, drop every time, say so safely.
            for stop in stops.values():
                stop["prediction"] = None
            for route in routes:
                route["state"] = "not_projected"
                route["home_category"] = None
            model_block["state"] = "engine_failed"
    if calculated_at is None:
        calculated_at = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    ordered = [stops[key] for route in routes for key in route["stops"]] + [stops[k] for k in unassigned]
    counts = {
        "stops": len(ordered), "routes": len(routes), "unassigned": len(unassigned),
        "projected_routes": sum(1 for r in routes if r["state"] == "projected"),
        "incomplete_routes": sum(1 for r in routes if r["state"] == "incomplete"),
        "not_projected_routes": sum(1 for r in routes if r["state"] == "not_projected"),
        "projected_stops": sum(1 for s in ordered if s["prediction"] is not None),
        "permits": len(set(s["parent"]["record_id"] for s in ordered)),
    }
    return {
        "format": FORMAT, "schema": SCHEMA, "date": date,
        "source": {"state": "complete", "schema": source.get("schema"),
                   "query_hash": source.get("query_hash"), "fetched_at": source.get("fetched_at"),
                   "freshness": source.get("freshness"), "rows": len(clean),
                   "snapshot_hash": snapshot_hash(clean)},
        "model": model_block,
        "engine": {"engine_contract": arrival_engine.ENGINE_CONTRACT,
                   "normalization_contract": arrival_engine.NORMALIZATION_CONTRACT},
        "calculated_at": calculated_at, "counts": counts, "routes": routes,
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
            "counts": None, "routes": [], "unassigned": [], "stops": []}


def cache_key(date, source, rows_hash, pack_state):
    """Derived answers are cached by every identity they depend on (11.1),
    never by date or model label alone."""
    ident = (pack_state or {}).get("identity") or {}
    return (date, source.get("schema"), source.get("query_hash"), rows_hash, ident.get("sha256"),
            arrival_engine.ENGINE_CONTRACT, arrival_engine.NORMALIZATION_CONTRACT)


def encode(envelope):
    """Bytes for the response, refused when over the answer budget."""
    data = json.dumps(envelope, sort_keys=True, allow_nan=False, separators=(",", ":")).encode("utf-8")
    if len(data) > BUDGETS["answer_bytes"]:
        raise RouteError("too_large", "the derived answer exceeds its size budget")
    return data
