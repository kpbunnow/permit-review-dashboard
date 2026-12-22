"""Issued permits: contacts and completed inspections (6.33).

The fixed queries' privacy and population rules, their registration, and a
request through the real handler with the database faked (nothing reaches
SQL Server). docs/PLAN_ISSUED_CONTACTS_AND_INSPECTIONS.md records the
discovery behind each rule."""

import no_city; no_city.on()  # no test may reach a city server
import base64
import http.client
import json
import os
import re
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest import mock

ROOT = os.path.join(os.path.dirname(__file__), "..")
sys.path.insert(0, ROOT)
import report_scripts as rs  # noqa: E402
import serve_dashboard as sd  # noqa: E402

PERMIT = "BLD-2099-00101"

# Personal fields B3CONTACT and B3CONTRA hold that this dashboard must never
# read (December 2026 column listings). Not one may appear in the fixed text.
REFUSED_COLUMNS = (
    "B1_SOCIAL_SECURITY_NUMBER", "B1_SOCIAL_SECURITY_NBR", "B1_BIRTH_DATE", "B1_BIRTH_", "B1_RACE",
    "B1_GENDER", "B1_DRIVER_LICENSE_NBR", "B1_PASSPORT_NBR", "B1_STATE_ID_NBR", "B1_DECEASED_DATE",
    "B1_FEDERAL_EMPLOYER_ID_NBR", "B1_EIN_SS", "B1_WC_POLICY_NO",
)


def body(sql):
    """The remote batch as SQL Server runs it (quotes undoubled)."""
    return sql.replace("''", "'")


class ContactsQueryTests(unittest.TestCase):
    def test_no_personal_identity_field_is_ever_read(self):
        with open(os.path.join(ROOT, "report_scripts.py"), encoding="utf-8") as fh:
            text = fh.read()
        for name in REFUSED_COLUMNS:
            self.assertNotIn(name, text, name)
        # Every column is named: no star selects anywhere near the contact tables.
        for sql in (rs.ISSUED_CONTACTS_SQL, rs.CO_CONTACTS_SQL, rs.INSPECTIONS_SQL):
            self.assertIsNone(re.search(r"\b\w+\.\*|SELECT\s+\*", sql, re.I))

    def test_the_answer_columns_are_only_type_name_business_phone_and_email(self):
        # 7.41: the Certificate of Occupancy contacts are the same query on
        # the certificate list, so they answer the same columns.
        for query in (rs.ISSUED_CONTACTS_SQL, rs.CO_CONTACTS_SQL):
            sql = body(query)
            final = sql[sql.rindex("SELECT x."):]
            self.assertEqual(re.findall(r"x\.(\w+)", final.split("FROM")[0]),
                             ["RecordID", "Kind", "ContactType", "Name", "Business", "Phone", "Email", "SortOrder"])

    def test_certificate_contacts_differ_only_in_the_permits_they_name(self):
        self.assertIn(rs.ISSUED_CANDIDATE_FROM_SQL.replace("'", "''"), rs.ISSUED_CONTACTS_SQL)
        self.assertIn(rs.CO_LIST_FROM_SQL.replace("'", "''"), rs.CO_CONTACTS_SQL)
        self.assertEqual(rs.CO_CONTACTS_SQL, rs.record_contacts_sql(rs.CO_LIST_FROM_SQL))
        spec = sd.DATABASE_VIEWS["issued_contacts"]
        self.assertEqual(set(spec["required"]) | set(spec["columns"]),
                         {"RecordID", "Kind", "ContactType", "Name", "Business", "Phone", "Email", "SortOrder"})

    def test_same_permits_as_the_summary_and_the_three_kinds(self):
        sql = rs.ISSUED_CONTACTS_SQL
        self.assertIn(rs.remote_text(rs.ISSUED_CANDIDATE_FROM_SQL), sql)
        self.assertTrue(sql.rstrip().endswith("EXEC (@q) AT ERDBPROD;"))
        plain = body(sql)
        for table in ("dbo.B3CONTRA", "dbo.B3CONTACT", "dbo.BCHCKBOX"):
            self.assertIn(table, plain)
        for kind in ("'professional'", "'contact'", "'application'"):
            self.assertIn(kind, plain)
        self.assertIn("C.REC_STATUS = 'A'", plain)
        self.assertIn("C.B1_END_DATE IS NULL OR C.B1_END_DATE >= CAST(GETDATE() AS date)", plain)
        self.assertIn("B1_PRINT_FLAG", plain)                  # primary professional first
        for word in ("INSERT", "UPDATE ", "DELETE", "MERGE", "DROP"):
            self.assertNotIn(word, plain.upper())

    def test_registered_bounded_and_probed(self):
        spec = sd.DATABASE_VIEWS["issued_contacts"]
        self.assertEqual((spec["role"], spec["load"], spec["freshness"]), ("enrichment", "on demand", "live"))
        self.assertEqual(spec["payload"], sd.ISSUED_CONTACTS_PAYLOAD_BUDGET)
        self.assertIn("db_issued_contacts_live", dict(rs.DB_PROBES))
        self.assertEqual(sd.source_contract_problems("issued_contacts", spec), [])


class InspectionsQueryTests(unittest.TestCase):
    def test_binds_the_permit_number_and_never_builds_sql_from_it(self):
        self.assertEqual(sd.binding_problems(rs.INSPECTIONS_SQL, ["@p_record"], "ERDBPROD"), [])
        self.assertTrue(rs.INSPECTIONS_SQL.rstrip().endswith("EXEC (@q, @p_record) AT ERDBPROD;"))
        self.assertEqual(sd.source_contract_problems("inspections", sd.DATABASE_VIEWS["inspections"]), [])

    def test_completed_only_newest_first_with_the_inspection_date_and_result_comment(self):
        plain = body(rs.INSPECTIONS_SQL)
        # A result was recorded (APPROVED / DENIED): never the disposition,
        # which files Failed and No Access under Insp Cancelled.
        self.assertIn("ISNULL(I.INSP_RESULT_TYPE,'') <> ''", plain)
        self.assertNotIn("DISPOSITION", plain)
        self.assertIn("ISNULL(I.G6_STATUS,'') <> 'Rescheduled'", plain)
        self.assertIn("I.G6_COMPL_DD AS InspectionDate", plain)
        self.assertIn("COMMENT_TYPE = 'Inspection Result Comment'", plain)
        self.assertNotIn("G6COMMNT", plain)
        self.assertIn("ORDER BY I.G6_COMPL_DD DESC", plain)

    def test_one_row_over_the_budget_so_an_overflow_is_refused_not_cut(self):
        budget = sd.DATABASE_VIEWS["inspections"]["payload"]
        top = int(re.search(r"TOP \((\d+)\)", rs.INSPECTIONS_SQL).group(1))
        self.assertEqual(top, budget["max_rows"] + 1)
        self.assertGreater(budget["max_rows"], 315)            # the most on one permit, December 2026
        self.assertGreaterEqual(budget["max_value_chars"], 1885)   # the longest result comment

    def test_the_page_mirrors_the_declared_parameters(self):
        with open(os.path.join(ROOT, "src", "js", "59c-inspections.js"), encoding="utf-8") as fh:
            page = fh.read()
        for d in sd.DATABASE_VIEWS["inspections"]["params"]:
            self.assertIn('name: "%s", type: "%s", required: true, max_len: %d' % (d["name"], d["type"], d["max_len"]), page)


def answer(env, rows):
    attrs = "".join("<Details %s />" % " ".join('%s="%s"' % kv for kv in r.items()) for r in rows)
    xml = ('<?xml version="1.0" encoding="utf-8"?><Report xmlns="%s" Name="%s" DashboardSource="database">'
           '<%s><Details_Collection>%s</Details_Collection></%s></Report>'
           % (env["REPORT_XML_NS"], env["REPORT_XML_NAME"], env["REPORT_XML_TABLIX"], attrs, env["REPORT_XML_TABLIX"]))
    return subprocess.CompletedProcess([], 0, b"OK:" + base64.b64encode(xml.encode("utf-8")), b"")


class HandlerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._old_cwd = os.getcwd()
        cls._tmp = tempfile.TemporaryDirectory()
        os.chdir(cls._tmp.name)
        cls.server = sd.ThreadingHTTPServer(("127.0.0.1", 0), sd.DashboardHandler)
        cls.port = cls.server.server_address[1]
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        os.chdir(cls._old_cwd)
        cls._tmp.cleanup()

    def _req(self, path):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        try:
            conn.request("GET", path)
            resp = conn.getresponse()
            return resp.status, dict(resp.getheaders()), resp.read()
        finally:
            conn.close()

    def test_one_permits_inspections_are_asked_for_by_bound_number(self):
        calls = []

        def run(cmd, **kw):
            env = kw["env"]
            params = json.loads(base64.b64decode(env["REPORT_SQL_PARAMS_B64"]))
            calls.append(params)
            return answer(env, [{"RecordID": params[0]["v"], "InspectionId": "17", "ResultType": "APPROVED",
                                 "InspectionType": "Example Footing", "InspectionDate": "2026-10-22T00:00:00",
                                 "Inspector": "Pat Example", "Result": "Approved", "ResultComment": "OK"}])
        with mock.patch.object(sd.subprocess, "run", run):
            status, _h, _b = self._req("/db/inspections.xml")
            self.assertEqual(status, 400)                          # the permit is required
            status, _h, _b = self._req("/db/inspections.xml?record=BLD%27%3B")
            self.assertEqual(status, 400)
            self.assertEqual(calls, [])
            status, headers, data = self._req("/db/inspections.xml?record=" + PERMIT.lower())
        self.assertEqual(status, 200, data[:300])
        self.assertEqual(headers["X-Dashboard-Scope"], "record=" + PERMIT)
        self.assertEqual(calls, [[{"n": "@p_record", "t": "NVarChar", "s": 30, "v": PERMIT}]])
        self.assertIn(b'Name="DashboardInspections"', data)
        self.assertIn(b'DashboardScope="record=' + PERMIT.encode() + b'"', data)


if __name__ == "__main__":
    unittest.main()
