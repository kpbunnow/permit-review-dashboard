"""Check a reviewed Template Studio export before embedding it in the dashboard.

Run python tools/email_templates.py FILE.json to validate without writing.
The staff app never reads an external file or accepts pasted template code.
"""
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
STUDIO = ROOT / "tools" / "Email_Template_Studio.html"


# Where a message can be offered, as the Studio lists it: main view, sub view,
# queue, filter (written there by tools/make_email_places.cjs).
PLACES = json.loads(re.search(r"^var places=(.*);$", STUDIO.read_text(encoding="utf-8"), re.M)[1])
RULES = {view: tuple(rule for rule, _ in rules)
         for _, _, tabs in PLACES for _, _, groups in tabs for view, _, rules in groups}
VIEWS = tuple(RULES)


def reach(place):
    """The dashboard views a place reaches: an all_ place reaches several."""
    if not place.startswith("all_"):
        return (place,)
    if place == "all_reviews":
        return ("plan", "zon", "sign")
    return tuple(group[0] for section, _, tabs in PLACES for tab, _, groups in tabs for group in groups
                 if place[4:] in (section, tab) and not group[0].startswith("all_"))


LIMITS = {"id": 48, "view": 20, "rule": 20, "name": 80, "subject": 180, "body": 10000}
TOKEN = re.compile(r"\{([a-zA-Z][a-zA-Z0-9_]*)\}")
FIELDS = {"review", "record", "address", "work", "summary", "request", "team", "phone", "amount",
          "filed", "issued", "permitType", "recordStatus", "historicDistrict", "designation",
          "lastInspection", "inspectionType", "inspectionResult", "nextInspection"}
UNSAFE = re.compile(r"[\x00-\x09\x0b-\x1f\x7f]|https?:|www\.|mailto:|<[/!a-z]|\[(?:ADDRESS|BALANCE|DESCRIPTION|REQUEST|RECORD_ID|PERMIT NUMBER|RECORD NUMBER|ENTER [A-Z ]+)\]", re.I)


def _unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("Repeated JSON key")
        result[key] = value
    return result


def check_links(custom, builtins):
    """Studio links are data. Only reviewed, public HTTPS destinations may ship."""
    if not isinstance(custom, dict) or len(custom) > 100:
        raise ValueError("Expected a directory of up to 100 links")
    for key, pair in custom.items():
        if (not re.fullmatch(r"link_[a-z0-9_]{1,48}", key) or key in builtins
                or not isinstance(pair, list) or len(pair) != 2 or not all(isinstance(v, str) for v in pair)):
            raise ValueError("Invalid custom link")
        label, url = pair
        if (not label.strip() or label.strip() != label or len(label.encode("utf-16-le")) > 240
                or re.search(r"[\x00-\x1f\x7f<>{}\u202a-\u202e\u2066-\u2069]", label)):
            raise ValueError("Check the link label")
        match = re.fullmatch(r"https://([a-z0-9.-]+)(?:/[!-~]*)?", url)
        if (not match or len(url) > 2048 or re.search(r"""[<>\\{}"]|%0[ad]""", url, re.I)
                or not re.fullmatch(r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}", match[1])
                or match[1].endswith((".localhost", ".local", ".internal", ".lan", ".home"))):
            raise ValueError("Use a public HTTPS link without credentials or a custom port")


def read_project(raw, links):
    if len(raw) > 2_000_000:
        raise ValueError("Split large template files before review")
    pack = json.loads(raw.decode("utf-8-sig"), object_pairs_hook=_unique)
    if (not isinstance(pack, dict) or set(pack) - {"format", "templates", "links"}
            or pack.get("format") != "permit-templates-v1"
            or not isinstance(pack.get("templates"), list) or len(pack["templates"]) > 200):
        raise ValueError("Choose Export for project in Template Studio (up to 200 templates)")
    custom = pack.get("links", {})
    check_links(custom, links)
    used = set()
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
        label = {(shown, item["name"].strip().lower()) for shown in reach(view)}
        if (not re.fullmatch("[a-z0-9_-]+", key) or key in ids or label & names
                or rule not in RULES.get(view, ()) or re.search(r"[{}]", item["name"])):
            raise ValueError(prefix + "check view, rule and unique name or ID")
        ids.add(key)
        names |= label
        for field in ("subject", "body"):
            for line in item[field].split("\n"):
                if re.search("[{}]", TOKEN.sub("", line)):
                    raise ValueError(prefix + "unmatched braces")
                for token in TOKEN.findall(line):
                    if token in FIELDS or (field == "body" and token == "inspectionNotes"):
                        continue
                    if (field == "body" and line.strip() == "{%s}" % token
                            and (token in links or token in custom or token == "paymentSection")):
                        if token in custom:
                            used.add(token)
                        continue
                    raise ValueError(prefix + "check field or link placement in " + field)
        if not item["body"].replace("{paymentSection}", "").strip():
            raise ValueError(prefix + "add text for records without a balance")
    if used != set(custom):
        raise ValueError("Remove unused links before publishing")
    return pack["templates"], custom


def validate(raw, links):
    return read_project(raw, links)[0]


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
