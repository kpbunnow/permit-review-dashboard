-- Site Plan staff review, January 5, 2027: fresh numbers for the questions.
-- Read-only. Counts only: no record numbers, names or addresses.
-- Run it in SSMS on the database AccelaReporting and copy the whole grid.
SET NOCOUNT ON;

SELECT wf.RECORD_ID AS Rec, ISNULL(LTRIM(RTRIM(wf.TASK)), '') AS Task,
       ISNULL(LTRIM(RTRIM(wf.[PARENT_TASK#])), '') AS Parent,
       UPPER(ISNULL(LTRIM(RTRIM(wf.STATUS)), '')) AS Stat,
       ISNULL(wf.TASK_IS_ACTIVE, '') AS Act, ISNULL(wf.TASK_IS_COMPLETE, '') AS Done,
       CASE WHEN LTRIM(RTRIM(ISNULL(wf.[ASSIGNED_NAME_FML#], ''))) = '' THEN 0 ELSE 1 END AS HasPerson,
       CASE WHEN wf.DATE_STATUS IS NULL THEN 0 ELSE 1 END AS HasDate
INTO #t
FROM dbo.PL_LAND_WORKFLOW AS wf
WHERE (wf.RECORD_ID LIKE 'LNDUSE%' OR wf.RECORD_ID LIKE 'LNDMAP%' OR wf.RECORD_ID LIKE 'LNDMAC%' OR wf.RECORD_ID LIKE 'LNDSPR%')
  AND ISNULL(wf.RECORD_STATUS, '') <> 'Closed'
  AND wf.RECORD_OPEN_DATE >= DATEADD(year, -1, CAST(GETDATE() AS date))
  AND wf.RECORD_OPEN_DATE < DATEADD(day, 1, CAST(GETDATE() AS date));

-- One row for each record whose LM Agency Verification, or LM Agency Review,
-- is open: how many agencies it has, how many are not complete, and how many
-- of those wait for the applicant.
SELECT p.Rec, p.Task AS Round,
       COUNT(c.Rec) AS Agencies,
       SUM(CASE WHEN c.Rec IS NOT NULL AND c.Done <> 'Y' THEN 1 ELSE 0 END) AS LeftOpen,
       SUM(CASE WHEN c.Rec IS NOT NULL AND c.Done <> 'Y' AND c.Stat LIKE '%INFO REQ%' THEN 1 ELSE 0 END) AS WithApplicant
INTO #p
FROM (SELECT DISTINCT Rec, Task FROM #t WHERE Task IN ('LM Agency Verification', 'LM Agency Review') AND Act = 'Y' AND Done <> 'Y') AS p
LEFT JOIN #t AS c ON c.Rec = p.Rec AND c.Parent = p.Task
GROUP BY p.Rec, p.Task;

-- Traffic Engineering's two steps, where they are open, and its own review.
SELECT DISTINCT s.Rec,
       CASE WHEN EXISTS (SELECT 1 FROM #t AS x WHERE x.Rec = s.Rec AND x.Task LIKE 'Traffic Engineering%' AND x.Act = 'Y' AND x.Done <> 'Y') THEN 1 ELSE 0 END AS TrafficOpen
INTO #s
FROM #t AS s
WHERE s.Task IN ('Electrical Review', 'Signing and Marking') AND s.Act = 'Y' AND s.Done <> 'Y';

SELECT z.Question, z.What, z.Counted
FROM (
    SELECT '0 all' AS Question, 'records opened in the past year' AS What, COUNT(DISTINCT Rec) AS Counted FROM #t
    UNION ALL SELECT '0 all', 'open tasks', COUNT(*) FROM #t WHERE Act = 'Y'
    UNION ALL SELECT '1 waiting on the applicant', 'LM Agency Verification open: records', COUNT(*) FROM #p WHERE Round = 'LM Agency Verification'
    UNION ALL SELECT '1 waiting on the applicant', 'every agency that is left waits for the applicant', COUNT(*) FROM #p WHERE Round = 'LM Agency Verification' AND LeftOpen > 0 AND LeftOpen = WithApplicant
    UNION ALL SELECT '1 waiting on the applicant', 'some agencies wait for the applicant, others for the City', COUNT(*) FROM #p WHERE Round = 'LM Agency Verification' AND WithApplicant > 0 AND LeftOpen > WithApplicant
    UNION ALL SELECT '1 waiting on the applicant', 'no agency waits for the applicant, some are left', COUNT(*) FROM #p WHERE Round = 'LM Agency Verification' AND LeftOpen > 0 AND WithApplicant = 0
    UNION ALL SELECT '2 traffic steps', 'records with Electrical Review or Signing and Marking open', COUNT(*) FROM #s
    UNION ALL SELECT '2 traffic steps', 'of those, Traffic Engineering itself is not open', COUNT(*) FROM #s WHERE TrafficOpen = 0
    UNION ALL SELECT '2 traffic steps', 'every LM agency complete, and a traffic step still open', COUNT(*) FROM #p AS p WHERE p.Round = 'LM Agency Verification' AND p.Agencies > 0 AND p.LeftOpen = 0 AND EXISTS (SELECT 1 FROM #s AS s WHERE s.Rec = p.Rec)
    UNION ALL SELECT '2 traffic steps', 'every LM agency complete (about LM ready)', COUNT(*) FROM #p WHERE Round = 'LM Agency Verification' AND Agencies > 0 AND LeftOpen = 0
    UNION ALL SELECT '3 issuance', 'records with Issuance open', COUNT(DISTINCT Rec) FROM #t WHERE Task = 'Issuance' AND Act = 'Y' AND Done <> 'Y'
    UNION ALL SELECT '3 issuance', 'of those, no other task is open', COUNT(DISTINCT i.Rec) FROM #t AS i WHERE i.Task = 'Issuance' AND i.Act = 'Y' AND i.Done <> 'Y'
              AND NOT EXISTS (SELECT 1 FROM #t AS o WHERE o.Rec = i.Rec AND o.Task <> 'Issuance' AND o.Act = 'Y' AND o.Done <> 'Y')
    UNION ALL SELECT '3 issuance', 'of those, only the traffic steps are open beside it', COUNT(DISTINCT i.Rec) FROM #t AS i WHERE i.Task = 'Issuance' AND i.Act = 'Y' AND i.Done <> 'Y'
              AND EXISTS (SELECT 1 FROM #s AS s WHERE s.Rec = i.Rec)
              AND NOT EXISTS (SELECT 1 FROM #t AS o WHERE o.Rec = i.Rec AND o.Task NOT IN ('Issuance', 'Electrical Review', 'Signing and Marking') AND o.Act = 'Y' AND o.Done <> 'Y')
    UNION ALL SELECT '4 second agency round', 'LM Agency Review open: records', COUNT(*) FROM #p WHERE Round = 'LM Agency Review'
    UNION ALL SELECT '4 second agency round', 'of those, every agency is complete', COUNT(*) FROM #p WHERE Round = 'LM Agency Review' AND Agencies > 0 AND LeftOpen = 0
    UNION ALL SELECT '4 second agency round', 'of those, no agency is reported', COUNT(*) FROM #p WHERE Round = 'LM Agency Review' AND Agencies = 0
    UNION ALL SELECT '5 whose turn', 'open: ' + Task, COUNT(*) FROM #t WHERE Act = 'Y' AND Done <> 'Y' AND Task IN ('Plan Resubmittal', 'Calculate Fees', 'Reset and Notify Reviewers') GROUP BY Task
    UNION ALL SELECT '5 whose turn', 'open with status: ' + Stat, COUNT(*) FROM #t WHERE Act = 'Y' AND Done <> 'Y' AND (Stat LIKE '%FEES%' OR Stat LIKE '%REDRAFT%' OR Stat LIKE 'APPROVED%' OR Stat LIKE 'COMPLETE%') GROUP BY Stat
    UNION ALL SELECT '7 no task to show', 'every open task is Withdrawn, Not Required or Closed', COUNT(*) FROM (SELECT Rec FROM #t WHERE Act = 'Y' AND Done <> 'Y' GROUP BY Rec
              HAVING SUM(CASE WHEN Stat IN ('WITHDRAWN', 'NOT REQUIRED', 'CLOSED') THEN 0 ELSE 1 END) = 0) AS n
    UNION ALL SELECT '8 dates', 'open tasks without a status date', COUNT(*) FROM #t WHERE Act = 'Y' AND Done <> 'Y' AND HasDate = 0
    UNION ALL SELECT '9 people', 'open tasks without a person', COUNT(*) FROM #t WHERE Act = 'Y' AND Done <> 'Y' AND HasPerson = 0
    UNION ALL SELECT '9 people', 'open tasks with a person', COUNT(*) FROM #t WHERE Act = 'Y' AND Done <> 'Y' AND HasPerson = 1
) AS z
ORDER BY z.Question, z.Counted DESC, z.What;

DROP TABLE #s;
DROP TABLE #p;
DROP TABLE #t;
