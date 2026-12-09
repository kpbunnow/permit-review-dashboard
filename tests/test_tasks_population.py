"""Synthetic task population and staging invariants; never contacts SQL Server."""
import sqlite3
import unittest

import report_scripts as rs


class TaskPopulationTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.addCleanup(self.db.close)
        self.db.execute("ATTACH DATABASE ':memory:' AS dbo")
        self.db.executescript('''
          CREATE TABLE dbo.B1PERMIT (SERV_PROV_CODE TEXT, B1_PER_ID1 TEXT, B1_PER_ID2 TEXT,
            B1_PER_ID3 TEXT, REC_STATUS TEXT, B1_PER_GROUP TEXT, B1_PER_TYPE TEXT,
            B1_APPL_STATUS TEXT, B1_APPL_CLASS TEXT);
          CREATE TABLE dbo.GPROCESS (SERV_PROV_CODE TEXT, B1_PER_ID1 TEXT, B1_PER_ID2 TEXT,
            B1_PER_ID3 TEXT, SD_PRO_DES TEXT, SD_CHK_LV1 TEXT, SD_CHK_LV2 TEXT);
          INSERT INTO dbo.B1PERMIT VALUES ('MADISON','EXAMPLE','00','01','A','Permitting','Building','Pending','COMPLETE');
        ''')

    def add(self, name, active='Y', complete='N'):
        self.db.execute('INSERT INTO dbo.GPROCESS VALUES (?,?,?,?,?,?,?)',
                        ('MADISON', 'EXAMPLE', '00', '01', name, active, complete))

    def test_open_and_unknown_completion_survive_but_finished_and_excluded_stages_do_not(self):
        self.add('Plan Review')
        self.add('Unknown', complete=None)
        self.add('Blank', complete='')
        self.add('Completed Review', complete='Y')
        self.add('Inactive Review', active='N')
        self.add('Final Inspection')
        self.add('Close Permit')
        predicate = rs.TASKS_CANDIDATE_FROM_SQL.replace("''", "'")
        found = self.db.execute('SELECT B.SD_PRO_DES, NULLIF(B.SD_CHK_LV2,\'\') ' + predicate).fetchall()
        self.assertEqual(dict(found), {'Plan Review': 'N', 'Unknown': None, 'Blank': None})
        probe = dict(rs.DB_PROBES)['db_tasks_live']
        self.assertIn(rs.TASKS_CANDIDATE_FROM_SQL, probe)
        self.assertEqual(self.db.execute('SELECT COUNT(*) ' + predicate).fetchone()[0], 3)

    def test_record_facts_and_parent_joins_are_materialized_before_final_task_projection(self):
        final = rs.TASKS_SQL.split('SELECT r.RecordID AS RecordID,')[1]
        self.assertNotIn('OUTER APPLY', final)
        self.assertIn('JOIN #trecords', final)
        self.assertIn('JOIN #tparents', final)
        staging = rs.TASKS_SQL.split('SELECT r.RecordID AS RecordID,')[0]
        self.assertIn('SELECT DISTINCT SERV_PROV_CODE, B1_PER_ID1, B1_PER_ID2, B1_PER_ID3', staging)
        self.assertIn('FROM #tkeys AS k', staging)
        self.assertIn('GROUP BY g.SERV_PROV_CODE', staging)
        self.assertIn("NULLIF(B.SD_CHK_LV2,'''') AS IS_DONE", staging)
        self.assertNotIn("ISNULL(NULLIF(B.SD_CHK_LV2,'''')", staging)
