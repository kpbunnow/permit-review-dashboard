"""TRIAL-99: the counts of the two open date exceptions, on made-up tables, and the
next step each answer leads to. Synthetic only; the city PC runs them for real."""
import no_city; no_city.on()  # no test may reach a city server
import copy
import itertools
import os
import re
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

    def test_a_failure_is_what_the_page_calls_one(self):
        with open(os.path.join(ROOT, "src", "js", "10-config.js"), encoding="utf-8") as fh:
            page = re.search(r"FAILED_RESULTS: \[(.*?)\]", fh.read()).group(1)
        self.assertEqual(re.findall(r'"(.*?)"', page), re.findall(r"'(.*?)'", de.FAILED))

    def test_the_fixture_is_current(self):
        self.assertEqual(made.main(["--check"]), 0)

    def test_each_is_one_read_only_statement_in_good_form(self):
        self.assertEqual(set(de.COUNTS), set(made.EXPECTED))
        for name, sql in de.COUNTS.items():
            self.assertEqual(sql_dev.sql_problems(sql), [], name)
            self.assertEqual(sql_dev.projection(sql), ["Name", "N"], name)
        self.assertEqual(set(de.ONE_NUMBER), {n for n, found in made.EXPECTED.items() if set(found) == {"permits"}})


class NextSteps(unittest.TestCase):

    def steps(self, **changes):
        found = copy.deepcopy(made.EXPECTED)
        found.update(changes)
        return [(answer, step.split(":")[0]) for _question, answer, step in de.next_steps(found)]

    def test_zero_drops_the_work_and_more_than_zero_names_it(self):
        self.assertEqual(self.steps()[1:], [(5, "Build it"), (3, "Look up one record first")])
        none = {"permits": 0}
        self.assertEqual(self.steps(undated_failure_hidden=none, history_of_open_tasks={}, history_after_own_start={}, completions_in_history=self.PROVEN)[1:],
                         [(0, "Drop this part of TRIAL-99"), (0, "Drop this part of TRIAL-99")])

    PROVEN = {"in history": 19, "not in history": 1}

    def test_never_is_said_only_when_the_history_records_completions(self):
        for control in ({}, {"not in history": 40}, {"in history": 19}, {"in history": 37, "not in history": 3}):
            self.assertEqual(self.steps(history_of_open_tasks={}, history_after_own_start={}, completions_in_history=control)[2], (0, "Not proven"), control)

    def test_every_combination_names_every_finding(self):
        """The rule, by hand: a completing status (also after an own start date) is looked up
        first; anything else left open is "not proven"; "Drop" only when nothing is left."""
        no = {"not in history": 900}
        for proven, matched, unmatched, stale in itertools.product((True, False), repeat=4):
            with self.subTest(proven=proven, matched=matched, unmatched=unmatched, stale=stale):
                found = dict(copy.deepcopy(made.EXPECTED), completing_statuses={"Issued": 900, "In Review": 1},
                             completions_in_history=self.PROVEN if proven else no,
                             history_of_open_tasks=dict({"In Review": 30} if matched else {}, **({"Temporary Issued": 7} if unmatched else {})),
                             history_after_own_start={"Issued": 4} if stale else {})
                _question, answer, step = de.next_steps(found)[2]
                self.assertEqual(answer, 30 if matched else 4 if stale else 0)
                self.assertEqual(step.split(":")[0], "Look up one record first" if matched or stale else
                                 "Not proven" if unmatched or not proven else "Drop this part of TRIAL-99")
                for there, words in ((matched, "In Review (30)"), (unmatched, "Temporary Issued (7)"), (stale, "Issued (4)"),
                                     (not proven, "only 0 of 900")):
                    self.assertEqual(words in step, there, words)
                self.assertEqual("drop" in step.lower(), proven and not (matched or unmatched or stale))
                self.assertNotIn("Build it", step)

    def test_an_unknown_status_after_an_own_start_is_named_too(self):
        found = dict(copy.deepcopy(made.EXPECTED), history_of_open_tasks={}, history_after_own_start={"Temporary Issued": 2},
                     completions_in_history=self.PROVEN)
        step = de.next_steps(found)[2][2]
        self.assertTrue(step.startswith("Not proven"))
        self.assertIn("own start date holds statuses that no completed task has now: Temporary Issued (2)", step)

    def test_a_history_without_a_status_proves_nothing(self):
        self.assertEqual(self.steps(history_of_open_tasks={"(blank)": 4}, history_after_own_start={}, completions_in_history=self.PROVEN)[2], (0, "Not proven"))
        self.assertEqual(self.steps(completing_statuses={"(blank)": 4})[2], (0, "Not proven"))

    def test_statuses_are_compared_as_the_database_does(self):
        self.assertEqual(self.steps(history_of_open_tasks={"ISSUED ": 5})[2], (5, "Look up one record first"))


class OnTheCityPc(unittest.TestCase):

    def run_tool(self, *argv, fail=(), answers=None):
        said, ran = [], []

        def report(name, budget):
            which = next(k for k, sql in de.COUNTS.items() if sql == de.sd.DATE_EXCEPTIONS_SQL)
            ran.append(which)
            if which in fail:
                raise de.sd.SSRSError(504, "secret-host")
            return xml(dict(made.EXPECTED, **(answers or {}))[which])
        with mock.patch.object(de.sd, "_run_sql_report", side_effect=report):
            code = de.main(list(argv), out=said.append)
        self.assertNotIn("date_exceptions", de.sd._SQL_REPORTS)
        return code, "\n".join(said), ran

    def test_without_live_it_only_prints_the_text(self):
        code, said, ran = self.run_tool()
        self.assertEqual((code, ran), (0, []))
        self.assertEqual(said.count("-- "), len(de.COUNTS))
        # Pasted whole into SSMS, each part declares its own @q.
        parts = [part for part in re.split(r"(?m)^GO$", said) if part.strip()]
        self.assertEqual([part.count("DECLARE @q") for part in parts], [1] * len(de.COUNTS))

    def test_a_valid_answer_without_its_number_is_not_a_zero(self):
        for name in de.ONE_NUMBER:
            for answer in ({}, {"other": 4}, {"permits": 0, "more": 1}):
                code, said, _ran = self.run_tool("--live", answers={name: answer})
                self.assertEqual(code, 1)
                self.assertIn("could not be read", said)
                self.assertNotIn("Drop", said)

    def test_it_says_which_count_is_running_and_for_how_long_at_most(self):
        _code, said, _ran = self.run_tool("--live")
        for n, name in enumerate(de.COUNTS, 1):
            self.assertIn("Count %d of 8: %s (at most 330 seconds)" % (n, name), said)

    def test_every_count_and_its_next_step(self):
        code, said, ran = self.run_tool("--live")
        self.assertEqual((code, sorted(ran)), (0, sorted(de.COUNTS)))
        self.assertEqual((said.count("Build it"), said.count("Look up one record first")), (1, 1))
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
