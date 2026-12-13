"""The arrival model pack: strict reading and checking (plan section 8).

A model pack is one data-only JSON document the model lab exports
(kpbunnow/inspector-arrival-prediction, ``ia-export-dashboard-model``): the
lookup tables, globals, calibration, constants and vocabulary the reference
Predictor reads, canonical geocodes, and identity/provenance. Nothing in it
is code. This module decides whether a pack's bytes may be used at all;
arrival_engine.py then calculates with it.

Fail closed (R-MP-3, R-MP-6): unknown fields, unsupported schema or
contracts, non-finite or boolean numbers, numeric strings, out-of-range
values, conflicting duplicate lookup rows, a wrong SHA-256 sidecar and
anything over budget are refused, with a short reason that names no path
and quotes no content. The model lab's exporter applies the same rules
(its pack.py); the reference vectors record its BUDGETS and a test checks
they equal ours.

The second half (``PackSource``) gets the bytes (R-MP-2..R-MP-5, R-SV-2):
it reads the approved share's ``current.txt`` pointer, the one immutable pack
it names and that pack's sidecar, with a bounded deadline, and keeps a
validated per-user last-good copy. A share that is missing, slow, invalid or
incompatible never replaces the last-good copy and never yields bad bytes.
``status()`` is the safe summary /arrival_status.json will serve: identity,
origin and failure categories, never content, paths or error text.

The loopback server imports this module; it ships in the release and
developer kits. Standard library only, like the server.
"""

import datetime
import hashlib
import json
import math
import os
import re
import threading
import time
import uuid

import arrival_engine
import arrival_street_model

FORMAT = "DashboardArrivalModel"
SCHEMA = 1
SUPPORTED_ENGINE_CONTRACTS = (arrival_engine.ENGINE_CONTRACT, arrival_street_model.ENGINE_CONTRACT)
SUPPORTED_NORMALIZATION_CONTRACTS = (arrival_engine.NORMALIZATION_CONTRACT, arrival_street_model.NORMALIZATION_CONTRACT)

# Initial budgets (R-MP-7), the same numbers as the exporter's. Measured
# real sizes may revise them before release; change both sides together.
BUDGETS = {
    "pack_bytes": 8 * 1024 * 1024,
    "table_rows": 5000,
    "geocodes": 250000,
    "calibrated_inspectors": 500,
    "vocabulary_entries": 1000,
    "id_chars": 32,
    "text_chars": 200,
}

CONSTANTS = ("START_MIN", "END_MAX", "EARLIEST_FLOOR", "LATEST_CAP", "LOAD_DECAY_RANKS",
             "MIN_TRANSIT_STD", "MIN_FIRST_STD", "VARIANCE_DAMPEN", "CONFIDENCE_Z",
             "BUCKET_STD_SHRINK_K", "LOW_CONFIDENCE_BANDS", "LOW_CONFIDENCE_WIDEN",
             "GEO_NEAR_MILES", "GEO_MID_MILES", "STREET_NEAR", "STREET_MID",
             "EARTH_RADIUS_MILES")
STAT_COLUMNS = ("mean", "std", "count")
CALIBRATION_BOUNDS = {
    "first_stop_offset": (-720.0, 720.0), "drift_offset": (-720.0, 720.0),
    "per_transit_alpha": (-0.95, 5.0), "per_transit_offset": (-120.0, 120.0),
    "var_dampen": (0.0, 2.0), "load_coef": (-120.0, 120.0), "load_ref": (0.0, 500.0),
    "z_early": (0.01, 10.0), "z_late": (0.01, 10.0),
}
TOP_LEVEL = ("format", "schema", "engine_contract", "normalization_contract", "model_version",
             "calibration_type", "calibration_schema", "base_fingerprint", "provenance",
             "constants", "vocabulary", "globals", "tables", "calibration", "geocodes")
VALIDATION_FIELDS = ("method", "fidelity", "date_from", "date_to", "samples", "inspectors",
                     "coverage", "bias", "mae", "window_width", "base_fingerprint",
                     "reference_commit", "validated_at")

_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_STAMP = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")
_COMMIT = re.compile(r"^[0-9a-f]{40}$")
_FINGERPRINT = re.compile(r"^[0-9a-f]{8,64}$")
_SIDECAR = re.compile(r"^([0-9a-f]{64})  ([A-Za-z0-9._-]{1,128})\n?$")


class PackError(ValueError):
    """The pack cannot be used. ``category`` is a stable code for
    diagnostics; the message is short, safe to show, and names no path."""

    def __init__(self, category, message):
        super().__init__(message)
        self.category = category


def _need(cond, message, category="invalid"):
    if not cond:
        raise PackError(category, message)


def _is_number(value):
    return (isinstance(value, (int, float)) and not isinstance(value, bool)
            and math.isfinite(value))


def _is_int(value):
    return isinstance(value, int) and not isinstance(value, bool)


def _text(value, limit, where):
    _need(isinstance(value, str) and 0 < len(value) <= limit,
          "%s must be text of 1-%d characters" % (where, limit))


def _exact_keys(obj, required, optional, where):
    _need(isinstance(obj, dict), "%s is not an object" % where)
    keys = set(obj)
    missing = set(required) - keys
    _need(not missing, "%s is missing %s" % (where, ", ".join(sorted(missing))))
    extra = keys - set(required) - set(optional)
    _need(not extra, "%s has unknown fields" % where)


# -- Bytes -------------------------------------------------------------------

def parse_pack_bytes(data, sidecar=None, name=None):
    """Check bytes (and their sidecar, when given) and return the pack dict.

    The size is checked before parsing; JSON with NaN/Infinity, repeated
    keys or invalid UTF-8 is refused."""
    _need(isinstance(data, bytes), "pack is not bytes")
    _need(len(data) <= arrival_street_model.MAX_BYTES, "pack exceeds its size budget", "too_large")
    if sidecar is not None:
        check_sidecar(data, sidecar, name)

    def no_constants(token):
        raise PackError("invalid", "pack holds a non-finite number")

    def no_repeats(pairs):
        out = {}
        for key, value in pairs:
            _need(key not in out, "pack repeats a key")
            out[key] = value
        return out
    try:
        pack = json.loads(data.decode("utf-8"), parse_constant=no_constants,
                          object_pairs_hook=no_repeats)
    except (UnicodeDecodeError, ValueError) as exc:
        if isinstance(exc, PackError):
            raise
        raise PackError("invalid", "pack is not valid JSON")
    if not isinstance(pack, dict) or pack.get("format") != arrival_street_model.FORMAT:
        _need(len(data) <= BUDGETS["pack_bytes"], "pack exceeds its size budget", "too_large")
    validate_pack(pack)
    return pack


def check_sidecar(data, sidecar, name=None):
    """A sha256sum-format sidecar must name the file and match its bytes.

    It detects accidental corruption, not a writer who can replace both
    files (R-SP-6); share write access is the control for that."""
    text = sidecar.decode("ascii", "replace") if isinstance(sidecar, bytes) else str(sidecar)
    m = _SIDECAR.match(text)
    _need(bool(m), "pack checksum file is malformed", "checksum")
    _need(name is None or m.group(2) == name, "pack checksum names a different file", "checksum")
    _need(hashlib.sha256(data).hexdigest() == m.group(1), "pack checksum does not match", "checksum")


# -- Structure ---------------------------------------------------------------

def validate_pack(pack):
    """Refuse a pack this engine cannot use exactly (raises PackError)."""
    if isinstance(pack, dict) and pack.get("format") == arrival_street_model.FORMAT:
        try:
            arrival_street_model.validate(pack)
        except (ValueError, TypeError, KeyError, OverflowError, RecursionError):
            raise PackError("incompatible", "The street model cannot be used. Export it again with this dashboard.") from None
        return
    _exact_keys(pack, TOP_LEVEL, ("validation",), "pack")
    _need(pack["format"] == FORMAT and _is_int(pack["schema"]) and pack["schema"] == SCHEMA,
          "not a schema 1 arrival model pack", "incompatible")
    _need(pack["engine_contract"] == arrival_engine.ENGINE_CONTRACT,
          "pack needs a newer dashboard (engine contract)", "incompatible")
    _need(pack["normalization_contract"] == arrival_engine.NORMALIZATION_CONTRACT,
          "pack needs a newer dashboard (normalization contract)", "incompatible")
    _text(pack["model_version"], BUDGETS["id_chars"], "model_version")
    _text(pack["calibration_type"], BUDGETS["id_chars"], "calibration_type")
    _need(_is_int(pack["calibration_schema"]) and 0 < pack["calibration_schema"] < 100,
          "calibration_schema must be a small integer")
    _need(isinstance(pack["base_fingerprint"], str) and bool(_FINGERPRINT.match(pack["base_fingerprint"])),
          "base_fingerprint must be 8-64 lowercase hex characters")
    _check_provenance(pack["provenance"])
    _check_constants(pack["constants"])
    _check_vocabulary(pack["vocabulary"])
    _check_globals(pack["globals"])
    _exact_keys(pack["tables"], tuple(arrival_engine.TABLE_FILTERS), (), "tables")
    for name in arrival_engine.TABLE_FILTERS:
        _check_table(name, pack["tables"][name])
    _check_calibration(pack["calibration"])
    _check_geocodes(pack["geocodes"])
    if "validation" in pack:
        _check_validation(pack["validation"], pack)


def _calendar_value(value, stamp=False):
    """Match the wire spelling AND a real calendar date/time."""
    pattern = _STAMP if stamp else _DATE
    if not isinstance(value, str) or not pattern.fullmatch(value):
        return False
    try:
        if stamp:
            datetime.datetime.fromisoformat(value)
        else:
            datetime.date.fromisoformat(value)
    except ValueError:
        return False
    return True


def _check_provenance(prov):
    _exact_keys(prov, ("reference_commit", "exporter_version", "exported_at",
                       "calibrated_through", "drift_target_date"), (), "provenance")
    _need(isinstance(prov["reference_commit"], str) and bool(_COMMIT.match(prov["reference_commit"])),
          "provenance.reference_commit must be a full commit")
    _text(prov["exporter_version"], BUDGETS["id_chars"], "provenance.exporter_version")
    _need(_calendar_value(prov["exported_at"], stamp=True),
          "provenance.exported_at must be YYYY-MM-DDTHH:MM:SSZ")
    for key in ("calibrated_through", "drift_target_date"):
        value = prov[key]
        _need(value is None or _calendar_value(value),
              "provenance.%s must be YYYY-MM-DD or null" % key)
    if prov["calibrated_through"] and prov["drift_target_date"]:
        _need(prov["calibrated_through"] <= prov["drift_target_date"], "provenance dates are out of order")


def _check_constants(c):
    _exact_keys(c, CONSTANTS, (), "constants")
    for name in CONSTANTS:
        if name == "LOW_CONFIDENCE_BANDS":
            bands = c[name]
            _need(isinstance(bands, list) and all(b in arrival_engine.BANDS for b in bands)
                  and len(set(bands)) == len(bands), "constants.LOW_CONFIDENCE_BANDS must list workload bands")
        else:
            _need(_is_number(c[name]), "constants.%s must be a finite number" % name)
    for name in ("START_MIN", "END_MAX", "EARLIEST_FLOOR", "LATEST_CAP"):
        _need(0 <= c[name] <= 1439, "constants.%s must be a time of day in minutes" % name)
    _need(c["START_MIN"] <= c["END_MAX"] and c["EARLIEST_FLOOR"] <= c["LATEST_CAP"],
          "constants describe an empty operating window")
    _need(c["LOAD_DECAY_RANKS"] > 0 and c["BUCKET_STD_SHRINK_K"] > 0 and c["EARTH_RADIUS_MILES"] > 0,
          "constants must keep positive denominators")
    _need(c["MIN_TRANSIT_STD"] >= 0 and c["MIN_FIRST_STD"] >= 0 and c["CONFIDENCE_Z"] > 0
          and 0 < c["VARIANCE_DAMPEN"] <= 2 and c["LOW_CONFIDENCE_WIDEN"] > 0,
          "constants hold an out-of-range spread value")
    _need(0 <= c["GEO_NEAR_MILES"] <= c["GEO_MID_MILES"] and 0 <= c["STREET_NEAR"] <= c["STREET_MID"],
          "constants hold out-of-order distance bands")


def _check_vocabulary(v):
    groups = ("inspector_categories", "type_map", "category_consolidation")
    _exact_keys(v, groups, (), "vocabulary")
    for group in groups:
        table = v[group]
        _need(isinstance(table, dict) and len(table) <= BUDGETS["vocabulary_entries"],
              "vocabulary.%s must be an object within budget" % group)
        for key, value in table.items():
            _text(key, BUDGETS["text_chars"], "vocabulary.%s key" % group)
            _text(value, BUDGETS["text_chars"], "vocabulary.%s value" % group)
    for group in ("inspector_categories", "type_map"):
        for key in v[group]:
            _need(key == key.strip().upper(), "vocabulary.%s keys must be trimmed upper case" % group)


def _check_globals(g):
    _exact_keys(g, ("gTm", "gTs", "gFm", "gFs", "confidence_z"), (), "globals")
    for key in g:
        _need(_is_number(g[key]), "globals.%s must be a finite number" % key)
    _need(g["gTs"] >= 0 and g["gFs"] >= 0 and g["confidence_z"] > 0, "globals hold a negative spread")


def _check_table(name, table):
    where = "tables.%s" % name
    _exact_keys(table, ("columns", "rows"), (), where)
    columns, rows = table["columns"], table["rows"]
    filters = arrival_engine.TABLE_FILTERS[name]
    allowed = filters + STAT_COLUMNS
    _need(isinstance(columns, list) and len(set(columns)) == len(columns)
          and all(c in allowed for c in columns), "%s has unknown or repeated columns" % where)
    _need(isinstance(rows, list) and len(rows) <= BUDGETS["table_rows"], "%s rows exceed budget" % where)
    if rows:
        _need("mean" in columns and "std" in columns, "%s has rows but no mean/std" % where)
    key_positions = [i for i, c in enumerate(columns) if c in filters]
    seen = {}
    for row in rows:
        _need(isinstance(row, list) and len(row) == len(columns), "%s row has the wrong width" % where)
        cells = dict(zip(columns, row))
        for col in filters:
            if cells.get(col) is not None:
                _text(cells[col], BUDGETS["text_chars"], "%s.%s" % (where, col))
        # A null mean/std/count would be NaN in the reference: a NaN
        # projection or a crash. Refuse the pack instead.
        _need(_is_number(cells["mean"]) and _is_number(cells["std"]) and cells["std"] >= 0,
              "%s row needs a finite mean and nonnegative std" % where)
        if "count" in cells:
            _need(_is_int(cells["count"]) and 0 <= cells["count"] <= 10 ** 7,
                  "%s.count must be a nonnegative integer" % where)
        key = tuple(row[i] for i in key_positions)
        if key in seen:
            # First match wins, so a later different row for the same key
            # is dead weight at best and a damaged export at worst.
            _need(seen[key] == row, "%s has conflicting rows for one lookup key" % where)
        else:
            seen[key] = row


def _check_calibration(cal):
    _need(isinstance(cal, dict) and len(cal) <= BUDGETS["calibrated_inspectors"],
          "calibration must be an object within budget")
    for insp, fields in cal.items():
        _text(insp, BUDGETS["id_chars"], "calibration inspector ID")
        _need(insp == insp.strip().upper(), "calibration inspector IDs must be trimmed upper case")
        _exact_keys(fields, (), tuple(CALIBRATION_BOUNDS), "calibration entry")
        for key, value in fields.items():
            low, high = CALIBRATION_BOUNDS[key]
            _need(_is_number(value) and low <= value <= high, "calibration.%s is out of range" % key)


def _check_geocodes(geo):
    _need(isinstance(geo, dict) and len(geo) <= BUDGETS["geocodes"], "geocodes must be an object within budget")
    for key, value in geo.items():
        _text(key, BUDGETS["text_chars"], "geocode key")
        # A non-canonical key can never be looked up; the exporter drops them.
        _need(arrival_engine.address_key(key) == key, "geocode keys must be canonical address keys")
        _need(isinstance(value, list) and len(value) == 2 and all(_is_number(x) for x in value)
              and -90 <= value[0] <= 90 and -180 <= value[1] <= 180, "geocodes must be in-range [lat, lon]")


def _check_validation(val, pack):
    _exact_keys(val, VALIDATION_FIELDS, (), "validation")
    _text(val["method"], BUDGETS["text_chars"], "validation.method")
    _need(val["fidelity"] in ("full", "directional"), "validation.fidelity must be full or directional")
    for key in ("date_from", "date_to"):
        _need(_calendar_value(val[key]), "validation.%s must be YYYY-MM-DD" % key)
    _need(val["date_from"] <= val["date_to"], "validation dates are out of order")
    for key in ("samples", "inspectors"):
        _need(_is_int(val[key]) and val[key] >= 0, "validation.%s must be a nonnegative integer" % key)
    _need(_is_number(val["coverage"]) and 0 <= val["coverage"] <= 1, "validation.coverage must be 0-1")
    _need(_is_number(val["bias"]), "validation.bias must be a finite number")
    for key in ("mae", "window_width"):
        _need(_is_number(val[key]) and val[key] >= 0, "validation.%s must be nonnegative" % key)
    _need(val["base_fingerprint"] == pack["base_fingerprint"]
          and val["reference_commit"] == pack["provenance"]["reference_commit"],
          "validation belongs to a different model or reference code")
    _need(_calendar_value(val["validated_at"], stamp=True),
          "validation.validated_at must be YYYY-MM-DDTHH:MM:SSZ")


def identity(pack, data):
    """The safe identity shown to staff and diagnostics (R-MP-8): version,
    calibration date and a short content hash, never content."""
    return {
        "model_version": pack["model_version"],
        "sha256": hashlib.sha256(data).hexdigest(),
        "short_hash": hashlib.sha256(data).hexdigest()[:12],
        "calibrated_through": pack["provenance"]["calibrated_through"],
        "engine_contract": pack["engine_contract"],
        "normalization_contract": pack["normalization_contract"],
        "base_fingerprint": pack["base_fingerprint"],
    }


def make_model(pack):
    """Dispatch only an already validated pack; never reinterpret transit
    tables as site times or read a separate mutable map during prediction.
    """
    if pack.get("format") == arrival_street_model.FORMAT:
        return arrival_street_model.Model(pack)
    return arrival_engine.Model(pack)


# -- Distribution: the approved share and the per-user last-good copy ---------

POINTER_NAME = "current.txt"          # in the share's arrival_model folder
LAST_GOOD_PACK = "last_good.json"     # in the per-user arrival_model folder
LAST_GOOD_META = "last_good.meta.json"
LAST_GOOD_BUNDLE = "last_good.bundle"  # one atomic replacement of metadata + exact pack bytes
PACK_NAME = re.compile(r"^arrival_model_[A-Za-z0-9.-]{1,32}_\d{8}_[0-9a-f]{12}\.json$")
POINTER_BYTES = 256
SIDECAR_BYTES = 512
SHARE_DEADLINE_SECONDS = 10.0   # an offline UNC share can hang a read for minutes
RECHECK_SECONDS = 60.0          # R-SV-2: look at the share at most once a minute
MODEL_STALE_DAYS = 21           # R-MP-9: a warning only; weekly upkeep stays required

# Why a pack came from where it did. Safe to show and to log.
CATEGORIES = ("not_configured", "unreachable", "timeout", "pointer", "invalid",
              "incompatible", "checksum", "too_large", "last_good_unwritable")


def read_pointer(raw):
    """The one pack basename current.txt may name. Anything else (a path,
    traversal, an absolute or UNC name, a second line) is refused."""
    _need(isinstance(raw, bytes) and len(raw) <= POINTER_BYTES, "model pointer is too large", "pointer")
    try:
        text = raw.decode("ascii")
    except UnicodeDecodeError:
        raise PackError("pointer", "model pointer is not plain text")
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    _need(len(lines) == 1 and bool(PACK_NAME.match(lines[0])), "model pointer does not name one pack", "pointer")
    return lines[0]


def _read_limited(path, limit, category):
    with open(path, "rb") as fh:
        data = fh.read(limit + 1)
    _need(len(data) <= limit, "a model file is larger than allowed", category)
    return data


def read_share(folder):
    """(name, data, sidecar) for the pack the share currently points at.

    Raises PackError (category ``unreachable`` for any OS error, without the
    error's text: it would name the path). Every check that decides whether
    the bytes are usable is done by the caller with parse_pack_bytes."""
    try:
        name = read_pointer(_read_limited(os.path.join(folder, POINTER_NAME), POINTER_BYTES, "pointer"))
        data = _read_limited(os.path.join(folder, name), arrival_street_model.MAX_BYTES, "too_large")
        sidecar = _read_limited(os.path.join(folder, name + ".sha256"), SIDECAR_BYTES, "checksum")
    except OSError:
        raise PackError("unreachable", "the model folder could not be read")
    return name, data, sidecar


def _atomic_write(path, data):
    tmp = "%s.%s.tmp" % (path, uuid.uuid4().hex)
    try:
        with open(tmp, "wb") as fh:
            fh.write(data)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


def save_last_good(folder, name, data, sidecar):
    """Keep a validated pack for when the share is unavailable (R-MP-4).

    A single bundle commits metadata and exact pack bytes together. A crash
    or disk failure leaves the previous copy usable, not a mismatched pair.
    Callers pass only bytes already validated."""
    os.makedirs(folder, exist_ok=True)
    meta = {"name": name, "sha256": hashlib.sha256(data).hexdigest(),
            "sidecar": sidecar.decode("ascii") if isinstance(sidecar, bytes) else sidecar}
    header = json.dumps(meta, sort_keys=True).encode("ascii")
    _atomic_write(os.path.join(folder, LAST_GOOD_BUNDLE), header + b"\n" + data)


def load_last_good(folder):
    """(name, pack, data) for the saved copy, revalidated in full, or None
    when there is none or it no longer passes (it is then not used)."""
    try:
        try:
            bundle = _read_limited(os.path.join(folder, LAST_GOOD_BUNDLE),
                                   arrival_street_model.MAX_BYTES + SIDECAR_BYTES * 2 + 1, "too_large")
        except FileNotFoundError:
            # Read older installations' paired cache until the next good
            # share read saves the bundle. A corrupt bundle never falls back
            # silently to a superseded pair.
            meta_raw = _read_limited(os.path.join(folder, LAST_GOOD_META), SIDECAR_BYTES * 2, "invalid")
            data = _read_limited(os.path.join(folder, LAST_GOOD_PACK), arrival_street_model.MAX_BYTES, "too_large")
        else:
            meta_raw, separator, data = bundle.partition(b"\n")
            _need(bool(separator) and len(meta_raw) <= SIDECAR_BYTES * 2, "last-good header is invalid")
        meta = json.loads(meta_raw.decode("ascii"))
        _need(isinstance(meta, dict) and set(meta) == {"name", "sha256", "sidecar"}
              and isinstance(meta["name"], str) and bool(PACK_NAME.match(meta["name"]))
              and meta["sha256"] == hashlib.sha256(data).hexdigest(), "last-good copy is inconsistent")
        pack = parse_pack_bytes(data, meta["sidecar"], meta["name"])
    except (OSError, ValueError, UnicodeDecodeError):
        return None
    return meta["name"], pack, data


def _days_between(first, second):
    a = datetime.date.fromisoformat(first)
    b = datetime.date.fromisoformat(second)
    return (b - a).days


class PackSource:
    """The pack the server calculates with, and why (R-MP-3/R-MP-4, R-SV-2).

    ``current()`` returns a state dict: ``pack``/``data``/``identity`` (None
    when no usable pack), ``origin`` ("share", "last_good" or None) and
    ``category`` (None, or why the share was not used). The share is read at
    most once per RECHECK_SECONDS unless ``refresh=True``. One read at a time
    runs on a daemon thread and the caller waits at most the deadline: a
    hung share costs one stuck thread, never one per request, and the next
    caller gets the last-good copy until that read returns.
    """

    def __init__(self, share_folder, last_good_folder, deadline=SHARE_DEADLINE_SECONDS,
                 recheck=RECHECK_SECONDS, clock=time.monotonic, reader=read_share):
        self._share = share_folder or ""
        self._last_good = last_good_folder
        self._deadline = deadline
        self._recheck = recheck
        self._clock = clock
        self._reader = reader
        self._lock = threading.Lock()
        self._worker = None          # the one share read in flight, if any
        self._checked_at = None
        self._state = None

    def _fallback(self, category):
        saved = load_last_good(self._last_good) if self._last_good else None
        if saved is None:
            return {"pack": None, "data": None, "identity": None, "origin": None,
                    "name": None, "category": category}
        name, pack, data = saved
        return {"pack": pack, "data": data, "identity": identity(pack, data),
                "origin": "last_good", "name": name, "category": category}

    def _from_share(self):
        name, data, sidecar = self._reader(self._share)
        pack = parse_pack_bytes(data, sidecar, name)
        state = {"pack": pack, "data": data, "identity": identity(pack, data),
                 "origin": "share", "name": name, "category": None}
        saved = load_last_good(self._last_good) if self._last_good else None
        if self._last_good and (saved is None or saved[2] != data or
                                not os.path.isfile(os.path.join(self._last_good, LAST_GOOD_BUNDLE))):
            try:
                save_last_good(self._last_good, name, data, sidecar)
            except OSError:
                state["category"] = "last_good_unwritable"
        return state

    def _start_read(self):
        box = {}

        def work():
            try:
                box["state"] = self._from_share()
            except PackError as exc:
                box["category"] = exc.category
            except Exception:                                # pylint: disable=broad-except
                box["category"] = "invalid"

        worker = threading.Thread(target=work, daemon=True, name="arrival-model-read")
        worker.box = box
        worker.start()
        return worker

    def current(self, refresh=False):
        with self._lock:
            now = self._clock()
            fresh = (self._state is not None and self._checked_at is not None
                     and now - self._checked_at < self._recheck)
            if fresh and not refresh:
                return self._state
            if not self._share:
                self._state, self._checked_at = self._fallback("not_configured"), now
                return self._state
            if self._worker is not None and self._worker.is_alive() and self._state is not None \
                    and self._state.get("category") == "timeout":
                return self._state    # still waiting on that read: do not wait again
            if self._worker is None:
                self._worker = self._start_read()
            worker = self._worker
        worker.join(self._deadline)
        with self._lock:
            if worker.is_alive():
                # Leave it running; the next call after it finishes uses it.
                if self._state is None or self._state.get("category") != "timeout":
                    self._state = self._fallback("timeout")
                return self._state
            if self._worker is worker:
                # The first caller to see this read finish records its result.
                self._worker = None
                box = worker.box
                self._state = box["state"] if "state" in box else self._fallback(box["category"])
                self._checked_at = self._clock()
            return self._state

    def status(self, today, refresh=False):
        """The safe /arrival_status.json body for operational date ``today``
        (YYYY-MM-DD): no pack content, path, name of a share or error text."""
        state = self.current(refresh=refresh)
        ident = state["identity"]
        out = {
            "format": "DashboardArrivalStatus", "schema": 1,
            "available": ident is not None, "origin": state["origin"],
            "category": state["category"],
            "supported": {"engine_contracts": list(SUPPORTED_ENGINE_CONTRACTS),
                          "normalization_contracts": list(SUPPORTED_NORMALIZATION_CONTRACTS)},
            "model": None, "stale": None, "validation": None,
        }
        if ident is None:
            return out
        out["model"] = {key: ident[key] for key in ("model_version", "short_hash", "sha256",
                                                    "calibrated_through", "engine_contract",
                                                    "normalization_contract")}
        try:
            age = _days_between(ident["calibrated_through"], today)
        except (TypeError, ValueError):
            age = None
        out["stale"] = None if age is None else age > MODEL_STALE_DAYS
        out["calibration_age_days"] = age
        val = state["pack"].get("validation")
        if val is not None:
            out["validation"] = {key: val[key] for key in ("method", "fidelity", "date_from", "date_to",
                                                           "samples", "inspectors", "coverage")}
        return out
