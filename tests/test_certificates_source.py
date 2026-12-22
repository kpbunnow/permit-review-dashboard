"""The Certificate of Occupancy list (7.26, trial): its fixed query and its
agreement with the page.

The list's population (CO_LIST_FROM_SQL) is run on synthetic SQLite by
tests/test_co_probes.py (db_certificates_live). These checks hold the query's
text: read-only, live, every column the server expects named, and the rules
the maintainer decided. They prove nothing about SQL Server access or plans;
the full query needs a city-PC run.
"""
import no_city; no_city.on()  # no test may reach a city server
import os
import re
import unittest

import report_scripts as rs
import serve_dashboard as sd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def page(name):
    with open(os.path.join(ROOT, "src", "js", name), encoding="utf-8") as fh:
        return fh.read()


class CertificateQueryTests(unittest.TestCase):
    def test_read_only_live_and_fixed(self):
        sql = rs.CO_SQL
        self.assertTrue(sql.rstrip().endswith("EXEC (@q) AT ERDBPROD;"))
        self.assertIn(rs.remote_text(rs.CO_LIST_FROM_SQL), sql)
        for word in ("INSERT", "UPDATE ", "DELETE", "MERGE", "DROP", "EXEC (@q,", "INTO #", "SELECT *"):
            self.assertNotIn(word, sql, word)
        self.assertEqual(sd._SQL_REPORTS["certificates"]["linked"], "ERDBPROD")
        # Every placeholder of the shared fragments was filled in.
        self.assertIsNone(re.search(r"\{\w+\}", sql))

    def test_every_expected_column_is_returned(self):
        spec = sd.DATABASE_VIEWS["certificates"]
        for column in spec["required"] + spec["columns"]:
            self.assertIn(" AS %s" % column, rs.CO_SQL, column)

    def test_the_maintainers_population(self):
        shared = rs.CO_LIST_FROM_SQL
        self.assertTrue(shared.startswith(rs.CO_PARENT_FROM_SQL))
        # An invoiced COO1 fee, or the task open without one (the clean-up group).
        self.assertIn(rs._CO_INVOICED, shared)
        self.assertIn("'Certificate of Occupancy'", shared)
        self.assertIn("'COO1'", rs.CO_SQL)
        for prefix in ("BLDNRC", "BLDNCC"):
            self.assertIn(prefix, rs.CO_PARENT_FROM_SQL)
        # Paid is the fee line's own payments, never the record balance.
        self.assertIn("X4PAYMENT_FEEITEM", rs.CO_SQL)
        # No age limit: every listed permit is shown however old (889 on the city run).
        self.assertNotIn("DATEADD", shared)


class CertificatePageAgreementTests(unittest.TestCase):
    def test_namespace_url_and_timeout(self):
        config = page("10-config.js")
        self.assertIn('NAMESPACE: "%s"' % sd._SQL_REPORTS["certificates"]["ns"], config)
        self.assertIn('CERTIFICATES_PROXY_URL: "/db/certificates.xml"', config)
        timeout = int(re.search(r"CERTIFICATES_REPORT_TIMEOUT_MS: (\d+)", config).group(1))
        # The page waits longer than the server's query plus its worker start.
        self.assertGreater(timeout, (sd.CO_SQL_TIMEOUT + 30) * 1000)

    def test_page_rules_name_the_servers_values(self):
        config = page("10-config.js")
        for value in rs.CO_FINAL_APPROVED:
            self.assertIn('"%s"' % value, config, value)
        for value in rs.CO_CLOSED_OUT:
            self.assertIn('"%s"' % value, config, value)
        for _key, names in rs.CO_TRADES:
            self.assertIn("categories: [%s]" % ", ".join('"%s"' % n for n in names), config, names)


if __name__ == "__main__":
    unittest.main()
