"""Certificate of Occupancy probes (CO1, 7.25): the counts-only checks for the
planned Certificate of Occupancy tab (docs/SQL_INTAKE_CO_CERTIFICATE_OF_OCCUPANCY.md).

Each probe's own SQL runs on synthetic SQLite tables with the Accela column
names the probes assume, substituting only what SQLite spells differently
(ISNULL, TOP 1, COUNT_BIG, the three-year date). It proves the rules the
maintainer gave and that the probes count what their wording says. It does
NOT prove that Madison's Accela stores related records in XAPP2REF or
payments in X4PAYMENT_FEEITEM: that is what the city-PC run is for.
"""
import no_city; no_city.on()  # no test may reach a city server
import re
import sqlite3
import unittest

import diagnostics
import report_scripts as rs
import serve_dashboard as sd

# Record numbers are synthetic (2099); no real permit is described.
PERMITS = {
    # n: (record number, status, category)
    "1": ("BLDNRC-2099-00001", "Issued", "Construction"),     # ready
    "2": ("BLDNRC-2099-00002", "Issued", "Construction"),     # own latest Final failed
    "3": ("BLDNCC-2099-00003", "Issued", "Construction"),     # Fire not approved, a trade failed
    "4": ("BLDNCC-2099-00004", "Issued", "Construction"),     # ready (commercial)
    "5": ("BLDNRC-2099-00005", "Issued", "Construction"),     # ready, no trade linked, old
    "6": ("BLDNRC-2099-00006", "Issued", "Construction"),     # fee assessed, not invoiced
    "7": ("BLDNRC-2099-00007", "Issued", "Construction"),     # fee line voided
    "8": ("BLDNRC-2099-00008", "Issued", "Construction"),     # certificate task completed
    "9": ("BLDNRC-2099-00009", "In Process", "Construction"), # not issued
    "10": ("BLDRES-2099-00010", "Issued", "Construction"),    # not a certificate record type
    "11": ("BLDNRC-2099-00011", "Issued", "Construction"),    # its electrical permit voided
    "90": ("LNDUSE-2099-00090", "Open", "Land Use"),          # lists permit 1 under it
}
# children: (n, parent, record number, status, category, link active)
CHILDREN = [
    ("101", "1", "BLDNRE-2099-00101", "Issued", "New Electrical", "A"),
    ("102", "1", "BLDNRH-2099-00102", "Issued", "New HVAC", "A"),
    ("103", "1", "BLDNRP-2099-00103", "Issued", "New Plumbing", "A"),
    ("201", "2", "BLDNRE-2099-00201", "Issued", "New Electrical", "A"),
    ("301", "3", "BLDNCE-2099-00301", "Issued", "New Electrical", "A"),
    ("302", "3", "BLDNCH-2099-00302", "Issued", "New HVAC", "A"),
    ("303", "3", "BLDNCP-2099-00303", "Issued", "New Plumbing", "A"),
    ("304", "3", "BLDCES-2099-00304", "In Process", "Early Start Program", "A"),
    ("401", "4", "BLDNCE-2099-00401", "Issued", "New Electrical", "A"),
    ("402", "4", "BLDNCH-2099-00402", "Issued", "New HVAC", "A"),
    ("403", "4", "BLDNCP-2099-00403", "Issued", "New Plumbing", "A"),
    ("1101", "11", "BLDNRE-2099-01101", "Void", "New Electrical", "A"),
    ("1102", "11", "BLDNRP-2099-01102", "Issued", "New Plumbing", "I"),   # link removed
]
CANDIDATES = ("1", "2", "3", "4", "5", "11")


def _final(n, status, day, number, result_type="R"):
    return (n, "Final", result_type, status, day, number)


INSPECTIONS = [
    _final("1", "Approved", "2026-12-01", 1),
    _final("1", "Rescheduled", "2026-12-05", 2),              # ignored: not a result
    _final("1", None, None, 3, result_type=""),                # scheduled, no result
    _final("2", "Approved", "2026-11-01", 4),
    _final("2", "Failed", "2026-12-02", 5),                    # most recent wins
    _final("3", "CO Approved Open", "2026-12-01", 6),
    _final("4", "CO Approved Closed", "2026-12-01", 7),
    _final("5", "Approved", "2020-06-01", 8),
    ("1", "Footing", "R", "Approved", "2026-10-01", 9),         # not a Final
] + [_final(c, "Approved", "2026-11-20", 100 + i) for i, c in enumerate(
    ("101", "102", "103", "201", "301", "302", "401", "402", "403"))] + [
    _final("303", "Approved", "2026-11-01", 120),
    _final("303", "Failed", "2026-11-25", 121),
]


class COProbeTests(unittest.TestCase):
    def setUp(self):
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        key = "SERV_PROV_CODE, B1_PER_ID1, B1_PER_ID2, B1_PER_ID3"
        db.executescript("""
            CREATE TABLE B1PERMIT (%(k)s, B1_ALT_ID, REC_STATUS, B1_APPL_STATUS, B1_PER_CATEGORY);
            CREATE TABLE GPROCESS (%(k)s, SD_PRO_DES, SD_APP_DES, SD_CHK_LV1, SD_CHK_LV2, G6_STAT_DD);
            CREATE TABLE F4FEEITEM (%(k)s, FEEITEM_SEQ_NBR, REC_STATUS, GF_COD, GF_ITEM_STATUS_FLAG, GF_FEE);
            CREATE TABLE X4PAYMENT_FEEITEM (%(k)s, FEEITEM_SEQ_NBR, FEE_ALLOCATION, REC_STATUS);
            CREATE TABLE BPERMIT_DETAIL (%(k)s, BALANCE);
            CREATE TABLE G6ACTION (%(k)s, REC_STATUS, G6_ACT_TYP, INSP_RESULT_TYPE, G6_STATUS, G6_COMPL_DD, G6_ACT_NUM);
            CREATE TABLE XAPP2REF (SERV_PROV_CODE, B1_MASTER_ID1, B1_MASTER_ID2, B1_MASTER_ID3, %(k2)s, REC_STATUS);
        """ % {"k": key, "k2": "B1_PER_ID1, B1_PER_ID2, B1_PER_ID3"})

        def ids(n):
            return ("MADISON", n, "X", "Y")

        for n, (alt, status, category) in PERMITS.items():
            db.execute("INSERT INTO B1PERMIT VALUES (?,?,?,?,?,'A',?,?)", ids(n) + (alt, status, category))
        for n, parent, alt, status, category, link in CHILDREN:
            db.execute("INSERT INTO B1PERMIT VALUES (?,?,?,?,?,'A',?,?)", ids(n) + (alt, status, category))
            db.execute("INSERT INTO XAPP2REF VALUES ('MADISON',?,'X','Y',?,'X','Y',?)", (parent, n, link))
        db.execute("INSERT INTO XAPP2REF VALUES ('MADISON','90','X','Y','1','X','Y','A')")  # 1 under a land use record

        def task(n, name, status, lv1, lv2, day="2026-12-01"):
            db.execute("INSERT INTO GPROCESS VALUES (?,?,?,?,?,?,?,?,?)", ids(n) + (name, status, lv1, lv2, day))

        for n in ("1", "2", "3", "4", "6", "7", "8", "10", "11"):
            task(n, "Permit Issuance", "Issued", "N", "Y")
        task("5", "Permit Issuance", "Issued", "N", "Y", "2020-05-01")
        task("9", "Permit Issuance", None, "Y", "N")
        for n in ("2", "3", "6", "7", "11"):
            task(n, "Certificate of Occupancy", None, "N", "N")
        for n in ("1", "4"):
            task(n, "Certificate of Occupancy", None, "Y", "N")
        task("8", "Certificate of Occupancy", "Issued", "N", "Y")
        task("3", "Fire Inspection", "Pending", "Y", "N")
        task("4", "Fire Inspection", "Approved", "N", "Y")

        seq = [0]

        def fee(n, status, paid=None, code="COO1"):
            seq[0] += 1
            db.execute("INSERT INTO F4FEEITEM VALUES (?,?,?,?,?,'A',?,?,10)", ids(n) + (seq[0], code, status))
            if paid is not None:
                db.execute("INSERT INTO X4PAYMENT_FEEITEM VALUES (?,?,?,?,?,?,'A')", ids(n) + (seq[0], paid))

        for n in ("1", "4", "5", "11", "8", "9", "10"):
            fee(n, "INVOICED", paid=10)
        fee("2", "INVOICED")
        fee("3", "INVOICED", paid=4)
        fee("6", "NEW")
        fee("7", "VOIDED")
        fee("2", "INVOICED", paid=500, code="RESCONIN")          # another fee's payment never counts
        for n, balance in (("1", 0), ("2", 50), ("3", 100), ("4", 0), ("5", 0), ("11", 25)):
            db.execute("INSERT INTO BPERMIT_DETAIL VALUES (?,?,?,?,?)", ids(n) + (balance,))
        for n, kind, result_type, status, day, number in INSPECTIONS:
            db.execute("INSERT INTO G6ACTION VALUES (?,?,?,?,'A',?,?,?,?,?)",
                       ids(n) + (kind, result_type, status, day, number))
        self.db = db

    def count(self, name):
        sql = dict(rs.DB_PROBES)[name]
        self.assertTrue(sql.startswith("EXEC ('SELECT COUNT_BIG(*) ") and sql.endswith("') AT ERDBPROD"), name)
        inner = sql[len("EXEC ('"):-len("') AT ERDBPROD")].replace("''", "'")
        inner = inner.replace("COUNT_BIG(", "COUNT(").replace("dbo.", "").replace("ISNULL(", "IFNULL(")
        inner = inner.replace("SELECT TOP 1 ", "SELECT ").replace("I.G6_ACT_NUM DESC)", "I.G6_ACT_NUM DESC LIMIT 1)")
        inner = inner.replace("NCHAR(", "CHAR(").replace("LIKE '%[|~]%'", "GLOB '*[|~]*'")
        inner = inner.replace(rs._CO_OLD_SQL, "'2023-12-19'")
        self.assertNotIn("GETDATE", inner, name)
        return self.db.execute(inner).fetchone()[0]

    def test_each_probe_counts_what_it_says(self):
        expected = {
            "db_co_relations_live": 13, "db_co_relations_reverse": 1,
            "db_co_issued_open": 8, "db_co_fee_any": 8, "db_co_fee_new": 1, "db_co_fee_other": 1,
            "db_co_candidates_live": len(CANDIDATES), "db_co_fee_paid": 4, "db_co_balance_zero": 3,
            "db_co_commercial": 2, "db_co_task_active": 2, "db_co_no_task": 1, "db_co_task_no_fee": 2,
            "db_co_older": 1,
            "db_co_linked_electrical": 5, "db_co_linked_hvac": 3, "db_co_linked_plumbing": 3,
            "db_co_no_trade": 1, "db_co_trade_links": 11, "db_co_other_links": 1,
            "db_co_trade_closed_out": 1, "db_co_trade_final_approved": 9, "db_co_trade_final_other": 1,
            "db_co_building_final": 5, "db_co_building_final_approved": 4,
            "db_co_fire_task": 2, "db_co_fire_approved": 1, "db_co_ready": 3,
            "db_co_fire_conflict": 0, "db_co_task_reopened": 0, "db_co_many_links": 0,
            "db_co_task_stale": 0, "db_co_task_uncertain": 0, "db_co_fee_negative": 0, "db_co_fee_zoning": 0,
            # 7.26: the tab lists the candidates and the clean-up group.
            # 7.42: permits 6 and 7 have only a certificate task that is not
            # active yet and no fee, so they are no longer listed.
            "db_certificates_live": len(CANDIDATES),
            # 7.41: these tables have no task start date column, so none.
            "db_co_task_start": 0,
        }
        # 7.41: read the contact tables and the server's column list, which
        # this SQLite copy does not have (the contacts query's own tests
        # cover what it reads; test_task_start_reads_the_column_when_present).
        elsewhere = {"db_certificate_contacts_live", "db_co_task_start_column",
                     "db_co_task_start_previous"}  # 7.43: needs step numbers
        self.assertEqual(set(expected) | elsewhere, set(dict(rs.CO_PROBES)))
        self.assertEqual({name: self.count(name) for name in expected}, expected)

    def test_task_start_reads_the_column_when_present(self):
        # 7.41: without the column the unqualified name binds to the NULL on
        # A (0 above); with it, to GPROCESS's own value on the active task.
        self.db.execute("ALTER TABLE GPROCESS ADD COLUMN SD_TRACK_START_DATE TEXT")
        self.assertEqual(self.count("db_co_task_start"), 0)
        self.db.execute("UPDATE GPROCESS SET SD_TRACK_START_DATE = '2026-12-02' WHERE B1_PER_ID1 = '1' "
                        "AND SD_PRO_DES = 'Certificate of Occupancy'")
        self.assertEqual(self.count("db_co_task_start"), 1)
        # Only an active, unfinished task counts.
        self.db.execute("UPDATE GPROCESS SET SD_TRACK_START_DATE = '2026-12-02' WHERE B1_PER_ID1 = '2' "
                        "AND SD_PRO_DES = 'Certificate of Occupancy'")
        self.assertEqual(self.count("db_co_task_start"), 1)

    def test_task_start_previous_needs_a_completed_earlier_step(self):
        # 7.43: the Days fallback. Permits 1 and 4 have an active certificate
        # task; Permit Issuance (completed) comes before it only when its step
        # number is lower, and a step after it never counts.
        self.db.execute("ALTER TABLE GPROCESS ADD COLUMN SD_STP_NUM INTEGER")
        self.db.execute("UPDATE GPROCESS SET SD_STP_NUM = 8 WHERE SD_PRO_DES = 'Certificate of Occupancy'")
        self.db.execute("UPDATE GPROCESS SET SD_STP_NUM = 9 WHERE SD_PRO_DES = 'Permit Issuance'")
        self.assertEqual(self.count("db_co_task_start_previous"), 0)
        self.db.execute("UPDATE GPROCESS SET SD_STP_NUM = 5 WHERE SD_PRO_DES = 'Permit Issuance' AND B1_PER_ID1 = '1'")
        self.assertEqual(self.count("db_co_task_start_previous"), 1)
        # An inactive certificate task (permit 2) never counts.
        self.db.execute("UPDATE GPROCESS SET SD_STP_NUM = 5 WHERE SD_PRO_DES = 'Permit Issuance' AND B1_PER_ID1 = '2'")
        self.assertEqual(self.count("db_co_task_start_previous"), 1)

    def test_ready_follows_the_maintainers_rules(self):
        # 1 residential, every Final approved; 4 commercial with Fire Inspection
        # Approved; 5 has no trade permit (ready, flagged for a manual check).
        # Not 2 (latest own Final failed), 3 (Fire pending; plumbing's latest
        # Final failed) or 11 (no own Final; electrical voided).
        self.assertEqual(self.count("db_co_ready"), 3)
        self.db.execute("UPDATE GPROCESS SET SD_APP_DES = 'Approved' WHERE B1_PER_ID1 = '3' "
                        "AND SD_PRO_DES = 'Fire Inspection'")
        self.assertEqual(self.count("db_co_ready"), 3)            # its plumbing Final still failed
        self.db.execute("INSERT INTO G6ACTION VALUES ('MADISON','303','X','Y','A','Final','R','Approved','2026-12-03',122)")
        self.assertEqual(self.count("db_co_ready"), 3)  # still partially paid
        self.db.execute("UPDATE X4PAYMENT_FEEITEM SET FEE_ALLOCATION=10 WHERE B1_PER_ID1='3'")
        self.assertEqual(self.count("db_co_ready"), 4)
        # Missing Fire is a manual flag, unlike an existing pending task.
        self.db.execute("DELETE FROM GPROCESS WHERE SD_PRO_DES = 'Fire Inspection' AND B1_PER_ID1 = '4'")
        self.assertEqual(self.count("db_co_ready"), 4)

    def test_one_paid_invoice_is_enough_but_partial_payments_cannot_cross_lines(self):
        # Permit 1 already qualifies with one paid $10 line. A second
        # unpaid line must neither remove it nor duplicate the permit.
        self.db.execute("INSERT INTO F4FEEITEM VALUES ('MADISON','1','X','Y',901,'A','COO1','INVOICED',10)")
        self.assertEqual(self.count("db_co_fee_paid"), 4)
        self.assertEqual(self.count("db_co_ready"), 3)
        self.db.execute("UPDATE X4PAYMENT_FEEITEM SET FEE_ALLOCATION=6 WHERE B1_PER_ID1='1'")
        self.db.execute("INSERT INTO X4PAYMENT_FEEITEM VALUES ('MADISON','1','X','Y',901,4,'A')")
        self.assertEqual(self.count("db_co_fee_paid"), 3)
        self.assertEqual(self.count("db_co_ready"), 2)
        self.db.execute("INSERT INTO X4PAYMENT_FEEITEM VALUES ('MADISON','1','X','Y',901,6,'A')")
        self.assertEqual(self.count("db_co_ready"), 3)
        self.db.execute("UPDATE F4FEEITEM SET REC_STATUS='I' WHERE FEEITEM_SEQ_NBR=901")
        self.assertEqual(self.count("db_co_ready"), 2)

    def test_unreadable_trade_is_not_a_missing_trade(self):
        for field in ("B1_ALT_ID", "B1_PER_CATEGORY", "B1_APPL_STATUS"):
            with self.subTest(field=field):
                self.db.execute("SAVEPOINT unreadable")
                self.db.execute("UPDATE B1PERMIT SET " + field + "=NULL WHERE B1_PER_ID1='101'")
                self.assertEqual(self.count("db_co_ready"), 2)
                self.db.execute("ROLLBACK TO unreadable")

    def test_closed_out_trade_with_an_approved_final_still_blocks_readiness(self):
        for status in rs.CO_CLOSED_OUT:
            self.db.execute("UPDATE B1PERMIT SET B1_APPL_STATUS=? WHERE B1_PER_ID1='101'", (status,))
            self.assertEqual(self.count("db_co_ready"), 2, status)

    def test_completing_the_certificate_task_removes_the_permit(self):
        self.db.execute("UPDATE GPROCESS SET SD_CHK_LV2 = 'Y', SD_APP_DES = 'Issued' WHERE B1_PER_ID1 = '1' "
                        "AND SD_PRO_DES = 'Certificate of Occupancy'")
        self.assertEqual(self.count("db_co_candidates_live"), len(CANDIDATES) - 1)
        self.assertEqual(self.count("db_co_ready"), 2)

    def test_read_only_and_scoped(self):
        for name, sql in rs.CO_PROBES:
            for word in ("INSERT", "UPDATE ", "DELETE", "MERGE", "DROP", "INTO #", " * "):
                self.assertNotIn(word, sql, (name, word))
            self.assertIn("MADISON", sql, name)
        self.assertEqual(rs.CO_PREFIXES, ("BLDNRC", "BLDNCC"))
        for prefix in rs.CO_PREFIXES:
            self.assertIn("A.B1_ALT_ID LIKE '%s%%'" % prefix, rs.CO_PARENT_FROM_SQL)
        self.assertIn("F.GF_COD IN ('COO1','ZNCOO')", rs.CO_CANDIDATE_FROM_SQL)
        self.assertIn("F.GF_ITEM_STATUS_FLAG = 'INVOICED'", rs.CO_CANDIDATE_FROM_SQL)
        self.assertEqual(rs.CO_FINAL_APPROVED, ("Approved", "CO Approved Open", "CO Approved Closed"))
        self.assertEqual(rs.CO_FINAL_TYPE, "Final")

    def test_probes_run_after_the_existing_ones(self):
        names = [n for n, _ in sd.DB_PROBES]
        co = [n for n, _ in rs.CO_PROBES]
        self.assertEqual(names[-len(co):], co)
        self.assertEqual(len(set(names)), len(names))

    def test_diagnose_wording(self):
        for name, _sql in rs.CO_PROBES:
            status, message = sd._db_probe_success(name, 12)
            self.assertEqual(status, "pass", name)
            self.assertIn("(12 ", message, name)
            self.assertIn(name, diagnostics.LIVE_PROBES)
            missing = sd._db_probe_failure(name, "!404")
            self.assertIn("not found under the name the dashboard expected", missing)
            self.assertIn("Send this result to the dashboard maintainer", missing)
            self.assertIsNone(re.search(r"XAPP2REF|X4PAYMENT|F4FEEITEM|G6ACTION", missing + message))


if __name__ == "__main__":
    unittest.main()
