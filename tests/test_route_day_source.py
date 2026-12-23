"""Inspections routes read live (IA1, 6.70).

The fixed route-day query's rules (each from the IA0 intake,
docs/SQL_INTAKE_IA_ROUTE_DAY.md), its registration as a server-read
database view, the setting that turns it on, and one day read through the
real request path with the database faked (nothing reaches SQL Server).
Synthetic values only."""

import no_city; no_city.on()  # no test may reach a city server
import base64
import datetime
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

ROOT = os.path.join(os.path.dirname(__file__), "..")
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tools"))
import arrival_service  # noqa: E402
import launch_app as la  # noqa: E402
import report_scripts as rs  # noqa: E402
import serve_dashboard as sd  # noqa: E402
import sql_dev  # noqa: E402

DAY = "2026-12-14"
SQL = rs.ROUTE_DAY_SQL.replace("''", "'")      # as SQL Server runs it


def stop(n, inspector="BIZAA", order="10", address="100 SAMPLE ST", **over):
    base = {"Agency": "MADISON", "AccelaID1": "26SYN", "AccelaID2": "00000", "AccelaID3": "%05d" % n,
            "InspectionId": str(3900000 + n), "RecordID": "SYN-2026-%05d" % n, "ScheduledDate": DAY,
            "InspectorId": inspector, "InspectorFirst": "Pat", "InspectorLast": "Example",
            "RouteOrder": order, "Address": address, "InspectionType": "Final",
            "InspectionCategory": "Residential", "Status": "Scheduled", "ResultType": "",
            "X": "%.2f" % (810000 + 500 * n), "Y": "480000.00"}
    base.update(over)
    return base


def answer(env, rows):
    def attr(v):
        return v.replace("&", "&amp;").replace('"', "&quot;").replace("<", "&lt;")
    details = "".join("<Details %s />" % " ".join('%s="%s"' % (k, attr(v)) for k, v in r.items()) for r in rows)
    xml = ('<?xml version="1.0" encoding="utf-8"?><Report xmlns="%s" Name="%s" DashboardSource="database">'
           '<%s><Details_Collection>%s</Details_Collection></%s></Report>'
           % (env["REPORT_XML_NS"], env["REPORT_XML_NAME"], env["REPORT_XML_TABLIX"], details,
              env["REPORT_XML_TABLIX"]))
    return subprocess.CompletedProcess([], 0, b"OK:" + base64.b64encode(xml.encode("utf-8")), b"")


class QueryTests(unittest.TestCase):
    def test_select_only_with_the_date_bound_never_written_in(self):
        self.assertNotRegex(SQL.upper(), r"\b(INSERT|UPDATE|DELETE|MERGE|DROP|ALTER|CREATE|TRUNCATE|GRANT)\b")
        self.assertIn("DECLARE @d date = ?;", SQL)
        self.assertEqual(SQL.count("?"), 1)
        self.assertTrue(rs.ROUTE_DAY_SQL.rstrip().endswith("EXEC (@q, @p_date) AT ERDBPROD;"))
        self.assertEqual(sd.binding_problems(rs.ROUTE_DAY_SQL, ["@p_date"], "ERDBPROD"), [])
        self.assertIn("B.G6_ACT_DD >= @d AND B.G6_ACT_DD < DATEADD(day, 1, @d)", SQL)

    def test_the_route_sheet_population(self):
        # The SSRS route sheet's filters (Q-1): Building records, the day,
        # a route order set. 6.85 (maintainer): read from G6ACTION itself
        # (V_INSPECTION could repeat an inspection through its comment
        # joins), with the view's rules, and a resulted inspection whose
        # order was cleared when the result was saved stays on the day.
        self.assertIn("FROM dbo.B1PERMIT AS A JOIN dbo.G6ACTION AS B ON B.SERV_PROV_CODE = A.SERV_PROV_CODE", SQL)
        self.assertNotIn("V_INSPECTION", SQL)
        self.assertNotIn("V_RECORD", SQL)
        self.assertNotIn("BACTIVITY_COMMENT", SQL)
        self.assertIn("A.REC_STATUS = 'A' AND B.REC_STATUS = 'A' AND A.B1_PER_TYPE = 'Building' "
                      "AND B.G6_STATUS IS NOT NULL AND (NULLIF(LTRIM(RTRIM(B.G6_REC_TYP)),'') IS NOT NULL "
                      "OR (B.G6_STATUS <> 'Scheduled' AND ISNULL(B.INSP_RESULT_TYPE,'') <> '') "
                      "OR B.G6_STATUS LIKE '%Cancel%' OR B.G6_STATUS = 'Rescheduled')", SQL)
        self.assertIn("NULLIF(LTRIM(RTRIM(B.G6_REC_TYP)),'') AS RouteOrder", SQL)
        self.assertIn("CONVERT(varchar(10), B.G6_ACT_DD, 23) AS ScheduledDate", SQL)
        # As the view gave it: no result type while the status is Scheduled.
        self.assertIn("CASE WHEN B.G6_STATUS = 'Scheduled' THEN NULL ELSE NULLIF(B.INSP_RESULT_TYPE,'') END AS ResultType", SQL)
        self.assertNotIn("INSP_SEQ_NBR", SQL)                # not the route order (IA0)
        # One row per inspection: no join that can repeat one.
        self.assertEqual(SQL.count(" JOIN "), 1)

    def test_no_two_table_aliases_differ_only_in_case(self):
        # 6.85 hotfix: SQL Server compares aliases without case, so B1PERMIT
        # "A" and the address APPLY "a" failed with error 1011 on the city
        # PC. The completed-inspections query shares the address APPLY.
        for name, sql in (("route_day", SQL), ("inspection_actuals", rs.INSPECTION_ACTUALS_SQL.replace("''", "'"))):
            aliases = re.findall(r"(?:FROM|JOIN)\s+dbo\.\w+\s+AS\s+(\w+)", sql)
            aliases += re.findall(r"\n\) AS (\w+)", sql)
            folded = [x.lower() for x in aliases]
            self.assertGreaterEqual(len(aliases), 4, name)
            self.assertEqual(len(folded), len(set(folded)), (name, aliases))

    def test_the_address_is_written_as_the_route_sheet_writes_it(self):
        # Unit between the direction and the street, no "#" (Q-6): the
        # model's address keys were learned from that text.
        a = rs.ROUTE_ADDRESS_SQL
        order = [a.index(c) for c in ("B1_HSE_NBR_START", "B1_HSE_FRAC_NBR_START", "B1_STR_DIR,",
                                       "B1_UNIT_START", "B1_STR_NAME", "B1_STR_SUFFIX,", "B1_STR_SUFFIX_DIR")]
        self.assertEqual(order, sorted(order))
        self.assertNotIn("#", a)
        self.assertNotIn("B1_UNIT_TYPE", a)
        self.assertIn("ORDER BY ISNULL(NULLIF(y.B1_PRIMARY_ADDR_FLG,''),'N') DESC", a)   # primary first

    def test_columns_are_exactly_what_the_arrival_answer_reads(self):
        cols = sql_dev.projection(rs.ROUTE_DAY_SQL)
        self.assertEqual(list(cols), list(arrival_service.ROUTE_COLUMNS))
        spec = sd.DATABASE_VIEWS["route_day"]
        self.assertEqual(spec["required"] + spec["columns"], arrival_service.ROUTE_COLUMNS)

    def test_the_inspector_is_the_inspections_own(self):
        # 6.83 (maintainer): the code from the same G6ACTION row as the
        # names (and the completed results).
        self.assertIn("NULLIF(LTRIM(RTRIM(B.GA_USERID)),'') AS InspectorId", SQL)
        self.assertIn("NULLIF(LTRIM(RTRIM(B.GA_FNAME)),'') AS InspectorFirst", SQL)

    def test_no_contact_or_requestor_fields_are_read(self):
        for name in ("REQUESTOR", "CONTACT_", "PHONE", "COMMENT", "EMAIL"):
            self.assertNotIn(name, SQL.upper(), name)

    def test_one_row_over_the_budget_so_an_overflow_is_refused_not_cut(self):
        budget = sd.DATABASE_VIEWS["route_day"]["payload"]
        self.assertEqual(int(re.search(r"TOP \((\d+)\)", SQL).group(1)), budget["max_rows"] + 1)
        self.assertEqual(budget["max_rows"], arrival_service.BUDGETS["stops"])
        self.assertEqual(budget["max_value_chars"], arrival_service.BUDGETS["value_chars"])

    def test_the_probe_counts_the_same_population_for_today(self):
        probe = dict(sd.DB_PROBES)["db_route_day_live"].replace("''", "'")
        self.assertTrue(probe.startswith("EXEC ('SELECT COUNT_BIG(*) "))
        self.assertIn(rs.ROUTE_DAY_CANDIDATE_FROM_SQL, probe)
        self.assertIn("CAST(GETDATE() AS date)", probe)


class RegistrationTests(unittest.TestCase):
    def test_a_server_read_view_with_a_required_date(self):
        spec = sd.DATABASE_VIEWS["route_day"]
        self.assertEqual(spec["reader"], "server")
        self.assertEqual(spec["freshness"], "live")
        self.assertFalse(spec["need_rows"])                 # an empty day is a real answer
        self.assertEqual(sd._SQL_REPORTS["route_day"]["linked"], "ERDBPROD")
        self.assertFalse(sd._SQL_REPORTS["route_day"]["omit_null"])
        self.assertEqual(sd.source_contract_problems("route_day", spec), [])
        for bad in ("", "date=2026-13-01", "date=2026-12-14&date=2026-12-15", "date=x", "day=2026-12-14"):
            with self.assertRaises(sd.ParameterError, msg=bad):
                sd.parse_view_request("route_day", bad)
        self.assertEqual(sd.parse_view_request("route_day", "date=" + DAY).scope, "date=" + DAY)


class SettingTests(unittest.TestCase):
    def tearDown(self):
        sd.set_arrival_sources()

    def test_off_unless_a_computer_turns_it_on(self):
        with mock.patch.dict(os.environ, {sd.ARRIVAL_FIXTURE_ENV: "", sd.ARRIVAL_ROUTES_ENV: ""}):
            self.assertEqual(sd.set_arrival_sources().route_source.state, "not_verified")
            self.assertEqual(sd.set_arrival_sources(routes="off").route_source.state, "not_verified")
            self.assertEqual(sd.set_arrival_sources(routes=" LIVE ").route_source.state, "live")
            with self.assertLogs("permit_dashboard", "WARNING"):
                self.assertEqual(sd.set_arrival_sources(routes="yes").route_source.state, "not_verified")
        with mock.patch.dict(os.environ, {sd.ARRIVAL_FIXTURE_ENV: "", sd.ARRIVAL_ROUTES_ENV: "live"}):
            self.assertEqual(sd.set_arrival_sources(routes="off").route_source.state, "live")

    def test_the_shipped_setting_is_live_and_a_computer_can_turn_it_off(self):
        with tempfile.TemporaryDirectory() as root:
            settings = la.read_settings(root, ROOT)
            self.assertEqual(settings["arrival_routes"], "live")
            with open(os.path.join(root, la.SETTINGS_NAME), "w", encoding="utf-8") as fh:
                fh.write("[launcher]\narrival_routes = off\n")
            settings = la.read_settings(root, ROOT)
            self.assertEqual(settings["arrival_routes"], "off")
            with mock.patch.dict(os.environ, {sd.ARRIVAL_FIXTURE_ENV: "", sd.ARRIVAL_ROUTES_ENV: "",
                                              sd.ARRIVAL_MODEL_ENV: ""}):
                la.apply_data_sources(dict(settings, update_source=""), root)
            self.assertEqual(sd.ARRIVALS.route_source.state, "not_verified")


class LiveReadTests(unittest.TestCase):
    """One day read through parse_view_request, the scoped single-flight
    cache, the answer checks and _live_route_rows, with subprocess faked."""

    def setUp(self):
        sd._scoped_caches.drop_view("route_day")
        self.calls = []
        self.rows = []
        noon = datetime.datetime(2026, 12, 14, 18, 0, tzinfo=datetime.timezone.utc)   # noon in Madison
        self.runtime = arrival_service.ArrivalRuntime(None, arrival_service.LiveRouteSource(sd._live_route_rows),
                                                      clock=lambda: noon)

    def tearDown(self):
        sd._scoped_caches.drop_view("route_day")

    def run_sql(self, cmd, **kw):
        env = kw["env"]
        self.calls.append(json.loads(base64.b64decode(env["REPORT_SQL_PARAMS_B64"])))
        return answer(env, self.rows)

    def predictions(self):
        with mock.patch.object(sd.subprocess, "run", self.run_sql):
            status, body = self.runtime.predictions()
        self.assertEqual(status, 200)
        return json.loads(body)

    def test_todays_routes_are_asked_for_by_bound_date(self):
        self.rows = [stop(1, order="20", address="12 MAIN ST"), stop(2, order="10", address="40 ELM ST"),
                     stop(3, inspector="BIZBB", order="10", address="9 OAK AVE", InspectorFirst="",
                          Status="Approved", ResultType="APPROVED")]
        env = self.predictions()
        self.assertEqual(self.calls, [[{"n": "@p_date", "t": "Date", "s": 0, "v": DAY}]])
        self.assertEqual(env["source"]["state"], "complete")
        self.assertEqual(env["source"]["freshness"], "live")
        self.assertRegex(env["source"]["fetched_at"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$")
        self.assertEqual(env["source"]["query_hash"], sd.hashlib.sha256(rs.ROUTE_DAY_SQL.encode()).hexdigest()[:16])
        self.assertEqual([r["inspector_id"] for r in env["routes"]], ["BIZAA", "BIZBB"])
        self.assertEqual([s["address"] for s in env["stops"]], ["40 ELM ST", "12 MAIN ST", "9 OAK AVE"])
        self.assertEqual(env["stops"][2]["inspector_name"], "Example")       # blank first name
        self.assertEqual(env["model"]["state"], "not_enabled")

    def test_accela_coordinates_reach_the_engine_but_not_the_page(self):
        # 6.71: X/Y feed the leg distances; the page answer never carries them.
        self.rows = [stop(1, order="10"), stop(2, order="20", X="", Y="")]
        with mock.patch.object(sd.subprocess, "run", self.run_sql):
            rows, _ = sd._live_route_rows(DAY)
        checked = arrival_service.check_rows(rows, DAY)
        engine = arrival_service._engine_rows(checked, arrival_service.route_board(checked)[1])
        self.assertEqual([(r["x"], r["y"]) for r in engine], [("810500.00", "480000.00"), (None, None)])
        sd._scoped_caches.drop_view("route_day")
        env = self.predictions()
        self.assertNotIn("810500", json.dumps(env))

    def test_an_empty_day_is_complete_not_failed(self):
        env = self.predictions()
        self.assertEqual(env["source"]["state"], "complete")
        self.assertEqual(env["counts"]["stops"], 0)

    def test_failures_become_a_safe_category(self):
        def broken(cmd, **kw):
            return subprocess.CompletedProcess([], 1, b"", b"secret upstream text")
        with mock.patch.object(sd.subprocess, "run", broken):
            status, body = self.runtime.predictions()
        self.assertEqual(status, 200)
        env = json.loads(body)
        self.assertEqual(env["source"], {"state": "failed", "category": "unavailable"})
        self.assertNotIn(b"secret", body)

    def test_an_overflow_is_refused_whole(self):
        self.rows = [stop(n, order=str(n)) for n in range(1, 2002)]
        env = self.predictions()
        self.assertEqual(env["source"], {"state": "failed", "category": "too_large"})

    def test_a_row_for_another_day_fails_the_answer(self):
        self.rows = [stop(1), stop(2, ScheduledDate="2026-12-15")]
        env = self.predictions()
        self.assertEqual(env["source"], {"state": "failed", "category": "date"})


if __name__ == "__main__":
    unittest.main()
