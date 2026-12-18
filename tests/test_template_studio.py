"""The authoring file and reviewed project exports must agree with the staff app."""
import json
from pathlib import Path
import re
import unittest

from email_drafts import LINKS
from tools.email_templates import VIEWS, validate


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
        views = re.search(r"var views=\{(.*?)\};", studio, re.S)[1]
        self.assertEqual(set(re.findall(r'(\w+):"', views)), set(VIEWS))
        source = (root / "src/js/12-email-wording.js").read_text(encoding="utf-8")
        self.assertIn("var payment=" + re.search('  payment: (".*"),', source)[1] + ";", studio)

    def test_approved_fields_and_link_placement(self):
        self.assertEqual(validate(pack(), LINKS)[0]["name"], "Check plans")
        validate(pack(view="intake", rule="intake", body="Hello\n{paymentSection}"), LINKS)
        for change in (dict(view="missing"), dict(view="plan", rule="intake"), dict(rule="approved"),
                       dict(subject="Review {work}"), dict(subject="a\nb"), dict(id="../other"),
                       dict(name="Name {work}"), dict(body="Use {coa}"), dict(body="<img>"),
                       dict(body="https://example.org"), dict(body="{paymentSection}"), dict(body="{bad}"),
                       dict(body="\t"), dict(body="a" * 10001), dict(body="[REQUEST]"),
                       dict(view="plan", body="{team}"), dict(body=""), dict(to="a@example.org")):
            with self.subTest(fields=list(change)), self.assertRaises(ValueError):
                validate(pack(**change), LINKS)

    def test_library_and_duplicates_are_not_publishable(self):
        with self.assertRaises(ValueError):
            validate(pack().replace(b"permit-templates", b"permit-library"), LINKS)
        data = json.loads(pack())
        for change in (dict(name="Another"), dict(id="another")):
            data["templates"] = [data["templates"][0], dict(data["templates"][0], **change)]
            with self.assertRaises(ValueError):
                validate(json.dumps(data).encode(), LINKS)
