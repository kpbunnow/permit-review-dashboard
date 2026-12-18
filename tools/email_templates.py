"""Check a reviewed Template Studio export before embedding it in the dashboard.

Run python tools/email_templates.py FILE.json to validate without writing.
The staff app never reads an external file or accepts pasted template code.
"""
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
VIEWS = ("plan", "zon", "sign", "hist", "lu", "intake", "needinfo", "intakeother",
         "issue", "noreview", "issued", "needinsp", "nextinsp", "failinsp",
         "expiring", "renewal", "expired")
RULES = {"manual": VIEWS, "waiting": ("plan", "zon", "sign"),
         "issue": ("plan", "zon", "sign", "issue", "noreview"), "intake": ("intake",)}
LIMITS = {"id": 48, "view": 20, "rule": 10, "name": 80, "subject": 180, "body": 10000}
TOKEN = re.compile(r"\{([a-zA-Z]+)\}")
UNSAFE = re.compile(r"[\x00-\x09\x0b-\x1f\x7f]|https?:|www\.|mailto:|<[/!a-z]|\[(?:ADDRESS|BALANCE|DESCRIPTION|REQUEST|RECORD_ID|PERMIT NUMBER|RECORD NUMBER)\]", re.I)


def _unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("Repeated JSON key")
        result[key] = value
    return result


def validate(raw, links):
    if len(raw) > 2_000_000:
        raise ValueError("Split large template files before review")
    pack = json.loads(raw.decode("utf-8-sig"), object_pairs_hook=_unique)
    if (not isinstance(pack, dict) or set(pack) != {"format", "templates"}
            or pack["format"] != "permit-templates-v1"
            or not isinstance(pack["templates"], list) or len(pack["templates"]) > 60):
        raise ValueError("Choose Export for project in Template Studio (up to 60 templates)")
    ids, names = set(), set()
    for index, item in enumerate(pack["templates"], 1):
        prefix = "Template %d: " % index
        if not isinstance(item, dict) or set(item) != set(LIMITS):
            raise ValueError(prefix + "unexpected fields")
        for field, limit in LIMITS.items():
            text = item[field]
            if (not isinstance(text, str) or not text.strip() or len(text.encode("utf-16-le")) > 2 * limit
                    or UNSAFE.search(text) or (field != "body" and "\n" in text)):
                raise ValueError(prefix + "check " + field)
        view, rule, key = item["view"], item["rule"], item["id"]
        name = view, item["name"].strip().lower()
        if (not re.fullmatch("[a-z0-9_-]+", key) or key in ids or name in names
                or view not in RULES.get(rule, ()) or re.search(r"[{}]", item["name"])):
            raise ValueError(prefix + "check view, rule and unique name or ID")
        ids.add(key)
        names.add(name)
        fields = {"address", "record"}
        for field in ("subject", "body"):
            if field == "body":
                fields.update(("work", "summary", "request"))
                if view == "hist":
                    fields.update(("team", "phone"))
            for line in item[field].split("\n"):
                if re.search("[{}]", TOKEN.sub("", line)):
                    raise ValueError(prefix + "unmatched braces")
                for token in TOKEN.findall(line):
                    if token in fields:
                        continue
                    if (field == "body" and line.strip() == "{%s}" % token
                            and (token in links or (token == "paymentSection" and rule == "intake"))):
                        continue
                    raise ValueError(prefix + "check field or link placement in " + field)
        if item["body"].strip() == "{paymentSection}":
            raise ValueError(prefix + "add text for records without a balance")
    return pack["templates"]


if __name__ == "__main__":
    sys.path.insert(0, str(ROOT))
    from email_drafts import LINKS
    if len(sys.argv) != 2:
        sys.exit("Run python tools/email_templates.py FILE.json")
    try:
        templates = validate(Path(sys.argv[1]).read_bytes(), LINKS)
    except (OSError, ValueError, RecursionError) as error:
        sys.exit(str(error))
    print("Checked %d templates. Review wording and placement before merging." % len(templates))
