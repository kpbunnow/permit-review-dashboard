"""What Site Plan Review is told about building plans at a record's location
(site_plan_approvals.answer, TRIAL-96-G), and the server's /site_approvals.xml.
Each case's answer is written by hand from the maintainer's rules (D-88 to
D-90), not taken from the code. Synthetic data only.
"""
import no_city; no_city.on()  # no test may reach a city server
import datetime
import io
import os
import sys
import unittest
import xml.etree.ElementTree as ET
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [ROOT, os.path.join(ROOT, "tools"), os.path.join(ROOT, "tests")]
import decision_cases as dc  # noqa: E402
import serve_dashboard as sd  # noqa: E402
import site_plan_approvals as spa  # noqa: E402
import test_location_match as cases  # noqa: E402
import test_site_approvals as trial  # noqa: E402

permit, site, addr, review = cases.permit, cases.site, cases.addr, cases.review
DAY = datetime.timedelta(1)
# Another record and its approved permit, elsewhere: the answer always holds
# both, because a list without any permit is a failed read, not an empty one.
FAR = dict(parcels=("070900000909",), addresses=[cases.addr("900", "ELSEWHERE")])
OTHER, OTHER_SITE = permit(9, **FAR), site(9, **FAR)

# (what, the permits at or near the record, [(permit, Result, Reason, Place)])
SHOWN = [
    ("approved at the same parcel and address", [permit()], [(1, "approved", "", "parcel and address")]),
    ("approved with conditions counts as approved", [permit(reviews=[review("Approved with Conditions")])],
     [(1, "approved", "", "parcel and address")]),
    ("D-88: still in review is not shown at all", [permit(reviews=[review("In Review", None, True, False)])], [(None, "none", "", "")]),
    ("D-88: waiting for the applicant is not approved either", [permit(reviews=[review("Additional Info Required", complete=False, active=True)])],
     [(None, "none", "", "")]),
    ("D-89: opened more than a year away is another project", [permit(filed=cases.FILED + 367 * DAY)], [(None, "none", "", "")]),
    ("two approved permits are both shown", [permit(), permit(2)],
     [(1, "approved", "", "parcel and address"), (2, "approved", "", "parcel and address")]),
    ("D-90: same parcel, another address is only to check", [permit(addresses=[addr("120")])],
     [(1, "check", "other_address", "parcel, another address")]),
    ("the right address beside another on the parcel", [permit(), permit(2, addresses=[addr("120")])],
     [(1, "approved", "", "parcel and address"), (2, "check", "other_address", "parcel, another address")]),
    ("the same address without a parcel", [permit(parcels=())], [(1, "approved", "", "address, no parcel to compare")]),
    ("an approval whose date is not known is to check", [permit(reviews=[review(date=None)])],
     [(1, "check", "permit_unclear", "parcel and address")]),
    ("a permit status nobody listed is to check", [permit(status="Issued - Phase 1")], [(1, "check", "permit_unclear", "parcel and address")]),
    ("approved and active at once is to check", [permit(reviews=[review(active=True)])], [(1, "check", "permit_unclear", "parcel and address")]),
    ("approved before the Site Plan was opened", [permit(reviews=[review(date=cases.BEFORE)])], [(1, "older", "", "parcel and address")]),
    ("nothing at the place", [], [(None, "none", "", "")]),
]


def places(s, permits, seed=0):
    w = trial.world(s, permits + [OTHER], seed=seed)
    w.site(OTHER_SITE)
    return w.read(tuple(spa.OPTIONAL), True)


def told(s, permits, seed=0):
    answer = spa.answer(places(s, permits, seed))
    rest = [r for r in answer if r["RecordID"] != s["number"]]
    assert [(r["Result"], r["PermitID"]) for r in rest] == [("approved", OTHER["number"])], rest
    return [r for r in answer if r not in rest]


class WhatStaffAreTold(unittest.TestCase):
    maxDiff = None

    def test_every_hand_written_case_through_the_registered_query(self):
        s = site()
        for what, permits, want in SHOWN:
            number = {i: "BLDNRC-2099-%05d" % i for i in (1, 2)}
            for seed in (0, 1):
                with self.subTest(what, seed=seed):
                    got = told(s, permits, seed)
                    self.assertEqual(sorted((r.get("PermitID"), r["Result"], r.get("Reason", ""), r.get("Place", "")) for r in got),
                                     sorted((number.get(n), result, reason, place) for n, result, reason, place in want))
                    self.assertEqual({(r["RecordID"], r["SiteID1"], r["SiteID2"], r["SiteID3"]) for r in got},
                                     {(s["number"],) + tuple(s["key"][1:])})

    def test_no_permit_is_called_approved_that_the_match_does_not_report(self):
        """All the matcher's own hand cases: "approved" only where it found a
        permit, and never beside a doubt about the permit itself."""
        ran = 0
        for name, s, permits, want, _reason in cases.CASES:
            if not trial.storable(s, permits):
                continue
            ran += 1
            with self.subTest(name):
                results = [r["Result"] for r in told(s, permits)]
                if "approved" in results:
                    self.assertIn(want, ("same_location", "possible"))
                if want in ("none_found", "no_alert", "unable"):
                    self.assertNotIn("approved", results)
                if want == "unable":
                    self.assertIn("unable", results)
                self.assertTrue(results)
        self.assertGreater(ran, 60)

    def test_a_record_that_cannot_be_compared_says_so(self):
        self.assertEqual([r["Result"] for r in told(site(parcels=(), addresses=[]), [permit()])], ["unable"])

    def test_the_answer_is_one_the_page_can_read(self):
        w = trial.world(site(), [permit(), OTHER]); w.site(OTHER_SITE)
        for table, row in w.rows:                          # characters XML must escape, and a line break
            if table == "B1PERMIT" and row["B1_ALT_ID"].startswith("BLDNRC-2099-00001"):
                w.rows.append(("BWORKDES", {c: row[c] for c in trial.KEY} | {"B1_WORK_DESC": 'New "A" & <B>\nshell'}))
                break
        data = spa.answer_xml(w.read(tuple(spa.OPTIONAL), True))
        rows = sd.answer_details_rows(data)
        self.assertEqual(rows[0]["Work"], 'New "A" & <B> shell')
        self.assertEqual(ET.parse(io.BytesIO(data)).getroot().tag, "{%s}Report" % spa.NAMESPACE)
        self.assertLessEqual({k for r in rows for k in r}, set(spa.FIELDS))


class TheServersAnswer(unittest.TestCase):

    def setUp(self):
        self.places = self._xml(places(site(), [permit()]))

    @staticmethod
    def _xml(rows):
        return dc.server_answer("site_places", rows, "Synthetic places.", []).encode("utf-8")

    def test_the_places_pass_the_views_checks_and_become_the_matches(self):
        with mock.patch.object(sd, "_run_sql_report", return_value=self.places):
            places = sd._fetch_database_view("site_places")
        with mock.patch.object(sd, "fetch_database_view_with_cache", return_value=(places, False)) as read:
            rows = sd.answer_details_rows(sd._fetch_site_approvals())
        read.assert_called_once_with("site_places")
        self.assertEqual([(r["Result"], r["PermitID"]) for r in rows], [("approved", "BLDNRC-2099-00001"), ("approved", "BLDNRC-2099-00009")])

    def test_an_answer_that_is_not_whole_is_refused_in_staff_words(self):
        cut = self._xml([])
        for data in (cut, b"<Report"):
            with mock.patch.object(sd, "fetch_database_view_with_cache", return_value=(data, False)), \
                 self.assertLogs("permit_dashboard", "WARNING"), self.assertRaises(sd.SSRSError) as caught:
                sd._fetch_site_approvals()
            self.assertEqual(caught.exception.http_code, 502)
            self.assertIn("Click Refresh", str(caught.exception.message))
            self.assertNotIn("this account", str(caught.exception.message).lower())

    def test_a_failed_read_keeps_its_own_words(self):
        with mock.patch.object(sd, "fetch_database_view_with_cache", side_effect=sd.SSRSError(504, "Too slow. Try again.")), \
             self.assertRaises(sd.SSRSError) as caught:
            sd._fetch_site_approvals()
        self.assertEqual(caught.exception.http_code, 504)

    def test_matches_are_kept_ten_minutes_and_the_cache_waits_for_the_read(self):
        cache = sd._site_approvals_cache
        self.assertEqual(cache.ttl, 600)
        self.assertGreaterEqual(cache.wait_timeout, sd.SITE_PLACES_SQL_TIMEOUT + 30)


if __name__ == "__main__":
    unittest.main()
