"""QC1, query half: every column every registered query returns is the table
cell the hand-written tests/fixtures/field_trace.json names, of its own
permit. The real SQL runs through tools/sql_emulate.py over two permits
whose every cell is a marker (tools/make_field_trace.py), so a dropped
column, two exchanged permits or a due date read as a status date is
reported by the field's name. The two arrival views, which the server
reads, are followed into its answer here; the page half is
tests/js/field-trace.test.js. Synthetic data only.
"""

import no_city; no_city.on()  # no test may reach a city server
import functools
import json
import os
import re
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [p for p in (ROOT, os.path.join(ROOT, "tools")) if p not in sys.path]

import make_field_trace as ft  # noqa: E402
import site_plan_approvals  # noqa: E402

TABLE, WORLDS = ft.trace(), ft.worlds()


@functools.cache
def queried(source):
    return ft.query_rows(WORLDS[source])


def problems(source, rows):
    return ft.problems(source, TABLE[source], queried(source)[0], rows)


def fields(source):
    """(row kind, column, what the table says) of a query."""
    return [(kind, column, entry) for kind, _, columns in ft.groups(source, TABLE[source])
            for column, entry in columns.items()]


class TheTableIsWhole(unittest.TestCase):
    def test_every_column_of_every_registered_query_is_traced(self):
        with open(os.path.join(ROOT, "docs", "SOURCE_MANIFEST.json"), encoding="utf-8") as fh:
            manifest = {k: v["result_columns"] for k, v in json.load(fh)["sql_reports"].items()}
        self.assertEqual({s.split(":")[0] for s in TABLE}, set(manifest))
        self.assertEqual(set(TABLE), set(WORLDS))
        for source in TABLE:
            for kind, _, columns in ft.groups(source, TABLE[source]):
                self.assertEqual(list(columns), manifest[source.split(":")[0]],
                                 "%s %s: add the column to tests/fixtures/field_trace.json" % (source, kind or ""))

    def test_a_field_shown_nowhere_says_why(self):
        for source in TABLE:
            for _, column, entry in fields(source):
                self.assertTrue(entry[1], "%s.%s" % (source, column))
                if entry[1] == "unused":
                    self.assertGreater(len(entry[2]), 10, "%s.%s: why is it not used?" % (source, column))

    def test_the_answers_are_current(self):
        self.assertEqual(ft.main(["--check"]), 0, "run python tools/make_field_trace.py")

    def test_every_date_of_a_query_is_a_different_day(self):
        # Or a due date could stand in for a start unseen.
        for source, spec in WORLDS.items():
            seen = {}
            for who, cells in queried(source)[0].items():
                for _, column, entry in fields(source):
                    value = ft.expected(entry[0], cells[who] if who in cells else cells)
                    if ft.is_date_value(value):
                        self.assertNotIn(value, seen, "%s.%s and %s" % (source, column, seen.get(value)))
                        seen[value] = column + " " + who


class TheQueries(unittest.TestCase):
    maxDiff = None

    def test_every_column_is_its_own_cell_of_its_own_permit(self):
        for source in TABLE:
            with self.subTest(source=source):
                self.assertEqual(problems(source, queried(source)[1]), [])

    def test_dropping_or_exchanging_any_column_is_reported_by_name(self):
        for source in TABLE:
            rows, record = queried(source)[1], ft.record_column(TABLE[source])
            for kind, column, entry in fields(source):
                if entry[0] is None or column == record:
                    continue
                name = "%s%s.%s, " % (source, " " + kind if kind else "", column)
                by = TABLE[source].get("by")
                mine = [i for i, r in enumerate(rows) if kind is None or r[by] == kind]
                if column != by:
                    self._reported(source, rows, {i: {column: None} for i in mine}, name)
                a, b = mine
                if rows[a][column] != rows[b][column]:
                    self._reported(source, rows, {a: {column: rows[b][column]}, b: {column: rows[a][column]}}, name)

    def _reported(self, source, rows, changes, name):
        changed = [dict(r, **changes.get(i, {})) for i, r in enumerate(rows)]
        found = problems(source, changed)
        self.assertTrue(found and all(p.startswith(name) for p in found), "%s: %s" % (name, found))

    def test_a_wrong_table_column_in_the_sql_is_reported_by_name(self):
        # The faults staff met: the due date as the status date, the
        # assignment as the start, one contact column for another.
        cases = [
            ("issuance", "B.G6_STAT_DD AS STATUS_DT", "B.B1_DUE_DD AS STATUS_DT", "StatusDate", "task.B1_DUE_DD"),
            ("issuance", "B.G6_STAT_DD AS STATUS_DT", "B.G6_ASGN_DD AS STATUS_DT", "StatusDate", "task.G6_ASGN_DD"),
            ("issuance", "pr.Email AS ProfEmail", "ap.Email AS ProfEmail", "ProfEmail", "applicant.B1_EMAIL"),
            ("issuance", "A.B1_FILE_DD AS FiledDate", "A.B1_APPL_STATUS_DATE AS FiledDate", "FiledDate", "permit.B1_APPL_STATUS_DATE"),
            ("intake", "it.G6_STAT_DD AS IntakeStatusDate", "it.G6_ASGN_DD AS IntakeStatusDate", "IntakeStatusDate", "task.G6_ASGN_DD"),
            ("tasks", "B.G6_STAT_DD AS STATUS_DT", "B.B1_DUE_DD AS STATUS_DT", "StatusDate", "task.B1_DUE_DD"),
            ("land_use_live", "T.G6_STAT_DD AS DateStatus", "T.G6_ASGN_DD AS DateStatus", "DateStatus", "task.G6_ASGN_DD"),
        ]
        for source, good, bad, column, cell in cases:
            with self.subTest(source=source, bad=bad):
                self.assertEqual(WORLDS[source]["sql"].count(good), 1)
                found = problems(source, ft.query_rows(WORLDS[source], WORLDS[source]["sql"].replace(good, bad))[1])
                self.assertEqual(len(found), 2, found)
                for p in found:
                    self.assertTrue(p.startswith("%s.%s, " % (source, column)) and "(that is %s)" % cell in p, p)


class TheArrivalViews(unittest.TestCase):
    """route_day and inspection_actuals: from the rows to the stop the
    server's answer gives the page."""

    @staticmethod
    def stops(rows):
        answer = ft.arrival_answer(rows)
        return {s["parent"]["record_id"]: s for s in answer["stops"]}

    @staticmethod
    def seen(part, value):
        text = json.dumps(part).upper()
        clock = re.fullmatch(r"0?(\d+:\d\d)", value)
        return (clock.group(1) if clock else value.upper()) in text

    def test_each_field_is_in_its_own_stop_and_only_what_it_feeds_follows_it(self):
        rows = {v: queried(v)[1] for v in ft.ARRIVAL_VIEWS}
        base, wrong = self.stops(rows), []
        for view in ft.ARRIVAL_VIEWS:
            cells = queried(view)[0]
            mine = {w: ft.expected("{permit.B1_ALT_ID}", cells[w]) for w in ft.PERMITS}
            for _, column, entry in fields(view):
                name, shows = view + "." + column, [s for s in entry[1].split() if s != "board"]
                values = {w: ft.expected(entry[0], cells[w]) for w in ft.PERMITS}
                for part in (s for s in shows if s not in ("required", "unused") and s[0] != "~"):
                    for who, other in (("a", "b"), ("b", "a")):
                        if not self.seen(base[mine[who]][part], values[who]):
                            wrong.append("%s is not in %s of permit %s" % (name, part, who.upper()))
                        if values[other] != values[who] and self.seen(base[mine[who]][part], values[other]):
                            wrong.append("%s of the other permit is in %s" % (name, part))
                cut = self.stops(dict(rows, **{view: [dict(r, **({column: None} if r["RecordID"] == mine["a"] else {}))
                                                      for r in rows[view]]}))
                if "required" in shows:
                    if cut:
                        wrong.append("%s: a route without it must not be shown" % name)
                    continue
                changed = {k for k in base[mine["a"]] if cut[mine["a"]][k] != base[mine["a"]][k]}
                if changed != {s.strip("~") for s in shows} - {"unused"}:
                    wrong.append("%s: dropping it changed %s" % (name, sorted(changed)))
                if cut[mine["b"]] != base[mine["b"]]:
                    wrong.append("%s of permit A changed permit B" % name)
        self.assertEqual(wrong, [])


class TheSitePlaces(unittest.TestCase):
    """site_places: from the rows to the building plan the server's answer shows
    beside a Site Plan record (site_plan_approvals)."""

    # Where a value of the rows is given to the page as it is.
    TOLD = {("site", "RecordID"): "RecordID", ("permit", "RecordID"): "PermitID", ("permit", "Status"): "PermitStatus",
            ("permit", "OnDate"): "PermitOpened", ("permit_review", "OnDate"): "ApprovedOn", ("permit_work", "Work"): "Work",
            ("permit", "K2"): "PermitID1", ("permit", "K3"): "PermitID2", ("permit", "K4"): "PermitID3",
            ("site", "K2"): "SiteID1", ("site", "K3"): "SiteID2", ("site", "K4"): "SiteID3"}

    @staticmethod
    def told(rows):
        out = {}
        for r in site_plan_approvals.answer(rows):
            out.setdefault(r["SiteID3"], []).append(r)
        return out

    def test_each_value_is_on_its_own_record_and_only_what_it_feeds_follows_it(self):
        cells, rows = queried("site_places")
        base, seen = self.told(rows), set()
        mine = {w: ft.expected("{permit.B1_PER_ID3}", cells[w]) for w in ft.PERMITS}
        plan = ft.expected("{plan.B1_PER_ID3}", cells["a"])
        for who in ft.PERMITS:
            self.assertEqual([r["Result"] for r in base[mine[who]]], ["approved"])
        for kind, column, entry in fields("site_places"):
            name = "%s.%s" % (kind, column)
            if (kind, column) in self.TOLD:
                seen.add((kind, column))
                for who in ft.PERMITS:
                    self.assertEqual(base[mine[who]][0][self.TOLD[kind, column]], ft.expected(entry[0], cells[who]), name)
            cut = [dict(r, **({column: None} if r["Kind"] == kind and r["K4"] in (mine["a"], plan) else {})) for r in rows]
            if entry[1] == "required":
                with self.assertRaises(site_plan_approvals.PlacesError, msg=name):
                    self.told(cut)
                continue
            got = self.told(cut)
            self.assertEqual(got[mine["b"]], base[mine["b"]], name + " of record A changed record B")
            if entry[1] == "gone":
                self.assertNotIn(mine["a"], got, name)
                continue
            (now, *_), (was,) = got[mine["a"]], base[mine["a"]]
            changed = {f for f in site_plan_approvals.FIELDS if now.get(f, "") != was.get(f, "")}
            if entry[1] == "unlisted":
                self.assertNotEqual(now["Result"], "approved", name)
            else:
                self.assertEqual(changed, set(entry[1].split()) - {"unused", "compared"}, name)
        self.assertEqual(seen, set(self.TOLD))


if __name__ == "__main__":
    unittest.main()
