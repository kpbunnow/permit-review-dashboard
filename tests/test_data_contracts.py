"""FND-04: the kind of value every column may hold (tools/data_contracts.py),
and what an answer that breaks its contract does. Synthetic answers only; what
the page makes of a value it does not know is tests/js/data-contracts.test.js."""
import no_city; no_city.on()  # no test may reach a city server
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import data_contracts as contracts  # noqa: E402
import sql_dev as dev  # noqa: E402
import serve_dashboard as sd  # noqa: E402

FIXTURES = ROOT / "tests" / "fixtures"
# Rows that are wrong on purpose, to test the reader.
DELIBERATE = {("issued_contacts.xml", "Kind"), ("issued_report.xml", "IssuedDate"), ("issued_report.xml", "RecordType"),
              ("arrival_cases_routes_today.xml", "RouteOrder")}


def answer(rows, report="issued", names=None):
    src = sd._SQL_REPORTS[report]
    columns = names or dev.projection(getattr(sd, src["sql"]))
    body = "".join("<Details %s/>" % " ".join('%s%s="%s"' % (src["prefix"], c, row[c]) for c in columns if c in row) for row in rows)
    return ('<Report xmlns="%s" Name="%s" DashboardSource="database" DashboardColumns="%s"><%s><Details_Collection>%s</Details_Collection></%s></Report>'
            % (src["ns"], src["name"], " ".join(src["prefix"] + c for c in columns), src["tablix"], body, src["tablix"])).encode()


ROW = {"RecordID": "BLDRES-2099-00001", "IssuedDate": "2099-01-05T00:00:00", "Status": "Issued", "RecordGroup": "Permitting",
       "RecordType": "Building", "Balance": "25.00", "AccelaID1": "99SYN", "AccelaID2": "00000", "AccelaID3": "00001"}


def problem(data, view="issued"):
    spec = sd.DATABASE_VIEWS[view]
    return sd._database_answer_problem(data, spec["need_rows"], spec["required"], spec["report"], spec.get("columns", ()), spec.get("payload"))


class DataContracts(unittest.TestCase):
    def test_every_column_of_every_registered_query_has_a_kind(self):
        self.assertEqual(set(contracts.CONTRACTS), set(sd._SQL_REPORTS))
        for report, src in sd._SQL_REPORTS.items():
            self.assertEqual(contracts.problems(report, dev.projection(getattr(sd, src["sql"]))), [], report)

    def test_a_column_added_renamed_or_removed_is_reported(self):
        names = dev.projection(sd.ISSUED_SQL)
        self.assertEqual(contracts.problems("issued", names + ["Extra"]), ["column Extra has no kind in tools/data_contracts.py"])
        self.assertEqual(contracts.problems("issued", [n for n in names if n != "Balance"]),
                         ["tools/data_contracts.py names Balance, which the query does not return"])
        self.assertEqual(len(contracts.problems("issued", ["Owed" if n == "Balance" else n for n in names])), 2)
        self.assertEqual(contracts.problems("nothing", []), ["the query has no data contract (tools/data_contracts.py)"])

    def test_every_synthetic_database_answer_holds_only_known_values(self):
        names, seen = {s["name"]: r for r, s in sd._SQL_REPORTS.items()}, set()
        for path in sorted(FIXTURES.glob("*.xml")):
            data = path.read_bytes()
            root = re.search(rb'<Report\b[^>]*\bName="([^"]+)"', data)
            report = names.get(root[1].decode()) if root else None
            if not report or path.name == "historic_report.xml":      # the report server's own layout (cell0...)
                continue
            found = contracts.unexpected(data, report, sd._SQL_REPORTS[report]["prefix"])
            self.assertEqual([c for c in found if (path.name, c) not in DELIBERATE], [], path.name)
            seen.add(report)
        # The others are answered by the fake runner or worlds() of make_field_trace.py only.
        self.assertEqual(set(sd._SQL_REPORTS) - seen - {"land_use", "land_use_live"}, {"history", "inspections", "site_places"})

    def test_values_of_another_kind_are_counted_and_never_shown(self):
        good = [ROW, dict(ROW, RecordID="BLDRES-2099-00002", Balance="", Status="Brand New Status")]
        self.assertEqual(contracts.unexpected(answer(good), "issued"), {})
        for column, value in (("Balance", "$25.00"), ("IssuedDate", "01/05/2099"), ("RecordType", "Planning"), ("RecordID", "secret name"), ("AccelaID1", "a b")):
            self.assertEqual(contracts.unexpected(answer(good + [dict(ROW, **{column: value})]), "issued"), {column: 1})
        self.assertEqual(contracts.unexpected(answer([dict(ROW, Extra="x")], names=list(ROW) + ["Extra"]), "issued"), {"Extra": 1})

    def test_a_date_must_be_on_the_calendar_and_the_clock(self):
        for value in ("2024-02-29", "2026-12-31", "2026-12-31T23:59:59", "2026-12-31T00:00:00.1", "2026-12-31T10:00:00.1234567",
                      "2026-12-31T10:00:00Z", "2026-12-31T10:00:00.1234567-06:00", "2026-12-31T10:00:00+05:30"):
            self.assertEqual(contracts.unexpected(answer([dict(ROW, IssuedDate=value)]), "issued"), {}, value)
        for value in ("2026-02-29", "2026-02-30", "2026-04-31", "2026-14-99", "2026-00-01", "2026-01-00", "0000-01-01", "2100-02-29",
                      "2026-12-01T28:61:88", "2026-12-01T24:00:00", "2026-12-01T10:60:00", "2026-12-01T10:00:60", "2026-02-30T10:00:00",
                      "2026-12-01T10:00:00+99:00", "2026-12-01T10:00:00+05:75", "2026-12-01T10:00", "2026-12-01T10:00:00z"):
            self.assertEqual(contracts.unexpected(answer([ROW, dict(ROW, IssuedDate=value)]), "issued"), {"IssuedDate": 1}, value)
        # Not reported is not the same as reported wrong.
        for value in ("", "  "):
            self.assertEqual(contracts.unexpected(answer([dict(ROW, IssuedDate=value)]), "issued"), {})

    def test_what_the_server_does_with_an_answer_that_breaks_its_contract(self):
        columns = dev.projection(sd.ISSUED_SQL)
        self.assertEqual(problem(answer([ROW])), "")
        self.assertEqual(problem(answer([dict(ROW, Balance="", Status="")])), "", "an optional value may be empty")
        self.assertIn("without RecordID", problem(answer([ROW, dict(ROW, RecordID="")])))
        self.assertIn("without RecordID", problem(answer([ROW, dict(ROW, IssuedDate="")])))
        self.assertIn("was missing IssuedDate", problem(answer([ROW], names=[c for c in columns if c != "IssuedDate"])))
        self.assertIn("was missing Balance", problem(answer([ROW], names=[c for c in columns if c != "Balance"])), "missing financials")
        self.assertIn("was missing Balance", problem(answer([ROW], names=["Owed" if c == "Balance" else c for c in columns])), "renamed")
        self.assertEqual(problem(answer([ROW])[:-40]), "was not readable XML", "cut off")
        self.assertIn("wrong root", problem(answer([ROW]).replace(b'Name="', b'Name="X')))

    def test_repeated_rows_are_told_from_a_record_s_several_rows(self):
        key = lambda report: (sd._SQL_REPORTS[report]["key"], "", sd.DATABASE_VIEWS[report].get("columns", ()))
        self.assertEqual(dev.key_census(answer([ROW, ROW]), *key("issued"))[:3], (2, 1, 0))
        task = {"RecordID": "BLDRES-2099-00001", "ProcessId": "1", "StepId": "1", "Task": "Plan Review"}
        self.assertEqual(dev.key_census(answer([task, dict(task, StepId="2")], "tasks"), *key("tasks"))[:3], (2, 0, 0))


class AuditStates(unittest.TestCase):
    def test_a_query_that_did_not_run_is_never_counted_as_verified(self):
        result = dev.audit(sd)
        self.assertEqual(result["states"]["verified"], [])
        self.assertEqual(set(result["states"]["requires a city workstation"]), set(sd._SQL_REPORTS))
        self.assertEqual(result["states"]["not applicable"], ["/site_approvals.xml"])
        some = dev.audit(sd, only=("issued",))
        self.assertEqual(some["states"]["requires a city workstation"], ["issued"])
        self.assertEqual(set(some["states"]["skipped"]), set(sd._SQL_REPORTS) - {"issued"})


if __name__ == "__main__":
    unittest.main()
