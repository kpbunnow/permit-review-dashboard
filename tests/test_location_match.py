"""SL2 (TRIAL-95): the match between Site Plan records and approved building
plans, tools/location_match.py. Synthetic data only.

1. Cases written by hand from the rules (the SL1 worksheet's list and the table in
   docs/reviews/SWARM_PRIORITIES_2026-12-23.md), not from the function.
2. A made-up city where the true building of every record is known. Whatever the
   records leave out or garble, "same_location" must never join two buildings.
3. A second, plain model that compares every record with every permit and shares
   no code with the first, over random records and random changes to them.

LOCATION_SEED=<n> adds a seed. A failure names the seed and the record.
"""
import no_city; no_city.on()  # no test may reach a city server
import copy
import datetime
import os
import random
import re
import sys
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import location_match as lm  # noqa: E402

SEEDS = [1, 2, 3, 4, 95] + ([int(os.environ["LOCATION_SEED"])] if os.environ.get("LOCATION_SEED") else [])
FULL = {"sites": "complete", "permits": "complete"}
P1, P2, P3 = "070900000101", "070900000202", "070900000303"
FILED = datetime.date(2099, 3, 10)
AFTER, BEFORE = datetime.date(2099, 4, 2), datetime.date(2097, 4, 2)


def addr(number="100", street="EXAMPLE", **more):
    return dict({"number": number, "direction": "E", "street": street, "suffix": "ST",
                 "city": "MADISON", "state": "WI", "zip": "53700"}, **more)


def review(status="Approved", date=AFTER, active=False, complete=True, task="Plan Review"):
    return {"task": task, "status": status, "date": date, "active": active, "complete": complete}


def site(n=1, parcels=(P1,), addresses=None, filed=FILED):
    return {"key": ("MADISON", "99LUP", "00000", "%05d" % n), "number": "LNDUSE-2099-%05d" % n,
            "filed": filed, "parcels": list(parcels), "addresses": [addr()] if addresses is None else addresses}


def permit(n=1, parcels=(P1,), addresses=None, status="Issued", reviews=None, kind="BLDNRC", number=None):
    return {"key": ("MADISON", "99BLD", "00000", "%05d" % n), "number": number or "%s-2099-%05d" % (kind, n),
            "status": status, "parcels": list(parcels), "addresses": [addr()] if addresses is None else addresses,
            "reviews": [review()] if reviews is None else reviews}


def one(s, permits, coverage=None):
    out = lm.match([s], permits, coverage or FULL)["results"]
    assert len(out) == 1
    return out[0]


# name, Site Plan record, permits, result, a reason that must be given (or None)
CASES = [
    # The one positive form, and what does not disturb it
    ("same parcel and address", site(), [permit()], "same_location", None),
    ("same, with the same unit", site(addresses=[addr(unit_type="APT", unit="3")]),
     [permit(addresses=[addr(unit_type="Apartment", unit="3")])], "same_location", None),
    ("a documented spelling: East Street, capitals, spaces, ZIP+4", site(),
     [permit(addresses=[addr(direction="east", street=" Example ", suffix="Street", zip="53700-1234")])], "same_location", None),
    ("two parcels and two addresses, both the same", site(parcels=(P1, P2), addresses=[addr(), addr("102")]),
     [permit(parcels=(P2, P1), addresses=[addr("102"), addr()])], "same_location", None),
    ("approved on the filing date", site(), [permit(reviews=[review(date=FILED)])], "same_location", None),
    ("approved with conditions", site(), [permit(reviews=[review("Approved with Conditions")])], "same_location", None),
    ("approved, then closed", site(), [permit(status="Closed")], "same_location", None),
    ("the other building plan type", site(), [permit(kind="BLDNCC")], "same_location", None),
    ("another review Not Required", site(), [permit(reviews=[review(), review("Not Required", None)])], "same_location", None),
    ("an older approval of another permit is only context", site(),
     [permit(), permit(2, reviews=[review(date=BEFORE)])], "same_location", None),
    ("a permit for another unit does not disturb the match", site(addresses=[addr(unit_type="APT", unit="3")]),
     [permit(addresses=[addr(unit_type="APT", unit="3")]), permit(2, addresses=[addr(unit_type="APT", unit="4")])], "same_location", None),
    # Possible
    ("same parcel, no address on the permit", site(), [permit(addresses=[])], "possible", "parcel_only"),
    ("two buildings on one parcel", site(), [permit(addresses=[addr("120")])], "possible", "parcel_only"),
    ("100 E beside 100 W, one parcel", site(), [permit(addresses=[addr(direction="W")])], "possible", "parcel_only"),
    ("same address, no parcel on the permit", site(), [permit(parcels=())], "possible", "address_only"),
    ("same address, no parcel on the Site Plan", site(parcels=()), [permit()], "possible", "address_only"),
    ("unit on one side only", site(), [permit(addresses=[addr(unit_type="APT", unit="3")])], "possible", "address_incomplete"),
    ("unit 3 beside unit 03", site(addresses=[addr(unit_type="APT", unit="3")]),
     [permit(addresses=[addr(unit_type="APT", unit="03")])], "possible", "address_incomplete"),
    ("APT 3 beside STE 3", site(addresses=[addr(unit_type="APT", unit="3")]),
     [permit(addresses=[addr(unit_type="STE", unit="3")])], "possible", "address_incomplete"),
    ("an apartment on both sides, its number on neither", site(addresses=[addr(unit_type="APT")]),
     [permit(addresses=[addr(unit_type="APT")])], "possible", "address_incomplete"),
    ("shared units", site(addresses=[addr(unit_type="APT", unit="3")]),
     [permit(addresses=[addr(unit_type="APT", unit="1-4")])], "possible", "address_incomplete"),
    ("direction left out", site(), [permit(addresses=[addr(direction="")])], "possible", "address_incomplete"),
    ("a fraction on one side", site(), [permit(addresses=[addr(fraction="1/2")])], "possible", "address_incomplete"),
    ("a suffix nobody documented", site(), [permit(addresses=[addr(suffix="STRT")])], "possible", "address_incomplete"),
    ("no city on one side", site(), [permit(addresses=[addr(city=None)])], "possible", "address_incomplete"),
    ("one address on two parcels", site(), [permit(parcels=(P1, P2))], "possible", "other_parcels_too"),
    ("the permit has another address too", site(), [permit(addresses=[addr(), addr("120")])], "possible", "other_addresses_too"),
    ("a split parcel, the same number on both", site(parcels=({"number": P1, "changed": True},)), [permit()], "possible", "location_not_exact"),
    ("a parcel written with dashes, the same on both", site(parcels=("0709-000-0010-1",)),
     [permit(parcels=("0709-000-0010-1",))], "possible", "location_not_exact"),
    ("dashes on one side are no conflict", site(), [permit(parcels=("0709-000-0010-1",))], "possible", "address_only"),
    ("a parcel without its leading zero is no conflict", site(), [permit(parcels=("70900000101",))], "possible", "address_only"),
    ("the same address range", site(addresses=[addr("100", number_end="110")]),
     [permit(addresses=[addr("100", number_end="110")])], "possible", "location_not_exact"),
    ("a number inside a range", site(addresses=[addr("104")]), [permit(parcels=(), addresses=[addr("100", number_end="110")])], "possible", "location_not_exact"),
    ("a range on the Site Plan", site(parcels=(), addresses=[addr("100", number_end="110")]), [permit(addresses=[addr("110")])], "possible", "location_not_exact"),
    ("an unreadable second address on the permit", site(), [permit(addresses=[addr(), addr("LOT 4")])], "possible", "location_not_exact"),
    ("two approved permits at the place", site(), [permit(), permit(2)], "possible", "several_permits"),
    ("two permits with one public number", site(), [permit(), permit(2, number="BLDNRC-2099-00001")], "possible", "several_permits"),
    ("one match and one possible", site(), [permit(), permit(2, addresses=[])], "possible", "several_permits"),
    ("approval date unknown", site(), [permit(reviews=[review(date=None)])], "possible", "date_unknown"),
    ("approval date as unread text", site(), [permit(reviews=[review(date="2099-04-02")])], "possible", "date_unknown"),
    ("one of two approvals undated", site(), [permit(reviews=[review(), review(date=None)])], "possible", "date_unknown"),
    ("filing date unknown", site(filed=None), [permit()], "possible", "date_unknown"),
    ("permit status unknown", site(), [permit(status=None)], "possible", "permit_status_unclear"),
    ("a status that mentions an ended word", site(), [permit(status="Expired - Extended")], "possible", "permit_status_unclear"),
    ("complete and active at once", site(), [permit(reviews=[review(active=True)])], "possible", "review_state_unclear"),
    ("task state unknown", site(), [permit(reviews=[review(active=None, complete=None)])], "possible", "review_state_unclear"),
    ("approved, not complete, not active", site(), [permit(reviews=[review(complete=False)])], "possible", "review_state_unclear"),
    ("an earlier review ended without approval", site(),
     [permit(reviews=[review("Additional Info Required", FILED), review()])], "possible", "reviews_disagree"),
    ("rows of one permit disagree on its status", site(), [permit(), permit(status="Closed")], "possible", "rows_disagree"),
    # Contradicted, kept for diagnosis
    ("explicitly different units", site(addresses=[addr(unit_type="APT", unit="3")]),
     [permit(addresses=[addr(unit_type="APT", unit="4")])], "no_alert", "different_units"),
    ("same address, different known parcels", site(), [permit(parcels=(P2,))], "no_alert", "different_parcels"),
    ("incomplete address, different known parcels", site(), [permit(parcels=(P2,), addresses=[addr(direction="")])], "no_alert", "different_parcels"),
    ("a range, different known parcels", site(), [permit(parcels=(P2,), addresses=[addr("100", number_end="110")])], "no_alert", "different_parcels"),
    # Nothing found
    ("no permits at all", site(), [], "none_found", None),
    ("another place", site(), [permit(parcels=(P2,), addresses=[addr("900")])], "none_found", None),
    ("the same number on another street", site(), [permit(parcels=(P2,), addresses=[addr(street="SAMPLE")])], "none_found", None),
    ("a longer street name", site(parcels=()), [permit(parcels=(), addresses=[addr(street="EXAMPLE HILL")])], "none_found", None),
    ("the next house", site(parcels=()), [permit(parcels=(), addresses=[addr("102")])], "none_found", None),
    ("100 E and 100 W, no parcels", site(parcels=()), [permit(parcels=(), addresses=[addr(direction="W")])], "none_found", None),
    ("STREET and AVENUE, no parcels", site(parcels=()), [permit(parcels=(), addresses=[addr(suffix="AVENUE")])], "none_found", None),
    ("another city, no parcels", site(parcels=()), [permit(parcels=(), addresses=[addr(city="EXAMPLETON")])], "none_found", None),
    ("only an older approval", site(), [permit(reviews=[review(date=BEFORE)])], "none_found", "only_older"),
    ("approved the day before filing", site(), [permit(reviews=[review(date=FILED - datetime.timedelta(days=1))])], "none_found", "only_older"),
    ("not reviewed yet", site(), [permit(reviews=[review("Assigned for Review", complete=False, active=True)])], "none_found", None),
    ("approved, then open again", site(), [permit(reviews=[review(active=True, complete=False)])], "none_found", None),
    ("approved, then a new round is open", site(), [permit(reviews=[review(), review("", None, True, False)])], "none_found", None),
    ("approved, then refused", site(), [permit(reviews=[review(date=FILED), review("Denied", AFTER)])], "none_found", None),
    ("Not Required", site(), [permit(reviews=[review("Not Required")])], "none_found", None),
    ("only zoning approved it", site(), [permit(reviews=[review(task="Zoning Review")])], "none_found", None),
    ("no reviews", site(), [permit(reviews=[])], "none_found", None),
    ("another permit type", site(), [permit(kind="BLDNRE")], "none_found", None),
    ("a type that only begins the same", site(), [permit(kind="BLDNRCX")], "none_found", None),
    ("void after its approval", site(), [permit(status="Void")], "none_found", None),
    ("withdrawn", site(), [permit(status=" withdrawn ")], "none_found", None),
    ("expired", site(), [permit(status="Expired")], "none_found", None),
    ("one of its rows says void", site(), [permit(), permit(status="Voided")], "none_found", None),
    ("a permit without its full key is never paired", site(), [dict(permit(), key=("MADISON", "99BLD", "", "00001"))], "none_found", None),
    # Unable to verify
    ("no location", site(parcels=(), addresses=[]), [permit()], "unable", "no_usable_location"),
    ("an empty address row and a zero parcel", site(parcels=("000000000000",), addresses=[{}]), [permit()], "unable", "no_usable_location"),
    ("a street without a number", site(parcels=(), addresses=[addr("")]), [permit()], "unable", "no_usable_location"),
    ("a range that runs backwards", site(parcels=(), addresses=[addr("110", number_end="100")]), [permit(addresses=[addr("110")])], "unable", "no_usable_location"),
    ("nothing found, part of the location unreadable", site(addresses=[addr(), addr("LOT 4")]), [], "unable", "location_not_exact"),
    ("nothing found for a parcel of unknown form", site(parcels=("0709-000-0010-1",)), [], "unable", "location_not_exact"),
]


class HandCases(unittest.TestCase):

    def test_every_case(self):
        names = [c[0] for c in CASES]
        self.assertEqual(len(names), len(set(names)))
        for name, s, permits, want, reason in CASES:
            with self.subTest(name):
                got = one(s, permits)
                self.assertEqual(got["result"], want, got)
                if reason:
                    self.assertIn(reason, got["reasons"])

    def test_a_source_that_is_not_complete_says_nothing(self):
        for state in ("failed", "old", "partial", "capped", "", None):
            for side in ("sites", "permits"):
                got = one(site(), [permit()], dict(FULL, **{side: state}))
                self.assertEqual((got["result"], got["reasons"], got["candidates"]), ("unable", ["source_not_complete"], []))
        self.assertEqual(lm.match([site()], [permit()], None)["results"][0]["result"], "unable")

    def test_what_a_candidate_says(self):
        got = one(site(), [permit(status="Closed", reviews=[review("Approved with Conditions")]),
                           permit(2, reviews=[review(date=BEFORE)])])
        self.assertEqual([(c["status"], c["conditions"], c["timing"], c["approved_on"]) for c in got["candidates"]],
                         [("Closed", True, "after", AFTER)])
        self.assertEqual([(c["number"], c["timing"], c["conditions"]) for c in got["older"]], [("BLDNRC-2099-00002", "older", False)])

    def test_one_permit_is_certain_for_one_site_plan_record_only(self):
        out = lm.match([site(1), site(2)], [permit()], FULL)["results"]
        self.assertEqual([(r["result"], r["reasons"]) for r in out], [("possible", ["several_site_plans"])] * 2)
        # Filed after the approval, the second record has only an older approval.
        out = lm.match([site(1), site(2, filed=datetime.date(2099, 6, 1))], [permit()], FULL)["results"]
        self.assertEqual([r["result"] for r in out], ["same_location", "none_found"])

    def test_second_plausible_site_also_prevents_certainty(self):
        for second in (site(2, addresses=[]), site(2, filed=None)):
            out = lm.match([site(1), second], [permit()], FULL)["results"]
            self.assertEqual([r["result"] for r in out], ["possible", "possible"])
            self.assertEqual(out[0]["reasons"], ["several_site_plans"])

    def test_records_are_paired_by_both_full_keys(self):
        # The same three ID parts at another agency are another record.
        other = dict(permit(), key=("ELSEWHERE",) + permit()["key"][1:])
        self.assertEqual(one(site(), [permit(), other])["reasons"], ["several_permits"])
        out = lm.match([site(), dict(site(), key=("", "99LUP", "00000", "00001"))], [dict(permit(), key=None)], FULL)
        self.assertEqual((len(out["results"]), out["sites_without_key"], out["permits_without_key"]), (1, 1, 1))

    def test_approved_permits_without_a_location_are_counted(self):
        out = lm.match([site()], [permit(parcels=(), addresses=[]), permit(2, parcels=(), addresses=[], status="Void")], FULL)
        self.assertEqual(out["approved_permits_without_location"], 1)

    def test_a_type_can_be_added_to_the_list(self):
        self.assertEqual(one(site(), [permit(kind="BLDNRA")])["result"], "none_found")
        with mock.patch.object(lm, "BUILDING_PLAN_TYPES", lm.BUILDING_PLAN_TYPES + ("BLDNRA",)):
            self.assertEqual(one(site(), [permit(kind="BLDNRA")])["result"], "same_location")


# ---------------------------------------------------------------------------
# The second model: every record against every permit, on plain strings
# ---------------------------------------------------------------------------
SPELL = {"EAST": "E", "WEST": "W", "STREET": "ST", "AVENUE": "AVE", "APARTMENT": "APT", "SUITE": "STE"}
GOOD = {"approved", "approved with conditions"}
GONE = {"void", "voided", "withdrawn", "expired", "cancelled", "canceled"}


def words(x):
    x = " ".join(str(x or "").upper().split())
    return SPELL.get(x, x)


def m_numbers(a):
    """The house numbers an address covers, [] when it names no place."""
    first, last = words(a.get("number")), words(a.get("number_end"))
    if not words(a.get("street")) or not re.match(r"^\d+[A-Z]?$", first) or set(first) == {"0"}:
        return []
    if last in ("", first):
        return [first]
    if first.isdigit() and last.isdigit() and 0 < int(last) - int(first) <= 200:
        return [first] + [str(int(first) + i + 1) for i in range(int(last) - int(first))]
    return []


def m_place(record):
    raw = [(p["number"], p.get("changed")) if isinstance(p, dict) else (p, False) for p in record["parcels"]]
    parcels = {words(p) for p, _ in raw if words(p).strip("0")}
    fine = all(len(words(p)) == 12 and words(p).isdigit() and set(words(p)) != {"0"} and not c for p, c in raw if words(p))
    listed = [a for a in record["addresses"] if any(words(v) for v in a.values())]
    good = [a for a in listed if m_numbers(a)]
    return {"parcels": parcels, "parcels_fine": fine, "addresses": good,
            "addresses_fine": len(good) == len(listed) and all(len(m_numbers(a)) == 1 for a in good)}


def m_pair(a, b):
    """0 nothing, 1 explicitly another unit, 2 incomplete, 3 exactly the same."""
    if words(a["street"]) != words(b["street"]) or not set(m_numbers(a)) & set(m_numbers(b)):
        return 0
    level = 3 if len(m_numbers(a)) == len(m_numbers(b)) == 1 else 2
    for part in ("fraction", "direction", "suffix", "suffix_direction", "city", "state", "zip"):
        x, y = words(a.get(part)), words(b.get(part))
        if part == "zip":
            x, y = x[:5], y[:5]
        if x and y and x != y and "STRT" not in (x, y):
            return 0
        if x != y:
            level = 2
    x, y = words(a.get("unit")), words(b.get("unit"))
    if x and y and x != y and x.isalnum() and y.isalnum() and x.lstrip("0") != y.lstrip("0"):
        return 1
    kinds = words(a.get("unit_type")), words(b.get("unit_type"))
    return 2 if x != y or kinds[0] != kinds[1] or (kinds[0] and not x) else level


def m_approval(p):
    """(approved, sure, date)"""
    if p["number"].split("-")[0] not in ("BLDNRC", "BLDNCC") or words(p["status"]).lower() in GONE:
        return False, False, None
    mine = [r for r in p["reviews"] if words(r["task"]) == "PLAN REVIEW" and words(r["status"]) != "NOT REQUIRED"]
    yes = [r for r in mine if words(r["status"]).lower() in GOOD]
    if not yes or any(r["active"] and not r["complete"] for r in mine):
        return False, False, None
    dates = [r["date"] for r in yes]
    on = None if None in dates else max(dates)
    no = [r for r in mine if r not in yes]
    if on and any(r["date"] and r["date"] > on for r in no):
        return False, False, None
    sure = not no and all(r["complete"] is True and r["active"] is False for r in mine)
    return True, sure and bool(p["status"]) and not set(re.findall(r"\w+", p["status"].lower())) & GONE, on


def model(sites, permits):
    """{site key: result}, by comparing everything with everything."""
    out, matched = {}, {}
    approved = [(p, m_place(p)) + m_approval(p)[1:] for p in permits if m_approval(p)[0]]
    for s in sites:
        here, seen, conflicts = m_place(s), [], 0
        for p, there, sure, on in approved:
            if on and s["filed"] and on < s["filed"]:
                continue
            both = here["parcels"] & there["parcels"]
            grid = [[m_pair(a, b) for b in there["addresses"]] for a in here["addresses"]]
            best = max([v for row in grid for v in row], default=0)
            if (best >= 2 and here["parcels"] and there["parcels"] and not both and here["parcels_fine"] and there["parcels_fine"]) or \
               (best == 1 and here["addresses_fine"] and there["addresses_fine"]):
                conflicts += 1
            elif both or best:
                exact = bool(both) and here["parcels"] == there["parcels"] and here["parcels_fine"] and there["parcels_fine"] and \
                    here["addresses_fine"] and there["addresses_fine"] and best == 3 and \
                    {v for row in grid for v in row} <= {0, 3} and all(3 in row for row in grid) and all(3 in col for col in zip(*grid))
                # A second address that differs only by its direction is still another address.
                seen.append((exact and sure and bool(on) and bool(s["filed"]), p["key"]))
        usable = here["parcels"] or here["addresses"]
        for _, key in seen if usable else ():
            matched[key] = matched.get(key, 0) + 1
        out[s["key"]] = ("unable" if not usable else "possible" if seen else
                         "unable" if not (here["parcels_fine"] and here["addresses_fine"]) else "no_alert" if conflicts else "none_found")
        if usable and len(seen) == 1 and seen[0][0]:
            out[s["key"]] = ("maybe", seen[0][1])
    return {k: v if isinstance(v, str) else "same_location" if matched[v[1]] == 1 else "possible" for k, v in out.items()}


# ---------------------------------------------------------------------------
# A made-up city: the true building of every record is known
# ---------------------------------------------------------------------------

def city(rng, buildings):
    """Buildings close enough to be confused: shared parcels, both directions,
    units, two street types, a parcel that differs only in a leading digit."""
    out, seen = [], set()
    while len(out) < buildings:
        a = addr(str(rng.choice((100, 102, 104, 110))), rng.choice(("EXAMPLE", "EXAMPLE HILL", "SAMPLE")),
                 direction=rng.choice("EW"), suffix=rng.choice(("ST", "AVE")))
        if rng.random() < .4:
            a.update(unit_type="APT", unit=rng.choice(("1", "2", "01", "12")))
        name = tuple(sorted(a.items()))
        if name not in seen:
            seen.add(name)
            out.append((rng.choice((P1, P2, P3, "170900000101")), a))
    return out


def written(rng, building, care, may_omit):
    """One record's location as staff may have typed it; `care` is how often it
    is typed exactly. Only permits leave out a part of the address (may_omit): a
    direction or unit that both sides leave out cannot be seen by any rule."""
    parcel, a = building[0], dict(building[1])
    if rng.random() < care:
        return [parcel], [a]
    r = rng.random()
    parcels = [parcel] if r < .8 else [] if r < .87 else [parcel.lstrip("0")] if r < .9 else \
        [{"number": parcel, "changed": True}] if r < .93 else [parcel, P3]
    if may_omit and rng.random() < .3:
        a[rng.choice(("direction", "suffix", "city", "zip", "unit"))] = ""
    if rng.random() < .2:
        a["direction"] = {"E": "East", "W": "west"}.get(a["direction"], "")
        a["suffix"] = {"ST": "street", "AVE": "Avenue"}.get(a["suffix"], "")
    r = rng.random()
    addresses = [a] if r < .85 else [] if r < .9 else [dict(a, number_end=str(int(a["number"]) + 6))] if r < .95 else [a, addr("LOT 4")]
    return parcels, addresses


def random_permit(rng, n, building, care):
    parcels, addresses = written(rng, building, care, True)
    day = lambda: rng.choice((None, BEFORE, FILED, AFTER, AFTER))  # noqa: E731
    if rng.random() < care:
        return permit(n, parcels, addresses, "Issued", [review(date=rng.choice((FILED, AFTER, BEFORE)))])
    reviews = [review(rng.choice(("Approved", "Approved", "Approved with Conditions", "Not Required", "Denied", "")), day(),
                      rng.choice((False, False, False, True, None)), rng.choice((True, True, True, False)),
                      rng.choice(("Plan Review", "Plan Review", "Plan Review", "Zoning Review")))
               for _ in range(rng.choice((1, 1, 1, 2)))]
    return permit(n, parcels, addresses, rng.choice(("Issued", "Closed", "In Process", "Void", "Expired - Extended", None)),
                  reviews, rng.choice(("BLDNRC", "BLDNCC", "BLDNRC", "BLDNRE")))


class RandomSequences(unittest.TestCase):

    def test_the_two_models_agree_after_every_change_and_never_join_two_buildings(self):
        totals = {}
        for seed in SEEDS:
            rng = random.Random(seed)
            for world in range(60):
                care = rng.choice((0, .5, .9))
                buildings = city(rng, 10)
                true = {}
                sites, permits = [], []
                for n in range(8):
                    b = rng.randrange(10)
                    parcels, addresses = written(rng, buildings[b], care, False)
                    sites.append(site(n, parcels, addresses, rng.choice((FILED, FILED, FILED, None))))
                    true[sites[-1]["key"]] = b
                for n in range(rng.choice((4, 12))):
                    b = rng.randrange(10)
                    permits.append(random_permit(rng, n, buildings[b], care))
                    true[permits[-1]["key"]] = b
                for step in range(6):
                    where = "seed %d, world %d, step %d" % (seed, world, step)
                    self.check(sites, permits, true, where, rng, totals)
                    # One change, as a refresh would bring it.
                    if permits and rng.random() < .3:
                        permits.pop(rng.randrange(len(permits)))
                    elif permits:
                        i = rng.randrange(len(permits))
                        n = int(permits[i]["key"][3])
                        permits[i] = random_permit(rng, n, buildings[true[permits[i]["key"]]], care)
        # The sequences reach every answer, or the agreement says little.
        for result in ("same_location", "possible", "no_alert", "unable", "none_found"):
            self.assertGreater(totals.get(result, 0), 50, totals)

    def check(self, sites, permits, true, where, rng, totals):
        before = copy.deepcopy((sites, permits))
        got = lm.match(sites, permits, FULL)
        self.assertEqual((sites, permits), before, "the lists are only read")
        want = model(sites, permits)
        for r in got["results"]:
            totals[r["result"]] = totals.get(r["result"], 0) + 1
            self.assertEqual(r["result"], want[r["key"]], "%s, %s: %s" % (where, r["key"], r))
            if r["result"] == "same_location":
                same = [c for c in r["candidates"] if c["location"] == "same_location"]
                self.assertEqual([true[c["key"]] for c in same], [true[r["key"]]], where)
        # Another order, and rows that repeat, change nothing.
        shuffled = [rng.sample(rows, len(rows)) + rows[:2] for rows in (sites, permits)]
        self.assertEqual(lm.match(shuffled[0], shuffled[1], FULL), got, where)


class SizeAndPlace(unittest.TestCase):

    def test_two_thousand_records_and_fifty_thousand_permits(self):
        # Counted, not timed: the same on every computer.
        def place(i):
            return ("07%010d" % (i + 1),), [addr(str(100 + i % 5000), "EXAMPLE %d" % (i // 5000))]
        permits = [permit(i, *place(i // 2)) for i in range(50000)]
        got = lm.match([site(i, *place(i * 12)) for i in range(2000)], permits, FULL)
        self.assertEqual(got["pairs_compared"], 4000, "two permits at each place, nothing else looked at")
        self.assertEqual({r["result"] for r in got["results"]}, {"possible"})

    def test_limit_counts_distinct_permits_not_parcel_and_address_hits(self):
        permits = [permit(i) for i in range(lm.CANDIDATE_LIMIT)]
        got = lm.match([site()], permits, FULL)
        self.assertEqual(got["pairs_compared"], len(permits))
        self.assertEqual(got["results"][0]["result"], "possible")

    def test_a_place_with_too_many_permits_is_not_worked_through(self):
        got = lm.match([site(i) for i in range(50)], [permit(i) for i in range(lm.CANDIDATE_LIMIT + 1)], FULL)
        self.assertEqual(got["pairs_compared"], 0)
        self.assertEqual({(r["result"], r["reasons"][0]) for r in got["results"]}, {("unable", "too_many_candidates")})

    def test_nothing_that_ships_uses_it(self):
        import make_release
        shipped = list(make_release.VERSION_FILES) + list(make_release.STAGING_FILES)
        self.assertFalse([name for name in shipped if "location_match" in name])
        for name in shipped:
            path = os.path.join(ROOT, name)
            if os.path.isfile(path):
                with open(path, "rb") as fh:
                    self.assertNotIn(b"location_match", fh.read(), name)


if __name__ == "__main__":
    unittest.main()
