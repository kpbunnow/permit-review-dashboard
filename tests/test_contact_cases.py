"""DV8 decision verification, SQL, server and draft stages: the contacts of
Issued permits and Certificate of Occupancy.

tools/make_contact_cases.py writes the cases and the answers of the four
registered queries through tools/sql_emulate.py. This test compares, for each
permit and in both contact answers, every row's whole content with what was
written by hand: which people, in which roles, with which phone and address,
and no row of any other permit. It also builds each case's email with the
server's own writer (email_drafts.message_bytes) and reads its To, Cc and Bcc
back. The page stages are tests/js/contact-cases.test.js.

Replay one case: CONTACT_CASE=K04 python -m unittest tests.test_contact_cases -v
Not covered here: Outlook itself, and Madison's real contact tables.
"""

import no_city; no_city.on()  # no test may reach a city server
import copy
import email
import email.policy
import email.utils
import json
import os
import re
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))

import email_drafts  # noqa: E402
import make_contact_cases as mk  # noqa: E402
import serve_dashboard as sd  # noqa: E402

ONLY = os.environ.get("CONTACT_CASE", "")
SEEDS = [1, 2, 3] + ([int(os.environ["CONTACT_CASE_SEED"])] if os.environ.get("CONTACT_CASE_SEED") else [])
SOURCES = {"issued_contacts": "issued", "certificate_contacts": "co"}


def load_doc():
    with open(mk.CASES_PATH, encoding="utf-8") as fh:
        return json.load(fh)


def people(rows):
    """{(name, role, phone digits, address)} of one permit's answer rows."""
    out = set()
    for r in rows:
        name = " · ".join(v for v in (r["Business"], r["Name"]) if v)
        role = "" if r["Kind"] == "application" else r["ContactType"]
        out.add((r["Kind"] == "application", name, role, re.sub(r"\D", "", r["Phone"] or ""), (r["Email"] or "").lower()))
    return out


def expected(e):
    out = set()
    for section, application in (("contacts", False), ("application", True)):
        for s in e[section]:
            # names: how each role's own row writes the person (default the entry's name).
            roles = s["reported"] if s["roles"] is None else s["roles"] or [""]
            for i, role in enumerate(roles):
                out.add((application, s["names"][i] if "names" in s else s["name"], role, re.sub(r"\D", "", s["phone"]), s["email"].lower()))
    return out


def compare(cases, got):
    """The first case and source that differ, or None. Whole contents."""
    for source, view in SOURCES.items():
        rows = {}
        for r in got[source]:
            rows.setdefault(r["RecordID"], []).append(r)
        for c in cases:
            e, mine = c["expect"], rows.pop(c["record"], [])
            want = expected(e) if view in e["lists"] else set()
            if people(mine) != want:
                return "sql-%s: %s (%s) has %r" % (source, c["id"], c["title"], sorted(people(mine) ^ want))
        if rows and not ONLY:
            return "sql-%s: rows for no case %r" % (source, sorted(rows))
    return None


def marks(text):
    """The case ids an address names: 'alex.k04k05@example.com' -> K04, K05."""
    return {m.upper() for m in re.findall(r"k\d\d", text.lower())}


class ContactCaseFixtures(unittest.TestCase):
    def test_fixtures_are_current(self):
        self.assertEqual(mk.main(["--check"]), 0, "run python tools/make_contact_cases.py")

    def test_every_address_and_phone_names_its_permit(self):
        doc = load_doc()
        self.assertEqual(len({c["id"] for c in doc["cases"]}), len(doc["cases"]))
        phones = {}
        for c in doc["cases"]:
            for table, rows in c["rows"].items():
                if table not in mk.CONTACT_TABLES:
                    continue
                for value in (v for row in rows for v in row if isinstance(v, str)):
                    if "@" in value:
                        self.assertIn(c["id"], marks(value), value)
                    if value.startswith("608-"):
                        phones.setdefault(value, set()).add(c["id"])
        # K04 and K05 share one person on purpose; no other number is shared.
        self.assertEqual([ids for ids in phones.values() if len(ids) > 1], [{"K04", "K05"}])

    def test_the_hand_written_drafts_hold_only_the_permits_own_addresses(self):
        doc = load_doc()
        expects = [(c["id"], c["expect"]) for c in doc["cases"]]
        expects += [("K" + record[-2:], e) for plan in doc["steps"] for s in plan["steps"]
                    for record, e in s["expect"].items() if e != "unknown"]
        for cid, e in expects:
            d = e["draft"]
            self.assertEqual(sorted(d["to"] + d["cc"] + d["bcc"]), sorted(a for a, how in d["as"].items() if how != "skip"))
            for address in d["to"] + d["cc"] + d["bcc"]:
                self.assertIn(cid, marks(address), "%s would write to %s" % (cid, address))


class ContactSqlStage(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.all = load_doc()["cases"]
        cls.cases = [c for c in cls.all if not ONLY or c["id"] == ONLY]

    def test_every_permit_has_exactly_its_own_contacts_in_both_answers(self):
        self.assertIsNone(compare(self.cases, mk._run(self.all)))

    def test_shuffled_loads_give_the_same_contacts(self):
        for seed in SEEDS:
            self.assertIsNone(compare(self.cases, mk._run(self.all, seed)), "seed %d" % seed)

    def test_a_contact_moved_to_another_permit_is_reported(self):
        # K01 and K02 exchange one owner: every count stays the same. Then in
        # one view's answer only.
        cases = copy.deepcopy(self.all)
        a, b = cases[0]["rows"]["B3CONTACT"][0], cases[1]["rows"]["B3CONTACT"][0]
        a[4:], b[4:] = b[4:], a[4:]
        right, wrong = mk._run(self.all), mk._run(cases)
        self.assertIsNone(compare(self.all, right))
        for source in SOURCES:
            self.assertRegex(compare(self.all, dict(right, **{source: wrong[source]})), "^sql-%s: K01 " % source)

    def test_the_answers_pass_the_servers_checks(self):
        got = mk.answers(self.all)
        for view in SOURCES:
            spec = sd.DATABASE_VIEWS[view]
            self.assertEqual(sd._database_answer_problem(got[view].encode("utf-8"), spec["need_rows"], spec["required"],
                                                         spec["report"], spec.get("max_rows")), "", view)


class ContactDraftStage(unittest.TestCase):
    def test_the_written_message_has_exactly_the_hand_written_recipients(self):
        for c in load_doc()["cases"]:
            d = c["expect"]["draft"]
            if ONLY and c["id"] != ONLY or not d["to"] + d["cc"] + d["bcc"]:
                continue
            with self.subTest(case=c["id"]):
                raw = email_drafts.message_bytes({"to": d["to"], "cc": d["cc"], "bcc": d["bcc"],
                                                  "subject": "Permit " + c["record"], "body": "Synthetic message."})
                msg = email.message_from_bytes(raw, policy=email.policy.default)
                for field in ("to", "cc", "bcc"):
                    got = [a for _name, a in email.utils.getaddresses([str(msg[field])] if msg[field] else [])]
                    self.assertEqual(got, d[field], field)


if __name__ == "__main__":
    unittest.main()
