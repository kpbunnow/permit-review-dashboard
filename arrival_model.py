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

This phase (IA2a) checks bytes it is handed. Reading the approved share,
the per-user last-good copy and /arrival_status.json arrive with IA2b.
Standard library only, like the server.
"""

import hashlib
import json
import math
import re

import arrival_engine

FORMAT = "DashboardArrivalModel"
SCHEMA = 1
SUPPORTED_ENGINE_CONTRACTS = (arrival_engine.ENGINE_CONTRACT,)
SUPPORTED_NORMALIZATION_CONTRACTS = (arrival_engine.NORMALIZATION_CONTRACT,)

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
    _need(len(data) <= BUDGETS["pack_bytes"], "pack exceeds its size budget", "too_large")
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
    _exact_keys(pack, TOP_LEVEL, ("validation",), "pack")
    _need(pack["format"] == FORMAT and _is_int(pack["schema"]) and pack["schema"] == SCHEMA,
          "not a schema 1 arrival model pack", "incompatible")
    _need(pack["engine_contract"] in SUPPORTED_ENGINE_CONTRACTS,
          "pack needs a newer dashboard (engine contract)", "incompatible")
    _need(pack["normalization_contract"] in SUPPORTED_NORMALIZATION_CONTRACTS,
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


def _check_provenance(prov):
    _exact_keys(prov, ("reference_commit", "exporter_version", "exported_at",
                       "calibrated_through", "drift_target_date"), (), "provenance")
    _need(isinstance(prov["reference_commit"], str) and bool(_COMMIT.match(prov["reference_commit"])),
          "provenance.reference_commit must be a full commit")
    _text(prov["exporter_version"], BUDGETS["id_chars"], "provenance.exporter_version")
    _need(isinstance(prov["exported_at"], str) and bool(_STAMP.match(prov["exported_at"])),
          "provenance.exported_at must be YYYY-MM-DDTHH:MM:SSZ")
    for key in ("calibrated_through", "drift_target_date"):
        value = prov[key]
        _need(value is None or (isinstance(value, str) and bool(_DATE.match(value))),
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
        _need(isinstance(val[key], str) and bool(_DATE.match(val[key])), "validation.%s must be YYYY-MM-DD" % key)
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
    _need(isinstance(val["validated_at"], str) and bool(_STAMP.match(val["validated_at"])),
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
