"""Contact cases for the Issued Permits and Certificate of Occupancy views
(DV8; development only).

Writes synthetic fixtures the decision audit reads:

  tests/fixtures/contact_cases.json       every permit: the table rows it puts
                                          in the database and what staff must
                                          see, written by hand from the
                                          documented rules (the contact query's
                                          comments in report_scripts.py,
                                          addContact in 30-permit-model.js and
                                          the comments of 59b and 59j), never
                                          derived from the code under test; and
                                          "steps": refreshes of one page, each
                                          with its whole expected state
  tests/fixtures/contact_answers.json     the answers ISSUED_SQL,
                                          ISSUED_CONTACTS_SQL, CO_SQL and
                                          CO_CONTACTS_SQL return for the cases
                                          and for each step

The clock is fixed: Wednesday 18 March 2099, 9:00.

  python tools/make_contact_cases.py           rewrite the fixtures
  python tools/make_contact_cases.py --check   exit 1 if any is out of date

Marks: every email address and phone number names its permit. The address is
<person>.<case id>@example.com (a person shared by two permits carries both
ids) and the phone numbers of case n are 608-555-01xx, three to a case. So a
contact of another permit is recognised wherever it appears.

expect.contacts and expect.application list EVERY entry of the Contact
panel's two sections, in order: name (business and person), roles, phone and
email; one person in two roles shows both (D-36). expect.draft is one email:
who is chosen (as) and the exact To, Cc and Bcc. A step's says is what the
panel of a permit without a contact must say (D-35): "none" (No contact on
file), "failed", "stale" (nobody in an earlier copy) or "unsure" (its list
could not be read with the contacts).
"""

import argparse
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tools"))

import co_sqlite  # noqa: E402
import decision_cases as dc  # noqa: E402
import make_issued_cases as issued  # noqa: E402
import report_scripts as rs  # noqa: E402
import sql_emulate  # noqa: E402

CASES_PATH = os.path.join(ROOT, "tests", "fixtures", "contact_cases.json")
ANSWERS_PATH = os.path.join(ROOT, "tests", "fixtures", "contact_answers.json")
NOW = "2099-03-18 09:00:00"
KEY = dc.KEY
CONTACT_TABLES = {
    "B3CONTRA": KEY + ", B1_LICENSE_TYPE, B1_CAE_FNAME, B1_CAE_LNAME, B1_BUS_NAME, B1_PHONE1, B1_EMAIL, "
                "B1_PRINT_FLAG, REC_STATUS",
    "B3CONTACT": KEY + ", B1_CONTACT_TYPE, B1_FNAME, B1_LNAME, B1_BUSINESS_NAME, B1_PHONE1, B1_EMAIL, REC_STATUS, "
                 "B1_END_DATE",
    "BCHCKBOX": KEY + ", REC_STATUS, B1_CHECKBOX_DESC, B1_CHECKLIST_COMMENT",
}


def _tables():
    """The issued and the certificate queries' tables in one database."""
    columns = {}
    for source in (issued.TABLES, co_sqlite.TABLES, CONTACT_TABLES):
        for table, text in source.items():
            have = columns.setdefault(table, [])
            have += [c for c in text.split(", ") if c not in have]
    return columns


COLUMNS = _tables()
NUMERIC = issued.NUMERIC | co_sqlite.NUMERIC
QUERIES = {"issued": "ISSUED_SQL", "issued_contacts": "ISSUED_CONTACTS_SQL", "certificates": "CO_SQL",
           "certificate_contacts": "CO_CONTACTS_SQL"}
DATES = {"issued": ("IssuedDate", "StatusDate"), "issued_contacts": (), "certificate_contacts": (),
         "certificates": ("IssuedDate", "CoTaskStart", "FireDate", "FinalDate")}


def shown(name, roles, phone, email):
    """One entry of the Contact panel."""
    return {"name": name, "roles": list(roles), "phone": phone or "", "email": email or ""}


def one_person(name, reported, phone, email):
    """One entry for a person the query reports in several roles: it names all
    of them, in the order reported (D-36)."""
    return shown(name, reported, phone, email)


class Case(dc.Case):
    """One permit. lists: the views' sources that list it ('issued', 'co')."""

    def __init__(self, n, title, lists=("issued", "co"), prefix="BLDNRC", issued_on="2099-02-16", agency=dc.AGENCY,
                 closed=None):
        cid = "K%02d" % n
        super().__init__(COLUMNS, n, cid, title, "%s-2099-%05d" % (prefix, n), "99CON", agency)
        self.lists = list(lists)
        self.add("B1PERMIT", B1_ALT_ID=self.alt, REC_STATUS="A", B1_APPL_STATUS="Issued", B1_PER_GROUP="Permitting",
                 B1_PER_TYPE="Building", B1_PER_SUB_TYPE="New Construction", B1_PER_CATEGORY="Construction")
        self.add("BPERMIT_DETAIL", BALANCE=0, B1_CLOSED_DATE=closed)
        self.add("BWORKDES", B1_WORK_DESC="Synthetic contact case")
        self.add("GPROCESS", SD_PRO_DES="Permit Issuance", SD_APP_DES="Issued", SD_CHK_LV1="N", SD_CHK_LV2="Y",
                 G6_STAT_DD=issued_on, SD_STP_NUM=5)
        if "co" in lists:
            self.add("GPROCESS", SD_PRO_DES="Certificate of Occupancy", SD_CHK_LV1="Y", SD_CHK_LV2="N",
                     G6_STAT_DD="2099-03-02", SD_STP_NUM=8)

    def mail(self, person, *others):
        """A person's address, marked with this permit (and any it is shared with)."""
        return "%s.%s@example.com" % (person, "".join([self.id] + list(others)).lower())

    def number(self, i=0):
        return "608-555-01%02d" % (self.n * 3 + i)

    def phone(self, i=0):
        """The same number as the page shows it."""
        return "(608) 555-01%02d" % (self.n * 3 + i)

    def pro(self, kind, first=None, last=None, business=None, phone=None, email=None, primary="N", rec="A"):
        self.add("B3CONTRA", B1_LICENSE_TYPE=kind, B1_CAE_FNAME=first, B1_CAE_LNAME=last, B1_BUS_NAME=business,
                 B1_PHONE1=phone, B1_EMAIL=email, B1_PRINT_FLAG=primary, REC_STATUS=rec)
        return self

    def contact(self, kind, first=None, last=None, business=None, phone=None, email=None, rec="A", ends=None):
        self.add("B3CONTACT", B1_CONTACT_TYPE=kind, B1_FNAME=first, B1_LNAME=last, B1_BUSINESS_NAME=business,
                 B1_PHONE1=phone, B1_EMAIL=email, REC_STATUS=rec, B1_END_DATE=ends)
        return self

    def application(self, name=None, phone=None, email=None, rec="A"):
        for label, value in (("Contact Person", name), ("Telephone Number", phone), ("Email", email)):
            if value is not None:
                self.add("BCHCKBOX", REC_STATUS=rec, B1_CHECKBOX_DESC=label, B1_CHECKLIST_COMMENT=value)
        return self

    def expects(self, contacts=(), application=(), draft=None, any_order=False):
        """any_order: the query's ORDER BY leaves these contacts tied, so
        either may come first. draft: {address: 'to' | 'cc' | 'bcc' | 'skip'} for every usable
        address of the panel, in panel order; default all 'to'."""
        self.expect = {"lists": self.lists, "contacts": list(contacts), "application": list(application)}
        if any_order:
            self.expect["any_order"] = True
        out = {"as": draft or {}, "to": [], "cc": [], "bcc": []}
        for address, how in out["as"].items():
            if how != "skip":
                out[how].append(address)
        self.expect["draft"] = out
        return self


def hand_cases():
    c = []

    def new(n, title, **how):
        k = Case(n, title, **how)
        c.append(k)
        return k

    # Two permits in both views with the same people's names, each with its own.
    for n, title in ((1, "in both views: a contractor, an owner and an application contact"),
                     (2, "in both views, the same names as K01: only its own addresses and phones")):
        k = new(n, title)
        k.pro("Contractor", "Pat", "Example", "Example Builders", k.number(0), k.mail("pat"), primary="Y")
        k.contact("Owner", "Sam", "Test", None, k.number(1), k.mail("sam"))
        k.application("Lee Placeholder", k.number(2), k.mail("lee"))
        k.expects([shown("Example Builders · Pat Example", ["Contractor"], k.phone(0), k.mail("pat")),
                   shown("Sam Test", ["Owner"], k.phone(1), k.mail("sam"))],
                  [shown("Lee Placeholder", [], k.phone(2), k.mail("lee"))],
                  {k.mail("pat"): "to", k.mail("sam"): "cc", k.mail("lee"): "bcc"} if n == 1 else
                  {k.mail("pat"): "skip", k.mail("sam"): "to", k.mail("lee"): "to"})
    k = new(3, "one person as contractor and applicant: one entry, one recipient")
    k.pro("Contractor", "Pat", "Example", "Example Builders", k.number(), k.mail("pat"), primary="Y")
    k.contact("Applicant", "Pat", "Example", "Example Builders", k.number(), k.mail("pat"))
    k.expects([one_person("Example Builders · Pat Example", ["Contractor", "Applicant"], k.phone(), k.mail("pat"))],
              draft={k.mail("pat"): "to"})
    # One person on two permits, in a different role on each.
    a, b = Case(4, "a person shared with K05: Owner here"), Case(5, "a person shared with K04: Architect here")
    both, number, phone = a.mail("alex", "K05"), a.number(), a.phone()
    a.contact("Owner", "Alex", "Sample", None, number, both).contact("Tenant", "Sam", "Test", None, a.number(1), a.mail("sam"))
    a.expects([shown("Alex Sample", ["Owner"], phone, both), shown("Sam Test", ["Tenant"], a.phone(1), a.mail("sam"))],
              draft={both: "to", a.mail("sam"): "cc"})
    b.pro("Architect", "Alex", "Sample", None, number, both).contact("Tenant", "Lee", "Placeholder", None, b.number(1), b.mail("lee"))
    b.expects([shown("Alex Sample", ["Architect"], phone, both),
               shown("Lee Placeholder", ["Tenant"], b.phone(1), b.mail("lee"))],
              draft={both: "bcc", b.mail("lee"): "to"})
    c += [a, b]
    k = new(6, "the same contact entered twice: one entry", lists=("issued",), prefix="BLDRES")
    for _ in range(2):
        k.contact("Applicant", "Pat", "Example", None, k.number(), k.mail("pat"))
    k.expects([shown("Pat Example", ["Applicant"], k.phone(), k.mail("pat"))], draft={k.mail("pat"): "to"})
    k = new(7, "one person, the address in capitals the second time: one entry, one recipient")
    k.pro("Contractor", "Pat", "Example", None, k.number(), k.mail("pat"), primary="Y")
    k.contact("Applicant", "Pat", "Example", None, k.number(), k.mail("pat").upper())
    k.expects([one_person("Pat Example", ["Contractor", "Applicant"], k.phone(), k.mail("pat"))], draft={k.mail("pat"): "to"})
    k = new(8, "same name and phone, two addresses: two entries, never joined", lists=("issued",), prefix="BLDRES")
    k.contact("Applicant", "Pat", "Example", None, k.number(), k.mail("pat"))
    k.contact("Owner", "Pat", "Example", None, k.number(), k.mail("office"))
    k.expects([shown("Pat Example", ["Applicant"], k.phone(), k.mail("pat")),
               shown("Pat Example", ["Owner"], k.phone(), k.mail("office"))],
              draft={k.mail("pat"): "to", k.mail("office"): "cc"}, any_order=True)
    k = new(9, "two addresses in one field: two recipients", lists=("issued",), prefix="BLDRES")
    k.contact("Applicant", "Pat", "Example", None, k.number(), k.mail("pat") + "; " + k.mail("office"))
    k.expects([shown("Pat Example", ["Applicant"], k.phone(), k.mail("pat") + "; " + k.mail("office"))],
              draft={k.mail("pat"): "to", k.mail("office"): "bcc"})
    k = new(10, "values that are not addresses are shown and never a recipient", lists=("issued",), prefix="BLDRES")
    k.pro("Contractor", None, None, "Example Builders", k.number(), "k10.example.com", primary="Y")
    k.contact("Owner", "Sam", "Test", None, k.number(1), k.mail("sam") + "?bcc=" + k.mail("other"))
    k.expects([shown("Example Builders", ["Contractor"], k.phone(), "k10.example.com"),
               shown("Sam Test", ["Owner"], k.phone(1), k.mail("sam") + "?bcc=" + k.mail("other"))])
    k = new(11, "a contact that ended yesterday is not listed; one ending today is")
    k.contact("Owner", "Sam", "Test", None, k.number(), k.mail("sam"), ends="2099-03-17")
    k.contact("Applicant", "Pat", "Example", None, k.number(1), k.mail("pat"), ends="2099-03-18")
    k.expects([shown("Pat Example", ["Applicant"], k.phone(1), k.mail("pat"))], draft={k.mail("pat"): "to"})
    k = new(12, "issued more than twenty years ago: only the certificate list names it", lists=("co",), issued_on="2078-03-02")
    k.pro("Contractor", "Pat", "Example", "Example Builders", k.number(), k.mail("pat"), primary="Y")
    k.expects([shown("Example Builders · Pat Example", ["Contractor"], k.phone(), k.mail("pat"))],
              draft={k.mail("pat"): "to"})
    k = new(13, "in both views with nobody on file")
    k.expects()
    k = new(14, "inactive contacts are left out; a professional with no record status counts", lists=("issued",),
            prefix="BLDRES")
    k.pro("Contractor", "Pat", "Example", None, k.number(), k.mail("pat"), rec=None)
    k.pro("Electrician", "Sam", "Test", None, k.number(1), k.mail("sam"), rec="I")
    k.contact("Owner", "Alex", "Sample", None, k.number(2), k.mail("alex"), rec="I")
    k.application("Lee Placeholder", None, k.mail("lee"), rec="I")
    k.expects([shown("Pat Example", ["Contractor"], k.phone(), k.mail("pat"))], draft={k.mail("pat"): "to"})
    k = new(15, "order: the primary professional, other professionals, then record contacts")
    k.contact("Applicant", "Alex", "Sample", None, k.number(), k.mail("alex"))
    k.pro("Electrician", None, None, "A Electric", k.number(1), k.mail("electric"))
    k.pro("Contractor", None, None, "Z Builders", k.number(2), k.mail("builders"), primary="Y")
    k.expects([shown("Z Builders", ["Contractor"], k.phone(2), k.mail("builders")),
               shown("A Electric", ["Electrician"], k.phone(1), k.mail("electric")),
               shown("Alex Sample", ["Applicant"], k.phone(), k.mail("alex"))],
              draft={k.mail("builders"): "to", k.mail("electric"): "cc", k.mail("alex"): "bcc"})
    k = new(16, "no address, same name and phone in two roles: one entry", lists=("issued",), prefix="BLDRES")
    k.pro("Contractor", "Pat", "Example", None, k.number(), None).contact("Applicant", "Pat", "Example", None, k.number())
    k.expects([one_person("Pat Example", ["Contractor", "Applicant"], k.phone(), "")])
    k = new(17, "a closed permit: in neither view, and its contacts are nobody's", lists=(), prefix="BLDRES", closed="2099-03-01")
    k.contact("Owner", "Sam", "Test", None, k.number(), k.mail("sam")).expects()
    k = new(18, "another agency's record with K01's ids: its contacts are not K01's", lists=(), agency="OTHERTOWN")
    k.ids = ("OTHERTOWN",) + c[0].ids[1:]
    # One in each contact table, so every join must match the agency too.
    k.contact("Owner", "Wrong", "Match", None, k.number(), k.mail("wrong"))
    k.pro("Contractor", "Wrong", "Match", None, k.number(1), k.mail("wrongpro"), primary="Y")
    k.application("Wrong Match", k.number(2), k.mail("wrongapp")).expects()
    # 6.51: the same address and phone is one person; the fuller name is kept.
    k = new(19, "one person, with the business name on one entry only: one entry under the fuller name")
    k.pro("Contractor", "Pat", "Example", None, k.number(), k.mail("pat"), primary="Y")
    k.contact("Applicant", "Pat", "Example", "Example Builders", k.number(), k.mail("pat"))
    entry = one_person("Example Builders · Pat Example", ["Contractor", "Applicant"], k.phone(), k.mail("pat"))
    k.expects([dict(entry, names=["Pat Example", "Example Builders · Pat Example"])], draft={k.mail("pat"): "to"})
    # D-31 (maintainer, 2026-12-22): a different phone keeps two entries. The
    # address is still one recipient.
    k = new(23, "one person with a different phone in each source: two entries, one recipient")
    k.pro("Contractor", "Pat", "Example", None, k.number(0), k.mail("pat"), primary="Y")
    k.contact("Applicant", "Pat", "Example", None, k.number(1), k.mail("pat"))
    k.expects([shown("Pat Example", ["Contractor"], k.phone(0), k.mail("pat")),
               shown("Pat Example", ["Applicant"], k.phone(1), k.mail("pat"))], draft={k.mail("pat"): "to"})
    return c


def data(case):
    out = case.data()
    # Rows are kept only for the tables a case fills.
    out["rows"] = {t: r for t, r in out["rows"].items() if r}
    return out


def _run(cases, seed=0):
    """The four answers for these cases, as the server writes them."""
    db = sql_emulate.connect({t: ", ".join(c) for t, c in COLUMNS.items()}, NUMERIC)
    try:
        dc.load(db, cases, seed)
        return {name: sql_emulate.rows(db, getattr(rs, sql), NOW) for name, sql in QUERIES.items()}
    finally:
        db.close()


def answer(name, rows):
    return dc.server_answer(name, rows, "DV8 contact cases: the answer %s returns (tools/make_contact_cases.py)."
                            % QUERIES[name], DATES[name])


def answers(cases, seed=0):
    return {name: answer(name, rows) for name, rows in _run(cases, seed).items()}


def step_plan():
    """Refreshes of one page, by hand. Each step: who is on file now (cases),
    which reads fail (their last good answer stays), and the whole expected
    state: {case: expect}, or "unknown" where no contacts read has ever
    succeeded. late: this step's contact answers arrive again AFTER the next
    step's, and must change nothing (tests/js/contact-cases.test.js, with the
    page's loader).
    only: the sources this step reads (default all): a Refresh reads the open
    view's two. asked: when their read started, if not in step order. kept:
    when it started, if the server hands back an earlier read. file: they
    are downloaded files, of unknown age. expect:
    {case number: expect} where the page may not show the cases' own state.
    says: {case number: what its empty panel says}, where not "none".
    """
    def pat(n, person="pat", role="Applicant", lists=("issued", "co")):
        # Issued Permits lists only the last twenty years.
        k = Case(n, "refresh step", lists=lists, issued_on="2099-02-16" if "issued" in lists else "2078-03-02")
        k.contact(role, "Pat", "Example", None, k.number(), k.mail(person))
        return k.expects([shown("Pat Example", [role], k.phone(), k.mail(person))], draft={k.mail(person): "to"})

    def nobody(n, lists=("issued", "co")):
        return Case(n, "refresh step", lists=lists).expects()

    contacts = ["issued_contacts", "certificate_contacts"]
    issued, co = ["issued", "issued_contacts"], ["certificates", "certificate_contacts"]
    # The people a permit had keep standing while its new contacts are unread.
    return [
        {"id": "first-read-fails", "steps": [
            {"title": "the lists load, both contact reads fail", "cases": [pat(20), pat(21)], "failed": contacts,
             "state": "unknown", "says": {20: "failed", 21: "failed"}},
            {"title": "the contacts are read", "cases": [pat(20), pat(21)]}]},
        {"id": "changed-address", "steps": [
            {"title": "K20 and K21", "cases": [pat(20), pat(21)], "late": True},
            {"title": "K20's address changes", "cases": [pat(20, "newpat"), pat(21)]},
            {"title": "a refresh whose contact reads fail keeps the last good ones",
             "cases": [pat(20, "newpat"), pat(21)], "failed": contacts},
            {"title": "recovered, and K21's role changes", "cases": [pat(20, "newpat"), pat(21, role="Owner")]}]},
        {"id": "leaves-and-returns", "steps": [
            {"title": "K20, K21 and K22", "cases": [pat(20), pat(21), pat(22)]},
            {"title": "K21 leaves both lists", "cases": [pat(20), pat(22)]},
            {"title": "K21 returns with another person", "cases": [pat(20), pat(21, "returned"), pat(22)]}]},
        {"id": "swapped-positions", "steps": [
            {"title": "K20 before K21", "cases": [pat(20), pat(21)]},
            {"title": "K21 before K20", "cases": [pat(20), pat(21)], "reverse": True}]},
        {"id": "one-view-only", "steps": [
            {"title": "K20 in both views", "cases": [pat(20), pat(21)]},
            {"title": "K20's certificate is issued: only Issued Permits lists it",
             "cases": [pat(20, lists=("issued",)), pat(21)]}]},
        # D-48: K20 is in both views; a Refresh reads one view's contacts. The
        # newest answer that covers the permit is the only one shown.
        {"id": "issued-refresh-changed", "steps": [
            {"title": "both views were opened", "cases": [pat(20), pat(21)]},
            {"title": "K20's address changes; Refresh in Issued Permits", "cases": [pat(20, "newpat"), pat(21)], "only": issued},
            {"title": "it changes again; Refresh in Certificate of Occupancy", "cases": [pat(20, "thirdpat"), pat(21)],
             "only": co}]},
        {"id": "co-refresh-role", "steps": [
            {"title": "both views were opened", "cases": [pat(20), pat(21)]},
            {"title": "K20's role changes, same phone and address; Refresh in Certificate of Occupancy",
             "cases": [pat(20, role="Owner"), pat(21)], "only": co}]},
        {"id": "issued-refresh-removed", "steps": [
            {"title": "both views were opened", "cases": [pat(20), pat(21)]},
            {"title": "K20's contact is removed; Refresh in Issued Permits", "cases": [nobody(20), pat(21)], "only": issued},
            {"title": "K20 has a contact again; Refresh in Certificate of Occupancy", "cases": [pat(20, "returned"), pat(21)],
             "only": co}]},
        {"id": "co-refresh-removed", "steps": [
            {"title": "both views were opened", "cases": [pat(20), pat(21)]},
            {"title": "K20's contact is removed; Refresh in Certificate of Occupancy", "cases": [nobody(20), pat(21)],
             "only": co},
            {"title": "the next Refresh there cannot read contacts: the removal stands", "cases": [nobody(20), pat(21)],
             "only": co, "failed": ["certificate_contacts"], "says": {20: "stale"}}]},
        {"id": "one-read-fails", "steps": [
            {"title": "both views were opened", "cases": [pat(20), pat(21)]},
            {"title": "K20's address changes; Refresh in Issued Permits cannot read contacts",
             "cases": [pat(20, "newpat"), pat(21)], "only": issued, "failed": ["issued_contacts"], "expect": {20: pat(20)}},
            {"title": "the contacts are read, the list is not", "cases": [pat(20, "newpat"), pat(21)], "only": issued,
             "failed": ["issued"]}]},
        {"id": "removed-while-the-list-fails", "steps": [
            {"title": "both views were opened", "cases": [pat(20), pat(21)]},
            {"title": "K20's contact is removed; the contacts are read, the Issued list is not",
             "cases": [nobody(20), pat(21)], "only": issued, "failed": ["issued"], "expect": {20: pat(20)}, "says": {20: "kept"}}]},
        {"id": "late-older-answer", "steps": [
            {"title": "Issued Permits was opened", "cases": [pat(20), pat(21)], "only": issued,
             "expect": {20: pat(20, lists=("issued",)), 21: pat(21, lists=("issued",))}},
            {"title": "K20's address changes; Refresh in Issued Permits", "cases": [pat(20, "newpat"), pat(21)], "only": issued,
             "asked": 2, "expect": {20: pat(20, "newpat", lists=("issued",)), 21: pat(21, lists=("issued",))}},
            {"title": "the certificate contacts asked for before that Refresh arrive after it", "cases": [pat(20), pat(21)],
             "only": co, "asked": 1.5, "expect": {20: pat(20, "newpat")}}]},
        {"id": "leaves-the-refreshed-list", "steps": [
            {"title": "both views were opened", "cases": [pat(20), pat(21)]},
            {"title": "Issued Permits no longer lists K20; Refresh there: the certificate contacts stand",
             "cases": [pat(20, lists=("co",)), pat(21)], "only": issued}]},
        {"id": "joins-a-list-whose-contacts-fail", "steps": [
            {"title": "only Certificate of Occupancy lists K20", "cases": [pat(20, lists=("co",)), pat(21)]},
            {"title": "Issued Permits lists it too, but its contacts cannot be read", "cases": [pat(20), pat(21)], "only": issued,
             "failed": ["issued_contacts"]}]},
        # The same with no permit in both views before (G's review): what an
        # answer covers is noted when it is read, not when a permit first
        # turns up in both.
        {"id": "first-permit-in-both-views", "steps": [
            {"title": "K20 is only in Certificate of Occupancy, K22 only in Issued Permits",
             "cases": [pat(20, lists=("co",)), pat(22, lists=("issued",))]},
            {"title": "Issued Permits lists K20 too, but its contacts cannot be read",
             "cases": [pat(20), pat(22, lists=("issued",))], "only": issued, "failed": ["issued_contacts"]}]},
        {"id": "server-hands-back-an-older-read", "steps": [
            {"title": "both views were opened", "cases": [pat(20), pat(21)]},
            {"title": "K20's address changes; Refresh in Issued Permits", "cases": [pat(20, "newpat"), pat(21)], "only": issued,
             "asked": 2},
            {"title": "asked for later, but read by the server before that change", "cases": [pat(20), pat(21)], "only": co,
             "asked": 3, "kept": 1, "expect": {20: pat(20, "newpat")}}]},
        {"id": "downloaded-file", "steps": [
            {"title": "both views were opened", "cases": [pat(20, "newpat"), pat(21)]},
            {"title": "an older downloaded file of the certificate contacts", "cases": [pat(20), pat(21)],
             "only": ["certificate_contacts"], "file": True, "expect": {20: pat(20, "newpat")}}]},
        # The old Issued list still shows K20, and nobody can tell "left the list"
        # from "contact removed": the certificate contacts stay, in doubt (kept).
        {"id": "leaves-a-list-that-cannot-be-read", "steps": [
            {"title": "both views were opened", "cases": [pat(20), pat(21)]},
            {"title": "K20 leaves Issued Permits; the contacts are read, the list is not: the certificate contacts stay, in doubt",
             "cases": [pat(20, lists=("co",)), pat(21)], "only": issued, "failed": ["issued"], "expect": {20: pat(20)},
             "says": {20: "kept"}},
            {"title": "the list is read again: the certificate contacts stand", "cases": [pat(20, lists=("co",)), pat(21)],
             "only": issued}]},
    ]


def _reversed(text):
    lines = text.split("\n")
    rows = [i for i, line in enumerate(lines) if line.startswith("<Details ")]
    for i, line in zip(rows, [lines[i] for i in reversed(rows)]):
        lines[i] = line
    return "\n".join(lines)


def steps():
    """(the hand-written steps, each step's answers)."""
    plans, texts = [], {}
    for plan in step_plan():
        out = []
        for i, s in enumerate(plan["steps"]):
            cases = [data(c) for c in s["cases"]]
            got = answers(cases)
            if s.get("reverse"):
                got = {name: _reversed(text) for name, text in got.items()}
            failed, only = s.get("failed", []), s.get("only", list(got))
            texts["%s/%d" % (plan["id"], i)] = {name: None if name in failed or name not in only else text
                                                for name, text in got.items()}
            shown_as = {c.alt: c.expect for c in s.get("expect", {}).values()}
            out.append({"title": s["title"], "failed": failed, "late": bool(s.get("late")), "read": only,
                        "says": {c["record"]: s.get("says", {}).get(int(c["record"][-2:]), "none") for c in cases
                                 if s.get("state") or int(c["record"][-2:]) in s.get("says", {}) or not shown_as.get(c["record"], c["expect"])["contacts"]},
                        "asked": s.get("asked", i), "kept": s.get("kept"), "file": bool(s.get("file")),
                        "expect": {c["record"]: s.get("state") or shown_as.get(c["record"], c["expect"]) for c in cases}})
        plans.append({"id": plan["id"], "steps": out})
    return plans, texts


def build():
    cases = [data(c) for c in hand_cases()]
    plans, texts = steps()
    note = ("DV8 contact cases (tools/make_contact_cases.py). Expectations written by hand from the documented rules "
            "on a fixed clock, Wednesday 18 March 2099 9:00. Synthetic values only.")
    return (dc.dump(note, [("cases", cases), ("steps", plans)]),
            json.dumps(dict(texts, cases=answers(cases)), indent=0, sort_keys=True) + "\n")


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--check", action="store_true", help="exit 1 if a fixture is out of date")
    args = ap.parse_args(argv)
    return dc.write_or_check(list(zip((CASES_PATH, ANSWERS_PATH), build())), args.check, "tools/make_contact_cases.py")


if __name__ == "__main__":
    sys.exit(main())
