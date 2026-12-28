"""The authoring file and reviewed project exports must agree with the staff app."""
import no_city; no_city.on()  # no test may reach a city server
import json
from pathlib import Path
import re
import unittest
from unittest import mock
from email import policy
from email.parser import BytesParser

import email_drafts
from tools import build_dashboard

from email_drafts import LINKS
from tools.email_templates import FIELDS, VIEWS, reach, validate


def pack(**changes):
    item = dict(id="demo", view="hist", rule="manual", name="Check plans",
                subject="Review {record}", body="Work at {address}\n{request}\n{coa}")
    return json.dumps(dict(format="permit-templates-v1", templates=[dict(item, **changes)])).encode()


class TemplateStudio(unittest.TestCase):
    def test_catalog_matches_the_dashboard(self):
        root = Path(__file__).resolve().parents[1]
        studio = (root / "tools/Email_Template_Studio.html").read_text(encoding="utf-8")
        catalog = json.loads(re.search(r"var links=(.*);", studio)[1])
        self.assertEqual(catalog, {k: list(v) for k, v in LINKS.items()})
        ids = re.findall(r'\{ id: "(\w+)"|issuedQueueView\("(\w+)"', (root / "src/js/15-review-types.js").read_text(encoding="utf-8").split("var REVIEW_TYPES = [")[1])
        self.assertEqual({a or b for a, b in ids},
                         {view for view in VIEWS if not view.startswith("all_")})
        self.assertEqual({"all_bcr", "all_reviews", "all_issue", "all_issued"},
                         {view for view in VIEWS if view.startswith("all_")})
        self.assertEqual(reach("all_reviews"), ("plan", "zon", "sign"))
        self.assertEqual(set(reach("all_issue")), {"issue", "intake", "needinfo", "intakeother"})
        self.assertNotIn("lu", reach("all_bcr"))
        self.assertIn("expired", reach("all_bcr"))
        source = (root / "src/js/12-email-wording.js").read_text(encoding="utf-8")
        self.assertIn("var payment=" + re.search('  payment: (".*"),', source)[1] + ";", studio)

    def test_approved_fields_and_link_placement(self):
        self.assertEqual(validate(pack(), LINKS)[0]["name"], "Check plans")
        validate(pack(view="intake", rule="intake", body="Hello\n{paymentSection}"), LINKS)
        validate(pack(view="issue", rule="card_applicant"), LINKS)
        for change in (dict(view="needinfo", rule="card_ready"), dict(view="all_bcr", rule="card_ready"), dict(view="missing"), dict(view="plan", rule="intake"), dict(rule="approved"),
                       dict(subject="Review {paymentSection}"), dict(subject="a\nb"), dict(id="../other"),
                       dict(name="Name {work}"), dict(body="Use {coa}"), dict(body="<img>"),
                       dict(body="https://example.org"), dict(body="{paymentSection}"), dict(body="{bad}"),
                       dict(body="\t"), dict(body="a" * 10001), dict(body="[REQUEST]"),
                       dict(view="plan", body="{unknown}"), dict(body=""), dict(to="a@example.org")):
            with self.subTest(fields=list(change)), self.assertRaises(ValueError):
                validate(pack(**change), LINKS)

    def test_all_views_accept_the_same_fields(self):
        studio = (Path(__file__).resolve().parents[1] / "tools/Email_Template_Studio.html").read_text(encoding="utf-8")
        fields = re.search(r"var fieldList=\{(.*?)\};", studio, re.S)[1]
        self.assertEqual(set(re.findall(r'(\w+):"', fields)), FIELDS | {"paymentSection", "inspectionNotes"})
        self.assertFalse(set(LINKS) & (FIELDS | {"paymentSection", "inspectionNotes"}))
        text = " ".join("{%s}" % field for field in FIELDS)
        for view in VIEWS:
            validate(pack(view=view, subject="{team} {work} {issued}", body=text + "\nNotes: {inspectionNotes}\n{paymentSection}"), LINKS)
        with self.assertRaises(ValueError):
            validate(pack(subject="{inspectionNotes}"), LINKS)

    def test_only_reviewed_directory_reaches_both_renderers(self):
        key = "link_guidelines"
        pair = ["Guide & checklist", "https://example.org/guide?type=plan&lang=en"]
        data = json.loads(pack(body="{link_guidelines}"))
        data["links"] = {key: pair}
        read = build_dashboard._read

        def synthetic(*args):
            return json.dumps(data).encode() if args == ("email_templates.json",) else read(*args)

        with mock.patch.object(build_dashboard, "_read", synthetic):
            html, module = build_dashboard.build_files()
        self.assertIn(json.dumps(pair).encode(), html)
        import ast
        approved = ast.literal_eval(module.decode().split(" = ", 1)[1])
        self.assertEqual(approved, data["links"])
        with mock.patch("project_email_links.PROJECT_LINKS", approved):
            msg = email_drafts.message_bytes(dict(to=["a@example.org"], cc=[], bcc=[], subject="Test", body="{link_guidelines}"))
            parsed = BytesParser(policy=policy.default).parsebytes(msg)
            self.assertIn('href="https://example.org/guide?type=plan&amp;lang=en">Guide &amp; checklist</a>',
                          parsed.get_body(("html",)).get_content())
            self.assertIn(pair[1], parsed.get_body(("plain",)).get_content())
        for links in ([], {"coa": pair}, {"link_unused": pair}, {key: ["<img>", pair[1]]},
                      {key: ["a", "javascript:alert(1)"]}, {key: ["a", "https://user@example.org/"]},
                      {key: ["a", "https://127.0.0.1/"]}, {key: ["a", "https://localhost/"]},
                      {key: ["a", "https://example.org/%0d"]}, {key: ["a", "http://example.org/"]}):
            with self.subTest(links=links), self.assertRaises(ValueError):
                validate(json.dumps(dict(data, links=links)).encode(), LINKS)

    def test_one_name_per_view_however_it_is_reached(self):
        data = json.loads(pack(view="all_bcr"))
        data["templates"].append(dict(data["templates"][0], id="two", view="needinsp"))
        with self.assertRaises(ValueError):
            validate(json.dumps(data).encode(), LINKS)
        data["templates"][1]["view"] = "lu"
        self.assertEqual(len(validate(json.dumps(data).encode(), LINKS)), 2)

    def test_library_and_duplicates_are_not_publishable(self):
        with self.assertRaises(ValueError):
            validate(pack().replace(b"permit-templates", b"permit-library"), LINKS)
        data = json.loads(pack())
        for change in (dict(name="Another"), dict(id="another")):
            data["templates"] = [data["templates"][0], dict(data["templates"][0], **change)]
            with self.assertRaises(ValueError):
                validate(json.dumps(data).encode(), LINKS)
