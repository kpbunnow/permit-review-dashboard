"""Execute the fixed SQL's portable population expressions on synthetic SQLite.

Only CROSS APPLY (a correlated scalar CASE) is substituted with a CTE. These
tests prove predicate semantics and queue/probe parity, not SQL Server access,
T-SQL execution plans or real staff business-rule acceptance.
"""
import no_city; no_city.on()  # no test may reach a city server
import sqlite3
import unittest

import report_scripts as rs


class IssuancePopulationTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.addCleanup(self.db.close)
        self.db.execute("ATTACH DATABASE ':memory:' AS dbo")
        self.db.executescript('''
          CREATE TABLE dbo.B1PERMIT (SERV_PROV_CODE TEXT, B1_PER_ID1 TEXT, B1_PER_ID2 TEXT,
            B1_PER_ID3 TEXT, REC_STATUS TEXT, B1_PER_GROUP TEXT, B1_PER_TYPE TEXT, B1_APPL_STATUS TEXT);
          CREATE TABLE dbo.GPROCESS (SERV_PROV_CODE TEXT, B1_PER_ID1 TEXT, B1_PER_ID2 TEXT,
            B1_PER_ID3 TEXT, SD_PRO_DES TEXT, SD_APP_DES TEXT, SD_CHK_LV1 TEXT, SD_CHK_LV2 TEXT);
          CREATE TABLE dbo.F4FEEITEM (SERV_PROV_CODE TEXT, B1_PER_ID1 TEXT, B1_PER_ID2 TEXT,
            B1_PER_ID3 TEXT, REC_STATUS TEXT, GF_ITEM_STATUS_FLAG TEXT);
        ''')
        self.case = rs.ISSUANCE_REVIEW_BASIS_SQL
        shared = rs.ISSUANCE_CANDIDATE_FROM_SQL
        # Use the exact CASE and WHERE/JOIN population, substituting only
        # SQLite's missing CROSS APPLY syntax. Correlation keys stay intact.
        a = shared.index('CROSS APPLY')
        b = shared.index('\nWHERE A.SERV_PROV_CODE', a)
        self.portable = (shared[:a] + shared[b:]).replace('FROM dbo.B1PERMIT AS A', 'FROM classified AS A').replace('nr.REVIEW_BASIS', 'A.REVIEW_BASIS')
        self.shared = shared
        self.cte = 'WITH classified AS (SELECT A.*, ' + self.case + ' AS REVIEW_BASIS FROM dbo.B1PERMIT AS A) '

    def add(self, key, reviews=(), kind='Building', status='Pending', group='Permitting',
            active='Y', complete='N', agency='MADISON', rec='A', issuance=True):
        ids = (agency, key, '00', '01')
        self.db.execute('INSERT INTO dbo.B1PERMIT VALUES (?,?,?,?,?,?,?,?)', ids + (rec, group, kind, status))
        if issuance:
            self.db.execute('INSERT INTO dbo.GPROCESS VALUES (?,?,?,?,?,?,?,?)', ids + ('Permit Issuance', 'Ready', active, complete))
        for i, value in enumerate(reviews):
            self.db.execute('INSERT INTO dbo.GPROCESS VALUES (?,?,?,?,?,?,?,?)', ids + ('Plan Review' if i % 2 == 0 else 'Zoning Review', value, 'N', 'Y'))
        return ids

    def queue(self):
        return self.db.execute(self.cte + 'SELECT DISTINCT A.B1_PER_ID1, A.REVIEW_BASIS ' + self.portable).fetchall()

    def probe(self, name):
        query = dict(rs.DB_PROBES)[name]
        self.assertTrue(query.startswith("EXEC ('") and query.endswith("') AT ERDBPROD"))
        query = query[len("EXEC ('"):-len("') AT ERDBPROD")].replace("''", "'")
        self.assertIn(self.shared, query)
        query = query.replace(self.shared, self.portable).replace('nr.REVIEW_BASIS', 'A.REVIEW_BASIS').replace('COUNT_BIG', 'COUNT')
        return self.db.execute(self.cte + query).fetchone()[0]

    def test_no_tasks_and_explicit_not_required_are_distinct(self):
        self.add('none')
        self.add('explicit', (' Not Required ', 'NOT REQUIRED'))
        self.add('one', ('Not Required',))
        self.assertEqual(dict(self.queue()), {'none': 'no_tasks', 'explicit': 'not_required', 'one': 'not_required'})

    def test_blank_unknown_required_and_previously_reviewed_are_not_no_review(self):
        for key, statuses in [('blank', ('',)), ('null', (None,)), ('required', ('Not Required', 'Assigned for Review')),
                              ('reviewed', ('Approved',)), ('mixed', ('Not Required', 'Approved')),
                              # D-60: never "no review needed", so the page has no rule for it.
                              ('withdrawn', ('Not Required', 'Withdrawn')), ('closed', ('Closed', 'Not Required'))]:
            self.add(key, statuses)
        self.add('ordinary-building', ('Approved',), kind='Building')
        self.assertEqual(dict(self.queue()), {key:None for key in ['blank','null','required','reviewed','mixed','withdrawn','closed','ordinary-building']})

    def test_active_issuance_permit_group_and_void_rules_still_apply(self):
        self.add('ok')
        self.add('void', status='VOID')
        self.add('voided', status='VOIDED')
        self.add('inactive-record', rec='I')
        self.add('inactive-task', active='N')
        self.add('no-issuance', issuance=False)
        self.add('completed-issuance', complete='Y')
        self.add('unknown-completion', complete=None)
        self.add('other-group', group='Other')
        self.add('other-agency', agency='EXAMPLE')
        self.assertEqual(self.queue(), [('ok', 'no_tasks')])
        self.assertEqual(self.probe('db_issuance_live'), 1)
        self.assertEqual(self.probe('db_issuance_no_review'), 1)

    def test_full_record_key_and_agency_isolate_review_evidence(self):
        self.add('same')
        self.add('same', ('Approved',), agency='EXAMPLE')
        self.db.execute("INSERT INTO dbo.GPROCESS VALUES ('MADISON','same','different','01','Plan Review','Approved','N','Y')")
        self.assertEqual(self.queue(), [('same', 'no_tasks')])

    def test_all_three_probes_keep_verified_types_and_do_not_multiply_rows(self):
        ids = self.add('none')
        self.add('explicit', ('Not Required',))
        self.add('reviewed', ('Approved',), kind='Building')
        self.add('void', status='VOID')
        self.db.execute('INSERT INTO dbo.GPROCESS VALUES (?,?,?,?,?,?,?,?)', ids + ('Permit Issuance', 'Ready', 'Y', 'N'))
        self.db.execute('INSERT INTO dbo.F4FEEITEM VALUES (?,?,?,?,?,?)', ids + ('A', 'NEW'))
        self.db.execute('INSERT INTO dbo.F4FEEITEM VALUES (?,?,?,?,?,?)', ('MADISON', 'void', '00', '01', 'A', 'NEW'))
        self.assertEqual(len(self.queue()), 3)
        self.assertEqual(self.probe('db_issuance_live'), 3)
        self.assertEqual(self.probe('db_issuance_no_review'), 2)
        self.assertEqual(self.probe('db_issuance_fees_new'), 1)


    def test_nonbuilding_no_review_records_are_not_issuance_candidates(self):
        self.add('building-no-review', kind='Building')
        self.add('zoning-no-review', kind='Zoning')
        self.add('PERTEM-SYNTHETIC', kind='Temporary Encroachment')
        self.add('PTRM-SYNTHETIC', kind='Temporary')
        self.add('unknown-kind', kind=None)
        self.assertEqual(dict(self.queue()), {'building-no-review':'no_tasks', 'zoning-no-review':'no_tasks'})
        self.assertEqual(self.probe('db_issuance_live'),2)
        self.assertEqual(self.probe('db_issuance_no_review'),2)
