-- Online Permits, Intake: why the dashboard and Accela's filter give another
-- total. Read-only counts of what Accela holds now: no record numbers, names
-- or addresses. Run it in SSMS on the database AccelaReporting and copy the
-- whole result (one grid). Note Accela's own total at the same moment.
DECLARE @q nvarchar(max) = N'SET NOCOUNT ON;

SELECT A.SERV_PROV_CODE, A.B1_PER_ID1, A.B1_PER_ID2, A.B1_PER_ID3, LEFT(A.B1_ALT_ID, 6) AS Prefix, A.B1_FILE_DD AS Filed,
       ISNULL(b.B1_PER_GROUP, '''') + '' / '' + ISNULL(b.B1_PER_TYPE, '''') AS Kind,
       CONVERT(varchar(60), b.B1_APPL_CLASS) AS AppClass,
       (SELECT TOP 1 z.V FROM (SELECT CAST(NULL AS varchar(60)) AS B1_MODULE_NAME) AS n CROSS APPLY (SELECT TOP 1 CONVERT(varchar(60), B1_MODULE_NAME) AS V
        FROM dbo.B1PERMIT AS b WHERE b.SERV_PROV_CODE = A.SERV_PROV_CODE AND b.B1_PER_ID1 = A.B1_PER_ID1 AND b.B1_PER_ID2 = A.B1_PER_ID2 AND b.B1_PER_ID3 = A.B1_PER_ID3) AS z) AS Module
INTO #t
FROM (SELECT A.B1_ALT_ID, A.B1_FILE_DD, A.SERV_PROV_CODE, A.B1_PER_ID1, A.B1_PER_ID2, A.B1_PER_ID3,
             LTRIM(RTRIM(ISNULL(A.B1_APPL_STATUS, ''''))) AS RecordStatus
FROM dbo.B1PERMIT AS A
WHERE A.SERV_PROV_CODE = ''MADISON'' AND A.REC_STATUS = ''A''
  AND A.B1_ALT_ID LIKE ''BLD%''
  AND EXISTS (SELECT 1 FROM dbo.GPROCESS AS G
              WHERE G.SERV_PROV_CODE = A.SERV_PROV_CODE AND G.B1_PER_ID1 = A.B1_PER_ID1
                AND G.B1_PER_ID2 = A.B1_PER_ID2 AND G.B1_PER_ID3 = A.B1_PER_ID3
                AND G.SD_PRO_DES = ''Intake'' AND G.SD_CHK_LV1 = ''Y''
                AND ISNULL(G.SD_CHK_LV2,''N'') <> ''Y'')) AS A
CROSS APPLY (SELECT TOP 1 LTRIM(RTRIM(ISNULL(G.SD_APP_DES, ''''))) AS TaskStatus
    FROM dbo.GPROCESS AS G
    WHERE G.SERV_PROV_CODE = A.SERV_PROV_CODE AND G.B1_PER_ID1 = A.B1_PER_ID1
      AND G.B1_PER_ID2 = A.B1_PER_ID2 AND G.B1_PER_ID3 = A.B1_PER_ID3
      AND G.SD_PRO_DES = ''Intake'' AND G.SD_CHK_LV1 = ''Y''
      AND ISNULL(G.SD_CHK_LV2,''N'') <> ''Y''
    ORDER BY G.G6_STAT_DD DESC, G.SD_STP_NUM DESC) AS it
JOIN dbo.B1PERMIT AS b ON b.SERV_PROV_CODE = A.SERV_PROV_CODE AND b.B1_PER_ID1 = A.B1_PER_ID1 AND b.B1_PER_ID2 = A.B1_PER_ID2 AND b.B1_PER_ID3 = A.B1_PER_ID3
WHERE NOT (it.TaskStatus IN (''Add''''l Info Req''''d'', ''Application Incomplete'') OR A.RecordStatus = ''Additional Info Required'') AND A.RecordStatus = ''Online Submittal'';

SELECT x.Part, x.Item, x.Counted
FROM (
    SELECT ''1 all at Intake, Online Submittal'' AS Part, '''' AS Item, COUNT(*) AS Counted FROM #t
    UNION ALL SELECT ''2 application class'', ISNULL(NULLIF(AppClass, ''''), ''(blank)''), COUNT(*) FROM #t GROUP BY ISNULL(NULLIF(AppClass, ''''), ''(blank)'')
    UNION ALL SELECT ''3 module'', ISNULL(NULLIF(Module, ''''), ''(blank)''), COUNT(*) FROM #t GROUP BY ISNULL(NULLIF(Module, ''''), ''(blank)'')
    UNION ALL SELECT ''4 group / type'', Kind, COUNT(*) FROM #t GROUP BY Kind
    UNION ALL SELECT ''5 number starts with'', Prefix, COUNT(*) FROM #t GROUP BY Prefix
    UNION ALL SELECT ''6 opened'', ISNULL(CONVERT(varchar(7), Filed, 120), ''(no date)''), COUNT(*) FROM #t GROUP BY ISNULL(CONVERT(varchar(7), Filed, 120), ''(no date)'')
    UNION ALL SELECT ''7 without'', ''an active address'', COUNT(*) FROM #t AS t WHERE NOT EXISTS (SELECT 1 FROM dbo.B3ADDRES AS y WHERE y.SERV_PROV_CODE = t.SERV_PROV_CODE AND y.B1_PER_ID1 = t.B1_PER_ID1 AND y.B1_PER_ID2 = t.B1_PER_ID2 AND y.B1_PER_ID3 = t.B1_PER_ID3 AND y.REC_STATUS = ''A'')
    UNION ALL SELECT ''7 without'', ''an active parcel'', COUNT(*) FROM #t AS t WHERE NOT EXISTS (SELECT 1 FROM dbo.B3PARCEL AS r WHERE r.SERV_PROV_CODE = t.SERV_PROV_CODE AND r.B1_PER_ID1 = t.B1_PER_ID1 AND r.B1_PER_ID2 = t.B1_PER_ID2 AND r.B1_PER_ID3 = t.B1_PER_ID3 AND r.REC_STATUS = ''A'')
    UNION ALL SELECT ''8 also has'', ''a Plan or Zoning Review task'', COUNT(*) FROM #t AS t WHERE EXISTS (SELECT 1 FROM dbo.GPROCESS AS g WHERE g.SERV_PROV_CODE = t.SERV_PROV_CODE AND g.B1_PER_ID1 = t.B1_PER_ID1 AND g.B1_PER_ID2 = t.B1_PER_ID2 AND g.B1_PER_ID3 = t.B1_PER_ID3 AND g.SD_PRO_DES IN (''Plan Review'', ''Zoning Review''))
    UNION ALL SELECT ''8 also has'', ''another open task'', COUNT(*) FROM #t AS t WHERE EXISTS (SELECT 1 FROM dbo.GPROCESS AS g WHERE g.SERV_PROV_CODE = t.SERV_PROV_CODE AND g.B1_PER_ID1 = t.B1_PER_ID1 AND g.B1_PER_ID2 = t.B1_PER_ID2 AND g.B1_PER_ID3 = t.B1_PER_ID3 AND g.SD_PRO_DES <> ''Intake'' AND g.SD_CHK_LV1 = ''Y'' AND ISNULL(g.SD_CHK_LV2, ''N'') <> ''Y'')
) AS x
ORDER BY x.Part, x.Counted DESC, x.Item;

DROP TABLE #t;
';
EXEC (@q) AT ERDBPROD;
