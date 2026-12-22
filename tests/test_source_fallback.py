"""source_fallback.py on its own (refactoring plan R6, 7.14).

The fallback rule and the database answer checks, with stand-in fetch
functions: which source is tried in which order, what a failure, a timeout or
a broken answer leads to, and that the next request recovers. No server, no
PowerShell. The server's own tests (test_land_use_database.py and others)
still drive the same rule through serve_dashboard.
"""
import no_city; no_city.on()  # no test may reach a city server
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import source_fallback as sf  # noqa: E402

SSRSError = sf.SSRSError
REPORT = {"ns": "FakeNs", "name": "Fake", "label": "Fake"}
GOOD = b'<Report xmlns="FakeNs" Name="Fake"><Details_Collection><Details RecordID="X-1" Kind="A"/></Details_Collection></Report>'
EMPTY = b'<Report xmlns="FakeNs" Name="Fake"><Details_Collection/></Report>'


def hint(label):
    return "too big: %s" % label


class Tries:
    """Stand-in fetches that record the order they were called in."""

    def __init__(self, database=b"db", report=b"report"):
        self.calls = []
        self.answers = {"database": database, "report": report}

    def _answer(self, which):
        self.calls.append(which)
        answer = self.answers[which]
        if isinstance(answer, Exception):
            raise answer
        return answer

    def database(self):
        return self._answer("database")

    def report(self):
        return self._answer("report")


def fine(_data):
    return ""


class FallbackOrderTests(unittest.TestCase):

    def test_each_setting_tries_its_sources_in_order(self):
        for source, expected, calls in (("database", b"db", ["database"]),
                                        ("report", b"report", ["report"]),
                                        ("anything else", b"report", ["report"]),
                                        ("auto", b"db", ["database"])):
            with self.subTest(source=source):
                t = Tries()
                self.assertEqual(sf.from_source(source, t.database, t.report, "Fake", fine), expected)
                self.assertEqual(t.calls, calls)

    def test_auto_uses_the_report_server_once_when_the_database_fails(self):
        for failure in (SSRSError(500, "Database: failed."), SSRSError(504, "Database: timed out.")):
            with self.subTest(code=failure.http_code):
                t = Tries(database=failure)
                with self.assertLogs("permit_dashboard", "WARNING") as logs:
                    self.assertEqual(sf.from_source("auto", t.database, t.report, "Fake", fine), b"report")
                self.assertEqual(t.calls, ["database", "report"])
                self.assertIn("Fake from the database failed (%d); using the report server" % failure.http_code,
                              logs.output[0])

    def test_auto_treats_a_broken_database_answer_as_a_failure(self):
        t = Tries()
        with self.assertLogs("permit_dashboard", "WARNING") as logs:
            self.assertEqual(sf.from_source("auto", t.database, t.report, "Fake", lambda d: "had no rows"),
                             b"report")
        self.assertEqual(t.calls, ["database", "report"])
        self.assertIn("Fake from the database had no rows; using the report server", logs.output[0])

    def test_database_only_returns_what_the_database_said_and_never_the_report(self):
        t = Tries(database=SSRSError(504, "Database: timed out."))
        with self.assertRaises(SSRSError) as caught:
            sf.from_source("database", t.database, t.report, "Fake", lambda d: "never asked")
        self.assertEqual((caught.exception.http_code, t.calls), (504, ["database"]))
        t = Tries(database=b"anything")
        self.assertEqual(sf.from_source("database", t.database, t.report, "Fake", lambda d: "broken"), b"anything")

    def test_when_both_fail_one_error_names_both_and_the_report_server_code_leads(self):
        t = Tries(database=SSRSError(504, "Database: timed out. "), report=SSRSError(401, " Sign in again."))
        with self.assertLogs("permit_dashboard", "WARNING"):
            with self.assertRaises(SSRSError) as caught:
                sf.from_source("auto", t.database, t.report, "Fake", fine)
        self.assertEqual(caught.exception.http_code, 401)
        self.assertEqual(caught.exception.message,
                         "Fake could not be loaded from the database or from the report server.\n\n"
                         "Database: Database: timed out.\n\nReport server: Sign in again.")

    def test_a_broken_answer_and_a_failed_report_name_the_problem(self):
        t = Tries(report=SSRSError(500, "Report failed."))
        with self.assertLogs("permit_dashboard", "WARNING"):
            with self.assertRaises(SSRSError) as caught:
                sf.from_source("auto", t.database, t.report, "Fake", lambda d: "was missing RecordID")
        self.assertIn("Database: The answer from the database was missing RecordID.", caught.exception.message)
        self.assertEqual(caught.exception.http_code, 500)

    def test_an_unpublished_report_lets_the_database_failure_lead(self):
        for report_failure in (SSRSError(404, "Not found."), SSRSError(500, "rsItemNotFound: no such report")):
            with self.subTest(code=report_failure.http_code):
                err = sf.both_sources_failed("Fake", SSRSError(504, "Database: timed out."), report_failure)
                self.assertEqual(err.http_code, 504)
        self.assertFalse(sf.report_not_published(SSRSError(500, "Something else")))

    def test_the_next_request_recovers(self):
        t = Tries(database=SSRSError(504, "Database: timed out."), report=SSRSError(503, "Busy."))
        with self.assertLogs("permit_dashboard", "WARNING"):
            with self.assertRaises(SSRSError):
                sf.from_source("auto", t.database, t.report, "Fake", fine)
        t.answers["database"] = b"db"
        self.assertEqual(sf.from_source("auto", t.database, t.report, "Fake", fine), b"db")
        self.assertEqual(t.calls, ["database", "report", "database"])

    def test_an_unexpected_error_is_not_mistaken_for_a_source_failure(self):
        t = Tries(database=RuntimeError("bug"))
        with self.assertRaises(RuntimeError):
            sf.from_source("auto", t.database, t.report, "Fake", fine)
        self.assertEqual(t.calls, ["database"])


class LiveThenCopyTests(unittest.TestCase):

    def test_live_first_then_the_daily_copy(self):
        self.assertEqual(sf.live_then_copy(lambda: b"live", lambda: b"copy", fine), (b"live", "live"))
        with self.assertLogs("permit_dashboard", "WARNING") as logs:
            self.assertEqual(sf.live_then_copy(lambda: b"live", lambda: b"copy", lambda d: "had no rows"),
                             (b"copy", "unknown"))
        self.assertIn("Site Plan from live Accela data had no rows; using the daily copy", logs.output[0])

        def timed_out():
            raise SSRSError(504, "timed out")
        with self.assertLogs("permit_dashboard", "WARNING") as logs:
            self.assertEqual(sf.live_then_copy(timed_out, lambda: b"copy", fine), (b"copy", "unknown"))
        self.assertIn("failed (504)", logs.output[0])

    def test_the_copys_failure_is_the_one_raised(self):
        def live():
            raise SSRSError(504, "live timed out")

        def copy():
            raise SSRSError(500, "Database: ask the maintainer.")
        with self.assertLogs("permit_dashboard", "WARNING"):
            with self.assertRaises(SSRSError) as caught:
                sf.live_then_copy(live, copy, fine)
        self.assertEqual(caught.exception.message, "Database: ask the maintainer.")


class AnswerCheckTests(unittest.TestCase):

    def problem(self, data, need_rows=False, required=("RecordID",), report=REPORT, columns=(), budget=None):
        return sf.answer_problem(data, need_rows, required, report, columns, budget, hint)

    def test_a_good_answer_passes(self):
        self.assertEqual(self.problem(GOOD, need_rows=True, columns=("Kind",)), "")
        self.assertEqual(self.problem(EMPTY), "")

    def test_each_broken_answer_says_why(self):
        foreign = GOOD.replace(b"<Details ", b'<Details xmlns="Other" ')
        cases = [(b"not xml", {}, "was not readable XML"),
                 (GOOD.replace(b'Name="Fake"', b'Name="Other"'), {}, "was not the Fake document (wrong root or namespace)"),
                 (foreign, {}, "had rows outside the report namespace"),
                 (EMPTY, {"need_rows": True}, "had no rows"),
                 (GOOD, {"required": ("RecordID", "Missing")}, "was missing Missing"),
                 (GOOD.replace(b'RecordID="X-1"', b'RecordID=" "'), {}, "had 1 row without RecordID"),
                 (GOOD, {"columns": ("Absent",)}, "was missing Absent")]
        for data, kw, expected in cases:
            with self.subTest(expected=expected):
                self.assertEqual(self.problem(data, **kw), expected)
        self.assertEqual(self.problem(GOOD.replace(b'Name="Fake"', b'Name="Other"'), report=None), "")

    def test_a_column_null_on_every_row_passes_when_the_writer_declares_it(self):
        # 7.30 (CO2 review): NULLs are left out of the rows, so a column that
        # is legitimately NULL everywhere looked missing and the whole answer
        # was refused. The database writer now lists its columns on the root.
        declared = GOOD.replace(b'Name="Fake"', b'Name="Fake" DashboardColumns="RecordID Kind Absent"')
        self.assertEqual(self.problem(declared, columns=("Kind", "Absent")), "")
        # A column the query did not return at all is still refused.
        self.assertEqual(self.problem(declared, columns=("Renamed",)), "was missing Renamed")
        # The list never excuses a row without its key.
        self.assertEqual(self.problem(declared.replace(b'RecordID="X-1"', b''), required=("RecordID",)),
                         "had 1 row without RecordID")

    def test_an_answer_over_its_budget_is_refused_whole(self):
        for budget in ({"max_bytes": 10}, {"max_rows": 0.5}, {"max_value_chars": 2}):
            with self.subTest(budget=budget):
                with self.assertRaises(SSRSError) as caught:
                    self.problem(GOOD, budget=budget)
                self.assertEqual((caught.exception.http_code, caught.exception.message), (413, "too big: Fake"))
        wide = GOOD.replace(b'Kind="A"', 'Kind="\u00e9\U0001F600"'.encode("utf-8"))
        self.assertEqual(self.problem(wide, budget={"max_value_chars": 3}), "")
        with self.assertRaises(SSRSError):
            self.problem(wide, budget={"max_value_chars": 2})

    def test_report_rows_counts_what_it_saw(self):
        rows, names, root, bad, foreign = sf.report_rows(GOOD, ("RecordID",), None, None, hint)
        self.assertEqual((rows, names, root, bad, foreign), (1, {"RecordID", "Kind"}, ("FakeNs", "Report", "Fake"), 0, 0))
        self.assertIsNone(sf.report_rows(b"<", (), None, None, hint))
        self.assertEqual(sf.tag_namespace("{ns}Report"), "ns")
        self.assertEqual(sf.tag_namespace("Report"), "")


class ServerUsesTheModuleTests(unittest.TestCase):
    """The server's names give the module's answers."""

    def test_the_server_checks_answers_with_this_module(self):
        import serve_dashboard as sd
        self.assertIs(sd._both_sources_failed, sf.both_sources_failed)
        self.assertIs(sd._report_not_published, sf.report_not_published)
        data = (b'<Report xmlns="%s" Name="%s"><Details_Collection/></Report>'
                % (sd._SQL_REPORTS["historic"]["ns"].encode(), sd._SQL_REPORTS["historic"]["name"].encode()))
        self.assertEqual(sd._database_answer_problem(data, True, ("RecordID",), "historic"), "had no rows")
        self.assertEqual(sd._database_answer_problem(data, False, ("RecordID",), "historic"), "")


if __name__ == "__main__":
    unittest.main()
