"""Has a building plan been approved where a Site Plan record is? (SL2, TRIAL-95)

A development tool: nothing staff run calls it and no release contains it. It is
tried on synthetic data only, until the location fields are confirmed on a city PC
(docs/SQL_INTAKE_SL1_BUILDING_APPROVAL_AT_SITE.md, which also has the rules and
the maintainer's six decisions).

match(sites, permits, coverage) is pure: no clock, file or network. It gives one
result for each Site Plan record:

  same_location  one approved building plan, same parcel, same exact address
  possible       something points here, but not enough: a person must verify
  no_alert       only contradicted candidates, kept for diagnosis
  unable         no complete source, or no usable location: says nothing
  none_found     both sources complete, a usable location, nothing found; with the
                 number of approved permits whose own location nobody could read

A false same_location is worse than a missed one, so whatever is missing,
unreadable, contradictory or shared by several projects ends as "possible" or
"unable". Conflicts are judged before anything positive.

A record is a dict, on both sides:
  key        (agency, ID1, ID2, ID3)
  number     the public record number
  parcels    parcel numbers, or {"number": ..., "changed": True} for a parcel that
             was split, merged or retired
  addresses  dicts of the PARTS below
A Site Plan record adds `filed` (a date). A building permit adds `status` and
`reviews`: every workflow task as it is now, {"task", "status", "active",
"complete", "date"}. Rows that repeat a full key are one record.
"""
import datetime
import re

# Decision 1 (D-76): record types that are building plans. Types are added here.
BUILDING_PLAN_TYPES = ("BLDNRC", "BLDNCC")
REVIEW_TASK = "plan review"
# Decision 3: both count; the second says so.
APPROVED = "approved"
APPROVED_CONDITIONS = "approved with conditions"
NOT_REQUIRED = "not required"
# Never count. A status that only contains one of these words is unclear.
ENDED = ("void", "voided", "withdrawn", "expired", "permit expired", "cancelled", "canceled")
# Decision 4: these count. Any other status is not known here: it may have ended
# the permit under a name nobody listed, so it is never enough for a match.
LIVE = ("issued", "closed", "in process")
# ASSUMED, not confirmed (SL1 leaves the format open): twelve digits, no dashes.
# Any other form is compared as it is written and is never enough for a match.
PARCEL_FORMAT = re.compile(r"[0-9]{12}")
RANGE_LIMIT = 200          # house numbers one address range may span
CANDIDATE_LIMIT = 500      # approved permits looked at for one Site Plan record

PARTS = ("number", "number_end", "fraction", "direction", "street", "suffix",
         "suffix_direction", "unit_type", "unit", "city", "state", "zip")

# The only spellings treated as equal: abbreviations in USPS Publication 28.
DIRECTIONS = {"NORTH": "N", "SOUTH": "S", "EAST": "E", "WEST": "W",
              "NORTHEAST": "NE", "NORTHWEST": "NW", "SOUTHEAST": "SE", "SOUTHWEST": "SW"}
SUFFIXES = {"STREET": "ST", "AVENUE": "AVE", "ROAD": "RD", "DRIVE": "DR", "LANE": "LN",
            "COURT": "CT", "CIRCLE": "CIR", "PLACE": "PL", "BOULEVARD": "BLVD",
            "PARKWAY": "PKWY", "TERRACE": "TER", "TRAIL": "TRL", "HIGHWAY": "HWY"}
UNIT_TYPES = {"APARTMENT": "APT", "SUITE": "STE", "BUILDING": "BLDG"}
_FORM = {"fraction": r"[0-9]+/[0-9]+", "state": r"[A-Z]{2}", "zip": r"[0-9]{5}"}
_KNOWN = {"direction": set(DIRECTIONS.values()), "suffix_direction": set(DIRECTIONS.values()),
          "suffix": set(SUFFIXES.values())}

SAME, POSSIBLE, NO_ALERT, UNABLE, NONE_FOUND = (
    "same_location", "possible", "no_alert", "unable", "none_found")


def _text(value):
    return " ".join(str(value).split()).upper() if value is not None else ""


def _date(value):
    if isinstance(value, datetime.datetime):
        return value.date()
    return value if isinstance(value, datetime.date) else None


def _key(record):
    """The full key, or None when a part is missing: such a record is never paired."""
    parts = record.get("key")
    if not isinstance(parts, (tuple, list)) or len(parts) != 4:
        return None
    key = tuple("" if part is None else str(part).strip() for part in parts)
    return key if all(key) else None


def _only(values):
    """The one value every row of a record gives, or None when they differ."""
    values = list(values)
    return values[0] if values and all(v == values[0] for v in values) else None


def _bare(number):
    """A parcel number without separators and leading zeros."""
    return re.sub(r"[^0-9A-Z]", "", number).lstrip("0")


def _placeholder(number):
    """Typed because the field wanted something: no digit 1 to 9, one digit
    repeated, or the digits in order (1234..., 9876...), with or without leading
    zeros. It names no parcel, so it neither matches nor contradicts one."""
    digits = re.sub(r"[^0-9]", "", number)
    run = "0123456789" * 3
    return not digits.strip("0") or any(
        len(set(d)) == 1 or d in run or d in run[::-1] for d in (digits, digits.lstrip("0")))


# ---------------------------------------------------------------------------
# Location
# ---------------------------------------------------------------------------

def _reading(a):
    """The address with a direction or street type that was typed into the street
    name moved to its own part.
    Used to find and to contradict; only the parts as written can be equal."""
    a, words = dict(a), a["street"].split()

    def take(at, part, spellings):
        word = words[at].rstrip(".")
        word = spellings.get(word, word)
        if len(words) > 1 and word in _KNOWN[part] and a[part] in ("", word):
            a[part] = word
            del words[at]
    take(0, "direction", DIRECTIONS)
    take(-1, "suffix_direction", DIRECTIONS)
    take(-1, "suffix", SUFFIXES)
    return dict(a, street=" ".join(words))


def _address(raw):
    """(parts, house numbers, exact) or None for an address that names no place.
    `exact` is False for a range: it covers several numbers."""
    a = {part: _text(raw.get(part)) for part in PARTS}
    a["direction"] = DIRECTIONS.get(a["direction"], a["direction"])
    a["suffix_direction"] = DIRECTIONS.get(a["suffix_direction"], a["suffix_direction"])
    a["suffix"] = SUFFIXES.get(a["suffix"], a["suffix"])
    a["unit_type"] = UNIT_TYPES.get(a["unit_type"], a["unit_type"])
    a["zip"] = re.sub(r"^([0-9]{5})-?[0-9]{4}$", r"\1", a["zip"])      # ZIP+4 names the same ZIP
    if not a["street"] or not re.fullmatch(r"[0-9]+[A-Z]?", a["number"]) or not a["number"].strip("0"):
        return None
    end = a["number_end"]
    if end in ("", a["number"]):
        a["number_end"] = ""
        return a, (a["number"].lstrip("0"),), True
    if not (a["number"].isdigit() and end.isdigit()):
        return None
    first, last = int(a["number"]), int(end)
    if not first < last <= first + RANGE_LIMIT:
        return None
    return a, tuple(str(n) for n in range(first, last + 1)), False


class _Place:
    """Every parcel and address of one record. parcels_sure and addresses_sure
    are False when any of them cannot be read exactly: the record can then
    support a "possible" at most, and that side of it can contradict nothing.
    located is False when no address or parcel, or not every address, could be read."""

    def __init__(self, rows):
        self.parcels, self.addresses = set(), {}
        self.parcels_sure = self.addresses_sure = self.located = True
        for row in rows:
            for parcel in row.get("parcels") or ():
                changed = isinstance(parcel, dict)
                number = _text(parcel.get("number") if changed else parcel)
                if not number:
                    continue
                if _placeholder(number):
                    self.parcels_sure = False
                    continue
                self.parcels.add(number)
                if (changed and parcel.get("changed")) or not PARCEL_FORMAT.fullmatch(number):
                    self.parcels_sure = False
            for raw in row.get("addresses") or ():
                if not any(_text(raw.get(part)) for part in PARTS):
                    continue                             # an empty row
                address = _address(raw)
                if address is None:
                    self.addresses_sure = self.located = False
                    continue
                self.addresses[tuple(address[0][p] for p in PARTS)] = address
                self.addresses_sure = self.addresses_sure and address[2]
        self.sure = self.parcels_sure and self.addresses_sure
        self.bare = {_bare(parcel) for parcel in self.parcels}
        # (house number, street) -> the addresses that cover it, as written and as read
        self.at = {}
        for parts, numbers, _ in self.addresses.values():
            reading = _reading(parts)
            for number in numbers:
                self.at.setdefault((number, reading["street"]), []).append((parts, reading))
        self.located = self.located and self.usable()

    def usable(self):
        return bool(self.parcels or self.addresses)

    def looked_up_by(self):
        return [("parcel", p) for p in self.bare] + [("address", a) for a in self.at]


def _plain(part, value):
    """Is this a documented form of the part, so that another one is another place?"""
    return value in _KNOWN[part] if part in _KNOWN else bool(re.fullmatch(_FORM.get(part, ".+"), value))


def _compare_address(a, b):
    """same / unclear / unit / different, for two addresses (as written, as read)
    with one house number and street name. `unit` is the same building with
    explicitly different units."""
    (a, read_a), (b, read_b) = a, b
    unclear = bool(a["number_end"] or b["number_end"]) or any(a[p] != b[p] for p in PARTS if p not in ("unit", "unit_type"))
    for part in ("fraction", "direction", "suffix", "suffix_direction", "city", "state", "zip"):
        x, y = read_a[part], read_b[part]
        if x != y and x and y and _plain(part, x) and _plain(part, y):
            return "different"                           # else left out, or a spelling nobody documented
    x, y, kind = a["unit"], b["unit"], a["unit_type"]
    if x != y:
        # Another unit only when both are the same kind of unit: building 1 may
        # have a unit 2. A list ("1-4"), or 03 beside 3, says nothing either.
        if x and y and kind and kind == b["unit_type"] and x.isalnum() and y.isalnum() and x.lstrip("0") != y.lstrip("0"):
            return "unit"
        unclear = True
    elif kind != b["unit_type"] or (kind and not x):
        unclear = True                                   # or a unit that neither side names
    return "unclear" if unclear else "same"


def _compare(site, permit):
    """(same_location / possible / no_alert / None, reasons) for two places."""
    shared, alike = site.parcels & permit.parcels, site.bare & permit.bare
    pairs, same_site, same_permit = set(), set(), set()
    small, large = (site, permit) if len(site.at) <= len(permit.at) else (permit, site)
    for base in small.at:
        for a in site.at.get(base, ()) if base in large.at else ():
            for b in permit.at[base]:
                found = _compare_address(a, b)
                pairs.add(found)
                if found == "same":
                    same_site.add(tuple(a[0][p] for p in PARTS))
                    same_permit.add(tuple(b[0][p] for p in PARTS))
    near = pairs & {"same", "unclear"}
    # Conflicts first.
    if site.parcels and permit.parcels and not alike and near and site.parcels_sure and permit.parcels_sure:
        return NO_ALERT, ["different_parcels"]
    if "unit" in pairs and not near and site.addresses_sure and permit.addresses_sure:
        return NO_ALERT, ["different_units"]
    if not alike and not near and "unit" not in pairs:
        return None, []                                  # nothing in common
    reasons = []
    if not site.sure or not permit.sure:
        reasons.append("location_not_exact")
    if not alike:
        reasons.append("address_only")
    elif not shared:
        reasons.append("parcel_written_differently")
    elif site.parcels != permit.parcels:
        reasons.append("other_parcels_too")
    if not near:
        reasons.append("other_addresses_too" if "unit" in pairs else "parcel_only")
    elif "same" not in pairs:
        reasons.append("address_incomplete")
    elif len(same_site) != len(site.addresses) or len(same_permit) != len(permit.addresses) or pairs != {"same"}:
        reasons.append("other_addresses_too")
    return (POSSIBLE, reasons) if reasons else (SAME, [])


# ---------------------------------------------------------------------------
# Approval
# ---------------------------------------------------------------------------

def _approval(rows):
    """None when the permit has no Building Code approval now, else
    {on, conditions, reasons}. `on` is None when its date is not known; any
    reason keeps the permit from ever being a positive match."""
    reviews, reasons = [], []
    for row in rows:
        for r in row.get("reviews") or ():
            if _text(r.get("task")).lower() != REVIEW_TASK:
                continue
            if _text(r.get("status")).lower() != NOT_REQUIRED:
                reviews.append(r)
            elif r.get("active") is not False or r.get("complete") is not True:
                reasons.append("review_state_unclear")   # Not Required, yet perhaps still open
    if not reviews:
        return None                                      # decision 6, or only zoning reviewed it
    # A review that is open, again or for the first time, means no approval until
    # it is approved (decision 5). So does a later one that ended otherwise.
    good = [r for r in reviews if _text(r.get("status")).lower() in (APPROVED, APPROVED_CONDITIONS)]
    if not good or any(r.get("active") is True and r.get("complete") is not True for r in reviews):
        return None
    if any(r.get("active") is not False or r.get("complete") is not True for r in reviews):
        reasons.append("review_state_unclear")
    dates = [_date(r.get("date")) for r in good]
    for r in reviews:
        if r not in good:
            on = _date(r.get("date"))
            if on and all(dates) and on > max(dates):
                return None
            reasons.append("reviews_disagree")           # what a second review means is not known yet
    return {"on": max(dates) if all(dates) else None, "reasons": sorted(set(reasons)),
            "conditions": any(_text(r.get("status")).lower() == APPROVED_CONDITIONS for r in good)}


def _permit(key, rows):
    """The permit as a candidate, or None when it can never be one."""
    types = {_text(row.get("number")).split("-")[0].strip() for row in rows}
    if not types & (set(BUILDING_PLAN_TYPES) | {""}):
        return None
    states = {_text(row.get("status")).lower() for row in rows}
    if states & set(ENDED):
        return None
    approval = _approval(rows)
    if approval is None:
        return None
    reasons = approval["reasons"]
    if len(types) > 1 or len(states) > 1:
        reasons = reasons + ["rows_disagree"]
    if "" in types:
        reasons = reasons + ["permit_type_unknown"]      # no number says what it is
    for state in sorted(states - set(LIVE)):
        reasons = reasons + ["permit_status_unclear" if not state or re.search(r"\b(%s)\b" % "|".join(ENDED), state)
                             else "permit_status_not_recognised"]
    return {"key": key, "number": _only(_text(row.get("number")) for row in rows),
            "status": _only(" ".join(str(row.get("status") or "").split()) for row in rows),
            "approved_on": approval["on"], "conditions": approval["conditions"],
            "reasons": reasons, "place": _Place(rows)}


# ---------------------------------------------------------------------------
# The match
# ---------------------------------------------------------------------------

def _by_key(records):
    """{full key: its rows}, and the rows that have no full key."""
    out, without = {}, []
    for record in records:
        key = _key(record)
        if key is None:
            without.append(record)
        else:
            out.setdefault(key, []).append(record)
    return out, without


def match(sites, permits, coverage):
    """{"results": one dict per Site Plan record in key order, and counts}.

    coverage: {"sites": ..., "permits": ...}, "complete" only for a source that
    was read whole and is current. Anything else makes every result "unable", and
    so does an approved permit row without its full key: it could be anywhere."""
    site_rows, sites_without_key = _by_key(sites)
    permit_rows, permits_without_key = _by_key(permits)
    complete = all((coverage or {}).get(side) == "complete" for side in ("sites", "permits"))
    stop = "source_not_complete" if not complete else \
        "permit_without_key" if any(_permit(None, [row]) for row in permits_without_key) else None
    index, unlocated = {}, 0
    if not stop:
        for key, rows in permit_rows.items():
            permit = _permit(key, rows)
            if permit is None:
                continue
            unlocated += not permit["place"].located
            for at in permit["place"].looked_up_by():
                index.setdefault(at, []).append(permit)
    out, pairs, claimed, crowded = [], 0, {}, {}
    # A Site Plan row without a full key gets no result, but its project is real:
    # it competes for its permits like any other.
    for key, rows in [(key, site_rows[key]) for key in sorted(site_rows)] + [(None, [row]) for row in sites_without_key]:
        result = {"key": key, "number": _only(_text(r.get("number")) for r in rows),
                  "result": UNABLE, "reasons": [], "candidates": [], "older": []}
        if key is not None:
            out.append(result)
        if stop:
            result["reasons"] = [stop]
            continue
        site, filed = _Place(rows), _only(_date(r.get("filed")) for r in rows)
        if not site.usable():
            result["reasons"] = ["no_usable_location"]
            continue
        # A permit may be indexed by both address and parcel, or by several
        # addresses. Bound the number of distinct permits before comparing.
        nearby = {}
        for at in site.looked_up_by():
            for permit in index.get(at, ()):
                nearby[permit["key"]] = permit
                if len(nearby) > CANDIDATE_LIMIT:
                    break
            if len(nearby) > CANDIDATE_LIMIT:
                break
        if len(nearby) > CANDIDATE_LIMIT:
            result["reasons"] = ["too_many_candidates"]
            for at in site.looked_up_by():
                crowded.setdefault(at, []).append((site, filed))
            continue
        for permit in nearby.values():
            pairs += 1
            location, reasons = _compare(site, permit["place"])
            if location is None:
                continue
            timing = _timing(filed, permit)
            reasons = reasons + permit["reasons"] + (["date_unknown"] if timing == "unknown" else [])
            if location == SAME and reasons:
                location = POSSIBLE
            candidate = {"key": permit["key"], "number": permit["number"], "status": permit["status"],
                         "approved_on": permit["approved_on"], "conditions": permit["conditions"], "timing": timing,
                         "location": location, "reasons": sorted(set(reasons))}
            result["older" if timing == "older" else "candidates"].append(candidate)
            if location != NO_ALERT and timing != "older":
                claimed[permit["key"]] = claimed.get(permit["key"], 0) + 1
                if location == SAME:
                    result["permit"] = permit
        for name in ("candidates", "older"):
            result[name].sort(key=lambda c: c["key"])
        _decide(result, site, unlocated)
    # One permit can belong to one project: matched to several Site Plan records,
    # it is certain for none of them. A record with too many permits around it was
    # not worked through, so it is asked here about this one permit.
    for result in out:
        permit = result.pop("permit", None)
        if result["result"] != SAME:
            continue
        rivals = claimed[permit["key"]] - 1
        for at in permit["place"].looked_up_by() if not rivals else ():
            for site, filed in crowded.get(at, ()):
                pairs += 1
                if _compare(site, permit["place"])[0] in (SAME, POSSIBLE) and _timing(filed, permit) != "older":
                    rivals = 1
                    break
            if rivals:
                break
        if rivals:
            result["result"], result["reasons"] = POSSIBLE, ["several_site_plans"]
    return {"results": out, "pairs_compared": pairs, "sites_without_key": len(sites_without_key),
            "permits_without_key": len(permits_without_key), "approved_permits_without_location": unlocated}


def _timing(filed, permit):
    on = permit["approved_on"]
    return "unknown" if filed is None or on is None else "after" if on >= filed else "older"


def _decide(result, site, unlocated):
    plausible = [c for c in result["candidates"] if c["location"] != NO_ALERT]
    if len(plausible) == 1 and plausible[0]["location"] == SAME:
        result["result"] = SAME
    elif plausible:
        result["result"] = POSSIBLE
        result["reasons"] = ["several_permits"] if len(plausible) > 1 else plausible[0]["reasons"]
    elif not site.sure:
        # Part of its location could not be looked up, so "none" would be untrue.
        result["reasons"] = ["location_not_exact"]
    else:
        result["result"] = NO_ALERT if result["candidates"] else NONE_FOUND
        result["reasons"] = sorted({r for c in result["candidates"] for r in c["reasons"]}) or \
            (["only_older"] if result["older"] else [])
        # Any of these may be the permit that is missing here.
        result["approved_permits_without_location"] = unlocated
        if unlocated:
            result["reasons"] = result["reasons"] + ["permits_without_location"]
