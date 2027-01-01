"""FND-07: the drift checks of tools/safeguards.py find what they say they
find, and the program holds nothing new. Each mistake is made in a copy."""
import no_city; no_city.on()  # no test may reach a city server
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import safeguards  # noqa: E402

BASELINE = json.loads((ROOT / "docs/SAFEGUARDS.json").read_text(encoding="utf-8"))
BODY = ('function %s(row){\n  var out = [];\n  if (!row || !row.a) return out;\n  out.push(row.a + 1, row.b);\n'
        '  return out.filter(function(x){ return x !== null; });\n}\n')


class Safeguards(unittest.TestCase):
    def test_nothing_new_has_drifted(self):
        self.assertEqual(safeguards.problems(safeguards.find(), safeguards.public_names(ROOT), BASELINE), [])

    def test_each_page_mistake_is_found(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            shutil.copytree(ROOT / "src", root / "src")
            (root / "src/js/99-wrong.js").write_text(BODY % "firstRule" + BODY % "secondRule", encoding="utf-8")
            config = root / "src/js/10-config.js"
            config.write_text(config.read_text(encoding="utf-8").replace("var CONFIG = {", "var CONFIG = {\n  NOBODY_READS: 1,", 1), encoding="utf-8")
            css = root / "src/styles.css"
            css.write_text(css.read_text(encoding="utf-8") + "\n.wrong { color:#123456; }\n.right { color:var(--ink, #123456); }\n", encoding="utf-8")
            page = safeguards.Page(root)
            self.assertIn("firstRule = secondRule", safeguards.same_function(page))
            self.assertLessEqual({"firstRule", "secondRule"}, set(safeguards.unused_function(page)))
            self.assertEqual(safeguards.unused_setting(page), ["NOBODY_READS"])
            self.assertIn(".wrong", safeguards.fixed_colour(root))
            self.assertNotIn(".right", safeguards.fixed_colour(root))

    def test_modules_that_need_each_other_or_do_not_ship(self):
        self.assertEqual(safeguards.import_cycle({"a": ["b"], "b": ["c"], "c": ["a"], "d": ["a"]}), ["a <-> b <-> c"])
        self.assertEqual(safeguards.import_cycle({"a": ["b"], "b": []}), [])
        said = safeguards.unregistered_module(ROOT, {"brand_new": []})
        self.assertEqual(len(said), 3)
        self.assertTrue(all(s.startswith("brand_new.py") for s in said))

    def test_a_saved_name_may_not_disappear_and_an_acceptance_needs_a_reason(self):
        names = {k: list(v) for k, v in BASELINE["public"].items()}
        names["view"].remove("sign")
        names["setting"].append("new_setting")
        found = safeguards.find()
        said = safeguards.problems(found, names, BASELINE)
        self.assertEqual(said, ['setting new_setting is new: add it to "public"', "view sign was removed or renamed: what is saved under it is lost"])
        old = json.loads(json.dumps(BASELINE))
        old["accepted"]["same function"] = [{"items": ["gone = there"], "why": " "}]
        old["accepted"]["same block"].pop(0)
        said = safeguards.problems(found, BASELINE["public"], old)
        self.assertEqual(len(said), 3)
        self.assertIn("same function: gone = there is accepted but no longer there; remove it", said)
        self.assertIn("same function: an accepted entry has no reason", said)


if __name__ == "__main__":
    unittest.main()
