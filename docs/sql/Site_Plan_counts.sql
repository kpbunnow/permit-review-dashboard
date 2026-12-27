-- Site Plan Review: what Accela holds, before the review with staff.
-- Read-only counts from yesterday's copy: no record numbers, names or
-- addresses. Run it in SSMS on the database AccelaReporting and copy the
-- whole result (one grid).
SET NOCOUNT ON;

-- Every open Site Plan record, whatever its age (the dashboard lists those
-- opened in the past year).
SELECT A.SERV_PROV_CODE AS Agency, A.B1_PER_ID1 AS K1, A.B1_PER_ID2 AS K2, A.B1_PER_ID3 AS K3, A.B1_ALT_ID AS Num,
       LEFT(A.B1_ALT_ID, 6) AS Prefix, ISNULL(A.B1_APPL_STATUS, '') AS RecStatus,
       CASE WHEN A.B1_FILE_DD >= DATEADD(year, -1, CAST(GETDATE() AS date)) THEN 1 ELSE 0 END AS Listed
INTO #r
FROM dbo.B1PERMIT AS A
WHERE A.SERV_PROV_CODE = 'MADISON' AND A.REC_STATUS = 'A' AND ISNULL(A.B1_APPL_STATUS, '') <> 'Closed'
  AND (A.B1_ALT_ID LIKE 'LNDUSE%' OR A.B1_ALT_ID LIKE 'LNDMAP%' OR A.B1_ALT_ID LIKE 'LNDMAC%' OR A.B1_ALT_ID LIKE 'LNDSPR%');

-- The related records Accela itself links to them, in either direction.
SELECT r.Num, LEFT(C.B1_ALT_ID, 6) AS Prefix, 'below the Site Plan record' AS Direction, ISNULL(C.B1_APPL_STATUS, '') AS RecStatus
INTO #x
FROM #r AS r
JOIN dbo.XAPP2REF AS L ON L.SERV_PROV_CODE = r.Agency AND L.B1_MASTER_ID1 = r.K1 AND L.B1_MASTER_ID2 = r.K2 AND L.B1_MASTER_ID3 = r.K3
JOIN dbo.B1PERMIT AS C ON C.SERV_PROV_CODE = L.SERV_PROV_CODE AND C.B1_PER_ID1 = L.B1_PER_ID1 AND C.B1_PER_ID2 = L.B1_PER_ID2 AND C.B1_PER_ID3 = L.B1_PER_ID3
WHERE r.Listed = 1 AND L.REC_STATUS = 'A' AND C.REC_STATUS = 'A'
UNION ALL
SELECT r.Num, LEFT(C.B1_ALT_ID, 6), 'above the Site Plan record', ISNULL(C.B1_APPL_STATUS, '')
FROM #r AS r
JOIN dbo.XAPP2REF AS L ON L.SERV_PROV_CODE = r.Agency AND L.B1_PER_ID1 = r.K1 AND L.B1_PER_ID2 = r.K2 AND L.B1_PER_ID3 = r.K3
JOIN dbo.B1PERMIT AS C ON C.SERV_PROV_CODE = L.SERV_PROV_CODE AND C.B1_PER_ID1 = L.B1_MASTER_ID1 AND C.B1_PER_ID2 = L.B1_MASTER_ID2 AND C.B1_PER_ID3 = L.B1_MASTER_ID3
WHERE r.Listed = 1 AND L.REC_STATUS = 'A' AND C.REC_STATUS = 'A';

SELECT z.Part, z.Item, z.Detail, z.Counted
FROM (
    SELECT '1 open tasks' AS Part,
           CASE WHEN ISNULL(wf.[PARENT_TASK#], '') = '' THEN '' ELSE wf.[PARENT_TASK#] + ' > ' END + ISNULL(wf.TASK, '(no name)') AS Item,
           ISNULL(NULLIF(LTRIM(RTRIM(wf.STATUS)), ''), '(blank)')
             + CASE WHEN LTRIM(RTRIM(ISNULL(wf.[ASSIGNED_NAME_FML#], ''))) = '' THEN ' / unassigned' ELSE ' / assigned' END AS Detail,
           COUNT(*) AS Counted
    FROM dbo.PL_LAND_WORKFLOW AS wf
    JOIN #r AS r ON r.Num = wf.RECORD_ID AND r.Listed = 1
    WHERE wf.TASK_IS_ACTIVE = 'Y'
    GROUP BY CASE WHEN ISNULL(wf.[PARENT_TASK#], '') = '' THEN '' ELSE wf.[PARENT_TASK#] + ' > ' END + ISNULL(wf.TASK, '(no name)'),
             ISNULL(NULLIF(LTRIM(RTRIM(wf.STATUS)), ''), '(blank)')
             + CASE WHEN LTRIM(RTRIM(ISNULL(wf.[ASSIGNED_NAME_FML#], ''))) = '' THEN ' / unassigned' ELSE ' / assigned' END
    UNION ALL
    SELECT '2 days in the status', 'open tasks',
           CASE WHEN wf.DATE_STATUS IS NULL THEN 'no date'
                WHEN wf.DATE_STATUS >= DATEADD(day, -7, CAST(GETDATE() AS date)) THEN '0 to 7'
                WHEN wf.DATE_STATUS >= DATEADD(day, -14, CAST(GETDATE() AS date)) THEN '08 to 14'
                WHEN wf.DATE_STATUS >= DATEADD(day, -30, CAST(GETDATE() AS date)) THEN '15 to 30'
                WHEN wf.DATE_STATUS >= DATEADD(day, -90, CAST(GETDATE() AS date)) THEN '31 to 90' ELSE 'over 90' END, COUNT(*)
    FROM dbo.PL_LAND_WORKFLOW AS wf
    JOIN #r AS r ON r.Num = wf.RECORD_ID AND r.Listed = 1
    WHERE wf.TASK_IS_ACTIVE = 'Y'
    GROUP BY CASE WHEN wf.DATE_STATUS IS NULL THEN 'no date'
                WHEN wf.DATE_STATUS >= DATEADD(day, -7, CAST(GETDATE() AS date)) THEN '0 to 7'
                WHEN wf.DATE_STATUS >= DATEADD(day, -14, CAST(GETDATE() AS date)) THEN '08 to 14'
                WHEN wf.DATE_STATUS >= DATEADD(day, -30, CAST(GETDATE() AS date)) THEN '15 to 30'
                WHEN wf.DATE_STATUS >= DATEADD(day, -90, CAST(GETDATE() AS date)) THEN '31 to 90' ELSE 'over 90' END
    UNION ALL
    SELECT CASE WHEN r.Listed = 1 THEN '3 records opened in the past year' ELSE '4 older records still open (not listed)' END,
           r.Prefix, ISNULL(NULLIF(r.RecStatus, ''), '(blank)'), COUNT(*)
    FROM #r AS r GROUP BY r.Listed, r.Prefix, ISNULL(NULLIF(r.RecStatus, ''), '(blank)')
    UNION ALL
    SELECT '5 related records in Accela', x.Prefix + ' ' + x.Direction, ISNULL(NULLIF(x.RecStatus, ''), '(blank)'), COUNT(*)
    FROM #x AS x GROUP BY x.Prefix + ' ' + x.Direction, ISNULL(NULLIF(x.RecStatus, ''), '(blank)')
    UNION ALL
    SELECT '6 Site Plan records', 'with a related building permit (BLD)', '', COUNT(DISTINCT x.Num) FROM #x AS x WHERE x.Prefix LIKE 'BLD%'
    UNION ALL
    SELECT '6 Site Plan records', 'opened in the past year', '', COUNT(*) FROM #r AS r WHERE r.Listed = 1
    UNION ALL
    SELECT '6 Site Plan records', 'without an address', '', COUNT(*) FROM #r AS r
    WHERE r.Listed = 1 AND NOT EXISTS (SELECT 1 FROM dbo.B3ADDRES AS y WHERE y.SERV_PROV_CODE = r.Agency AND y.B1_PER_ID1 = r.K1
          AND y.B1_PER_ID2 = r.K2 AND y.B1_PER_ID3 = r.K3 AND y.REC_STATUS = 'A')
    UNION ALL
    SELECT '6 Site Plan records', 'without an active Applicant or Responsible Party', '', COUNT(*) FROM #r AS r
    WHERE r.Listed = 1 AND NOT EXISTS (SELECT 1 FROM dbo.B3CONTACT AS c WHERE c.SERV_PROV_CODE = r.Agency AND c.B1_PER_ID1 = r.K1
          AND c.B1_PER_ID2 = r.K2 AND c.B1_PER_ID3 = r.K3 AND c.REC_STATUS = 'A' AND c.B1_CONTACT_TYPE IN ('Applicant', 'Responsible Party'))
) AS z
ORDER BY z.Part, z.Counted DESC, z.Item, z.Detail;

DROP TABLE #x;
DROP TABLE #r;
