"""TRIAL-99: the counts of the two open date exceptions, on made-up tables, and the
next step each answer leads to. Synthetic only; the city PC runs them for real."""
import no_city; no_city.on()  # no test may reach a city server
import copy
import os
import sys
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import date_exceptions as de  # noqa: E402
import make_date_exceptions as made  # noqa: E402
import make_release  # noqa: E402
import make_sql_verification_bundle as kit  # noqa: E402
import sql_dev  # noqa: E402


def xml(found):
    rows = "".join('<Details Name="%s" N="%d"/>' % item for item in found.items())
    return ('<Report xmlns="DashboardDateExceptions"><Rows><Details_Collection>%s</Details_Collection></Rows></Report>' % rows).encode()


class Counts(unittest.TestCase):

    def test_the_counts_are_those_written_by_hand(self):
        self.assertEqual(made.counted(), made.EXPECTED)

    def test_the_fixture_is_current(self):
        self.assertEqual(made.main(["--check"]), 0)

    def test_each_is_one_read_only_statement_in_good_form(self):
        self.assertEqual(set(de.COUNTS), set(made.EXPECTED))
        for name, sql in de.COUNTS.items():
            self.assertEqual(sql_dev.sql_problems(sql), [], name)
            self.assertEqual(sql_dev.projection(sql), ["Name", "N"], name)


class NextSteps(unittest.TestCase):

    def steps(self, **changes):
        found = copy.deepcopy(made.EXPECTED)
        found.update(changes)
        return [(answer, step.split(":")[0]) for _question, answer, step in de.next_steps(found)]

    def test_zero_drops_the_work_and_more_than_zero_names_it(self):
        self.assertEqual(self.steps()[1:], [(2, "Build it"), (1, "Build it")])
        none = {"permits": 0}
        self.assertEqual(self.steps(undated_failure_hidden=none, history_of_open_tasks={"In Review": 9})[1:],
                         [(0, "Drop this part of TRIAL-99"), (0, "Drop this part of TRIAL-99")])

    def test_a_history_without_a_status_proves_nothing(self):
        self.assertEqual(self.steps(history_of_open_tasks={"(blank)": 4})[2], (0, "Not proven"))
        self.assertEqual(self.steps(completing_statuses={"(blank)": 4})[2][0], "unknown")

    def test_statuses_are_compared_as_the_database_does(self):
        self.assertEqual(self.steps(history_of_open_tasks={"ISSUED ": 5})[2], (5, "Build it"))


class OnTheCityPc(unittest.TestCase):

    def run_tool(self, *argv, fail=()):
        said, ran = [], []

        def report(name, budget):
            which = next(k for k, sql in de.COUNTS.items() if sql == de.sd.DATE_EXCEPTIONS_SQL)
            ran.append(which)
            if which in fail:
                raise de.sd.SSRSError(504, "secret-host")
            return xml(made.EXPECTED[which])
        with mock.patch.object(de.sd, "_run_sql_report", side_effect=report):
            code = de.main(list(argv), out=said.append)
        self.assertNotIn("date_exceptions", de.sd._SQL_REPORTS)
        return code, "\n".join(said), ran

    def test_without_live_it_only_prints_the_text(self):
        code, said, ran = self.run_tool()
        self.assertEqual((code, ran), (0, []))
        self.assertEqual(said.count("-- "), len(de.COUNTS))

    def test_every_count_and_its_next_step(self):
        code, said, ran = self.run_tool("--live")
        self.assertEqual((code, sorted(ran)), (0, sorted(de.COUNTS)))
        self.assertEqual(said.count("Build it"), 2)
        self.assertNotIn("2099", said)

    def test_a_count_that_failed_gives_no_next_step(self):
        code, said, _ran = self.run_tool("--live", fail=("undated_failure_hidden",))
        self.assertEqual(code, 1)
        self.assertIn("timed out", said)
        for word in ("Build it", "Drop", "secret-host"):
            self.assertNotIn(word, said)

    def test_it_is_in_the_developer_kit_and_in_nothing_staff_get(self):
        self.assertIn("tools/date_exceptions.py", kit.FILES)
        self.assertNotIn("tools/date_exceptions.py", make_release.VERSION_FILES + make_release.STAGING_FILES)


if __name__ == "__main__":
    unittest.main()
