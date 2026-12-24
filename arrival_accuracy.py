"""How the projections did (6.78): each day's shown times, kept and scored.

The trainer's scores replay recorded visit order. They do not say how good
the times staff actually saw were. So the server keeps, per Madison day,
each inspection's FIRST projected time shown on this computer and its LAST
one before a result was recorded, and later compares both with the recorded
times (the same checked inspection_actuals rows the trainer reads).

One small JSON file per day in this person's own folder (outside versions/,
like the model's last-good copy): inspection keys, inspector codes and
minutes only; no address, permit text or name. Nothing leaves the computer.
Days older than KEEP_DAYS are deleted. A day's score becomes final only
after FINAL_AFTER_DAYS and after its following city working day has ended.
The first and up to MAX_UPDATES latest distinct forecasts are retained;
only observations strictly before the entered minute can be scored.

Pure apart from SnapshotStore's file reads and writes. Standard library only.
"""

import datetime
import json
import math
import os
import re
import time

import arrival_actuals
import arrival_progress

FORMAT = "DashboardArrivalHistory"
SCHEMA = 1
ANSWER_FORMAT = "DashboardArrivalAccuracy"
KEEP_DAYS = 120
FINAL_AFTER_DAYS = 2
SHOW_DAYS = 10
MAX_STOPS = 3000
MAX_FILE_BYTES = 4 * 1024 * 1024
MAX_UPDATES = 16
REPORT_SECONDS = 90
SCORE_POLICY = "before-result-workday-v4"
NAME_RE = re.compile(r"^(\d{4}-\d{2}-\d{2})\.json$")


def _entry(prediction, at_min):
    return [round(prediction["pred_min"], 1), round(prediction["earliest_min"], 1),
            round(prediction["latest_min"], 1), int(at_min), prediction.get("basis") or "plan"]


def record(history, env, at_min):
    """Fold one answer into the day's history dict (returned). Keeps each
    stop's first projection, and its latest one until a result is recorded."""
    if history is None:
        ident = (env.get("model") or {}).get("identity") or {}
        history = {"format": FORMAT, "schema": SCHEMA, "date": env["date"],
                   "model": {"version": ident.get("model_version"), "short_hash": ident.get("short_hash")},
                   "stops": {}, "score": None}
    stops = history["stops"]
    ident = (env.get("model") or {}).get("identity") or {}
    current_model = {"version": ident.get("model_version"), "short_hash": ident.get("short_hash")}
    for stop in env.get("stops") or []:
        p = stop.get("prediction")
        if not p or not stop.get("inspector_id") or arrival_progress.finished(stop):
            continue
        if current_model["short_hash"] and history["model"] != current_model:
            history["model"] = ({"version": "Mixed models", "short_hash": None} if stops else current_model)
        entry = _entry(p, at_min)
        rec = stops.get(stop["key"])
        if rec is None:
            if len(stops) >= MAX_STOPS:
                continue
            stops[stop["key"]] = {"inspector": stop["inspector_id"], "first": entry, "last": entry,
                                  "updates": [entry]}
        else:
            updates = rec.setdefault("updates", [rec["first"], rec["last"]])
            # Identical projections are the same evidence, not a later
            # forecast. Retain bounded earlier revisions so a delayed
            # result read cannot erase the latest eligible prediction.
            if entry[:3] != rec["last"][:3] or entry[4] != rec["last"][4]:
                updates.append(entry)
                rec["updates"] = updates[-MAX_UPDATES:]
                rec["last"] = entry
    return history


def _summary(errors, inside):
    n = len(errors)
    if not n:
        return None
    absolute = sorted(abs(e) for e in errors)
    mid = n // 2
    median = absolute[mid] if n % 2 else (absolute[mid - 1] + absolute[mid]) / 2.0
    return {"n": n, "mae": round(sum(absolute) / n, 1), "median": round(median, 1),
            "within15": round(sum(1 for e in absolute if e <= 15) / float(n), 3),
            "within30": round(sum(1 for e in absolute if e <= 30) / float(n), 3),
            "inside": round(inside / float(n), 3), "bias": round(sum(errors) / float(n), 1)}


def score(history, actual_rows):
    """{"stops", "scored", "first", "last"}: each projection compared with the
    recorded time, counted only when it was made before that time (a time
    shown after the visit is not a forecast)."""
    times, _visits = arrival_progress.results_today(actual_rows)
    out = {"stops": len(history["stops"]), "scored": 0}
    for which in ("first", "last"):
        errors, inside = [], 0
        for key, rec in history["stops"].items():
            t = times.get(key)
            # Keep observation order when several revisions share a minute.
            candidates = [rec["first"]]
            if which == "last":
                candidates.extend(rec.get("updates", []))
                candidates.append(rec["last"])
            eligible = [p for p in candidates if t is not None and p[3] < t]
            if not eligible:
                continue
            entry = max(enumerate(eligible), key=lambda hit: (hit[1][3], hit[0]))[1]
            errors.append(entry[0] - t)
            inside += entry[1] <= t <= entry[2]
        out[which] = _summary(errors, inside)
    out["scored"] = out["first"]["n"] if out["first"] else 0
    return out


def totals(days):
    """Visit-weighted totals over scored days (each day's summary is already
    an average; weight by its count)."""
    out = {}
    for which in ("first", "last"):
        parts = [d[which] for d in days if d.get(which)]
        n = sum(p["n"] for p in parts)
        if not n:
            out[which] = None
            continue
        out[which] = {"n": n}
        for field in ("mae", "within15", "within30", "inside", "bias"):
            out[which][field] = round(sum(p[field] * p["n"] for p in parts) / n, 3 if field[0] in "wi" else 1)
        # A median does not combine; the totals show the average error only.
        out[which]["median"] = None
    return out


def _days_apart(a, b):
    return (datetime.date.fromisoformat(b) - datetime.date.fromisoformat(a)).days


def _number(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def _summary_ok(s):
    if s is None:
        return True
    if not isinstance(s, dict) or set(s) != {"n", "mae", "median", "within15", "within30", "inside", "bias"}:
        return False
    return (type(s["n"]) is int and 0 < s["n"] <= MAX_STOPS and
            all(_number(s[k]) for k in ("mae", "median", "within15", "within30", "inside", "bias")) and
            s["mae"] >= 0 and s["median"] >= 0 and all(0 <= s[k] <= 1 for k in ("within15", "within30", "inside")))


def _history_ok(data, day):
    if not (arrival_actuals.valid_day(day) and isinstance(data, dict) and data.get("format") == FORMAT
            and type(data.get("schema")) is int and data["schema"] == SCHEMA and data.get("date") == day
            and isinstance(data.get("stops"), dict) and len(data["stops"]) <= MAX_STOPS):
        return False
    model = data.get("model")
    if not isinstance(model, dict) or set(model) != {"version", "short_hash"}:
        return False
    if any(v is not None and (not isinstance(v, str) or len(v) > 100) for v in model.values()):
        return False
    def entry_ok(p):
        return (isinstance(p, list) and len(p) == 5 and all(_number(v) for v in p[:3])
                and p[1] <= p[0] <= p[2] and type(p[3]) is int and 0 <= p[3] <= 1439
                and p[4] in ("plan", "progress"))
    for key, rec in data["stops"].items():
        if not (isinstance(key, str) and 0 < len(key) <= 2004 and isinstance(rec, dict)
                and isinstance(rec.get("inspector"), str) and 0 < len(rec["inspector"]) <= 400
                and entry_ok(rec.get("first")) and entry_ok(rec.get("last"))):
            return False
        updates = rec.get("updates", [])
        if not isinstance(updates, list) or len(updates) > MAX_UPDATES or not all(entry_ok(p) for p in updates):
            return False
    s = data.get("score")
    return s is None or (isinstance(s, dict) and set(s) == {"stops", "scored", "first", "last"}
                         and all(type(s[k]) is int and 0 <= s[k] <= MAX_STOPS for k in ("stops", "scored"))
                         and _summary_ok(s["first"]) and _summary_ok(s["last"]))


class SnapshotStore(object):
    """This computer's daily history files in ``folder`` (None: keep nothing)."""

    def __init__(self, folder):
        self.folder = folder
        self._day = None
        self._history = None

    def _path(self, day):
        return os.path.join(self.folder, day + ".json")

    def load(self, day):
        try:
            with open(self._path(day), "rb") as fh:
                raw = fh.read(MAX_FILE_BYTES + 1)
                if len(raw) > MAX_FILE_BYTES:
                    return None
                data = json.loads(raw.decode("utf-8"))
        except (OSError, ValueError, UnicodeError, RecursionError):
            return None
        if not _history_ok(data, day):
            return None
        return data

    def save(self, history):
        import arrival_model
        os.makedirs(self.folder, exist_ok=True)
        data = json.dumps(history, sort_keys=True, separators=(",", ":"), allow_nan=False).encode("ascii")
        if len(data) > MAX_FILE_BYTES:
            raise OSError("history budget exceeded")
        arrival_model._atomic_write(self._path(history["date"]), data)

    def record(self, env, at_min):
        """Add one answer to its day's file. Never raises: keeping history
        must not cost staff their board."""
        if not self.folder or not env.get("date"):
            return False
        try:
            day = env["date"]
            if self._day != day:
                self._history, self._day = self.load(day), day
                self.prune(day)
            self._history = record(self._history, env, at_min)
            if self._history["stops"]:
                self.save(self._history)
            return True
        except Exception:                                    # pylint: disable=broad-except
            return False

    def days(self):
        try:
            names = os.listdir(self.folder) if self.folder else []
        except OSError:
            return []
        return sorted((m.group(1) for m in (NAME_RE.match(n) for n in names)
                       if m and arrival_actuals.valid_day(m.group(1))), reverse=True)

    def prune(self, today):
        for day in self.days():
            try:
                if _days_apart(day, today) > KEEP_DAYS:
                    os.remove(self._path(day))
            except (OSError, ValueError):
                pass

    def report(self, today, read_actuals, clock=None):
        """The accuracy answer for the latest SHOW_DAYS days with history.
        ``read_actuals(day)`` returns that day's completed rows or raises.
        Stop starting reads after REPORT_SECONDS; existing SQL deadlines
        still bound a read already in flight. Do not hold the board lock.
        """
        days = []
        clock = clock or time.monotonic
        deadline = clock() + REPORT_SECONDS
        for day in self.days():
            if len(days) >= SHOW_DAYS:
                break
            if day > today:
                continue
            history = self.load(day)
            if history is None:
                continue
            final = (_days_apart(day, today) >= FINAL_AFTER_DAYS
                     and today > arrival_actuals.next_working_day(day))
            item = {"date": day, "model": history.get("model"), "state": "final" if final else "so_far"}
            scored = history.get("score") if final and history.get("score_policy") == SCORE_POLICY else None
            if scored is None:
                try:
                    if clock() >= deadline:
                        raise TimeoutError("accuracy read budget exceeded")
                    scored = score(history, read_actuals(day))
                except Exception:                            # pylint: disable=broad-except
                    item.update(state="unavailable", stops=len(history["stops"]), scored=0, first=None, last=None)
                    days.append(item)
                    continue
                if final:
                    history["score"] = scored
                    history["score_policy"] = SCORE_POLICY
                    try:
                        self.save(history)
                    except OSError:
                        pass
            item.update(scored)
            days.append(item)
        return {"format": ANSWER_FORMAT, "schema": 1, "today": today, "days": days,
                "totals": totals([d for d in days if d["state"] != "unavailable"])}
