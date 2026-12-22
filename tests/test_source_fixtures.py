"""6.89: source contract tests before more views are added. Every synthetic
answer fixture of a database source is held to that source's contract as
the server checks it, to its query's result columns (an attribute the query
never returns is a fixture that tests nothing real) and to its row key (no
two rows repeat it). Synthetic files only."""

import no_city; no_city.on()  # no test may reach a city server
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tools"))

import serve_dashboard as sd  # noqa: E402
import sql_dev  # noqa: E402

FIXTURES = os.path.join(ROOT, "tests", "fixtures")
# fixture -> (view or report id, is it a DATABASE_VIEWS view)
SOURCE_FIXTURES = {
    "issued_report.xml": ("issued", True),
    "issued_contacts.xml": ("issued_contacts", True),
    "certificate_contacts.xml": ("certificate_contacts", True),
    "intake_report.xml": ("intake", True),
    "certificates_report.xml": ("certificates", True),
    "land_use_report.xml": ("land_use", False),
}


def read(name):
    with open(os.path.join(FIXTURES, name), "rb") as fh:
        return fh.read()


class FixturesMeetTheirContracts(unittest.TestCase):
    def test_each_database_fixture_passes_the_servers_answer_checks(self):
        for name, (source, is_view) in SOURCE_FIXTURES.items():
            data = read(name)
            if is_view:
                spec = sd.DATABASE_VIEWS[source]
                problem = sd._database_answer_problem(data, spec["need_rows"], spec["required"], spec["report"],
                                                      spec.get("columns", ()), spec.get("payload"))
            else:
                problem = sd._database_answer_problem(data, False, (), source)
            self.assertEqual(problem, "", name)

    def test_fixture_columns_are_columns_the_query_returns(self):
        for name, (source, is_view) in SOURCE_FIXTURES.items():
            report = sd.DATABASE_VIEWS[source]["report"] if is_view else source
            src = sd._SQL_REPORTS[report]
            returned = {src["prefix"] + c for c in sql_dev.projection(getattr(sd, src["sql"]))}
            _rows, names, _root, _bad, _foreign = sd._report_rows(read(name))
            self.assertEqual(sorted(names - returned), [], name)

    def test_no_fixture_repeats_its_row_key(self):
        for name, (source, is_view) in SOURCE_FIXTURES.items():
            report = sd.DATABASE_VIEWS[source]["report"] if is_view else source
            src = sd._SQL_REPORTS[report]
            optional = sd.DATABASE_VIEWS[source].get("columns", ()) if is_view else ()
            rows, repeated, missing, _firsts = sql_dev.key_census(read(name), src["key"], src["prefix"], optional)
            if source in ("issued_contacts", "certificate_contacts"):
                self.assertEqual(missing, 0)
            self.assertGreater(rows, 0, name)
            self.assertEqual(repeated, 0, name)

    def test_every_records_view_with_a_page_fixture_is_listed_here(self):
        # A new records view brings a synthetic answer fixture; list it above.
        covered = {source for source, is_view in SOURCE_FIXTURES.values() if is_view}
        for view_id, spec in sd.DATABASE_VIEWS.items():
            if spec["role"] == "records" and spec.get("reader") != "server" and not spec.get("params"):
                if view_id not in ("issuance",):      # issuance's rows are built inline in its tests
                    self.assertIn(view_id, covered, view_id)

    def test_a_duplicated_row_is_caught(self):
        data = read("issued_report.xml")
        first = data[data.index(b"<Details "):data.index(b"/>", data.index(b"<Details ")) + 2]
        doubled = data.replace(first, first + b"\n" + first, 1)
        src = sd._SQL_REPORTS["issued"]
        self.assertEqual(sql_dev.key_census(doubled, src["key"])[1], 1)


if __name__ == "__main__":
    unittest.main()
