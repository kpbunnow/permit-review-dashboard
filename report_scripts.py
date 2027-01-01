"""Fixed text the Permit Review Dashboard server runs, kept out of the server code.

Part of every release (tools/make_release.py VERSION_FILES): serve_dashboard.py
imports it from the same folder. Nothing here is ever read from the shared
drive or any other file at run time - changing what every computer runs
against the report server or the database takes a new release.

  LAND_USE_SQL       the Site Plan (Land Use) report's query on the daily copy
  LAND_USE_LIVE_SQL  Site Plan Review read live through ERDBPROD (6.14)
  ACTIVE_WORKFLOW_SQL the active workflow report's query (ACTIVE_WORKFLOW_SOURCE)
  HISTORIC_SQL       the Historic view's live query (HISTORIC_SOURCE)
  TASKS_SQL          the live workflow-task list (/db/tasks.xml)
  ISSUANCE_SQL       the live permit-issuance queue (/db/issuance.xml)
  INTAKE_SQL         BLD records left at an open Intake task (/db/intake.xml, 6.50)
  CO_SQL             the Certificate of Occupancy tab (/db/certificates.xml, 7.26),
                     with CO_CONTACTS_SQL beside it (7.41)
  HISTORY_SQL        review history for the Metrics panel (/db/history.xml)
  ISSUED_SQL         issued permits not closed (/db/issued.xml, S1, 6.10), with
                     ISSUED_CONTACTS_SQL and ISSUED_INSPECTIONS_SQL beside it
  INSPECTIONS_SQL    one permit's completed inspections (Full details, 6.33)
  ADDRESS_LINE_SQL, BUILDING_PERMIT_SCOPE_SQL and the *_CANDIDATE_FROM_SQL
                     fragments  text shared by several queries and their probes
  DB_PROBES          read-only checks for --diagnose --database (one number each)
  PS_FETCH_SCRIPT, PS_SQL_SCRIPT, PS_SQL_WORKER_SCRIPT, PS_DB_PROBE_SCRIPT
                     the PowerShell, kept in report_powershell.py since 6.54
                     and re-exported here
  remote_batch()     wraps ordinary T-SQL as one batch run on a linked server
  remote_count()     the count-only probe of a shared candidate FROM ... WHERE
  report_server_reason()  the report server's own explanation from an error page

Standard library only. The PowerShell must stay ASCII-only Windows PowerShell
5.1 syntax (tests/test_land_use_database.py and tests/test_server.py check).
"""

import re

# The PowerShell scripts live in their own file (6.54), shipped beside this one;
# they are fixed text too. Re-exported so serve_dashboard.py and the tests keep
# reading report_scripts.PS_*.
import report_powershell

PS_FETCH_SCRIPT = report_powershell.PS_FETCH_SCRIPT
PS_SQL_SCRIPT = report_powershell.PS_SQL_SCRIPT
PS_DB_PROBE_SCRIPT = report_powershell.PS_DB_PROBE_SCRIPT
PS_SQL_WORKER_SCRIPT = report_powershell.PS_SQL_WORKER_SCRIPT

# The linked server live Accela is read through (EXEC ... AT runs a batch
# there; OPENQUERY's 8,000-character limit does not apply).
LIVE_LINK = "ERDBPROD"


def remote_text(sql):
    """Ordinary T-SQL as the body of an N'...' literal: every quote doubled."""
    return sql.replace("'", "''")


def remote_batch(sql, link=LIVE_LINK, params=()):
    """One fixed batch run on a linked server, written as ordinary T-SQL.

    Roadmap DEV2 (6.28): queries are authored as the text SQL Server runs,
    and the quoting is generated here. Until 6.26 each remote batch was
    hand-written inside N'...' with every quote doubled; one undoubled quote
    in a comment broke the issued query on the city PC (6.12). The output is
    byte-for-byte what the hand-doubled text was (tests/test_remote_sql.py).
    `params` names the bound @p_ values a parameterized query passes on, in
    the order of its "?" markers (source_requests.binding_problems checks it).
    """
    args = "".join(", " + name for name in params)
    return "\nDECLARE @q nvarchar(max) = N'" + remote_text(sql) + "';\nEXEC (@q" + args + ") AT " + link + ";\n"


def remote_count(sql, link=LIVE_LINK):
    """The count-only probe EXEC ('SELECT COUNT_BIG(*) <sql>') AT <link>, for
    a shared candidate FROM ... WHERE (or any SQL after SELECT COUNT_BIG(*))."""
    return "EXEC ('SELECT COUNT_BIG(*) " + remote_text(sql) + "') AT " + link

# Based on the report's query from the Land Use Active Workflow Tasks .rdl
# (dataset ActiveTasks, 2026-11-25). It lives HERE, in code shipped with each
# release, not read from the .rdl on the shared drive, so that nobody can
# change what every computer runs against the database by editing a file.
# Change it together with the report. The column aliases are what the
# dashboard reads (56-land-use.js). For strict readiness it also includes inactive unfinished children of an active LM
# Agency Verification parent; mirror that coverage when publishing SSRS.
# The task rows it lists. The db_site_plan probe counts the same text, so the
# count cannot drift from the list.
LAND_USE_WHERE_SQL = r"""WHERE (   wf.RECORD_ID LIKE 'LNDUSE%'
       OR wf.RECORD_ID LIKE 'LNDMAP%'
       OR wf.RECORD_ID LIKE 'LNDMAC%'
       OR wf.RECORD_ID LIKE 'LNDSPR%')
  AND ISNULL(wf.RECORD_STATUS, '') <> 'Closed'
  AND wf.RECORD_OPEN_DATE >= DATEADD(year, -1, CAST(GETDATE() AS date))
  AND wf.RECORD_OPEN_DATE < DATEADD(day, 1, CAST(GETDATE() AS date))
  AND (
        wf.TASK_IS_ACTIVE = 'Y'
        OR (
              wf.[PARENT_TASK#] = 'LM Agency Verification'
          -- Include every reported child, even inactive/unfinished ones:
          -- omitting them could incorrectly imply all agency work is complete.
          AND EXISTS (
                SELECT 1
                FROM dbo.PL_LAND_WORKFLOW AS p
                WHERE p.RECORD_ID      = wf.RECORD_ID
                  AND p.TASK           = 'LM Agency Verification'
                  AND p.TASK_IS_ACTIVE = 'Y'
              )
           )
      )
"""
LAND_USE_SQL = r"""
SELECT
    wf.RECORD_ID                        AS RecordId,
    wf.AGENCY_ID                        AS AgencyId,
    wf.T_ID1                            AS TID1,
    wf.T_ID2                            AS TID2,
    wf.T_ID3                            AS TID3,
    wf.T_ID4                            AS TID4,
    wf.T_ID5                            AS TID5,
    wf.RECORD_TYPE                      AS RecordType,
    bw.B1_WORK_DESC                     AS DetailedDescription,
    wf.RECORD_STATUS                    AS RecordStatus,
    wf.RECORD_OPEN_DATE                 AS RecordOpenDate,
    ad.SiteAddress                      AS SiteAddress,
    LTRIM(RTRIM(ISNULL(lu.CONTACT_RespParty_FirstName, '') + ' '
              + ISNULL(lu.CONTACT_RespParty_LastName,  ''))) AS RespPartyName,
    lu.CONTACT_RespParty_OrgName        AS RespPartyOrg,
    lu.CONTACT_RespParty_Email          AS RespPartyEmail,
    LTRIM(RTRIM(ISNULL(lu.CONTACT_Applicant_FirstName, '') + ' '
              + ISNULL(lu.CONTACT_Applicant_LastName,  ''))) AS ApplicantName,
    lu.CONTACT_Applicant_OrgName        AS ApplicantOrg,
    lu.CONTACT_Applicant_Email          AS ApplicantEmail,
    CASE
        WHEN wf.[PARENT_TASK#] = 'LM Agency Verification'
             THEN 'LM Agency Verification Subtask'
        ELSE 'Other Active Task'
    END                                 AS RowSource,
    wf.[PARENT_TASK#]                   AS ParentTask,
    wf.TASK                             AS Task,
    wf.STATUS                           AS TaskStatus,
    wf.TASK_IS_ACTIVE                   AS IsActive,
    wf.TASK_IS_COMPLETE                 AS IsComplete,
    wf.[ACTION_BY_NAME_FML#]            AS ActionBy,
    wf.ACTION_BY_DEPT                   AS ActionByDept,
    wf.[ASSIGNED_NAME_FML#]             AS AssignedTo,
    wf.ASSIGNED_DEPT                    AS AssignedDept,
    wf.DATE_ASSIGNED                    AS DateAssigned,
    wf.DATE_STATUS                      AS DateStatus,
    wf.COMMENTS                         AS Comments
FROM dbo.PL_LAND_WORKFLOW AS wf
LEFT JOIN dbo.PL_LNDUSE AS lu
       ON lu.RECORD_RecordID = wf.RECORD_ID
LEFT JOIN dbo.BWORKDES AS bw                       -- Detailed Description (B1_WORK_DESC)
       ON  bw.SERV_PROV_CODE = wf.AGENCY_ID
       AND bw.B1_PER_ID1     = wf.T_ID1
       AND bw.B1_PER_ID2     = wf.T_ID2
       AND bw.B1_PER_ID3     = wf.T_ID3
OUTER APPLY (
    -- Site address built from B3ADDRES, primary address first (one row per record)
    SELECT TOP 1 LTRIM(RTRIM(
        ISNULL(RTRIM(CAST(y.B1_HSE_NBR_START AS CHAR)), '') +
        (CASE WHEN ISNULL(y.B1_HSE_FRAC_NBR_START, '') <> '' THEN ' ' + y.B1_HSE_FRAC_NBR_START ELSE '' END) +
        (CASE WHEN ISNULL(y.B1_STR_DIR, '')            <> '' THEN ' ' + y.B1_STR_DIR            ELSE '' END) +
        (CASE WHEN ISNULL(y.B1_STR_NAME, '')           <> '' THEN ' ' + y.B1_STR_NAME           ELSE '' END) +
        (CASE WHEN ISNULL(y.B1_STR_SUFFIX, '')         <> '' THEN ' ' + y.B1_STR_SUFFIX         ELSE '' END) +
        (CASE WHEN ISNULL(y.B1_STR_SUFFIX_DIR, '')     <> '' THEN ' ' + y.B1_STR_SUFFIX_DIR     ELSE '' END) +
        (CASE WHEN ISNULL(y.B1_UNIT_TYPE, '') = '' AND ISNULL(y.B1_UNIT_START, '') <> ''
              THEN ', #' + y.B1_UNIT_START ELSE '' END) +
        (CASE WHEN ISNULL(y.B1_UNIT_TYPE, '') <> ''
              THEN ', ' + y.B1_UNIT_TYPE + ' ' + ISNULL(y.B1_UNIT_START, '') ELSE '' END) +
        (CASE WHEN ISNULL(y.B1_SITUS_CITY, '')  = '' THEN '' ELSE ', ' + y.B1_SITUS_CITY  END) +
        (CASE WHEN ISNULL(y.B1_SITUS_STATE, '') = '' THEN '' ELSE ', ' + y.B1_SITUS_STATE END) +
        ' ' + ISNULL(y.B1_SITUS_ZIP, '')
    )) AS SiteAddress
    FROM dbo.B3ADDRES AS y
    WHERE y.SERV_PROV_CODE = wf.AGENCY_ID
      AND y.B1_PER_ID1     = wf.T_ID1
      AND y.B1_PER_ID2     = wf.T_ID2
      AND y.B1_PER_ID3     = wf.T_ID3
      AND y.REC_STATUS     = 'A'
    ORDER BY ISNULL(NULLIF(y.B1_PRIMARY_ADDR_FLG, ''), 'N') DESC,
             y.B1_ADDRESS_NBR
) AS ad
""" + LAND_USE_WHERE_SQL + r"""ORDER BY wf.RECORD_ID, TRY_CAST(wf.STEPORDER AS bigint), wf.[PARENT_TASK#], wf.TASK;
"""


# Site Plan Review read LIVE from Accela through ERDBPROD (6.14), the route
# Historic, Assignments, Issuance and Issued permits take. LAND_USE_SQL above
# reads the PL_LAND_WORKFLOW / PL_LNDUSE reporting views, which exist only in
# the AccelaReporting daily copy, so Site Plan ran a day behind. This query
# rebuilds the same columns from the base tables. Every mapping was checked
# on the city PC (December 9) against the daily copy, where the views and the
# base tables are copied together: 479 task rows, all found by their key and
# 0 mismatches on every column, contacts included. The mapping:
#   task key (T_ID4 / T_ID5)   GPROCESS.RELATION_SEQ_ID / SD_STP_NUM
#   task, status, flags, dates, comments   GPROCESS (as TASKS_SQL)
#   assigned / action-by names and depts   ASGN_* / GA_* + G3DPTTYP (as TASKS_SQL)
#   parent task                GPROCESS_GROUP.PARENTTASKNAME (as TASKS_SQL)
#   record id, status, opened  B1PERMIT.B1_ALT_ID, B1_APPL_STATUS, B1_FILE_DD
#   record type                B1PERMIT.B1_APP_TYPE_ALIAS (the display name)
#   applicant / resp. party    B3CONTACT by B1_CONTACT_TYPE ''Applicant'' /
#                              ''Responsible Party''; of two, the one Accela
#                              marks primary (B1_FLAG Y), as PL_LNDUSE shows
#                              (7.59: a count on December 27, 2026 found one
#                              record of each kind where we took the first)
# Differences from LAND_USE_SQL, to be seen in acceptance:
#   - Contacts come for every Site Plan record. PL_LNDUSE covers only some
#     record types, so the daily-copy query showed no contact for the others.
#   - Until 7.54 tasks here were in workflow order (GPROCESS.SD_PRO_ORD) and
#     in LAND_USE_SQL by name: the view's STEPORDER is that number as 15
#     digits, which TRY_CAST(... AS int) turned into NULL. Both are in
#     workflow order now (D-20; AS bigint).
# Same aliases as LAND_USE_SQL, so the page reads both alike. Read-only; no
# temporary tables. Written as the text SQL Server runs; remote_batch generates the quoting (6.28).
LAND_USE_LIVE_CANDIDATE_FROM_SQL = r"""FROM dbo.B1PERMIT AS A
JOIN dbo.GPROCESS AS G
  ON G.SERV_PROV_CODE = A.SERV_PROV_CODE AND G.B1_PER_ID1 = A.B1_PER_ID1
 AND G.B1_PER_ID2 = A.B1_PER_ID2 AND G.B1_PER_ID3 = A.B1_PER_ID3
OUTER APPLY (SELECT CASE WHEN MIN(x.PARENTTASKNAME) = MAX(x.PARENTTASKNAME) THEN MAX(x.PARENTTASKNAME) END AS PARENT
    FROM dbo.GPROCESS_GROUP AS x
    WHERE x.SERV_PROV_CODE = G.SERV_PROV_CODE AND x.B1_PER_ID1 = G.B1_PER_ID1
      AND x.B1_PER_ID2 = G.B1_PER_ID2 AND x.B1_PER_ID3 = G.B1_PER_ID3
      AND x.RELATION_SEQ_ID = G.RELATION_SEQ_ID) AS PG
WHERE A.SERV_PROV_CODE = 'MADISON' AND A.REC_STATUS = 'A'
  AND (A.B1_ALT_ID LIKE 'LNDUSE%' OR A.B1_ALT_ID LIKE 'LNDMAP%'
       OR A.B1_ALT_ID LIKE 'LNDMAC%' OR A.B1_ALT_ID LIKE 'LNDSPR%')
  AND ISNULL(A.B1_APPL_STATUS,'') <> 'Closed'
  AND A.B1_FILE_DD >= DATEADD(year, -1, CAST(GETDATE() AS date))
  AND A.B1_FILE_DD < DATEADD(day, 1, CAST(GETDATE() AS date))
  AND (G.SD_CHK_LV1 = 'Y'
       OR (PG.PARENT = 'LM Agency Verification'
           AND EXISTS (SELECT 1 FROM dbo.GPROCESS AS P
                       WHERE P.SERV_PROV_CODE = A.SERV_PROV_CODE AND P.B1_PER_ID1 = A.B1_PER_ID1
                         AND P.B1_PER_ID2 = A.B1_PER_ID2 AND P.B1_PER_ID3 = A.B1_PER_ID3
                         AND P.SD_PRO_DES = 'LM Agency Verification' AND P.SD_CHK_LV1 = 'Y')))"""

LAND_USE_LIVE_SQL = remote_batch(r"""
SET NOCOUNT ON;

SELECT T.B1_ALT_ID AS RecordId, T.SERV_PROV_CODE AS AgencyId,
       T.B1_PER_ID1 AS TID1, T.B1_PER_ID2 AS TID2, T.B1_PER_ID3 AS TID3,
       CONVERT(varchar(30), T.RELATION_SEQ_ID) AS TID4, CONVERT(varchar(30), T.SD_STP_NUM) AS TID5,
       T.B1_APP_TYPE_ALIAS AS RecordType, BW.B1_WORK_DESC AS DetailedDescription,
       T.B1_APPL_STATUS AS RecordStatus, T.B1_FILE_DD AS RecordOpenDate, ad.SiteAddress AS SiteAddress,
       LTRIM(RTRIM(ISNULL(rp.B1_FNAME,'') + ' ' + ISNULL(rp.B1_LNAME,''))) AS RespPartyName,
       rp.B1_BUSINESS_NAME AS RespPartyOrg, rp.B1_EMAIL AS RespPartyEmail,
       LTRIM(RTRIM(ISNULL(ap.B1_FNAME,'') + ' ' + ISNULL(ap.B1_LNAME,''))) AS ApplicantName,
       ap.B1_BUSINESS_NAME AS ApplicantOrg, ap.B1_EMAIL AS ApplicantEmail,
       CASE WHEN T.PARENT = 'LM Agency Verification' THEN 'LM Agency Verification Subtask'
            ELSE 'Other Active Task' END AS RowSource,
       T.PARENT AS ParentTask, T.SD_PRO_DES AS Task, T.SD_APP_DES AS TaskStatus,
       T.SD_CHK_LV1 AS IsActive, T.SD_CHK_LV2 AS IsComplete,
       LTRIM(RTRIM(ISNULL(T.GA_FNAME,'') + ' ' + CASE WHEN NULLIF(T.GA_MNAME,'') IS NOT NULL
             THEN T.GA_MNAME + ' ' ELSE '' END + ISNULL(T.GA_LNAME,''))) AS ActionBy,
       D2.R3_DEPTNAME AS ActionByDept,
       LTRIM(RTRIM(ISNULL(T.ASGN_FNAME,'') + ' ' + CASE WHEN NULLIF(T.ASGN_MNAME,'') IS NOT NULL
             THEN T.ASGN_MNAME + ' ' ELSE '' END + ISNULL(T.ASGN_LNAME,''))) AS AssignedTo,
       D1.R3_DEPTNAME AS AssignedDept,
       T.G6_ASGN_DD AS DateAssigned, T.G6_STAT_DD AS DateStatus, T.SD_COMMENT AS Comments
FROM (SELECT A.SERV_PROV_CODE, A.B1_PER_ID1, A.B1_PER_ID2, A.B1_PER_ID3, A.B1_ALT_ID,
             A.B1_APP_TYPE_ALIAS, A.B1_APPL_STATUS, A.B1_FILE_DD,
             G.RELATION_SEQ_ID, G.SD_STP_NUM, G.SD_PRO_ORD, G.SD_PRO_DES, G.SD_APP_DES,
             G.SD_CHK_LV1, G.SD_CHK_LV2, G.G6_STAT_DD, G.G6_ASGN_DD, G.SD_COMMENT,
             G.ASGN_FNAME, G.ASGN_MNAME, G.ASGN_LNAME, G.GA_FNAME, G.GA_MNAME, G.GA_LNAME,
             G.ASGN_AGENCY_CODE, G.ASGN_BUREAU_CODE, G.ASGN_DIVISION_CODE, G.ASGN_SECTION_CODE,
             G.ASGN_GROUP_CODE, G.ASGN_OFFICE_CODE,
             G.SD_AGENCY_CODE, G.SD_BUREAU_CODE, G.SD_DIVISION_CODE, G.SD_SECTION_CODE,
             G.SD_GROUP_CODE, G.SD_OFFICE_CODE, PG.PARENT
/* LAND_USE_LIVE_CANDIDATES */) AS T
LEFT JOIN dbo.G3DPTTYP AS D1
  ON D1.SERV_PROV_CODE = T.SERV_PROV_CODE AND D1.R3_AGENCY_CODE = T.ASGN_AGENCY_CODE
 AND D1.R3_BUREAU_CODE = T.ASGN_BUREAU_CODE AND D1.R3_DIVISION_CODE = T.ASGN_DIVISION_CODE
 AND D1.R3_SECTION_CODE = T.ASGN_SECTION_CODE AND D1.R3_GROUP_CODE = T.ASGN_GROUP_CODE
 AND D1.R3_OFFICE_CODE = T.ASGN_OFFICE_CODE
LEFT JOIN dbo.G3DPTTYP AS D2
  ON D2.SERV_PROV_CODE = T.SERV_PROV_CODE AND D2.R3_AGENCY_CODE = T.SD_AGENCY_CODE
 AND D2.R3_BUREAU_CODE = T.SD_BUREAU_CODE AND D2.R3_DIVISION_CODE = T.SD_DIVISION_CODE
 AND D2.R3_SECTION_CODE = T.SD_SECTION_CODE AND D2.R3_GROUP_CODE = T.SD_GROUP_CODE
 AND D2.R3_OFFICE_CODE = T.SD_OFFICE_CODE
LEFT JOIN dbo.BWORKDES AS BW
  ON BW.SERV_PROV_CODE = T.SERV_PROV_CODE AND BW.B1_PER_ID1 = T.B1_PER_ID1
 AND BW.B1_PER_ID2 = T.B1_PER_ID2 AND BW.B1_PER_ID3 = T.B1_PER_ID3
OUTER APPLY (   -- site address, primary first, with city, state and zip (as LAND_USE_SQL)
    SELECT TOP 1 LTRIM(RTRIM(
        ISNULL(RTRIM(CAST(y.B1_HSE_NBR_START AS CHAR)), '') +
        (CASE WHEN ISNULL(y.B1_HSE_FRAC_NBR_START, '') <> '' THEN ' ' + y.B1_HSE_FRAC_NBR_START ELSE '' END) +
        (CASE WHEN ISNULL(y.B1_STR_DIR, '')            <> '' THEN ' ' + y.B1_STR_DIR            ELSE '' END) +
        (CASE WHEN ISNULL(y.B1_STR_NAME, '')           <> '' THEN ' ' + y.B1_STR_NAME           ELSE '' END) +
        (CASE WHEN ISNULL(y.B1_STR_SUFFIX, '')         <> '' THEN ' ' + y.B1_STR_SUFFIX         ELSE '' END) +
        (CASE WHEN ISNULL(y.B1_STR_SUFFIX_DIR, '')     <> '' THEN ' ' + y.B1_STR_SUFFIX_DIR     ELSE '' END) +
        (CASE WHEN ISNULL(y.B1_UNIT_TYPE, '') = '' AND ISNULL(y.B1_UNIT_START, '') <> ''
              THEN ', #' + y.B1_UNIT_START ELSE '' END) +
        (CASE WHEN ISNULL(y.B1_UNIT_TYPE, '') <> ''
              THEN ', ' + y.B1_UNIT_TYPE + ' ' + ISNULL(y.B1_UNIT_START, '') ELSE '' END) +
        (CASE WHEN ISNULL(y.B1_SITUS_CITY, '')  = '' THEN '' ELSE ', ' + y.B1_SITUS_CITY  END) +
        (CASE WHEN ISNULL(y.B1_SITUS_STATE, '') = '' THEN '' ELSE ', ' + y.B1_SITUS_STATE END) +
        ' ' + ISNULL(y.B1_SITUS_ZIP, '')
    )) AS SiteAddress
    FROM dbo.B3ADDRES AS y
    WHERE y.SERV_PROV_CODE = T.SERV_PROV_CODE AND y.B1_PER_ID1 = T.B1_PER_ID1
      AND y.B1_PER_ID2 = T.B1_PER_ID2 AND y.B1_PER_ID3 = T.B1_PER_ID3 AND y.REC_STATUS = 'A'
    ORDER BY ISNULL(NULLIF(y.B1_PRIMARY_ADDR_FLG, ''), 'N') DESC, y.B1_ADDRESS_NBR
) AS ad
OUTER APPLY (SELECT TOP 1 c.B1_FNAME, c.B1_LNAME, c.B1_BUSINESS_NAME, c.B1_EMAIL
    FROM dbo.B3CONTACT AS c
    WHERE c.SERV_PROV_CODE = T.SERV_PROV_CODE AND c.B1_PER_ID1 = T.B1_PER_ID1
      AND c.B1_PER_ID2 = T.B1_PER_ID2 AND c.B1_PER_ID3 = T.B1_PER_ID3
      AND c.B1_CONTACT_TYPE = 'Applicant' AND c.REC_STATUS = 'A'
    ORDER BY CASE WHEN c.B1_FLAG = 'Y' THEN 0 ELSE 1 END, c.B1_CONTACT_NBR) AS ap
OUTER APPLY (SELECT TOP 1 c.B1_FNAME, c.B1_LNAME, c.B1_BUSINESS_NAME, c.B1_EMAIL
    FROM dbo.B3CONTACT AS c
    WHERE c.SERV_PROV_CODE = T.SERV_PROV_CODE AND c.B1_PER_ID1 = T.B1_PER_ID1
      AND c.B1_PER_ID2 = T.B1_PER_ID2 AND c.B1_PER_ID3 = T.B1_PER_ID3
      AND c.B1_CONTACT_TYPE = 'Responsible Party' AND c.REC_STATUS = 'A'
    ORDER BY CASE WHEN c.B1_FLAG = 'Y' THEN 0 ELSE 1 END, c.B1_CONTACT_NBR) AS rp
ORDER BY T.B1_ALT_ID, T.SD_PRO_ORD, T.PARENT, T.SD_PRO_DES;
""".replace("/* LAND_USE_LIVE_CANDIDATES */", LAND_USE_LIVE_CANDIDATE_FROM_SQL))

# The active workflow report's own query (Permit_Active_Workflow.rdl, dataset
# on /AccelaReporting, December 2026), minus its RecordURL column, which the
# dashboard builds itself (40-accela.js). The report is a plain SELECT of this
# view, so reading the view directly returns the same permits and values; the
# column names are the XML attribute names the page reads (50-xml-ingest.js).
# Used only when ACTIVE_WORKFLOW_SOURCE (serve_dashboard.py) says so. Change it
# together with the report.
ACTIVE_WORKFLOW_SQL = r"""
SELECT w.[RECORD_ID]
      ,w.[T_ID1]
      ,w.[T_ID2]
      ,w.[T_ID3]
      ,w.[ADDR_LINE]
      ,w.[DESCRIPTION]
      ,w.[ASI_CONTACT_PERSON]
      ,w.[ASI_TELEPHONE_NUMBER]
      ,w.[ASI_EMAIL]
      ,w.[BALANCE_DUE]
      ,w.[ACTIVE_WORKFLOW]
      ,w.[Intake_STATUS_DATE]
      ,w.[PlanReview_ACTION_BY_NAME_FML]
      ,w.[PlanReview_STATUS]
      ,w.[PlanReview_COMMENTS]
      ,w.[PlanReview_STATUS_DATE]
      ,w.[ZoningReview_ACTION_BY_NAME_FML]
      ,w.[ZoningReview_STATUS]
      ,w.[ZoningReview_COMMENTS]
      ,w.[ZoningReview_STATUS_DATE]
      ,w.[Prof_Business_Name]
      ,w.[Prof_Phone1]
      ,w.[Prof_Email]
  FROM dbo.BI_PERMIT_ACTIVE_WORKFLOW AS w;
"""

# The street line of a record's primary address (replaces Accela's
# FN_GET_ADDRESS_INFO), shared by the linked queries below through their
# /* ADDRESS_LINE */ placeholder: the body of an OUTER APPLY that reads the
# record as alias A. Plain SQL, like the candidate fragments.
ADDRESS_LINE_SQL = """    SELECT TOP 1 UPPER(LTRIM(
             ISNULL(RTRIM(CAST(y.B1_HSE_NBR_START AS CHAR)),'')
           + CASE WHEN ISNULL(y.B1_HSE_FRAC_NBR_START,'') <> '' THEN ' ' + y.B1_HSE_FRAC_NBR_START ELSE '' END
           + CASE WHEN ISNULL(y.B1_STR_DIR,'')            <> '' THEN ' ' + y.B1_STR_DIR            ELSE '' END
           + CASE WHEN ISNULL(y.B1_STR_NAME,'')           <> '' THEN ' ' + y.B1_STR_NAME           ELSE '' END
           + CASE WHEN ISNULL(y.B1_STR_SUFFIX,'')         <> '' THEN ' ' + y.B1_STR_SUFFIX         ELSE '' END
           + CASE WHEN ISNULL(y.B1_STR_SUFFIX_DIR,'')     <> '' THEN ' ' + y.B1_STR_SUFFIX_DIR     ELSE '' END
           + CASE WHEN ISNULL(y.B1_UNIT_TYPE,'') = '' AND ISNULL(y.B1_UNIT_START,'') <> '' THEN ', #' + y.B1_UNIT_START ELSE '' END
           + CASE WHEN ISNULL(y.B1_UNIT_TYPE,'') <> '' THEN ', ' + y.B1_UNIT_TYPE + ' ' + ISNULL(y.B1_UNIT_START,'') ELSE '' END
           )) AS AddrLine
    FROM dbo.B3ADDRES AS y
    WHERE y.SERV_PROV_CODE = A.SERV_PROV_CODE AND y.B1_PER_ID1 = A.B1_PER_ID1
      AND y.B1_PER_ID2 = A.B1_PER_ID2 AND y.B1_PER_ID3 = A.B1_PER_ID3 AND y.REC_STATUS = 'A'
    ORDER BY ISNULL(NULLIF(y.B1_PRIMARY_ADDR_FLG,''),'N') DESC, y.B1_ADDRESS_NBR"""

# The Historic view's query (direct-SQL migration Phase 3, December 2026),
# used only when HISTORIC_SOURCE (serve_dashboard.py) says so. The Historic
# report reads live Accela data, and the AccelaReporting base tables are a
# day-old copy, so this reads live data too: the batch runs ON the Accela-hosted
# database through the ERDBPROD linked server on the same SQL Server
# (EXEC ... AT; OPENQUERY's 8,000-character, one-statement limit would not fit
# it). Step 1 saves the permits Historic lists in a temporary #rp table once;
# step 2 looks up details only for those. Without the temporary table the
# remote side re-ran step 1 for every lookup and timed out after 10 minutes
# (with it: 124 permits in about a second, measured 2026-12-07). Read-only:
# the temporary table is the only thing it creates, and it is dropped.
# Population, as decided with the Historic reviewers (2026-12-07): Landmark
# Review or Local Historic Review active, OR Permit Issuance active with one of
# those reviews Approved, at any age. Column names are CONFIG.HISTORIC.NAMED_COLUMNS.
HISTORIC_SQL = remote_batch(r"""
SET NOCOUNT ON;

-- Step 1: the permits Historic lists, with both review tasks side by side, saved once.
-- Decided 2026-12-07: keep the approved-awaiting-issuance rule with no age limit (old ones handled manually).
-- Population: Landmark Review or Local Historic Review is active, OR Permit Issuance is
-- active and one of those reviews is 'Approved'.
WITH Iss AS (
    SELECT DISTINCT P.SERV_PROV_CODE, P.B1_PER_ID1, P.B1_PER_ID2, P.B1_PER_ID3
    FROM dbo.GPROCESS AS P
    WHERE P.SERV_PROV_CODE = 'MADISON' AND P.SD_PRO_DES = 'Permit Issuance' AND P.SD_CHK_LV1 = 'Y'
),
RT AS (
    SELECT A.SERV_PROV_CODE, A.B1_PER_ID1, A.B1_PER_ID2, A.B1_PER_ID3,
           B.SD_PRO_DES AS TASK, ISNULL(NULLIF(B.SD_CHK_LV1,''),'N') AS IS_ACTIVE,
           ISNULL(NULLIF(B.SD_CHK_LV2,''),'N') AS IS_DONE,
           CASE WHEN iss.B1_PER_ID1 IS NOT NULL THEN 1 ELSE 0 END AS ISS,
           ISNULL(B.GA_FNAME,'') + ' ' + CASE WHEN NULLIF(B.GA_MNAME,'') IS NOT NULL THEN B.GA_MNAME + ' ' ELSE '' END
             + ISNULL(B.GA_LNAME,'') AS BY_NAME,
           B.SD_APP_DES AS STATUS, B.SD_COMMENT AS COMMENTS, B.G6_STAT_DD AS DT,
           ROW_NUMBER() OVER (PARTITION BY A.SERV_PROV_CODE, A.B1_PER_ID1, A.B1_PER_ID2, A.B1_PER_ID3, B.SD_PRO_DES
                              ORDER BY CASE WHEN B.SD_CHK_LV1 = 'Y' THEN 0 ELSE 1 END, B.G6_STAT_DD DESC) AS rn
    FROM dbo.B1PERMIT AS A
    JOIN dbo.GPROCESS AS B
      ON A.SERV_PROV_CODE = B.SERV_PROV_CODE AND A.B1_PER_ID1 = B.B1_PER_ID1
     AND A.B1_PER_ID2 = B.B1_PER_ID2 AND A.B1_PER_ID3 = B.B1_PER_ID3
    LEFT JOIN Iss AS iss
      ON iss.SERV_PROV_CODE = A.SERV_PROV_CODE AND iss.B1_PER_ID1 = A.B1_PER_ID1
     AND iss.B1_PER_ID2 = A.B1_PER_ID2 AND iss.B1_PER_ID3 = A.B1_PER_ID3
    WHERE A.SERV_PROV_CODE = 'MADISON' AND A.REC_STATUS = 'A'
      AND A.B1_PER_GROUP = 'Permitting' AND A.B1_PER_TYPE IN ('Building','Zoning')
      AND (A.B1_APPL_STATUS NOT IN ('VOID','VOIDED') OR A.B1_APPL_STATUS IS NULL)
      AND (A.B1_APPL_CLASS = 'COMPLETE' OR NULLIF(A.B1_APPL_CLASS,'') IS NULL)
      AND B.SD_PRO_DES IN ('Landmark Review','Local Historic Review')
      AND (B.SD_CHK_LV1 = 'Y' OR iss.B1_PER_ID1 IS NOT NULL)
)
SELECT SERV_PROV_CODE, B1_PER_ID1, B1_PER_ID2, B1_PER_ID3,
       MAX(CASE WHEN TASK = 'Landmark Review'       THEN BY_NAME  END) AS L_BY,
       MAX(CASE WHEN TASK = 'Landmark Review'       THEN STATUS   END) AS L_ST,
       MAX(CASE WHEN TASK = 'Landmark Review'       THEN COMMENTS END) AS L_CM,
       MAX(CASE WHEN TASK = 'Landmark Review'       THEN DT       END) AS L_DT,
       MAX(CASE WHEN TASK = 'Local Historic Review' THEN BY_NAME  END) AS H_BY,
       MAX(CASE WHEN TASK = 'Local Historic Review' THEN STATUS   END) AS H_ST,
       MAX(CASE WHEN TASK = 'Local Historic Review' THEN COMMENTS END) AS H_CM,
       MAX(CASE WHEN TASK = 'Local Historic Review' THEN DT       END) AS H_DT,
       -- Explicit workflow flags per task (roadmap A2): NULL = the task is not on the
       -- permit (or not listed), Y/N = SD_CHK_LV1 active / SD_CHK_LV2 complete. The page
       -- reads presence from these, never from blank reviewer/status/comments.
       MAX(CASE WHEN TASK = 'Landmark Review'       THEN IS_ACTIVE END) AS L_ACT,
       MAX(CASE WHEN TASK = 'Landmark Review'       THEN IS_DONE   END) AS L_DONE,
       MAX(CASE WHEN TASK = 'Local Historic Review' THEN IS_ACTIVE END) AS H_ACT,
       MAX(CASE WHEN TASK = 'Local Historic Review' THEN IS_DONE   END) AS H_DONE
INTO #rp
FROM RT
WHERE rn = 1
GROUP BY SERV_PROV_CODE, B1_PER_ID1, B1_PER_ID2, B1_PER_ID3
HAVING MAX(CASE WHEN IS_ACTIVE = 'Y' THEN 1 ELSE 0 END) = 1
    OR (MAX(ISS) = 1 AND MAX(CASE WHEN STATUS = 'Approved' THEN 1 ELSE 0 END) = 1);

CREATE CLUSTERED INDEX ix_rp ON #rp (SERV_PROV_CODE, B1_PER_ID1, B1_PER_ID2, B1_PER_ID3);

-- Step 2: details, looked up only for the permits saved in #rp. Columns are named the way
-- the dashboard reads them (CONFIG.HISTORIC.NAMED_COLUMNS). One row per permit.
WITH ATK AS (   -- every active task on the permit, comma-separated
    SELECT g.SERV_PROV_CODE, g.B1_PER_ID1, g.B1_PER_ID2, g.B1_PER_ID3,
           STRING_AGG(g.SD_PRO_DES, ', ') WITHIN GROUP (ORDER BY g.SD_PRO_DES) AS TASKS
    FROM (SELECT DISTINCT b.SERV_PROV_CODE, b.B1_PER_ID1, b.B1_PER_ID2, b.B1_PER_ID3, b.SD_PRO_DES
          FROM dbo.GPROCESS AS b
          JOIN #rp AS k ON k.SERV_PROV_CODE = b.SERV_PROV_CODE AND k.B1_PER_ID1 = b.B1_PER_ID1
                       AND k.B1_PER_ID2 = b.B1_PER_ID2 AND k.B1_PER_ID3 = b.B1_PER_ID3
          WHERE b.SD_CHK_LV1 = 'Y') AS g
    GROUP BY g.SERV_PROV_CODE, g.B1_PER_ID1, g.B1_PER_ID2, g.B1_PER_ID3
),
INK AS (        -- latest Intake status date
    SELECT h.SERV_PROV_CODE, h.B1_PER_ID1, h.B1_PER_ID2, h.B1_PER_ID3, MAX(h.SD_APP_DD) AS DT
    FROM dbo.GPROCESS_HISTORY AS h
    JOIN #rp AS k ON k.SERV_PROV_CODE = h.SERV_PROV_CODE AND k.B1_PER_ID1 = h.B1_PER_ID1
                 AND k.B1_PER_ID2 = h.B1_PER_ID2 AND k.B1_PER_ID3 = h.B1_PER_ID3
    WHERE h.REC_STATUS = 'A' AND h.SD_PRO_DES = 'Intake'
    GROUP BY h.SERV_PROV_CODE, h.B1_PER_ID1, h.B1_PER_ID2, h.B1_PER_ID3
),
PR AS (         -- licensed professional, primary first
    SELECT c.SERV_PROV_CODE, c.B1_PER_ID1, c.B1_PER_ID2, c.B1_PER_ID3,
           c.B1_BUS_NAME AS NM, c.B1_PHONE1 AS PH, c.B1_EMAIL AS EM,
           ROW_NUMBER() OVER (PARTITION BY c.SERV_PROV_CODE, c.B1_PER_ID1, c.B1_PER_ID2, c.B1_PER_ID3
                              ORDER BY CASE WHEN COALESCE(NULLIF(c.B1_PRINT_FLAG,''),'N') = 'Y' THEN 0 ELSE 1 END,
                                       c.B1_BUS_NAME) AS rn
    FROM dbo.B3CONTRA AS c
    JOIN #rp AS k ON k.SERV_PROV_CODE = c.SERV_PROV_CODE AND k.B1_PER_ID1 = c.B1_PER_ID1
                 AND k.B1_PER_ID2 = c.B1_PER_ID2 AND k.B1_PER_ID3 = c.B1_PER_ID3
),
AC AS (         -- application contact (custom fields; FN_GET_APP_SPEC_INFO is not used)
    SELECT c.SERV_PROV_CODE, c.B1_PER_ID1, c.B1_PER_ID2, c.B1_PER_ID3,
           MAX(CASE WHEN c.B1_CHECKBOX_DESC = 'Contact Person'   THEN c.B1_CHECKLIST_COMMENT END) AS NM,
           MAX(CASE WHEN c.B1_CHECKBOX_DESC = 'Telephone Number' THEN c.B1_CHECKLIST_COMMENT END) AS PH,
           MAX(CASE WHEN c.B1_CHECKBOX_DESC = 'Email'            THEN c.B1_CHECKLIST_COMMENT END) AS EM
    FROM dbo.BCHCKBOX AS c
    JOIN #rp AS k ON k.SERV_PROV_CODE = c.SERV_PROV_CODE AND k.B1_PER_ID1 = c.B1_PER_ID1
                 AND k.B1_PER_ID2 = c.B1_PER_ID2 AND k.B1_PER_ID3 = c.B1_PER_ID3
    WHERE c.REC_STATUS = 'A' AND c.B1_CHECKBOX_DESC IN ('Contact Person','Telephone Number','Email')
    GROUP BY c.SERV_PROV_CODE, c.B1_PER_ID1, c.B1_PER_ID2, c.B1_PER_ID3
)
SELECT A.B1_ALT_ID AS RecordID, ad.AddrLine AS Address, ISNULL(pa.Dist,'') AS District,
       CASE pa.LM WHEN 'L' THEN 'Landmark' WHEN 'A' THEN 'Adjacent to Landmark' ELSE ISNULL(pa.LM,'') END AS Designation,
       BW.B1_WORK_DESC AS Description,
       ac.NM AS DesignerName, ac.PH AS DesignerPhone, ac.EM AS DesignerEmail,
       D.BALANCE AS Balance, atk.TASKS AS Tasks, ink.DT AS IntakeDate,
       rp.L_BY AS LandmarkReviewer, rp.L_ST AS LandmarkStatus, rp.L_CM AS LandmarkComments, rp.L_DT AS LandmarkStatusDate,
       rp.H_BY AS HistoricReviewer, rp.H_ST AS HistoricStatus, rp.H_CM AS HistoricComments, rp.H_DT AS HistoricStatusDate,
       rp.L_ACT AS LandmarkActive, rp.L_DONE AS LandmarkComplete,
       rp.H_ACT AS HistoricActive, rp.H_DONE AS HistoricComplete,
       pr.NM AS ContractorName, pr.PH AS ContractorPhone, pr.EM AS ContractorEmail,
       A.B1_PER_ID1 AS AccelaID1, A.B1_PER_ID2 AS AccelaID2, A.B1_PER_ID3 AS AccelaID3
FROM #rp AS rp
JOIN dbo.B1PERMIT AS A
  ON A.SERV_PROV_CODE = rp.SERV_PROV_CODE AND A.B1_PER_ID1 = rp.B1_PER_ID1
 AND A.B1_PER_ID2 = rp.B1_PER_ID2 AND A.B1_PER_ID3 = rp.B1_PER_ID3
JOIN dbo.BPERMIT_DETAIL AS D
  ON D.SERV_PROV_CODE = A.SERV_PROV_CODE AND D.B1_PER_ID1 = A.B1_PER_ID1
 AND D.B1_PER_ID2 = A.B1_PER_ID2 AND D.B1_PER_ID3 = A.B1_PER_ID3
LEFT JOIN dbo.BWORKDES AS BW
  ON BW.SERV_PROV_CODE = A.SERV_PROV_CODE AND BW.B1_PER_ID1 = A.B1_PER_ID1
 AND BW.B1_PER_ID2 = A.B1_PER_ID2 AND BW.B1_PER_ID3 = A.B1_PER_ID3
LEFT JOIN ATK AS atk ON atk.SERV_PROV_CODE = A.SERV_PROV_CODE AND atk.B1_PER_ID1 = A.B1_PER_ID1
                    AND atk.B1_PER_ID2 = A.B1_PER_ID2 AND atk.B1_PER_ID3 = A.B1_PER_ID3
LEFT JOIN INK AS ink ON ink.SERV_PROV_CODE = A.SERV_PROV_CODE AND ink.B1_PER_ID1 = A.B1_PER_ID1
                    AND ink.B1_PER_ID2 = A.B1_PER_ID2 AND ink.B1_PER_ID3 = A.B1_PER_ID3
LEFT JOIN PR AS pr ON pr.SERV_PROV_CODE = A.SERV_PROV_CODE AND pr.B1_PER_ID1 = A.B1_PER_ID1
                  AND pr.B1_PER_ID2 = A.B1_PER_ID2 AND pr.B1_PER_ID3 = A.B1_PER_ID3 AND pr.rn = 1
LEFT JOIN AC AS ac ON ac.SERV_PROV_CODE = A.SERV_PROV_CODE AND ac.B1_PER_ID1 = A.B1_PER_ID1
                  AND ac.B1_PER_ID2 = A.B1_PER_ID2 AND ac.B1_PER_ID3 = A.B1_PER_ID3
OUTER APPLY (   -- street line, primary address first (replaces FN_GET_ADDRESS_INFO)
/* ADDRESS_LINE */
) AS ad
OUTER APPLY (   -- Local Historic District and Landmark: ADDRESS attributes (Landmark join fixed)
    SELECT TOP 1 a1.L1_ATTRIBUTE_VALUE AS Dist, a2.L1_ATTRIBUTE_VALUE AS LM
    FROM dbo.B3ADDRES AS ba
    JOIN dbo.XPARADDR AS x
      ON x.L1_ADDRESS_NBR = ba.L1_ADDRESS_NBR AND x.SOURCE_SEQ_NBR = 155 AND x.REC_STATUS = 'A'
    LEFT JOIN dbo.L3APO_ATTRIBUTE AS a1
      ON CAST(x.L1_ADDRESS_NBR AS varchar(24)) = a1.L1_APO_NBR AND x.SOURCE_SEQ_NBR = a1.SOURCE_SEQ_NBR
     AND a1.L1_APO_TYPE = 'ADDRESS' AND a1.L1_ATTRIBUTE_NAME = 'LOCAL HISTORIC DISTRICT'
    LEFT JOIN dbo.L3APO_ATTRIBUTE AS a2
      ON CAST(x.L1_ADDRESS_NBR AS varchar(24)) = a2.L1_APO_NBR AND x.SOURCE_SEQ_NBR = a2.SOURCE_SEQ_NBR
     AND a2.L1_APO_TYPE = 'ADDRESS' AND a2.L1_ATTRIBUTE_NAME = 'LANDMARK'
    WHERE ba.SERV_PROV_CODE = A.SERV_PROV_CODE AND ba.B1_PER_ID1 = A.B1_PER_ID1
      AND ba.B1_PER_ID2 = A.B1_PER_ID2 AND ba.B1_PER_ID3 = A.B1_PER_ID3
    ORDER BY ISNULL(NULLIF(ba.B1_PRIMARY_ADDR_FLG,''),'N') DESC,
             CASE WHEN x.L1_PARCEL_NBR IS NULL THEN 1 ELSE 0 END, ba.B1_ADDRESS_NBR
) AS pa
ORDER BY CASE WHEN ink.DT IS NULL THEN 1 ELSE 0 END, ink.DT, A.B1_ALT_ID;

DROP TABLE #rp;
""".replace("/* ADDRESS_LINE */", ADDRESS_LINE_SQL))

# The permit population the Building Code sources share (6.59): an active
# Madison Building or Zoning permit that is not void. One copy for the task
# list and the two issued-permit candidate lists (TASKS_, ISSUED_ and
# ISSUED_PER_PERMIT_ CANDIDATE_FROM_SQL). HISTORIC_SQL and the issuance
# candidates keep their own inline copy of the same predicate: that text was
# verified on the city PC as written. Joined in at import, so each query is
# still one fixed string; tests/test_report_scripts.py checks each list keeps it.
BUILDING_PERMIT_SCOPE_SQL = r"""WHERE A.SERV_PROV_CODE = 'MADISON' AND A.REC_STATUS = 'A'
  AND A.B1_PER_GROUP = 'Permitting' AND A.B1_PER_TYPE IN ('Building','Zoning')
  AND (A.B1_APPL_STATUS NOT IN ('VOID','VOIDED') OR A.B1_APPL_STATUS IS NULL)"""

# The active review tasks on a Building or Zoning permit, one row per task
# instance, read LIVE through the ERDBPROD linked server like HISTORIC_SQL
# (roadmap B1/A3/C, December 2026; decided with the maintainer: live, not the
# daily copy). The first database-only view (serve_dashboard.DATABASE_VIEWS,
# /db/tasks.xml). It carries, per task:
#   - identity: RecordID plus ProcessId/StepId (GPROCESS RELATION_SEQ_ID /
#     SD_STP_NUM = BI_PERMIT_WORKFLOW's T_ID4/T_ID5), so two tasks with the
#     same name or a repeated cycle stay separate (B2);
#   - CURRENT assignment (ASGN_* names, G6_ASGN_DD, the assigned department),
#     separate from the last actor (GA_* names, the acting department), so My
#     work follows who has the task now, not who touched it last (A3);
#   - explicit Active / Complete flags (SD_CHK_LV1 / SD_CHK_LV2);
#   - status, status date, due date, the parent task, a shortened comment,
#     and record facts (address, description, Accela ids) so a permit that is
#     only in this list can still be shown.
# Only the four review tasks the views read a current assignee for (6.26,
# maintainer decision, December 10): Plan Review, Zoning Review, Landmark
# Review and Local Historic Review, matching CONFIG.TASKS.TRACK_TASKS in the
# page. Until 6.25 every active task except inspection and closing stages was
# read for the Other reviews view: 244,165 tasks, 63 MB and 78 s on the
# server, for a view whose usefulness did not justify that load. The view is
# removed; a permit appears only through the reports that list it.
# Read-only: its own #tk/#tkeys/#trecords/#tparents staging tables are
# dropped. Record facts are fetched once per distinct permit, parents once
# per process. Column names are CONFIG.TASKS.COLUMNS in the page.
# One shared record/task predicate for the actual query and count-only probe.
# Complete=Y is finished context, not current assignment work. Missing flags
# remain missing and must be verified; never silently turn them into N.
TASKS_CANDIDATE_FROM_SQL = r"""FROM dbo.B1PERMIT AS A
JOIN dbo.GPROCESS AS B
  ON A.SERV_PROV_CODE = B.SERV_PROV_CODE AND A.B1_PER_ID1 = B.B1_PER_ID1
 AND A.B1_PER_ID2 = B.B1_PER_ID2 AND A.B1_PER_ID3 = B.B1_PER_ID3
""" + BUILDING_PERMIT_SCOPE_SQL + r"""
  AND (A.B1_APPL_CLASS = 'COMPLETE' OR NULLIF(A.B1_APPL_CLASS,'') IS NULL)
  AND B.SD_CHK_LV1 = 'Y'
  AND (B.SD_CHK_LV2 <> 'Y' OR B.SD_CHK_LV2 IS NULL)
  AND B.SD_PRO_DES IN ('Plan Review','Zoning Review','Landmark Review','Local Historic Review')"""

TASKS_SQL = remote_batch(r"""
SET NOCOUNT ON;

SELECT B.SERV_PROV_CODE, B.B1_PER_ID1, B.B1_PER_ID2, B.B1_PER_ID3,
       B.RELATION_SEQ_ID, B.SD_STP_NUM,
       B.SD_PRO_DES AS TASK, B.SD_APP_DES AS STATUS, B.G6_STAT_DD AS STATUS_DT,
       B.B1_DUE_DD AS DUE_DT, LEFT(B.SD_COMMENT, 1000) AS COMMENTS,
       NULLIF(B.SD_CHK_LV1,'') AS IS_ACTIVE,
       NULLIF(B.SD_CHK_LV2,'') AS IS_DONE,
       LTRIM(RTRIM(ISNULL(B.ASGN_FNAME,'') + ' ' + CASE WHEN NULLIF(B.ASGN_MNAME,'') IS NOT NULL
             THEN B.ASGN_MNAME + ' ' ELSE '' END + ISNULL(B.ASGN_LNAME,''))) AS ASGN_NAME,
       B.G6_ASGN_DD AS ASGN_DT,
       LTRIM(RTRIM(ISNULL(B.GA_FNAME,'') + ' ' + CASE WHEN NULLIF(B.GA_MNAME,'') IS NOT NULL
             THEN B.GA_MNAME + ' ' ELSE '' END + ISNULL(B.GA_LNAME,''))) AS BY_NAME,
       B.ASGN_AGENCY_CODE, B.ASGN_BUREAU_CODE, B.ASGN_DIVISION_CODE, B.ASGN_SECTION_CODE,
       B.ASGN_GROUP_CODE, B.ASGN_OFFICE_CODE,
       B.SD_AGENCY_CODE, B.SD_BUREAU_CODE, B.SD_DIVISION_CODE, B.SD_SECTION_CODE,
       B.SD_GROUP_CODE, B.SD_OFFICE_CODE
INTO #tk
/* TASK_CANDIDATES */;

CREATE CLUSTERED INDEX ix_tk ON #tk (SERV_PROV_CODE, B1_PER_ID1, B1_PER_ID2, B1_PER_ID3);

SELECT DISTINCT SERV_PROV_CODE, B1_PER_ID1, B1_PER_ID2, B1_PER_ID3
INTO #tkeys FROM #tk;
CREATE UNIQUE CLUSTERED INDEX ix_tkeys ON #tkeys (SERV_PROV_CODE, B1_PER_ID1, B1_PER_ID2, B1_PER_ID3);

SELECT k.SERV_PROV_CODE, k.B1_PER_ID1, k.B1_PER_ID2, k.B1_PER_ID3,
       A.B1_ALT_ID AS RecordID, BW.B1_WORK_DESC AS Description, ad.AddrLine AS Address
INTO #trecords
FROM #tkeys AS k
JOIN dbo.B1PERMIT AS A
  ON A.SERV_PROV_CODE = k.SERV_PROV_CODE AND A.B1_PER_ID1 = k.B1_PER_ID1
 AND A.B1_PER_ID2 = k.B1_PER_ID2 AND A.B1_PER_ID3 = k.B1_PER_ID3
LEFT JOIN dbo.BWORKDES AS BW
  ON BW.SERV_PROV_CODE = k.SERV_PROV_CODE AND BW.B1_PER_ID1 = k.B1_PER_ID1
 AND BW.B1_PER_ID2 = k.B1_PER_ID2 AND BW.B1_PER_ID3 = k.B1_PER_ID3
OUTER APPLY (   -- street line, primary address first (as HISTORIC_SQL)
/* ADDRESS_LINE */
) AS ad;
CREATE CLUSTERED INDEX ix_trecords ON #trecords (SERV_PROV_CODE, B1_PER_ID1, B1_PER_ID2, B1_PER_ID3);

-- Only the selected records/processes, rather than a correlated group scan
-- per workflow row. Conflicting parent names remain unknown, not guessed.
SELECT g.SERV_PROV_CODE, g.B1_PER_ID1, g.B1_PER_ID2, g.B1_PER_ID3, g.RELATION_SEQ_ID,
       CASE WHEN MIN(g.PARENTTASKNAME) = MAX(g.PARENTTASKNAME) THEN MAX(g.PARENTTASKNAME) END AS PARENT
INTO #tparents
FROM dbo.GPROCESS_GROUP AS g
WHERE EXISTS (SELECT 1 FROM #tk AS k WHERE k.SERV_PROV_CODE = g.SERV_PROV_CODE
  AND k.B1_PER_ID1 = g.B1_PER_ID1 AND k.B1_PER_ID2 = g.B1_PER_ID2 AND k.B1_PER_ID3 = g.B1_PER_ID3
  AND k.RELATION_SEQ_ID = g.RELATION_SEQ_ID)
GROUP BY g.SERV_PROV_CODE, g.B1_PER_ID1, g.B1_PER_ID2, g.B1_PER_ID3, g.RELATION_SEQ_ID;
CREATE UNIQUE CLUSTERED INDEX ix_tparents ON #tparents (SERV_PROV_CODE, B1_PER_ID1, B1_PER_ID2, B1_PER_ID3, RELATION_SEQ_ID);

SELECT r.RecordID AS RecordID,
       CONVERT(varchar(20), t.RELATION_SEQ_ID) AS ProcessId, CONVERT(varchar(20), t.SD_STP_NUM) AS StepId,
       t.TASK AS Task, pg.PARENT AS ParentTask, t.STATUS AS Status, t.STATUS_DT AS StatusDate,
       t.DUE_DT AS DueDate, t.IS_ACTIVE AS Active, t.IS_DONE AS Complete,
       NULLIF(t.ASGN_NAME,'') AS AssignedTo, t.ASGN_DT AS AssignedDate, D1.R3_DEPTNAME AS AssignedDept,
       NULLIF(t.BY_NAME,'') AS ActionBy, D2.R3_DEPTNAME AS ActionDept,
       t.COMMENTS AS Comments,
       r.Address AS Address, r.Description AS Description,
       t.B1_PER_ID1 AS AccelaID1, t.B1_PER_ID2 AS AccelaID2, t.B1_PER_ID3 AS AccelaID3
FROM #tk AS t
JOIN #trecords AS r
  ON r.SERV_PROV_CODE = t.SERV_PROV_CODE AND r.B1_PER_ID1 = t.B1_PER_ID1
 AND r.B1_PER_ID2 = t.B1_PER_ID2 AND r.B1_PER_ID3 = t.B1_PER_ID3
LEFT JOIN #tparents AS pg
  ON pg.SERV_PROV_CODE = t.SERV_PROV_CODE AND pg.B1_PER_ID1 = t.B1_PER_ID1
 AND pg.B1_PER_ID2 = t.B1_PER_ID2 AND pg.B1_PER_ID3 = t.B1_PER_ID3 AND pg.RELATION_SEQ_ID = t.RELATION_SEQ_ID
LEFT JOIN dbo.G3DPTTYP AS D1
  ON D1.SERV_PROV_CODE = t.SERV_PROV_CODE AND D1.R3_AGENCY_CODE = t.ASGN_AGENCY_CODE
 AND D1.R3_BUREAU_CODE = t.ASGN_BUREAU_CODE AND D1.R3_DIVISION_CODE = t.ASGN_DIVISION_CODE
 AND D1.R3_SECTION_CODE = t.ASGN_SECTION_CODE AND D1.R3_GROUP_CODE = t.ASGN_GROUP_CODE
 AND D1.R3_OFFICE_CODE = t.ASGN_OFFICE_CODE
LEFT JOIN dbo.G3DPTTYP AS D2
  ON D2.SERV_PROV_CODE = t.SERV_PROV_CODE AND D2.R3_AGENCY_CODE = t.SD_AGENCY_CODE
 AND D2.R3_BUREAU_CODE = t.SD_BUREAU_CODE AND D2.R3_DIVISION_CODE = t.SD_DIVISION_CODE
 AND D2.R3_SECTION_CODE = t.SD_SECTION_CODE AND D2.R3_GROUP_CODE = t.SD_GROUP_CODE
 AND D2.R3_OFFICE_CODE = t.SD_OFFICE_CODE

ORDER BY r.RecordID, t.RELATION_SEQ_ID, t.SD_STP_NUM;

DROP TABLE #tparents;
DROP TABLE #trecords;
DROP TABLE #tkeys;
DROP TABLE #tk;
""".replace("/* ADDRESS_LINE */", ADDRESS_LINE_SQL).replace("/* TASK_CANDIDATES */", TASKS_CANDIDATE_FROM_SQL))

# The permit-issuance queue (roadmap C1, 5.72): permits whose ACTIVE workflow
# task is Permit Issuance, read live through ERDBPROD like TASKS_SQL, with the
# evidence a "ready to issue" claim needs. Fee and condition lines are
# aggregated per permit BEFORE anything is joined, so a permit with many fee
# lines is still one row and no amount is counted twice.
#   - Balance, TotalFee, TotalPaid: BPERMIT_DETAIL (NULL = not reported).
#   - FeeItems / FeeNew / FeeNewAmount: F4FEEITEM lines; GF_ITEM_STATUS_FLAG
#     'NEW' is understood to mean assessed but not yet invoiced, so a $0
#     balance can still hide fees nobody has been billed for. That meaning is
#     unconfirmed: --diagnose --database counts them (db_issuance_fees_new),
#     and the page never calls a permit ready while any are reported.
#   - Holds: applied conditions of Lock or Hold severity (B6CONDIT).
#   - OtherOpen / OtherOpenCount: other active tasks on the permit (reviews
#     still open), inspection and closing stages left out as in TASKS_SQL;
#     and any Plan or Zoning Review that never finished though it is not
#     active, named "(not marked complete)" (maintainer, December 24, 2026). Finished
#     is the page's taskFinished (31-work-states.js): the completion flag
#     decides, and a blank one is not finished. A review that is Not Required,
#     Withdrawn or Closed (STATUS_INACTIVE in the page) decides nothing here.
#     Nor do a Plan and a Zoning Review that were both never started (no
#     status, not active, not complete): on December 26, 2026 the city count
#     found 109 of 496 permits like that, simple permits sent from Intake
#     straight to issuance (7.58; 7.57 held them and never reached staff).
#   - RecordStatus: the record's own status (7.75), since some say that the
#     permit is not ready whatever its fees (issuanceRecordReasons in the page).
#   - BuildingCount / BuildingNotIssued: for a trade permit, the building
#     permits it is linked to, and those not issued (ISSUANCE_BUILDING_STATE_SQL).
#   - ProfCount: how many licensed professionals (B3CONTRA) the record has now,
#     of any license type (7.87, D-125): a building permit is issued to one, so
#     with none it is not ready. A count, so that a professional listed without a
#     name is not taken for none.
#   - NoReview: 'Y' when no Plan/Zoning Review tasks exist, or every reported
#     task of those types is Not Required. NoReviewReason distinguishes
#     'no_tasks' from 'not_required'. Unknown/blank/other review statuses do
#     not qualify. The verified Permitting/Building and Permitting/Zoning
#     population applies to reviewed and no-review permits alike (6.05).
#     Active Permit Issuance (a sign permit's Issuance) remains mandatory. Missing
#     review tasks alone outside that stage do not establish issuance eligibility.
#   - ZoningStatus / ZoningStatusDate / ZoningActionBy / ZoningComments: the
#     latest Zoning Review of a Zoning record (7.73). The active workflow report
#     drops a sign permit once that review is done, so Sign/Letter lists it from
#     this answer, with the review's own result.
# Read-only: the temporary #iss, #fee, #hold and #bld tables are the only things it
# creates, and they are dropped. Column names are CONFIG.ISSUANCE in the page.
# Fixed issuance population shared by the queue and all three diagnostics.
# Maintainer scope, December 8: at active Permit Issuance, both explicit
# Not Required reviews and workflows with no Plan/Zoning Review tasks belong
# in the no-review queue. Keep their evidence distinct; neither case bypasses
# fee, hold, prerequisite or freshness checks. These constants have no inputs.
ISSUANCE_REVIEW_BASIS_SQL = r"""CASE
    WHEN NOT EXISTS (
        SELECT 1 FROM dbo.GPROCESS AS r
        WHERE r.SERV_PROV_CODE = A.SERV_PROV_CODE AND r.B1_PER_ID1 = A.B1_PER_ID1
          AND r.B1_PER_ID2 = A.B1_PER_ID2 AND r.B1_PER_ID3 = A.B1_PER_ID3
          AND r.SD_PRO_DES IN ('Plan Review','Zoning Review')) THEN 'no_tasks'
    WHEN NOT EXISTS (
        SELECT 1 FROM dbo.GPROCESS AS r
        WHERE r.SERV_PROV_CODE = A.SERV_PROV_CODE AND r.B1_PER_ID1 = A.B1_PER_ID1
          AND r.B1_PER_ID2 = A.B1_PER_ID2 AND r.B1_PER_ID3 = A.B1_PER_ID3
          AND r.SD_PRO_DES IN ('Plan Review','Zoning Review')
          AND (r.SD_APP_DES IS NULL OR UPPER(LTRIM(RTRIM(r.SD_APP_DES))) <> 'NOT REQUIRED'))
        THEN 'not_required'
END"""
# 7.73 (D-106, maintainer, December 28, 2026): sign permits have the same stage
# under another name, "Issuance". Only on a Zoning record is that name theirs.
ISSUANCE_TASK_SQL = "(B.SD_PRO_DES = 'Permit Issuance' OR (A.B1_PER_TYPE = 'Zoning' AND B.SD_PRO_DES = 'Issuance'))"
# 7.75 (D-108): a record that is over is not waiting to be issued, though its
# issuance task was never closed in Accela: 445 of 527 sign permits on
# December 28, 2026, most filed in 2010 to 2012. Every other record status is
# reported (RecordStatus) and the page decides what it means.
ISSUANCE_OVER_SQL = "'VOID','VOIDED','CLOSED','WITHDRAWN','EXPIRED','PERMIT EXPIRED'"
# 7.87 (D-126, maintainer, December 30, 2026): a permit issued again has its
# Permit Issuance task completed as "Re-Issue Permit", and is just as issued.
# One definition for the building permit a trade permit waits for, the Issued
# Permits list and Certificate Of Occupancy, which all read "Issued" alone.
ISSUED_TASK_STATUS_SQL = "G.SD_APP_DES IN ('Issued','Re-Issue Permit')"
ISSUANCE_CANDIDATE_FROM_SQL = r"""FROM dbo.B1PERMIT AS A
JOIN dbo.GPROCESS AS B
  ON A.SERV_PROV_CODE = B.SERV_PROV_CODE AND A.B1_PER_ID1 = B.B1_PER_ID1
 AND A.B1_PER_ID2 = B.B1_PER_ID2 AND A.B1_PER_ID3 = B.B1_PER_ID3
CROSS APPLY (SELECT /* REVIEW_BASIS */ AS REVIEW_BASIS) AS nr
WHERE A.SERV_PROV_CODE = 'MADISON' AND A.REC_STATUS = 'A'
  AND A.B1_PER_GROUP = 'Permitting'
  AND A.B1_PER_TYPE IN ('Building','Zoning')
  AND UPPER(LTRIM(RTRIM(COALESCE(A.B1_APPL_STATUS,'')))) NOT IN (/* ISSUANCE_OVER */)
  AND B.SD_CHK_LV1 = 'Y' AND B.SD_CHK_LV2 = 'N'
  AND /* ISSUANCE_TASK */""".replace("/* REVIEW_BASIS */", ISSUANCE_REVIEW_BASIS_SQL).replace("/* ISSUANCE_TASK */", ISSUANCE_TASK_SQL).replace("/* ISSUANCE_OVER */", ISSUANCE_OVER_SQL)

# One review row `g` that is neither active nor finished, and whether anybody
# started a review on its permit: some Plan or Zoning Review has a status, is
# active or is complete, or the other of the two is not there at all.
_REVIEW_OPEN_SQL = r"""g.SD_PRO_DES IN ('Plan Review','Zoning Review')
       AND ISNULL(g.SD_CHK_LV1,'N') <> 'Y' AND ISNULL(g.SD_CHK_LV2,'N') <> 'Y'
       AND UPPER(LTRIM(RTRIM(ISNULL(g.SD_APP_DES,'')))) NOT IN ('NOT REQUIRED','WITHDRAWN','CLOSED')"""
_REVIEWS_STARTED_SQL = r"""(EXISTS (SELECT 1 FROM dbo.GPROCESS AS q
           WHERE q.SERV_PROV_CODE = g.SERV_PROV_CODE AND q.B1_PER_ID1 = g.B1_PER_ID1
             AND q.B1_PER_ID2 = g.B1_PER_ID2 AND q.B1_PER_ID3 = g.B1_PER_ID3
             AND q.SD_PRO_DES IN ('Plan Review','Zoning Review')
             AND (q.SD_CHK_LV1 = 'Y' OR q.SD_CHK_LV2 = 'Y' OR LTRIM(RTRIM(ISNULL(q.SD_APP_DES,''))) <> ''))
         OR NOT EXISTS (SELECT 1 FROM dbo.GPROCESS AS q
           WHERE q.SERV_PROV_CODE = g.SERV_PROV_CODE AND q.B1_PER_ID1 = g.B1_PER_ID1
             AND q.B1_PER_ID2 = g.B1_PER_ID2 AND q.B1_PER_ID3 = g.B1_PER_ID3
             AND q.SD_PRO_DES IN ('Plan Review','Zoning Review') AND q.SD_PRO_DES <> g.SD_PRO_DES))"""
ISSUANCE_UNFINISHED_REVIEW_SQL = "(" + _REVIEW_OPEN_SQL + "\n       AND " + _REVIEWS_STARTED_SQL + ")"
ISSUANCE_NEVER_STARTED_SQL = "(" + _REVIEW_OPEN_SQL + "\n       AND NOT " + _REVIEWS_STARTED_SQL + ")"
ISSUANCE_OPEN_TASK_SQL = r"""((g.SD_CHK_LV1 = 'Y' AND g.SD_PRO_DES <> 'Permit Issuance'
       AND NOT (g.SD_PRO_DES = 'Issuance' AND EXISTS (SELECT 1 FROM dbo.B1PERMIT AS zp
           WHERE zp.SERV_PROV_CODE = g.SERV_PROV_CODE AND zp.B1_PER_ID1 = g.B1_PER_ID1
             AND zp.B1_PER_ID2 = g.B1_PER_ID2 AND zp.B1_PER_ID3 = g.B1_PER_ID3 AND zp.B1_PER_TYPE = 'Zoning'))
       AND g.SD_PRO_DES NOT LIKE '%Inspect%' AND g.SD_PRO_DES NOT LIKE '%Clos%')
       OR """ + ISSUANCE_UNFINISHED_REVIEW_SQL + ")"

# 7.66 (D-97, maintainer, December 28, 2026): a trade permit cannot be ready to
# issue while a building permit it is linked to has not been issued. The links
# are Accela's related records (XAPP2REF, verified for the certificates list),
# read in both directions. A trade permit is known by its category or, for the
# series staff know, by its number. An Early Start permit is issued before its
# building permit, so it is not one a trade permit waits for.
def _iss_trade(alias):
    category = "ISNULL(%s.B1_PER_CATEGORY,'')" % alias
    return "(" + " OR ".join(
        [category + " LIKE '%%%s%%'" % word for word in ("electric", "plumbing", "hvac", "heating", "mechanical")] +
        ["%s.B1_ALT_ID LIKE '%s%%'" % (alias, series) for series in
         ("BLDNRE", "BLDNRH", "BLDNRP", "BLDNCE", "BLDNCH", "BLDNCP", "BLDELE", "BLDHVA")]) + ")"


# The other end of a live link, `P`, is a building permit.
_ISS_BUILDING = ("P.REC_STATUS = 'A' AND P.B1_PER_GROUP = 'Permitting' AND P.B1_PER_TYPE = 'Building'"
                 " AND P.B1_ALT_ID NOT LIKE 'BLDCES%' AND NOT " + _iss_trade("P"))


def _iss_task(condition):
    return ("EXISTS (SELECT 1 FROM dbo.GPROCESS AS g WHERE g.SERV_PROV_CODE = P.SERV_PROV_CODE AND g.B1_PER_ID1 = P.B1_PER_ID1"
            " AND g.B1_PER_ID2 = P.B1_PER_ID2 AND g.B1_PER_ID3 = P.B1_PER_ID3 AND g.SD_PRO_DES = 'Permit Issuance' AND "
            + condition + ")")


# Where P stands: I issued (as the issued list and the certificates read it);
# C void, withdrawn or expired without it; W its Permit Issuance is still to
# come; U no Permit Issuance task, or one completed with another status.
ISSUANCE_BUILDING_STATE_SQL = ("CASE WHEN " + _iss_task(ISSUED_TASK_STATUS_SQL.replace("G.", "g.") + " AND g.SD_CHK_LV2 = 'Y'") + " THEN 'I'"
    " WHEN LTRIM(RTRIM(ISNULL(P.B1_APPL_STATUS,''))) IN ('Void','Voided','Withdrawn','Expired') THEN 'C'"
    " WHEN " + _iss_task("g.SD_CHK_LV2 = 'Y'") + " THEN 'U'"
    " WHEN " + _iss_task("1 = 1") + " THEN 'W' ELSE 'U' END")


def _iss_linked(condition):
    """Listed permit A has a linked building permit P for which `condition` holds."""
    def linked(own, other):
        ends = " AND ".join("R.%s%d = A.B1_PER_ID%d AND P.B1_PER_ID%d = R.%s%d" % (own, n, n, n, other, n) for n in (1, 2, 3))
        return ("EXISTS (SELECT 1 FROM dbo.XAPP2REF AS R JOIN dbo.B1PERMIT AS P ON P.SERV_PROV_CODE = R.SERV_PROV_CODE"
                " WHERE R.SERV_PROV_CODE = A.SERV_PROV_CODE AND R.REC_STATUS = 'A' AND " + ends + " AND " + _ISS_BUILDING +
                " AND " + condition + ")")
    return "(" + linked("B1_PER_ID", "B1_MASTER_ID") + " OR " + linked("B1_MASTER_ID", "B1_PER_ID") + ")"


def _iss_waits(trade):
    """Listed permit A has a linked building permit that waits for issuance;
    `trade`: whether A is a trade permit (held) or another one (only counted)."""
    return " AND " + ("" if trade else "NOT ") + _iss_trade("A") + " AND " + _iss_linked(ISSUANCE_BUILDING_STATE_SQL + " = 'W'")


def _linked_buildings_sql(listed):
    """The statement that fills #bld for the permits of the temporary table
    `listed` (their Accela keys). Issuance and intake share it."""
    return r"""-- The building permits each trade permit is linked to, once each, whichever
-- end of the link it is on (D-97).
SELECT DISTINCT L.SERV_PROV_CODE, L.B1_PER_ID1, L.B1_PER_ID2, L.B1_PER_ID3,
       P.B1_PER_ID1 AS P1, P.B1_PER_ID2 AS P2, P.B1_PER_ID3 AS P3,
       REPLACE(REPLACE(ISNULL(P.B1_ALT_ID,''), '|', ' '), '~', ' ') AS ALT,
       REPLACE(REPLACE(ISNULL(P.B1_APPL_STATUS,''), '|', ' '), '~', ' ') AS APP_STATUS,
       /* BUILDING_STATE */ AS STATE
INTO #bld
FROM (SELECT i.SERV_PROV_CODE, i.B1_PER_ID1, i.B1_PER_ID2, i.B1_PER_ID3,
             R.B1_MASTER_ID1 AS M1, R.B1_MASTER_ID2 AS M2, R.B1_MASTER_ID3 AS M3
      FROM /* LISTED */ AS i JOIN dbo.XAPP2REF AS R
        ON R.SERV_PROV_CODE = i.SERV_PROV_CODE AND R.B1_PER_ID1 = i.B1_PER_ID1
       AND R.B1_PER_ID2 = i.B1_PER_ID2 AND R.B1_PER_ID3 = i.B1_PER_ID3
      WHERE R.REC_STATUS = 'A'
      UNION ALL
      SELECT i.SERV_PROV_CODE, i.B1_PER_ID1, i.B1_PER_ID2, i.B1_PER_ID3, R.B1_PER_ID1, R.B1_PER_ID2, R.B1_PER_ID3
      FROM /* LISTED */ AS i JOIN dbo.XAPP2REF AS R
        ON R.SERV_PROV_CODE = i.SERV_PROV_CODE AND R.B1_MASTER_ID1 = i.B1_PER_ID1
       AND R.B1_MASTER_ID2 = i.B1_PER_ID2 AND R.B1_MASTER_ID3 = i.B1_PER_ID3
      WHERE R.REC_STATUS = 'A') AS L
JOIN dbo.B1PERMIT AS T
  ON T.SERV_PROV_CODE = L.SERV_PROV_CODE AND T.B1_PER_ID1 = L.B1_PER_ID1
 AND T.B1_PER_ID2 = L.B1_PER_ID2 AND T.B1_PER_ID3 = L.B1_PER_ID3
JOIN dbo.B1PERMIT AS P
  ON P.SERV_PROV_CODE = L.SERV_PROV_CODE AND P.B1_PER_ID1 = L.M1
 AND P.B1_PER_ID2 = L.M2 AND P.B1_PER_ID3 = L.M3
WHERE /* TRADE */ AND /* BUILDING */;""".replace("/* LISTED */", listed).replace("/* BUILDING_STATE */", ISSUANCE_BUILDING_STATE_SQL
        ).replace("/* TRADE */", _iss_trade("T")).replace("/* BUILDING */", _ISS_BUILDING)


# Intake and issuance can each be the only report carrying the permit.
# Choose the same active applicant and primary professional without
# multiplying the fee or task rows. The columns after the first in each ORDER BY
# only settle a tie, so every read names the same person.
ONLINE_CONTACTS_SQL = r"""OUTER APPLY (   -- the record Applicant, active and not ended, primary first (7.59)
    SELECT TOP 1
           NULLIF(LTRIM(RTRIM(ISNULL(C.B1_FNAME,'') + ' ' + ISNULL(C.B1_LNAME,''))),'') AS Name,
           NULLIF(LTRIM(RTRIM(C.B1_BUSINESS_NAME)),'') AS Business,
           NULLIF(LTRIM(RTRIM(C.B1_PHONE1)),'') AS Phone,
           NULLIF(LTRIM(RTRIM(C.B1_EMAIL)),'') AS Email
    FROM dbo.B3CONTACT AS C
    WHERE C.SERV_PROV_CODE = A.SERV_PROV_CODE AND C.B1_PER_ID1 = A.B1_PER_ID1
      AND C.B1_PER_ID2 = A.B1_PER_ID2 AND C.B1_PER_ID3 = A.B1_PER_ID3
      AND C.REC_STATUS = 'A' AND C.B1_CONTACT_TYPE = 'Applicant'
      AND (C.B1_END_DATE IS NULL OR C.B1_END_DATE >= CAST(GETDATE() AS date))
    ORDER BY CASE WHEN C.B1_FLAG = 'Y' THEN 0 ELSE 1 END, C.B1_CONTACT_NBR,
             C.B1_LNAME, C.B1_FNAME, C.B1_BUSINESS_NAME, C.B1_EMAIL, C.B1_PHONE1
) AS ap
OUTER APPLY (   -- the licensed professional, primary first
    SELECT TOP 1
           NULLIF(LTRIM(RTRIM(L.B1_LICENSE_TYPE)),'') AS ContactType,
           NULLIF(LTRIM(RTRIM(ISNULL(L.B1_CAE_FNAME,'') + ' ' + ISNULL(L.B1_CAE_LNAME,''))),'') AS Name,
           NULLIF(LTRIM(RTRIM(L.B1_BUS_NAME)),'') AS Business,
           NULLIF(LTRIM(RTRIM(L.B1_PHONE1)),'') AS Phone,
           NULLIF(LTRIM(RTRIM(L.B1_EMAIL)),'') AS Email
    FROM dbo.B3CONTRA AS L
    WHERE L.SERV_PROV_CODE = A.SERV_PROV_CODE AND L.B1_PER_ID1 = A.B1_PER_ID1
      AND L.B1_PER_ID2 = A.B1_PER_ID2 AND L.B1_PER_ID3 = A.B1_PER_ID3
      AND ISNULL(L.REC_STATUS,'A') = 'A'
    ORDER BY CASE WHEN COALESCE(NULLIF(L.B1_PRINT_FLAG,''),'N') = 'Y' THEN 0 ELSE 1 END, L.B1_BUS_NAME,
             L.B1_CAE_LNAME, L.B1_CAE_FNAME, L.B1_LICENSE_TYPE, L.B1_EMAIL, L.B1_PHONE1
) AS pr"""


ISSUANCE_SQL = remote_batch(r"""
SET NOCOUNT ON;

SELECT B.SERV_PROV_CODE, B.B1_PER_ID1, B.B1_PER_ID2, B.B1_PER_ID3,
       B.RELATION_SEQ_ID, B.SD_STP_NUM,
       B.SD_PRO_DES AS TASK, B.SD_APP_DES AS STATUS, B.G6_STAT_DD AS STATUS_DT,
       B.SD_CHK_LV1 AS IS_ACTIVE, B.SD_CHK_LV2 AS IS_DONE,
       LTRIM(RTRIM(ISNULL(B.ASGN_FNAME,'') + ' ' + CASE WHEN NULLIF(B.ASGN_MNAME,'') IS NOT NULL
             THEN B.ASGN_MNAME + ' ' ELSE '' END + ISNULL(B.ASGN_LNAME,''))) AS ASGN_NAME,
       B.G6_ASGN_DD AS ASGN_DT,
       LTRIM(RTRIM(ISNULL(B.GA_FNAME,'') + ' ' + CASE WHEN NULLIF(B.GA_MNAME,'') IS NOT NULL
             THEN B.GA_MNAME + ' ' ELSE '' END + ISNULL(B.GA_LNAME,''))) AS BY_NAME,
       B.ASGN_AGENCY_CODE, B.ASGN_BUREAU_CODE, B.ASGN_DIVISION_CODE, B.ASGN_SECTION_CODE,
       B.ASGN_GROUP_CODE, B.ASGN_OFFICE_CODE, nr.REVIEW_BASIS
INTO #iss
/* ISSUANCE_CANDIDATES */;

CREATE CLUSTERED INDEX ix_iss ON #iss (SERV_PROV_CODE, B1_PER_ID1, B1_PER_ID2, B1_PER_ID3);

SELECT f.SERV_PROV_CODE, f.B1_PER_ID1, f.B1_PER_ID2, f.B1_PER_ID3,
       COUNT(*) AS FEE_ITEMS,
       SUM(CASE WHEN f.GF_ITEM_STATUS_FLAG = 'NEW' THEN 1 ELSE 0 END) AS FEE_NEW,
       SUM(CASE WHEN f.GF_ITEM_STATUS_FLAG = 'NEW' THEN ISNULL(f.GF_FEE,0) ELSE 0 END) AS FEE_NEW_AMT
INTO #fee
FROM dbo.F4FEEITEM AS f
WHERE f.REC_STATUS = 'A'
  AND EXISTS (SELECT 1 FROM #iss AS i WHERE i.SERV_PROV_CODE = f.SERV_PROV_CODE
              AND i.B1_PER_ID1 = f.B1_PER_ID1 AND i.B1_PER_ID2 = f.B1_PER_ID2 AND i.B1_PER_ID3 = f.B1_PER_ID3)
GROUP BY f.SERV_PROV_CODE, f.B1_PER_ID1, f.B1_PER_ID2, f.B1_PER_ID3;

SELECT c.SERV_PROV_CODE, c.B1_PER_ID1, c.B1_PER_ID2, c.B1_PER_ID3, COUNT(*) AS HOLDS
INTO #hold
FROM dbo.B6CONDIT AS c
WHERE c.REC_STATUS = 'A' AND c.B1_CON_STATUS = 'Applied'
  AND c.B1_CON_IMPACT_CODE IN ('Lock','Hold')
  AND EXISTS (SELECT 1 FROM #iss AS i WHERE i.SERV_PROV_CODE = c.SERV_PROV_CODE
              AND i.B1_PER_ID1 = c.B1_PER_ID1 AND i.B1_PER_ID2 = c.B1_PER_ID2 AND i.B1_PER_ID3 = c.B1_PER_ID3)
GROUP BY c.SERV_PROV_CODE, c.B1_PER_ID1, c.B1_PER_ID2, c.B1_PER_ID3;

/* LINKED_BUILDINGS */

SELECT A.B1_ALT_ID AS RecordID,
       CONVERT(varchar(20), t.RELATION_SEQ_ID) AS ProcessId, CONVERT(varchar(20), t.SD_STP_NUM) AS StepId,
       t.TASK AS Task, t.STATUS AS Status, t.STATUS_DT AS StatusDate,
       A.B1_PER_GROUP AS RecordGroup, A.B1_PER_TYPE AS RecordType,
       t.IS_ACTIVE AS Active, t.IS_DONE AS Complete, A.B1_APPL_STATUS AS RecordStatus,
       NULLIF(t.ASGN_NAME,'') AS AssignedTo, t.ASGN_DT AS AssignedDate, D1.R3_DEPTNAME AS AssignedDept,
       NULLIF(t.BY_NAME,'') AS ActionBy,
       ad.AddrLine AS Address, BW.B1_WORK_DESC AS Description,
       CONVERT(varchar(30), PD.BALANCE) AS Balance, CONVERT(varchar(30), PD.TOTAL_FEE) AS TotalFee,
       CONVERT(varchar(30), PD.TOTAL_PAY) AS TotalPaid,
       CONVERT(varchar(20), ISNULL(fe.FEE_ITEMS,0)) AS FeeItems,
       CONVERT(varchar(20), ISNULL(fe.FEE_NEW,0)) AS FeeNew,
       CONVERT(varchar(30), ISNULL(fe.FEE_NEW_AMT,0)) AS FeeNewAmount,
       CONVERT(varchar(20), ISNULL(h.HOLDS,0)) AS Holds,
       CONVERT(varchar(20), ISNULL(oo.N,0)) AS OtherOpenCount, op.NAMES AS OtherOpen,
       CONVERT(varchar(20), ISNULL(bc.N,0)) AS BuildingCount,
       ISNULL(bl.LIST,'') AS BuildingNotIssued,
       CONVERT(varchar(20), ISNULL(pc.N,0)) AS ProfCount,
       CASE WHEN t.REVIEW_BASIS IS NOT NULL THEN 'Y' END AS NoReview,
       t.REVIEW_BASIS AS NoReviewReason,
       zr.STATUS AS ZoningStatus, zr.STATUS_DT AS ZoningStatusDate,
       NULLIF(zr.BY_NAME,'') AS ZoningActionBy, zr.COMMENTS AS ZoningComments,
       ink.DT AS IntakeDate, A.B1_FILE_DD AS FiledDate,
       ap.Name AS ApplicantName, ap.Business AS ApplicantBusiness,
       ap.Phone AS ApplicantPhone, ap.Email AS ApplicantEmail,
       pr.ContactType AS ProfType, pr.Name AS ProfName, pr.Business AS ProfBusiness,
       pr.Phone AS ProfPhone, pr.Email AS ProfEmail,
       A.B1_PER_ID1 AS AccelaID1, A.B1_PER_ID2 AS AccelaID2, A.B1_PER_ID3 AS AccelaID3
FROM #iss AS t
JOIN dbo.B1PERMIT AS A
  ON A.SERV_PROV_CODE = t.SERV_PROV_CODE AND A.B1_PER_ID1 = t.B1_PER_ID1
 AND A.B1_PER_ID2 = t.B1_PER_ID2 AND A.B1_PER_ID3 = t.B1_PER_ID3
LEFT JOIN dbo.BPERMIT_DETAIL AS PD
  ON PD.SERV_PROV_CODE = A.SERV_PROV_CODE AND PD.B1_PER_ID1 = A.B1_PER_ID1
 AND PD.B1_PER_ID2 = A.B1_PER_ID2 AND PD.B1_PER_ID3 = A.B1_PER_ID3
LEFT JOIN #fee AS fe
  ON fe.SERV_PROV_CODE = t.SERV_PROV_CODE AND fe.B1_PER_ID1 = t.B1_PER_ID1
 AND fe.B1_PER_ID2 = t.B1_PER_ID2 AND fe.B1_PER_ID3 = t.B1_PER_ID3
LEFT JOIN #hold AS h
  ON h.SERV_PROV_CODE = t.SERV_PROV_CODE AND h.B1_PER_ID1 = t.B1_PER_ID1
 AND h.B1_PER_ID2 = t.B1_PER_ID2 AND h.B1_PER_ID3 = t.B1_PER_ID3
LEFT JOIN dbo.BWORKDES AS BW
  ON BW.SERV_PROV_CODE = A.SERV_PROV_CODE AND BW.B1_PER_ID1 = A.B1_PER_ID1
 AND BW.B1_PER_ID2 = A.B1_PER_ID2 AND BW.B1_PER_ID3 = A.B1_PER_ID3
LEFT JOIN dbo.G3DPTTYP AS D1
  ON D1.SERV_PROV_CODE = t.SERV_PROV_CODE AND D1.R3_AGENCY_CODE = t.ASGN_AGENCY_CODE
 AND D1.R3_BUREAU_CODE = t.ASGN_BUREAU_CODE AND D1.R3_DIVISION_CODE = t.ASGN_DIVISION_CODE
 AND D1.R3_SECTION_CODE = t.ASGN_SECTION_CODE AND D1.R3_GROUP_CODE = t.ASGN_GROUP_CODE
 AND D1.R3_OFFICE_CODE = t.ASGN_OFFICE_CODE
OUTER APPLY (   -- other open tasks and unfinished reviews: how many
    SELECT COUNT(*) AS N
    FROM dbo.GPROCESS AS g
    WHERE g.SERV_PROV_CODE = t.SERV_PROV_CODE AND g.B1_PER_ID1 = t.B1_PER_ID1
      AND g.B1_PER_ID2 = t.B1_PER_ID2 AND g.B1_PER_ID3 = t.B1_PER_ID3
      AND /* OPEN_TASK */
) AS oo
OUTER APPLY (   -- and which (names, comma separated)
    SELECT STUFF((
        SELECT ', ' + g.SD_PRO_DES + CASE WHEN g.SD_CHK_LV1 = 'Y' THEN '' ELSE ' (not marked complete)' END
        FROM dbo.GPROCESS AS g
        WHERE g.SERV_PROV_CODE = t.SERV_PROV_CODE AND g.B1_PER_ID1 = t.B1_PER_ID1
          AND g.B1_PER_ID2 = t.B1_PER_ID2 AND g.B1_PER_ID3 = t.B1_PER_ID3
          AND /* OPEN_TASK */
        ORDER BY g.SD_PRO_DES, CASE WHEN g.SD_CHK_LV1 = 'Y' THEN 0 ELSE 1 END
        FOR XML PATH(''), TYPE).value('.', 'nvarchar(max)'), 1, 2, '') AS NAMES
) AS op
OUTER APPLY (   -- linked building permits: how many
    SELECT COUNT(*) AS N
    FROM #bld AS b
    WHERE b.SERV_PROV_CODE = t.SERV_PROV_CODE AND b.B1_PER_ID1 = t.B1_PER_ID1
      AND b.B1_PER_ID2 = t.B1_PER_ID2 AND b.B1_PER_ID3 = t.B1_PER_ID3
) AS bc
OUTER APPLY (   -- and those not issued: number ~ state ~ record status ~ Accela key
    SELECT STUFF((
        SELECT '|' + b.ALT + '~' + b.STATE + '~' + b.APP_STATUS + '~' + b.P1 + '~' + b.P2 + '~' + b.P3
        FROM #bld AS b
        WHERE b.SERV_PROV_CODE = t.SERV_PROV_CODE AND b.B1_PER_ID1 = t.B1_PER_ID1
          AND b.B1_PER_ID2 = t.B1_PER_ID2 AND b.B1_PER_ID3 = t.B1_PER_ID3
          AND b.STATE <> 'I'
        ORDER BY b.ALT, b.P1, b.P2, b.P3
        FOR XML PATH(''), TYPE).value('.', 'nvarchar(max)'), 1, 1, '') AS LIST
) AS bl
OUTER APPLY (   -- licensed professionals: how many (7.87)
    SELECT COUNT(*) AS N
    FROM dbo.B3CONTRA AS lp
    WHERE lp.SERV_PROV_CODE = t.SERV_PROV_CODE AND lp.B1_PER_ID1 = t.B1_PER_ID1
      AND lp.B1_PER_ID2 = t.B1_PER_ID2 AND lp.B1_PER_ID3 = t.B1_PER_ID3
      AND ISNULL(lp.REC_STATUS,'A') = 'A'
) AS pc
OUTER APPLY (   -- street line, primary address first (as TASKS_SQL)
/* ADDRESS_LINE */
) AS ad
OUTER APPLY (   -- the latest Zoning Review of a Zoning record (7.73)
    SELECT TOP 1
           z.SD_APP_DES AS STATUS, z.G6_STAT_DD AS STATUS_DT, LEFT(z.SD_COMMENT, 1000) AS COMMENTS,
           LTRIM(RTRIM(ISNULL(z.GA_FNAME,'') + ' ' + CASE WHEN NULLIF(z.GA_MNAME,'') IS NOT NULL
             THEN z.GA_MNAME + ' ' ELSE '' END + ISNULL(z.GA_LNAME,''))) AS BY_NAME
    FROM dbo.GPROCESS AS z
    WHERE A.B1_PER_TYPE = 'Zoning' AND z.SD_PRO_DES = 'Zoning Review'
      AND z.SERV_PROV_CODE = A.SERV_PROV_CODE AND z.B1_PER_ID1 = A.B1_PER_ID1
      AND z.B1_PER_ID2 = A.B1_PER_ID2 AND z.B1_PER_ID3 = A.B1_PER_ID3
    ORDER BY CASE WHEN z.SD_CHK_LV1 = 'Y' THEN 0 ELSE 1 END, z.G6_STAT_DD DESC, z.RELATION_SEQ_ID DESC, z.SD_STP_NUM DESC
) AS zr
OUTER APPLY (   -- same latest active Intake status as the main report
    SELECT MAX(ih.SD_APP_DD) AS DT
    FROM dbo.GPROCESS_HISTORY AS ih
    WHERE ih.SERV_PROV_CODE = A.SERV_PROV_CODE AND ih.B1_PER_ID1 = A.B1_PER_ID1
      AND ih.B1_PER_ID2 = A.B1_PER_ID2 AND ih.B1_PER_ID3 = A.B1_PER_ID3
      AND ih.REC_STATUS = 'A' AND ih.SD_PRO_DES = 'Intake'
) AS ink
/* ONLINE_CONTACTS */
ORDER BY A.B1_ALT_ID, t.RELATION_SEQ_ID, t.SD_STP_NUM;

DROP TABLE #bld;
DROP TABLE #hold;
DROP TABLE #fee;
DROP TABLE #iss;
""".replace("/* ADDRESS_LINE */", ADDRESS_LINE_SQL).replace("/* ISSUANCE_CANDIDATES */", ISSUANCE_CANDIDATE_FROM_SQL)
   .replace("/* OPEN_TASK */", ISSUANCE_OPEN_TASK_SQL).replace("/* ONLINE_CONTACTS */", ONLINE_CONTACTS_SQL)
   .replace("/* LINKED_BUILDINGS */", _linked_buildings_sql("#iss")))


# Review history for the Metrics panel (roadmap D1, 5.75): every recorded
# status of the Plan Review and Zoning Review task INSTANCES (process + step)
# on Building and Zoning permits that had a status in the last 180 days (the
# page's CONFIG.HISTORY.WINDOW_DAYS; a test keeps them equal), read live from
# Accela's workflow history through ERDBPROD. Earlier statuses of those same
# task instances are included, so a cycle that began before the window still
# has its start. Since 5.76 (roadmap R6) only the instances that qualified
# themselves are returned: an old, finished task of the other review on the
# same permit no longer comes along and reads as open work, and the payload
# is bounded by the qualifying instances, not by every task a permit ever had.
# One row per recorded status: dates, the status and who recorded it.
# No comments or contacts. Seq orders a task's statuses: by status date, then
# the time Accela recorded the row, then the status text, so two rows with the
# same times still come out in the same order every time (deterministic,
# not a claim about which really came first; the event key is to be confirmed
# with the DBA). The page turns these into the agreed measures (decisions,
# time to first decision, applicant waiting, re-review, reopened reviews) with
# the city business-day calendar.
# Bounds (5.87, roadmap F7; 40000 since 6.12): at most 40000 task instances, the most recently
# active first (latest status date, then their keys, so the cut is the same
# every time), and at most 100 statuses per instance, the earliest by Seq.
# The query never cuts silently. One extra instance is selected only to learn
# whether more existed: then every row carries Bounded="Y". An instance with
# more than 100 statuses carries Truncated="Y" on its rows. Both are NULL
# (left out of the XML) normally. The page leaves truncated instances out of
# the figures and counts them; when Bounded it narrows the period to the days
# it holds completely (historyScope in 91-history.js). The page's
# CONFIG.HISTORY.MAX_TASKS / MAX_STATUSES must equal these numbers (a test
# checks). The final TOP (100001) still bounds the answer at 100,000 rows.
# A real 180 days on December 9 (item 6): 33,445 task instances, 35,490
# statuses (about 1.06 each), so 15000 kept only the latest two to three
# months; 40000 covers the period with headroom (maintainer decision).
# 6.11: the status date is GPROCESS_HISTORY.SD_APP_DD (as INK in the active
# workflow query reads it). Until 6.10 this read H.G6_STAT_DD, a GPROCESS
# column the live history table does not have ("Invalid column name", found
# in item 6 on December 9), so the history never loaded live. Who recorded
# each status (ActionBy) is G6_ISS_FNAME / G6_ISS_LNAME there: the history
# table has no GA_FNAME / GA_LNAME (GPROCESS's action-by names; checked in
# INFORMATION_SCHEMA the same day). REC_FUL_NAM is only the saving login.
# Read-only: the temporary #hp table is the only thing it creates.
HISTORY_SQL = remote_batch(r"""
SET NOCOUNT ON;

SELECT TOP (40001) H.SERV_PROV_CODE, H.B1_PER_ID1, H.B1_PER_ID2, H.B1_PER_ID3,
       H.RELATION_SEQ_ID, H.SD_STP_NUM, H.SD_PRO_DES,
       ROW_NUMBER() OVER (ORDER BY MAX(H.SD_APP_DD) DESC, H.B1_PER_ID1, H.B1_PER_ID2, H.B1_PER_ID3,
           H.RELATION_SEQ_ID, H.SD_STP_NUM, H.SD_PRO_DES) AS Rk
INTO #hp
FROM dbo.GPROCESS_HISTORY AS H
JOIN dbo.B1PERMIT AS A
  ON A.SERV_PROV_CODE = H.SERV_PROV_CODE AND A.B1_PER_ID1 = H.B1_PER_ID1
 AND A.B1_PER_ID2 = H.B1_PER_ID2 AND A.B1_PER_ID3 = H.B1_PER_ID3
WHERE A.SERV_PROV_CODE = 'MADISON' AND A.REC_STATUS = 'A'
  AND A.B1_PER_GROUP = 'Permitting' AND A.B1_PER_TYPE IN ('Building','Zoning')
  AND H.SD_PRO_DES IN ('Plan Review','Zoning Review')
  AND H.SD_APP_DD >= DATEADD(day, -180, CAST(GETDATE() AS date))
  AND NULLIF(H.SD_APP_DES,'') IS NOT NULL
GROUP BY H.SERV_PROV_CODE, H.B1_PER_ID1, H.B1_PER_ID2, H.B1_PER_ID3,
         H.RELATION_SEQ_ID, H.SD_STP_NUM, H.SD_PRO_DES
ORDER BY MAX(H.SD_APP_DD) DESC, H.B1_PER_ID1, H.B1_PER_ID2, H.B1_PER_ID3,
         H.RELATION_SEQ_ID, H.SD_STP_NUM, H.SD_PRO_DES;

CREATE CLUSTERED INDEX ix_hp ON #hp (SERV_PROV_CODE, B1_PER_ID1, B1_PER_ID2, B1_PER_ID3, RELATION_SEQ_ID, SD_STP_NUM);

DECLARE @bounded varchar(1) = CASE WHEN EXISTS (SELECT 1 FROM #hp WHERE Rk > 40000) THEN 'Y' END;

SELECT TOP (100001) s.RecordID, s.ProcessId, s.StepId, s.Task, s.Status, s.StatusDate,
       CONVERT(varchar(20), s.SeqN) AS Seq, s.ActionBy,
       CASE WHEN s.SeqTotal > 100 THEN 'Y' END AS Truncated,
       @bounded AS Bounded
FROM (
SELECT A.B1_ALT_ID AS RecordID,
       CONVERT(varchar(20), H.RELATION_SEQ_ID) AS ProcessId, CONVERT(varchar(20), H.SD_STP_NUM) AS StepId,
       H.SD_PRO_DES AS Task, H.SD_APP_DES AS Status, H.SD_APP_DD AS StatusDate,
       ROW_NUMBER() OVER (PARTITION BY H.SERV_PROV_CODE, H.B1_PER_ID1, H.B1_PER_ID2,
           H.B1_PER_ID3, H.RELATION_SEQ_ID, H.SD_STP_NUM ORDER BY H.SD_APP_DD, H.REC_DATE, H.SD_APP_DES) AS SeqN,
       COUNT(*) OVER (PARTITION BY H.SERV_PROV_CODE, H.B1_PER_ID1, H.B1_PER_ID2,
           H.B1_PER_ID3, H.RELATION_SEQ_ID, H.SD_STP_NUM) AS SeqTotal,
       NULLIF(LTRIM(RTRIM(ISNULL(H.G6_ISS_FNAME,'') + ' ' + ISNULL(H.G6_ISS_LNAME,''))),'') AS ActionBy,
       H.RELATION_SEQ_ID AS RelSeq, H.SD_STP_NUM AS StepNum, p.Rk AS Rk
FROM #hp AS p
JOIN dbo.GPROCESS_HISTORY AS H
  ON H.SERV_PROV_CODE = p.SERV_PROV_CODE AND H.B1_PER_ID1 = p.B1_PER_ID1
 AND H.B1_PER_ID2 = p.B1_PER_ID2 AND H.B1_PER_ID3 = p.B1_PER_ID3
 AND H.RELATION_SEQ_ID = p.RELATION_SEQ_ID AND H.SD_STP_NUM = p.SD_STP_NUM AND H.SD_PRO_DES = p.SD_PRO_DES
JOIN dbo.B1PERMIT AS A
  ON A.SERV_PROV_CODE = p.SERV_PROV_CODE AND A.B1_PER_ID1 = p.B1_PER_ID1
 AND A.B1_PER_ID2 = p.B1_PER_ID2 AND A.B1_PER_ID3 = p.B1_PER_ID3
WHERE H.SD_PRO_DES IN ('Plan Review','Zoning Review')
  AND H.SD_APP_DD IS NOT NULL AND NULLIF(H.SD_APP_DES,'') IS NOT NULL
) AS s
WHERE s.Rk <= 40000 AND s.SeqN <= 100
ORDER BY s.RecordID, s.RelSeq, s.StepNum, s.SeqN;

DROP TABLE #hp;
""")


# Issued-permit summary (roadmap S1, 6.10; trial). One row per permit
# issued in the last twenty years (7,306 calendar days, so the day exactly 240
# months back is always inside; 90 before 6.38, 730 in 6.38-6.39, 1,097 from
# 6.43 to 7.79, 2,193 in 7.80, 3,654 in 7.81, widened at
# staff request for the inspection, expiry and close-out queues) and not yet closed, read live from
# Accela through ERDBPROD (maintainer decision, 2026-12-09). Verified with the
# Maintainer-tested trial mapping (docs/SQL_INTAKE_S1_ISSUED_SUMMARY.md);
# DBA confirmation of the replacement task date is still outstanding:
#   - The issued date is the status date (G6_STAT_DD, US Central) of the
#     Permit Issuance workflow task completed with status "Issued" (6.11).
#     6.10 used BPERMIT_DETAIL.FIRST_ISSUED_DATE as the DBA described it, but
#     on the live server that field stopped being written in February 2010
#     (237,946 filled, newest 2010-02-02; item 6, December 9), so 6.10 listed
#     nothing. The task's completed "Issued" status is the issuing event and
#     keeps its date when the record status later moves on (record status
#     "Issued" only says the status was last set then). 5,419 permits on
#     December 9. A permit re-issued later keeps its latest "Issued" date.
#   - B1_CLOSED_DATE is set when a permit is finaled, expired or withdrawn;
#     empty means still open, unless the record status says it is over (7.86, 8.04, below).
#   - BPERMIT_DETAIL's primary key is B1PERMIT's, so the join cannot repeat a
#     permit, and the task date is one aggregate per permit (CROSS APPLY
#     always yields one row; NULL when never issued). BWORKDES is joined as ISSUANCE_SQL does.
# The window is fixed here (no request parameter): 7,306 days including today,
# by the linked server's clock. Read-only; no temporary tables.
# 6.39 (the two-year list timed out): the search starts from the date. Only
# Permit Issuance tasks completed as Issued (or Re-Issue Permit, 7.87) inside the window are read and
# grouped per permit, then joined to their permits. Before, every Building
# and Zoning permit ever issued had its latest date worked out first and was
# filtered afterwards. Same permits, same dates: a permit whose latest Issued
# date is in the window has that date among its in-window rows, and one whose
# latest date is older has none (a later re-issue still wins). A future-dated
# task still leaves its permit out, as before (the upper bound reads the
# latest in-window date).
# 7.86 (D-124, maintainer, December 30, 2026): a permit is closed when it has a
# closed date OR its record status is Closed. The date alone let 13,819 permits
# through (all issued more than ten years ago, all with their Closed task
# completed): a batch job closed them in 2013 without writing the date.
# 8.04 (D-141, maintainer, January 1, 2027): Withdrawn and Revoked are over too
# (200 and 6 permits, none with an inspection to come). Expired and the rest
# without a closed date stay listed, to be renewed or closed in Accela.
ISSUED_NOT_CLOSED_SQL = """PD.B1_CLOSED_DATE IS NULL
  AND UPPER(LTRIM(RTRIM(COALESCE(A.B1_APPL_STATUS,'')))) NOT IN ('CLOSED','WITHDRAWN','REVOKED')"""

ISSUED_CANDIDATE_FROM_SQL = r"""FROM (SELECT G.SERV_PROV_CODE, G.B1_PER_ID1, G.B1_PER_ID2, G.B1_PER_ID3,
             MAX(G.G6_STAT_DD) AS IssuedDate
      FROM dbo.GPROCESS AS G
      WHERE G.SERV_PROV_CODE = 'MADISON'
        AND G.SD_PRO_DES = 'Permit Issuance' AND """ + ISSUED_TASK_STATUS_SQL + r"""
        AND G.SD_CHK_LV2 = 'Y'
        AND G.G6_STAT_DD >= DATEADD(day, -7305, CAST(GETDATE() AS date))
      GROUP BY G.SERV_PROV_CODE, G.B1_PER_ID1, G.B1_PER_ID2, G.B1_PER_ID3) AS iss
JOIN dbo.B1PERMIT AS A
  ON A.SERV_PROV_CODE = iss.SERV_PROV_CODE AND A.B1_PER_ID1 = iss.B1_PER_ID1
 AND A.B1_PER_ID2 = iss.B1_PER_ID2 AND A.B1_PER_ID3 = iss.B1_PER_ID3
JOIN dbo.BPERMIT_DETAIL AS PD
  ON PD.SERV_PROV_CODE = A.SERV_PROV_CODE AND PD.B1_PER_ID1 = A.B1_PER_ID1
 AND PD.B1_PER_ID2 = A.B1_PER_ID2 AND PD.B1_PER_ID3 = A.B1_PER_ID3
""" + BUILDING_PERMIT_SCOPE_SQL + r"""
  AND iss.IssuedDate < DATEADD(day, 1, CAST(GETDATE() AS date))
  AND """ + ISSUED_NOT_CLOSED_SQL

# The same population found the 6.11-6.38 way: the latest Issued date of every
# Building and Zoning permit ever, filtered by date afterwards. Kept only for
# the timing comparison probe db_issued_old_form and for the test that proves
# both forms list the same permits (tests/test_issued_source.py).
ISSUED_CANDIDATE_PER_PERMIT_SQL = r"""FROM dbo.B1PERMIT AS A
JOIN dbo.BPERMIT_DETAIL AS PD
  ON PD.SERV_PROV_CODE = A.SERV_PROV_CODE AND PD.B1_PER_ID1 = A.B1_PER_ID1
 AND PD.B1_PER_ID2 = A.B1_PER_ID2 AND PD.B1_PER_ID3 = A.B1_PER_ID3
CROSS APPLY (SELECT MAX(G.G6_STAT_DD) AS IssuedDate
    FROM dbo.GPROCESS AS G
    WHERE G.SERV_PROV_CODE = A.SERV_PROV_CODE AND G.B1_PER_ID1 = A.B1_PER_ID1
      AND G.B1_PER_ID2 = A.B1_PER_ID2 AND G.B1_PER_ID3 = A.B1_PER_ID3
      AND G.SD_PRO_DES = 'Permit Issuance' AND """ + ISSUED_TASK_STATUS_SQL + r"""
      AND G.SD_CHK_LV2 = 'Y') AS iss
""" + BUILDING_PERMIT_SCOPE_SQL + r"""
  AND iss.IssuedDate >= DATEADD(day, -7305, CAST(GETDATE() AS date))
  AND iss.IssuedDate < DATEADD(day, 1, CAST(GETDATE() AS date))
  AND """ + ISSUED_NOT_CLOSED_SQL

ISSUED_WINDOW_START_SQL = "DATEADD(day, -7305, CAST(GETDATE() AS date))"


def issued_candidates_since(years):
    """ISSUED_CANDIDATE_FROM_SQL with the window widened to `years` years
    (6.37 sizing probes; the issued list itself reads 7,306 days since 7.85)."""
    assert ISSUED_CANDIDATE_FROM_SQL.count(ISSUED_WINDOW_START_SQL) == 1
    return ISSUED_CANDIDATE_FROM_SQL.replace(
        ISSUED_WINDOW_START_SQL, "DATEADD(year, -%d, CAST(GETDATE() AS date))" % int(years))


ISSUED_SQL = remote_batch(r"""
SET NOCOUNT ON;

-- 6.12: the candidates are a derived table (aliased A, so the joins below
-- read as before). 6.10/6.11 pasted the candidate FROM ... WHERE directly
-- here, which put LEFT JOIN / OUTER APPLY after WHERE: a syntax error on the
-- city PC (Incorrect syntax near the keyword LEFT), so the full query
-- never ran although its count probe did. (No quote marks in comments
-- here: this text is inside the quoted remote batch; 6.12 broke on one.)
SELECT A.B1_ALT_ID AS RecordID,
       A.IssuedDate AS IssuedDate,
       A.B1_APPL_STATUS AS Status, A.B1_APPL_STATUS_DATE AS StatusDate,
       A.B1_PER_GROUP AS RecordGroup, A.B1_PER_TYPE AS RecordType,
       A.B1_PER_SUB_TYPE AS RecordSubType, A.B1_PER_CATEGORY AS RecordCategory,
       ad.AddrLine AS Address, BW.B1_WORK_DESC AS Description,
       CONVERT(varchar(30), A.BALANCE) AS Balance,
       A.B1_PER_ID1 AS AccelaID1, A.B1_PER_ID2 AS AccelaID2, A.B1_PER_ID3 AS AccelaID3,
       COALESCE(st.StaffName, NULLIF(LTRIM(RTRIM(A.B1_ASGN_STAFF)), '')) AS AssignedStaff
FROM (SELECT A.SERV_PROV_CODE, A.B1_PER_ID1, A.B1_PER_ID2, A.B1_PER_ID3, A.B1_ALT_ID,
             A.B1_APPL_STATUS, A.B1_APPL_STATUS_DATE, A.B1_PER_GROUP, A.B1_PER_TYPE,
             A.B1_PER_SUB_TYPE, A.B1_PER_CATEGORY, PD.BALANCE, PD.B1_ASGN_STAFF, iss.IssuedDate
/* ISSUED_CANDIDATES */) AS A
OUTER APPLY (   -- 6.36: the record Assigned to Staff (a user id) as a name;
                -- names only, never the staff table contact or login fields
    SELECT TOP 1 NULLIF(LTRIM(RTRIM(ISNULL(S.GA_FNAME,'') + ' ' + ISNULL(S.GA_LNAME,''))), '') AS StaffName
    FROM dbo.G3STAFFS AS S
    WHERE S.SERV_PROV_CODE = A.SERV_PROV_CODE
      AND (S.USER_NAME = A.B1_ASGN_STAFF OR S.GA_USER_ID = A.B1_ASGN_STAFF)
    ORDER BY CASE WHEN S.USER_NAME = A.B1_ASGN_STAFF THEN 0 ELSE 1 END,
             CASE WHEN ISNULL(S.REC_STATUS,'A') = 'A' THEN 0 ELSE 1 END
) AS st
LEFT JOIN dbo.BWORKDES AS BW
  ON BW.SERV_PROV_CODE = A.SERV_PROV_CODE AND BW.B1_PER_ID1 = A.B1_PER_ID1
 AND BW.B1_PER_ID2 = A.B1_PER_ID2 AND BW.B1_PER_ID3 = A.B1_PER_ID3
OUTER APPLY (   -- street line, primary address first (as ISSUANCE_SQL)
/* ADDRESS_LINE */
) AS ad
ORDER BY A.IssuedDate DESC, A.B1_ALT_ID;
""".replace("/* ADDRESS_LINE */", ADDRESS_LINE_SQL).replace("/* ISSUED_CANDIDATES */", ISSUED_CANDIDATE_FROM_SQL))

# Issued-permit contacts (6.33; docs/PLAN_ISSUED_CONTACTS_AND_INSPECTIONS.md).
# The issued summary carries no contacts, and issued permits are no longer in
# the active workflow report, so their Contact button was empty. One row per
# contact on each permit ISSUED_SQL lists (the same candidates), from three
# places, in this order:
#   professional  B3CONTRA, licensed professionals of any license type, the
#                 primary (B1_PRINT_FLAG Y) first
#   contact       B3CONTACT, record contacts (Applicant, Owner, ...), active
#                 and not ended
#   application   BCHCKBOX, the application contact custom fields (Contact
#                 Person / Telephone Number / Email), as HISTORIC_SQL reads them
# PRIVACY: every column is named; never c.* or SELECT *. Only the type, name,
# business, phone and email leave the database. B3CONTACT and B3CONTRA also
# hold identity numbers, birth dates and similar personal fields that this
# dashboard must never read (tests/test_issued_contacts.py refuses them here).
# The candidates are saved once in #c (as HISTORIC_SQL saves #rp), so the
# three lookups do not each repeat the issued-date scan. Read-only otherwise.
# 7.41: the same body serves the Certificate of Occupancy tab
# (CO_CONTACTS_SQL), filled with that tab's candidates instead; one text, so
# the two never read contacts differently.
_RECORD_CONTACTS_SQL = r"""
SET NOCOUNT ON;

SELECT A.SERV_PROV_CODE, A.B1_PER_ID1, A.B1_PER_ID2, A.B1_PER_ID3, A.B1_ALT_ID
INTO #c
/* ISSUED_CANDIDATES */;

CREATE CLUSTERED INDEX ix_c ON #c (SERV_PROV_CODE, B1_PER_ID1, B1_PER_ID2, B1_PER_ID3);

SELECT x.RecordID, x.Kind, x.ContactType, x.Name, x.Business, x.Phone, x.Email, x.SortOrder
FROM (
    SELECT k.B1_ALT_ID AS RecordID, 'professional' AS Kind,
           NULLIF(LTRIM(RTRIM(L.B1_LICENSE_TYPE)),'') AS ContactType,
           NULLIF(LTRIM(RTRIM(ISNULL(L.B1_CAE_FNAME,'') + ' ' + ISNULL(L.B1_CAE_LNAME,''))),'') AS Name,
           NULLIF(LTRIM(RTRIM(L.B1_BUS_NAME)),'') AS Business,
           NULLIF(LTRIM(RTRIM(L.B1_PHONE1)),'') AS Phone,
           NULLIF(LTRIM(RTRIM(L.B1_EMAIL)),'') AS Email,
           CASE WHEN COALESCE(NULLIF(L.B1_PRINT_FLAG,''),'N') = 'Y' THEN 1 ELSE 2 END AS SortOrder
    FROM #c AS k
    JOIN dbo.B3CONTRA AS L
      ON L.SERV_PROV_CODE = k.SERV_PROV_CODE AND L.B1_PER_ID1 = k.B1_PER_ID1
     AND L.B1_PER_ID2 = k.B1_PER_ID2 AND L.B1_PER_ID3 = k.B1_PER_ID3
    WHERE ISNULL(L.REC_STATUS,'A') = 'A'
    UNION ALL
    SELECT k.B1_ALT_ID, 'contact',
           NULLIF(LTRIM(RTRIM(C.B1_CONTACT_TYPE)),''),
           NULLIF(LTRIM(RTRIM(ISNULL(C.B1_FNAME,'') + ' ' + ISNULL(C.B1_LNAME,''))),''),
           NULLIF(LTRIM(RTRIM(C.B1_BUSINESS_NAME)),''),
           NULLIF(LTRIM(RTRIM(C.B1_PHONE1)),''),
           NULLIF(LTRIM(RTRIM(C.B1_EMAIL)),''),
           3
    FROM #c AS k
    JOIN dbo.B3CONTACT AS C
      ON C.SERV_PROV_CODE = k.SERV_PROV_CODE AND C.B1_PER_ID1 = k.B1_PER_ID1
     AND C.B1_PER_ID2 = k.B1_PER_ID2 AND C.B1_PER_ID3 = k.B1_PER_ID3
    WHERE C.REC_STATUS = 'A'
      AND (C.B1_END_DATE IS NULL OR C.B1_END_DATE >= CAST(GETDATE() AS date))
    UNION ALL
    SELECT k.B1_ALT_ID, 'application', 'Application contact',
           NULLIF(LTRIM(RTRIM(MAX(CASE WHEN B.B1_CHECKBOX_DESC = 'Contact Person'   THEN B.B1_CHECKLIST_COMMENT END))),''),
           NULL,
           NULLIF(LTRIM(RTRIM(MAX(CASE WHEN B.B1_CHECKBOX_DESC = 'Telephone Number' THEN B.B1_CHECKLIST_COMMENT END))),''),
           NULLIF(LTRIM(RTRIM(MAX(CASE WHEN B.B1_CHECKBOX_DESC = 'Email'            THEN B.B1_CHECKLIST_COMMENT END))),''),
           4
    FROM #c AS k
    JOIN dbo.BCHCKBOX AS B
      ON B.SERV_PROV_CODE = k.SERV_PROV_CODE AND B.B1_PER_ID1 = k.B1_PER_ID1
     AND B.B1_PER_ID2 = k.B1_PER_ID2 AND B.B1_PER_ID3 = k.B1_PER_ID3
    WHERE B.REC_STATUS = 'A' AND B.B1_CHECKBOX_DESC IN ('Contact Person','Telephone Number','Email')
    GROUP BY k.B1_ALT_ID
) AS x
WHERE x.Name IS NOT NULL OR x.Business IS NOT NULL OR x.Phone IS NOT NULL OR x.Email IS NOT NULL
ORDER BY x.RecordID, x.SortOrder, x.Business, x.Name;
"""


def record_contacts_sql(candidates):
    """The contacts query over the permits `candidates` lists (a FROM ...
    WHERE clause whose permit is A)."""
    return remote_batch(_RECORD_CONTACTS_SQL.replace("/* ISSUED_CANDIDATES */", candidates))


ISSUED_CONTACTS_SQL = record_contacts_sql(ISSUED_CANDIDATE_FROM_SQL)

# The inspection summary of the issued permits (6.39; the 6.38 queues).
# One row per permit ISSUED_SQL lists (the same candidates), loaded beside
# it like the contacts, so a slow inspection read never holds up the list:
#   InspectionsDone     completed inspections, as Full details lists them
#                       (a result recorded, not Rescheduled; INSPECTIONS_SQL)
#   InspectionsPending  inspections still Scheduled with no result
#   InspectionsUndated  how many of those have no date (TRIAL-34-P)
#   NextInspectionDate  the earliest scheduled date among those, past or not
#   UpcomingInspectionDate  the earliest from today (this server's) on
#   LatestScheduledDate     the last one; with InspectionsUndated it says
#                       whether any is still to come on any later day
#   LastInspection*     the latest completed one: date, type and result, in
#                       the order Full details lists them (newest first)
# 6.38 read these with two lookups per permit inside ISSUED_SQL, and the
# two-year list timed out. Here the candidates go into a temporary table
# once (as ISSUED_CONTACTS_SQL), and the inspection table is read in ONE pass
# for all of them, numbered newest first per permit. A permit with no
# inspections still has its row (zeros), so a missing row means not reported.
# Keep result comments in the one-permit lookup. The latest inspection ID
# lets a draft match that lookup to this snapshot, even for same-day visits.
ISSUED_INSPECTIONS_SQL = remote_batch(r"""
SET NOCOUNT ON;

SELECT A.SERV_PROV_CODE, A.B1_PER_ID1, A.B1_PER_ID2, A.B1_PER_ID3, A.B1_ALT_ID
INTO #c
/* ISSUED_CANDIDATES */;

CREATE CLUSTERED INDEX ix_c ON #c (SERV_PROV_CODE, B1_PER_ID1, B1_PER_ID2, B1_PER_ID3);

SELECT k.B1_ALT_ID AS RecordID,
       CONVERT(varchar(20), ISNULL(s.Done, 0)) AS InspectionsDone,
       CONVERT(varchar(20), ISNULL(s.Pending, 0)) AS InspectionsPending,
       CONVERT(varchar(20), ISNULL(s.Undated, 0)) AS InspectionsUndated,
       s.NextDate AS NextInspectionDate, s.UpcomingDate AS UpcomingInspectionDate,
       s.LatestDate AS LatestScheduledDate,
       s.LastDate AS LastInspectionDate, s.LastType AS LastInspectionType,
       s.LastResult AS LastInspectionResult, s.LastId AS LastInspectionId
FROM #c AS k
LEFT JOIN (
    SELECT i.SERV_PROV_CODE, i.B1_PER_ID1, i.B1_PER_ID2, i.B1_PER_ID3,
           SUM(i.Done) AS Done, SUM(i.Pending) AS Pending,
           SUM(CASE WHEN i.Pending = 1 AND i.G6_ACT_DD IS NULL THEN 1 ELSE 0 END) AS Undated,
           MIN(CASE WHEN i.Pending = 1 THEN i.G6_ACT_DD END) AS NextDate,
           MIN(CASE WHEN i.Pending = 1 AND i.G6_ACT_DD >= CAST(GETDATE() AS date) THEN i.G6_ACT_DD END) AS UpcomingDate,
           MAX(CASE WHEN i.Pending = 1 THEN i.G6_ACT_DD END) AS LatestDate,
           MAX(CASE WHEN i.Done = 1 AND i.Newest = 1 THEN i.G6_COMPL_DD END) AS LastDate,
           MAX(CASE WHEN i.Done = 1 AND i.Newest = 1 THEN i.G6_ACT_TYP END) AS LastType,
           MAX(CASE WHEN i.Done = 1 AND i.Newest = 1 THEN i.G6_STATUS END) AS LastResult,
           MAX(CASE WHEN i.Done = 1 AND i.Newest = 1 THEN i.InspectionId END) AS LastId
    FROM (
        SELECT I.SERV_PROV_CODE, I.B1_PER_ID1, I.B1_PER_ID2, I.B1_PER_ID3,
               I.G6_ACT_DD, I.G6_COMPL_DD, I.G6_ACT_TYP, I.G6_STATUS, d.Done, d.Pending,
               CONVERT(varchar(20), I.G6_ACT_NUM) AS InspectionId,
               ROW_NUMBER() OVER (PARTITION BY I.SERV_PROV_CODE, I.B1_PER_ID1, I.B1_PER_ID2,
                                               I.B1_PER_ID3, d.Done
                                  ORDER BY I.G6_COMPL_DD DESC, I.G6_ACT_NUM DESC) AS Newest
        FROM #c AS c
        JOIN dbo.G6ACTION AS I
          ON I.SERV_PROV_CODE = c.SERV_PROV_CODE AND I.B1_PER_ID1 = c.B1_PER_ID1
         AND I.B1_PER_ID2 = c.B1_PER_ID2 AND I.B1_PER_ID3 = c.B1_PER_ID3 AND I.REC_STATUS = 'A'
        CROSS APPLY (SELECT
            CASE WHEN ISNULL(I.INSP_RESULT_TYPE,'') <> ''
                  AND ISNULL(I.G6_STATUS,'') <> 'Rescheduled' THEN 1 ELSE 0 END AS Done,
            CASE WHEN ISNULL(I.INSP_RESULT_TYPE,'') = ''
                  AND I.G6_STATUS = 'Scheduled' THEN 1 ELSE 0 END AS Pending) AS d
    ) AS i
    GROUP BY i.SERV_PROV_CODE, i.B1_PER_ID1, i.B1_PER_ID2, i.B1_PER_ID3
) AS s
  ON s.SERV_PROV_CODE = k.SERV_PROV_CODE AND s.B1_PER_ID1 = k.B1_PER_ID1
 AND s.B1_PER_ID2 = k.B1_PER_ID2 AND s.B1_PER_ID3 = k.B1_PER_ID3
ORDER BY k.B1_ALT_ID;
""".replace("/* ISSUED_CANDIDATES */", ISSUED_CANDIDATE_FROM_SQL))

# Completed inspections on ONE issued permit (6.33; Full details of the
# Issued permits view). Discovery rounds 1-3d, December 2026
# (docs/PLAN_ISSUED_CONTACTS_AND_INSPECTIONS.md):
#   - G6ACTION holds one row per inspection (key: record + G6_ACT_NUM).
#   - Completed means a result was recorded: INSP_RESULT_TYPE is APPROVED or
#     DENIED. Never the disposition: Accela files Failed, Not Approved, No
#     Access, Not Ready and more under DISPOSITION Insp Cancelled with
#     RESULT_TYPE DENIED. Cancelled (no result) and Rescheduled are left out
#     (maintainer decision).
#   - The date is Accela Inspection Date, G6_COMPL_DD (not the scheduled date).
#   - The result comment is BACTIVITY_COMMENT type Inspection Result Comment,
#     one per inspection (38,363 of 38,363); short ones in TEXT, long ones in
#     CLOBTEXT (longest 1,885 characters). G6COMMNT is unused.
#   - At most 315 inspections on one permit (average 3.5). TOP (501) bounds
#     the answer; over 500 the server refuses it rather than cut it short.
# The permit number is a bound parameter (? / @p_record), never text.
INSPECTIONS_SQL = remote_batch(r"""
SET NOCOUNT ON;

SELECT TOP (501) A.B1_ALT_ID AS RecordID, CONVERT(varchar(20), I.G6_ACT_NUM) AS InspectionId,
       I.G6_ACT_TYP AS InspectionType, I.G6_COMPL_DD AS InspectionDate,
       NULLIF(LTRIM(RTRIM(ISNULL(I.GA_FNAME,'') + ' ' + ISNULL(I.GA_LNAME,''))),'') AS Inspector,
       I.G6_STATUS AS Result, I.INSP_RESULT_TYPE AS ResultType,
       COALESCE(NULLIF(rc.TEXT,''), rc.CLOBTEXT) AS ResultComment
FROM dbo.B1PERMIT AS A
JOIN dbo.G6ACTION AS I
  ON I.SERV_PROV_CODE = A.SERV_PROV_CODE AND I.B1_PER_ID1 = A.B1_PER_ID1
 AND I.B1_PER_ID2 = A.B1_PER_ID2 AND I.B1_PER_ID3 = A.B1_PER_ID3 AND I.REC_STATUS = 'A'
LEFT JOIN dbo.BACTIVITY_COMMENT AS rc
  ON rc.SERV_PROV_CODE = I.SERV_PROV_CODE AND rc.B1_PER_ID1 = I.B1_PER_ID1
 AND rc.B1_PER_ID2 = I.B1_PER_ID2 AND rc.B1_PER_ID3 = I.B1_PER_ID3
 AND rc.G6_ACT_NUM = I.G6_ACT_NUM AND rc.COMMENT_TYPE = 'Inspection Result Comment'
 AND ISNULL(rc.REC_STATUS,'A') = 'A'
WHERE A.SERV_PROV_CODE = 'MADISON' AND A.B1_ALT_ID = ?
  AND ISNULL(I.INSP_RESULT_TYPE,'') <> ''
  AND ISNULL(I.G6_STATUS,'') <> 'Rescheduled'
ORDER BY I.G6_COMPL_DD DESC, I.G6_ACT_NUM DESC;
""", params=("@p_record",))

# One day's inspection routes for the Inspections section (IA1, 6.70). Every
# rule here was checked on the city PC on December 13, 2026
# (docs/SQL_INTAKE_IA_ROUTE_DAY.md; counts only):
#   - It copies the SSRS report "Inspection Route Sheet For Projection" (the
#     sheet the arrival model learned from): Building records, inspections
#     scheduled on the day, and those the inspector has given a route order.
#     That report reads the AccelaReporting daily copy; inspectors set the
#     order the same morning, so this reads Accela live through ERDBPROD.
#     Over four weeks the live and copied inspections, types and categories
#     agreed for all 2,362 routed stops.
#   - 6.85 (maintainer, December 14, 2026): read straight from Accela's
#     inspection table, G6ACTION (one row per inspection), joined to its
#     record, B1PERMIT, with V_INSPECTION's own rules (both rows active; not
#     Rescheduled until 7.54). The maintainer's copy of the view's definition showed
#     two things. Its route order is G6ACTION.G6_REC_TYP (the IA0 intake
#     looked for a column named like "order" and missed it). And it joins
#     the request and result comments without keeping one of each, so an
#     inspection with two such comments came back twice, and one duplicated
#     inspection made arrival_service refuse the whole day.
#   - 6.85 (maintainer): saving a result clears the route order. On
#     December 14, 2026 every one of the day's resulted inspections had a
#     blank G6_REC_TYP, last updated by its inspector at its result time,
#     while every scheduled one kept its order. So a resulted inspection
#     with no route order stays on the day too (a result type set and the
#     status no longer Scheduled); arrival_service places it without a
#     stop number. Nothing is remembered outside Accela (maintainer: "straight
#     out of Accela or not at all").
#   - ROUTE_ORDER (G6_REC_TYP, varchar) is a whole positive number, a
#     relative rank; G6ACTION.INSP_SEQ_NBR is NOT the route order (it follows
#     the type).
#   - The record category is B1PERMIT's B1_PER_CATEGORY, the column the
#     completed results (INSPECTION_ACTUALS_SQL) and so the model's training
#     read; the result type is blank while the status is Scheduled, as the
#     view gave it.
#   - The address is written as the sheet writes it: number, fraction,
#     direction, UNIT, street, suffix, suffix direction, no "#" (the model's
#     address keys come from the sheet; ADDRESS_LINE_SQL's ", #unit" form
#     matched only 93%). Primary address first, as everywhere else: 2,313 of
#     2,362 identical.
#   - The inspector is the one on the inspection itself (6.83, maintainer):
#     G6ACTION's GA_USERID, GA_FNAME and GA_LNAME, the columns the completed
#     results use. The code, not the name, groups a route (two inspectors
#     share a last name).
#   - X and Y (6.71) are the same address row's B1_X_COORD/B1_Y_COORD:
#     Accela's grid in feet (arrival_engine.COORD_BOX). Over the same four
#     weeks 2,243 of 2,362 stops had both; 0 means none (NULLIF). The engine
#     measures a leg with them, so the projection needs no geocode list.
#   - At most 27 stops on one route and 171 routes in four weeks. TOP (2001)
#     bounds the answer; over 2,000 the server refuses it whole.
# The date is a bound parameter (? / @p_date), never text.
ROUTE_ADDRESS_SQL = """    SELECT TOP 1 UPPER(LTRIM(
             ISNULL(RTRIM(CAST(y.B1_HSE_NBR_START AS CHAR)),'')
           + CASE WHEN ISNULL(y.B1_HSE_FRAC_NBR_START,'') <> '' THEN ' ' + y.B1_HSE_FRAC_NBR_START ELSE '' END
           + CASE WHEN ISNULL(y.B1_STR_DIR,'')            <> '' THEN ' ' + y.B1_STR_DIR            ELSE '' END
           + CASE WHEN ISNULL(y.B1_UNIT_START,'')         <> '' THEN ' ' + y.B1_UNIT_START         ELSE '' END
           + CASE WHEN ISNULL(y.B1_STR_NAME,'')           <> '' THEN ' ' + y.B1_STR_NAME           ELSE '' END
           + CASE WHEN ISNULL(y.B1_STR_SUFFIX,'')         <> '' THEN ' ' + y.B1_STR_SUFFIX         ELSE '' END
           + CASE WHEN ISNULL(y.B1_STR_SUFFIX_DIR,'')     <> '' THEN ' ' + y.B1_STR_SUFFIX_DIR     ELSE '' END
           )) AS Address,
           CONVERT(varchar(20), CAST(NULLIF(y.B1_X_COORD, 0) AS decimal(12,2))) AS X,
           CONVERT(varchar(20), CAST(NULLIF(y.B1_Y_COORD, 0) AS decimal(12,2))) AS Y
    FROM dbo.B3ADDRES AS y
    WHERE y.SERV_PROV_CODE = 'MADISON' AND y.B1_PER_ID1 = A.B1_PER_ID1
      AND y.B1_PER_ID2 = A.B1_PER_ID2 AND y.B1_PER_ID3 = A.B1_PER_ID3 AND y.REC_STATUS = 'A'
    ORDER BY ISNULL(NULLIF(y.B1_PRIMARY_ADDR_FLG,''),'N') DESC, y.B1_ADDRESS_NBR"""

# The day's stops: shared by ROUTE_DAY_SQL and its count-only probe. A
# stop has a route order, or has a result and lost its order when the
# result was saved (6.85), or was cancelled or rescheduled: those are shown
# without a time, with or without an order (D-39, maintainer, 2026-12-22;
# before 7.54 a Rescheduled one was left out, and a cancelled one with
# neither a result nor an order). The words are the status's, never a
# disposition's (arrival_actuals.inspection_called_off). An inspection
# with no status stays out, as before.
ROUTE_DAY_CANDIDATE_FROM_SQL = (
    "FROM dbo.B1PERMIT AS A JOIN dbo.G6ACTION AS B "
    "ON B.SERV_PROV_CODE = A.SERV_PROV_CODE AND B.B1_PER_ID1 = A.B1_PER_ID1 "
    "AND B.B1_PER_ID2 = A.B1_PER_ID2 AND B.B1_PER_ID3 = A.B1_PER_ID3 "
    "WHERE A.SERV_PROV_CODE = 'MADISON' AND A.REC_STATUS = 'A' AND B.REC_STATUS = 'A' "
    "AND A.B1_PER_TYPE = 'Building' AND B.G6_STATUS IS NOT NULL "
    "AND (NULLIF(LTRIM(RTRIM(B.G6_REC_TYP)),'') IS NOT NULL "
    "OR (B.G6_STATUS <> 'Scheduled' AND ISNULL(B.INSP_RESULT_TYPE,'') <> '') "
    "OR B.G6_STATUS LIKE '%Cancel%' OR B.G6_STATUS = 'Rescheduled')")

ROUTE_DAY_SQL = remote_batch(r"""
SET NOCOUNT ON;
DECLARE @d date = ?;

SELECT TOP (2001) 'MADISON' AS Agency,
       A.B1_PER_ID1 AS AccelaID1, A.B1_PER_ID2 AS AccelaID2, A.B1_PER_ID3 AS AccelaID3,
       CONVERT(varchar(20), B.G6_ACT_NUM) AS InspectionId,
       A.B1_ALT_ID AS RecordID,
       CONVERT(varchar(10), B.G6_ACT_DD, 23) AS ScheduledDate,
       NULLIF(LTRIM(RTRIM(B.GA_USERID)),'') AS InspectorId,
       NULLIF(LTRIM(RTRIM(B.GA_FNAME)),'') AS InspectorFirst,
       NULLIF(LTRIM(RTRIM(B.GA_LNAME)),'') AS InspectorLast,
       NULLIF(LTRIM(RTRIM(B.G6_REC_TYP)),'') AS RouteOrder,
       NULLIF(ad.Address,'') AS Address,
       NULLIF(B.G6_ACT_TYP,'') AS InspectionType,
       NULLIF(A.B1_PER_CATEGORY,'') AS InspectionCategory,
       NULLIF(B.G6_STATUS,'') AS Status,
       CASE WHEN B.G6_STATUS = 'Scheduled' THEN NULL ELSE NULLIF(B.INSP_RESULT_TYPE,'') END AS ResultType,
       ad.X AS X, ad.Y AS Y
/* ROUTE_DAY_CANDIDATES */
  AND B.G6_ACT_DD >= @d AND B.G6_ACT_DD < DATEADD(day, 1, @d)
ORDER BY B.GA_USERID, B.G6_ACT_NUM;
""".replace("/* ROUTE_DAY_CANDIDATES */",
            ROUTE_DAY_CANDIDATE_FROM_SQL.replace(" WHERE ",
            "\nOUTER APPLY (\n" + ROUTE_ADDRESS_SQL + "\n) AS ad\nWHERE ", 1)),
    params=("@p_date",))

# Completed inspections on one day (6.72): the actual times the arrival
# model is trained and scored on (docs/PLAN_INSPECTION_ARRIVALS.md, "Next:
# calibration inside the dashboard"). Read by the server, never the page.
# Its population is the maintainer's "Inspection Data - Actual Results"
# report, which the model lab was trained on:
#   - B1PERMIT joined to G6ACTION, both REC_STATUS 'A'; Permitting group,
#     Building and Zoning record types (a Zoning stop is still time on an
#     inspector's day, so leaving it out would stretch the gap around it);
#     status neither Rescheduled nor Scheduled; G6_COMPL_DD on the day.
#   - The time: G6_COMPL_T2 is the clock time ("10:35") and G6_COMPL_T1 the
#     AM/PM; the report used T1 alone when T2 was blank. Both come back as
#     text and arrival_train.py parses them; an unreadable time is counted
#     there, never guessed. Results are often entered after the visit
#     (sometimes the next morning), so the trainer checks each day's times
#     before using them.
#   - The inspector's code and name (6.83) are the result's own: G6ACTION's
#     GA_USERID, GA_FNAME and GA_LNAME, as on today's routes. Staff names
#     only; no contact field is read.
#   - The planned route order and scheduled day are the same G6ACTION
#     row's G6_REC_TYP and G6_ACT_DD (6.85; V_INSPECTION before, which could
#     repeat an inspection), so a day's planned order and its completed
#     order can be compared; blank when Accela has none (and saving a result
#     clears the order, see ROUTE_DAY_SQL).
#   - The address and Accela's coordinates are the route_day address
#     (ROUTE_ADDRESS_SQL), so legs are measured the same way when training
#     as when projecting.
#   - Over four weeks in December 2026, 2,362 routed Building stops: about
#     120 a day. TOP (3001) bounds the answer; over 3,000 it is refused.
# The date is a bound parameter (? / @p_date), never text.
INSPECTION_ACTUALS_FROM_SQL = (
    "FROM dbo.B1PERMIT AS A JOIN dbo.G6ACTION AS B "
    "ON B.SERV_PROV_CODE = A.SERV_PROV_CODE AND B.B1_PER_ID1 = A.B1_PER_ID1 "
    "AND B.B1_PER_ID2 = A.B1_PER_ID2 AND B.B1_PER_ID3 = A.B1_PER_ID3 "
    "WHERE A.SERV_PROV_CODE = 'MADISON' AND A.REC_STATUS = 'A' AND B.REC_STATUS = 'A' "
    "AND A.B1_PER_GROUP = 'Permitting' AND A.B1_PER_TYPE IN ('Building','Zoning') "
    "AND ISNULL(B.G6_STATUS,'') NOT IN ('Rescheduled','Scheduled')")

# 6.84 (maintainer): the inspector's result notes, shown beside each
# finished stop on Today's routes. The same comment rows as an issued
# permit's Full details (INSPECTIONS_SQL: BACTIVITY_COMMENT, type
# "Inspection Result Comment"), one per inspection (TOP 1, so a second
# comment row never repeats the inspection), trimmed to 300 characters so a
# long note cannot push a value past the view's length budget. Shown on the
# page only: approvals fingerprint fixed fields (arrival_actuals) and the
# accuracy history keeps minutes, so no note is written to disk.
RESULT_NOTE_SQL = (
    "    SELECT TOP 1 NULLIF(LTRIM(RTRIM(COALESCE(NULLIF(CAST(rc.TEXT AS nvarchar(max)),''), "
    "CAST(rc.CLOBTEXT AS nvarchar(max))))),'') AS Note\n"
    "    FROM dbo.BACTIVITY_COMMENT AS rc\n"
    "    WHERE rc.SERV_PROV_CODE = B.SERV_PROV_CODE AND rc.B1_PER_ID1 = B.B1_PER_ID1\n"
    "      AND rc.B1_PER_ID2 = B.B1_PER_ID2 AND rc.B1_PER_ID3 = B.B1_PER_ID3\n"
    "      AND rc.G6_ACT_NUM = B.G6_ACT_NUM AND rc.COMMENT_TYPE = 'Inspection Result Comment'\n"
    "      AND ISNULL(rc.REC_STATUS,'A') = 'A'")

INSPECTION_ACTUALS_SQL = remote_batch(r"""
SET NOCOUNT ON;
DECLARE @d date = ?;

SELECT TOP (3001) 'MADISON' AS Agency,
       A.B1_PER_ID1 AS AccelaID1, A.B1_PER_ID2 AS AccelaID2, A.B1_PER_ID3 AS AccelaID3,
       CONVERT(varchar(20), B.G6_ACT_NUM) AS InspectionId,
       A.B1_ALT_ID AS RecordID,
       CONVERT(varchar(10), B.G6_COMPL_DD, 23) AS CompletedDate,
       NULLIF(LTRIM(RTRIM(B.G6_COMPL_T2)),'') AS CompletedClock,
       NULLIF(LTRIM(RTRIM(B.G6_COMPL_T1)),'') AS CompletedAmPm,
       NULLIF(LTRIM(RTRIM(B.GA_USERID)),'') AS InspectorId,
       NULLIF(LTRIM(RTRIM(B.GA_FNAME)),'') AS InspectorFirst,
       NULLIF(LTRIM(RTRIM(B.GA_LNAME)),'') AS InspectorLast,
       B.G6_ACT_TYP AS InspectionType,
       A.B1_PER_TYPE AS RecordType,
       A.B1_PER_CATEGORY AS InspectionCategory,
       B.G6_STATUS AS Status, B.INSP_RESULT_TYPE AS ResultType,
       CONVERT(varchar(10), B.G6_ACT_DD, 23) AS ScheduledDate,
       NULLIF(LTRIM(RTRIM(B.G6_REC_TYP)),'') AS RouteOrder,
       NULLIF(ad.Address,'') AS Address,
       ad.X AS X, ad.Y AS Y,
       CASE WHEN LEN(nt.Note) > 300 THEN LEFT(nt.Note, 297) + N'...' ELSE nt.Note END AS ResultComment
/* ACTUALS_CANDIDATES */
  AND B.G6_COMPL_DD >= @d AND B.G6_COMPL_DD < DATEADD(day, 1, @d)
ORDER BY B.GA_USERID, B.G6_ACT_NUM;
""".replace("/* ACTUALS_CANDIDATES */",
            INSPECTION_ACTUALS_FROM_SQL.replace(" WHERE ",
            "\nOUTER APPLY (\n" + ROUTE_ADDRESS_SQL + "\n) AS ad"
            "\nOUTER APPLY (\n" + RESULT_NOTE_SQL + "\n) AS nt\nWHERE ", 1)),
    params=("@p_date",))

# Online intake (6.50, trial; maintainer scope December 11, 2026). One row per
# BLD record (building, plumbing, electrical and HVAC permits: every record
# number starting BLD) whose Intake workflow task is active and not complete,
# read live through ERDBPROD. The clerical staff who accept online
# submittals work this list; it is the Online Permits tab's Intake queues.
# What the maintainer's counts showed (AccelaReporting, December 11, 2026):
#   - 1,582 BLD records had an active Intake task; 456 of them in record
#     status Online Submittal (filed 2019 onward), about 700 In Process and
#     the rest Issued, Closed, Withdrawn, Void or Expired. The maintainer
#     chose to list every one of them: anything left at Intake belongs here,
#     and the old ones are to be cleaned up by hand in Accela. No record
#     status, date or type is excluded.
#   - An open Intake task is almost always blank; Add'l Info Req'd and
#     Application Incomplete are the statuses set while it is open. Completed
#     Intake tasks end as No Zoning or Plan Review, Package Submitted and
#     the like (never listed here).
#   - The Intake task's current assignee is read (6.98, maintainer: a record
#     assigned in Accela showed nobody; 6.50 had assumed nobody is ever
#     assigned on Intake): the ASGN_* names and G6_ASGN_DD, as TASKS_SQL.
#   - One record had two open Intake tasks: the latest one (by status date)
#     is read, so a record is listed once.
# Contacts come with each row (at most one of each kind): the record Applicant
# (B3CONTACT), the primary licensed professional (B3CONTRA) and the application
# contact custom fields (BCHCKBOX, as HISTORIC_SQL reads them). PRIVACY: named
# columns only, never c.* (tests/test_intake_source.py checks); only type,
# name, business, phone and email leave the database. Read-only.
# 7.68 (D-101, maintainer, December 28, 2026): a trade permit whose only open
# task is Intake has not moved on, although its record status is In Process: it
# waits for the building permit it is linked to, and belongs in Intake.
# BuildingCount and BuildingPermits (every linked building permit with its
# state, as BuildingNotIssued in ISSUANCE_SQL) say where that one stands, and
# OtherOpenCount how many other tasks are open. The page decides (intakeBuilding).
INTAKE_CANDIDATE_FROM_SQL = r"""FROM dbo.B1PERMIT AS A
WHERE A.SERV_PROV_CODE = 'MADISON' AND A.REC_STATUS = 'A'
  AND A.B1_ALT_ID LIKE 'BLD%'
  AND EXISTS (SELECT 1 FROM dbo.GPROCESS AS G
              WHERE G.SERV_PROV_CODE = A.SERV_PROV_CODE AND G.B1_PER_ID1 = A.B1_PER_ID1
                AND G.B1_PER_ID2 = A.B1_PER_ID2 AND G.B1_PER_ID3 = A.B1_PER_ID3
                AND G.SD_PRO_DES = 'Intake' AND G.SD_CHK_LV1 = 'Y'
                AND ISNULL(G.SD_CHK_LV2,'N') <> 'Y')"""

# The Online Permits queues (6.55 probes; the page's intakeItemQueue in
# 59e-intake.js): Needs Information when the latest open Intake task's status
# or the record status asks the applicant for more (CONFIG.INTAKE
# ADDITIONAL_INFO_*), else Intake when the record status is Online Submittal
# (CONFIG.INTAKE.ONLINE_STATUS) or it is a trade permit that stays there for its
# building permit (_INTAKE_STAYS_SQL), else Intake Task Still Open. Change both together.
INTAKE_QUEUE_FROM_SQL = r"""FROM (SELECT A.SERV_PROV_CODE, A.B1_PER_ID1, A.B1_PER_ID2, A.B1_PER_ID3, A.B1_ALT_ID, A.B1_PER_CATEGORY,
             LTRIM(RTRIM(ISNULL(A.B1_APPL_STATUS, ''))) AS RecordStatus
""" + INTAKE_CANDIDATE_FROM_SQL + r""") AS A
CROSS APPLY (SELECT TOP 1 LTRIM(RTRIM(ISNULL(G.SD_APP_DES, ''))) AS TaskStatus
    FROM dbo.GPROCESS AS G
    WHERE G.SERV_PROV_CODE = A.SERV_PROV_CODE AND G.B1_PER_ID1 = A.B1_PER_ID1
      AND G.B1_PER_ID2 = A.B1_PER_ID2 AND G.B1_PER_ID3 = A.B1_PER_ID3
      AND G.SD_PRO_DES = 'Intake' AND G.SD_CHK_LV1 = 'Y'
      AND ISNULL(G.SD_CHK_LV2,'N') <> 'Y'
    ORDER BY G.G6_STAT_DD DESC, G.SD_STP_NUM DESC) AS it
WHERE """
_INTAKE_NEEDS_INFO_SQL = ("(it.TaskStatus IN ('Add''l Info Req''d', 'Application Incomplete') "
                          "OR A.RecordStatus = 'Additional Info Required')")
_INTAKE_ONLINE_SQL = "A.RecordStatus = 'Online Submittal'"
INTAKE_OTHER_OPEN_SQL = ("SELECT COUNT(*) FROM dbo.GPROCESS AS g WHERE g.SERV_PROV_CODE = A.SERV_PROV_CODE AND g.B1_PER_ID1 = A.B1_PER_ID1"
                         " AND g.B1_PER_ID2 = A.B1_PER_ID2 AND g.B1_PER_ID3 = A.B1_PER_ID3 AND g.SD_PRO_DES <> 'Intake'"
                         " AND g.SD_CHK_LV1 = 'Y' AND ISNULL(g.SD_CHK_LV2,'N') <> 'Y'")
# The trade permits that stay in Intake until their building permit is issued,
# and then until their own intake is done (the page's intakeStays).
_INTAKE_TRADE_SQL = "(A.RecordStatus = 'In Process' AND " + _iss_trade("A") + " AND (" + INTAKE_OTHER_OPEN_SQL + ") = 0)"
_INTAKE_WAITS_SQL = _iss_linked(ISSUANCE_BUILDING_STATE_SQL + " = 'W'")
_INTAKE_STAYS_SQL = ("(" + _INTAKE_TRADE_SQL + " AND (" + _INTAKE_WAITS_SQL + " OR (" +
                     _iss_linked(ISSUANCE_BUILDING_STATE_SQL + " = 'I'") + " AND NOT " +
                     _iss_linked(ISSUANCE_BUILDING_STATE_SQL + " = 'U'") + ")))")

INTAKE_SQL = remote_batch(r"""
SET NOCOUNT ON;

SELECT A.SERV_PROV_CODE, A.B1_PER_ID1, A.B1_PER_ID2, A.B1_PER_ID3
INTO #itk
/* INTAKE_CANDIDATES */;

CREATE CLUSTERED INDEX ix_itk ON #itk (SERV_PROV_CODE, B1_PER_ID1, B1_PER_ID2, B1_PER_ID3);

/* LINKED_BUILDINGS */

SELECT A.B1_ALT_ID AS RecordID,
       A.B1_FILE_DD AS FiledDate,
       A.B1_APPL_STATUS AS RecordStatus, A.B1_APPL_STATUS_DATE AS RecordStatusDate,
       A.B1_PER_GROUP AS RecordGroup, A.B1_PER_TYPE AS RecordType,
       A.B1_PER_SUB_TYPE AS RecordSubType, A.B1_PER_CATEGORY AS RecordCategory,
       ad.AddrLine AS Address, BW.B1_WORK_DESC AS Description,
       CONVERT(varchar(30), PD.BALANCE) AS Balance,
       it.SD_APP_DES AS IntakeStatus, it.G6_STAT_DD AS IntakeStatusDate,
       it.SD_COMMENT AS IntakeComment,
       NULLIF(LTRIM(RTRIM(ISNULL(it.ASGN_FNAME,'') + ' ' + CASE WHEN NULLIF(it.ASGN_MNAME,'') IS NOT NULL
             THEN it.ASGN_MNAME + ' ' ELSE '' END + ISNULL(it.ASGN_LNAME,''))),'') AS AssignedTo,
       it.G6_ASGN_DD AS AssignedDate,
       CONVERT(varchar(20), (/* OTHER_OPEN */)) AS OtherOpenCount,
       CONVERT(varchar(20), ISNULL(bc.N,0)) AS BuildingCount,
       ISNULL(bl.LIST,'') AS BuildingPermits,
       A.B1_PER_ID1 AS AccelaID1, A.B1_PER_ID2 AS AccelaID2, A.B1_PER_ID3 AS AccelaID3,
       ap.Name AS ApplicantName, ap.Business AS ApplicantBusiness,
       ap.Phone AS ApplicantPhone, ap.Email AS ApplicantEmail,
       pr.ContactType AS ProfType, pr.Name AS ProfName, pr.Business AS ProfBusiness,
       pr.Phone AS ProfPhone, pr.Email AS ProfEmail,
       ac.Name AS AppContactName, ac.Phone AS AppContactPhone, ac.Email AS AppContactEmail
FROM #itk AS k
JOIN dbo.B1PERMIT AS A
  ON A.SERV_PROV_CODE = k.SERV_PROV_CODE AND A.B1_PER_ID1 = k.B1_PER_ID1
 AND A.B1_PER_ID2 = k.B1_PER_ID2 AND A.B1_PER_ID3 = k.B1_PER_ID3
CROSS APPLY (   -- the open Intake task, the latest by status date
    SELECT TOP 1 G.SD_APP_DES, G.G6_STAT_DD, G.SD_COMMENT,
           G.ASGN_FNAME, G.ASGN_MNAME, G.ASGN_LNAME, G.G6_ASGN_DD
    FROM dbo.GPROCESS AS G
    WHERE G.SERV_PROV_CODE = A.SERV_PROV_CODE AND G.B1_PER_ID1 = A.B1_PER_ID1
      AND G.B1_PER_ID2 = A.B1_PER_ID2 AND G.B1_PER_ID3 = A.B1_PER_ID3
      AND G.SD_PRO_DES = 'Intake' AND G.SD_CHK_LV1 = 'Y'
      AND ISNULL(G.SD_CHK_LV2,'N') <> 'Y'
    ORDER BY G.G6_STAT_DD DESC, G.SD_STP_NUM DESC
) AS it
LEFT JOIN dbo.BPERMIT_DETAIL AS PD
  ON PD.SERV_PROV_CODE = A.SERV_PROV_CODE AND PD.B1_PER_ID1 = A.B1_PER_ID1
 AND PD.B1_PER_ID2 = A.B1_PER_ID2 AND PD.B1_PER_ID3 = A.B1_PER_ID3
LEFT JOIN dbo.BWORKDES AS BW
  ON BW.SERV_PROV_CODE = A.SERV_PROV_CODE AND BW.B1_PER_ID1 = A.B1_PER_ID1
 AND BW.B1_PER_ID2 = A.B1_PER_ID2 AND BW.B1_PER_ID3 = A.B1_PER_ID3
OUTER APPLY (   -- linked building permits: how many
    SELECT COUNT(*) AS N
    FROM #bld AS b
    WHERE b.SERV_PROV_CODE = A.SERV_PROV_CODE AND b.B1_PER_ID1 = A.B1_PER_ID1
      AND b.B1_PER_ID2 = A.B1_PER_ID2 AND b.B1_PER_ID3 = A.B1_PER_ID3
) AS bc
OUTER APPLY (   -- and which: number ~ state ~ record status ~ Accela key
    SELECT STUFF((
        SELECT '|' + b.ALT + '~' + b.STATE + '~' + b.APP_STATUS + '~' + b.P1 + '~' + b.P2 + '~' + b.P3
        FROM #bld AS b
        WHERE b.SERV_PROV_CODE = A.SERV_PROV_CODE AND b.B1_PER_ID1 = A.B1_PER_ID1
          AND b.B1_PER_ID2 = A.B1_PER_ID2 AND b.B1_PER_ID3 = A.B1_PER_ID3
        ORDER BY b.ALT, b.P1, b.P2, b.P3
        FOR XML PATH(''), TYPE).value('.', 'nvarchar(max)'), 1, 1, '') AS LIST
) AS bl
OUTER APPLY (   -- street line, primary address first (as ISSUANCE_SQL)
/* ADDRESS_LINE */
) AS ad
/* ONLINE_CONTACTS */
OUTER APPLY (   -- the application contact custom fields
    SELECT NULLIF(LTRIM(RTRIM(MAX(CASE WHEN B.B1_CHECKBOX_DESC = 'Contact Person'   THEN B.B1_CHECKLIST_COMMENT END))),'') AS Name,
           NULLIF(LTRIM(RTRIM(MAX(CASE WHEN B.B1_CHECKBOX_DESC = 'Telephone Number' THEN B.B1_CHECKLIST_COMMENT END))),'') AS Phone,
           NULLIF(LTRIM(RTRIM(MAX(CASE WHEN B.B1_CHECKBOX_DESC = 'Email'            THEN B.B1_CHECKLIST_COMMENT END))),'') AS Email
    FROM dbo.BCHCKBOX AS B
    WHERE B.SERV_PROV_CODE = A.SERV_PROV_CODE AND B.B1_PER_ID1 = A.B1_PER_ID1
      AND B.B1_PER_ID2 = A.B1_PER_ID2 AND B.B1_PER_ID3 = A.B1_PER_ID3
      AND B.REC_STATUS = 'A' AND B.B1_CHECKBOX_DESC IN ('Contact Person','Telephone Number','Email')
) AS ac
ORDER BY A.B1_FILE_DD, A.B1_ALT_ID;

DROP TABLE #bld;
DROP TABLE #itk;
""".replace("/* ADDRESS_LINE */", ADDRESS_LINE_SQL).replace("/* INTAKE_CANDIDATES */", INTAKE_CANDIDATE_FROM_SQL)
   .replace("/* ONLINE_CONTACTS */", ONLINE_CONTACTS_SQL).replace("/* OTHER_OPEN */", INTAKE_OTHER_OPEN_SQL)
   .replace("/* LINKED_BUILDINGS */", _linked_buildings_sql("#itk")))

# Certificate of Occupancy (CO1, 7.25): counts-only probes for the planned
# Certificate of Occupancy tab (docs/SQL_INTAKE_CO_CERTIFICATE_OF_OCCUPANCY.md).
# Nothing reads these but `--diagnose --database`; there is no list query
# yet. The maintainer's rules (December 19, 2026):
#   - only BLDNRC and BLDNCC building permits can need a certificate, and one
#     is needed when the permit carries the COO1 or the ZNCOO fee (First Certificate of
#     Occupancy), invoiced and paid; a voided fee line never counts
#   - a permit is listed from the day it is issued (Permit Issuance Issued)
#     until its Certificate of Occupancy task is completed
#   - its electrical, HVAC and plumbing permits are its related records in
#     Accela (linked by staff when the records are made); an Early Start or
#     any other related record is not a trade permit
#   - ready when the building permit and every linked trade permit have a
#     most recent Final inspection of Approved, CO Approved Open or CO
#     Approved Closed and, on BLDNCC only, the Fire Inspection task is Approved
#   - a missing trade, or a linked trade permit voided, withdrawn or expired,
#     is flagged for staff to check by hand, never ignored
# UNVERIFIED (what these probes are for): the related-records table is
# taken to be XAPP2REF (Accela standard: the parent in B1_MASTER_ID1..3, the
# related record in B1_PER_ID1..3), the fee code in F4FEEITEM.GF_COD, the
# payments in X4PAYMENT_FEEITEM (FEEITEM_SEQ_NBR, FEE_ALLOCATION), the trade
# in the related record category (New Electrical, New HVAC, New Plumbing, or
# the same without "New") and
# the closed-out statuses as named below. A probe that touches only one of
# these tables fails alone if its name or columns differ. Counts only, never
# rows; read-only, run live through ERDBPROD like the other live probes.


def _co_same(a, b, prefix="B1_PER_ID"):
    """`a` is the same record as `b` (b's ids under `prefix`, default the
    record's own ids; B1_MASTER_ID for the parent side of a related-record link)."""
    return ("%s.SERV_PROV_CODE = %s.SERV_PROV_CODE AND %s.B1_PER_ID1 = %s.%s1 "
            "AND %s.B1_PER_ID2 = %s.%s2 AND %s.B1_PER_ID3 = %s.%s3"
            % (a, b, a, b, prefix, a, b, prefix, a, b, prefix))


CO_PREFIXES = ("BLDNRC", "BLDNCC")
# Either fee is enough (D-102, maintainer, December 28, 2026): COO1 is the
# First Certificate of Occupancy, ZNCOO the one for a zoning change of use.
CO_FEE_CODES = ("COO1", "ZNCOO")
# 7.45: a plain "Electrical", "Plumbing" or "HVAC" record counts the same as
# a "New ..." one (staff treat them alike).
CO_TRADES = (("electrical", ("New Electrical", "Electrical")), ("hvac", ("New HVAC", "HVAC")),
             ("plumbing", ("New Plumbing", "Plumbing")))
CO_FINAL_TYPE = "Final"
CO_FINAL_APPROVED = ("Approved", "CO Approved Open", "CO Approved Closed")
CO_CLOSED_OUT = ("Void", "Voided", "Withdrawn", "Expired")


def _co_norm(expr):
    """Normalize certificate labels like the page, preserving punctuation.
    Eight passes fold runs of up to 256 spaces in the short status labels.
    Keep the column's case-insensitive comparison in the SQLite audit too.
    """
    text = "ISNULL(%s,'')" % expr
    for code in (9, 10, 13, 160):
        text = "REPLACE(%s, NCHAR(%d), ' ')" % (text, code)
    text = "LTRIM(RTRIM(%s))" % text
    for _ in range(8):
        text = "REPLACE(%s, '  ', ' ')" % text
    return "ISNULL(%s,'')" % text


_CO_CATEGORY = _co_norm("C.B1_PER_CATEGORY")
def _co_category_in(categories):
    return _CO_CATEGORY + " IN (%s)" % ", ".join("'%s'" % c for c in categories)


_CO_TRADE_IN = _co_category_in(c for _k, names in CO_TRADES for c in names)
_CO_STATUS = _co_norm("C.B1_APPL_STATUS")
_CO_CLOSED = _CO_STATUS + " IN (%s)" % ", ".join("'%s'" % s for s in CO_CLOSED_OUT)

# Issued BLDNRC / BLDNCC permits (CO_ISSUED_FROM_SQL), and those whose
# Certificate of Occupancy task is not completed (CO_PARENT_FROM_SQL; with or
# without the fee: the fee is checked separately).
# Keep active/completed overlaps visible even if the order is unclear.
# An inactive open row beside a completion stays excluded.
CO_ISSUED_FROM_SQL = r"""FROM dbo.B1PERMIT AS A
WHERE A.SERV_PROV_CODE = 'MADISON' AND A.REC_STATUS = 'A'
  AND (A.B1_ALT_ID LIKE 'BLDNRC%' OR A.B1_ALT_ID LIKE 'BLDNCC%')
  AND (A.B1_APPL_STATUS NOT IN ('VOID','VOIDED') OR A.B1_APPL_STATUS IS NULL)
  AND EXISTS (SELECT 1 FROM dbo.GPROCESS AS G WHERE """ + _co_same("G", "A") + r"""
              AND G.SD_PRO_DES = 'Permit Issuance' AND """ + ISSUED_TASK_STATUS_SQL + r""" AND G.SD_CHK_LV2 = 'Y')"""
_CO_TASK_DONE = ("EXISTS (SELECT 1 FROM dbo.GPROCESS AS G WHERE " + _co_same("G", "A") +
                 " AND G.SD_PRO_DES = 'Certificate of Occupancy' AND G.SD_CHK_LV2 = 'Y')")
_CO_TASK_ACTIVE_OPEN = ("EXISTS (SELECT 1 FROM dbo.GPROCESS AS G WHERE " + _co_same("G", "A") +
                        " AND G.SD_PRO_DES = 'Certificate of Occupancy' AND G.SD_CHK_LV1 = 'Y'"
                        " AND ISNULL(G.SD_CHK_LV2,'N') <> 'Y')")
# Require a dated, explicitly unfinished active task later than EVERY
# completion for this parent. An undated completion makes the order unknown.
_CO_LATER_OPEN = ("EXISTS (SELECT 1 FROM dbo.GPROCESS AS G WHERE " + _co_same("G", "A") +
                  " AND G.SD_PRO_DES = 'Certificate of Occupancy' AND G.SD_CHK_LV1 = 'Y'"
                  " AND G.SD_CHK_LV2 = 'N' AND G.G6_STAT_DD IS NOT NULL"
                  " AND NOT EXISTS (SELECT 1 FROM dbo.GPROCESS AS D WHERE " + _co_same("D", "G") +
                  " AND D.SD_PRO_DES = 'Certificate of Occupancy' AND D.SD_CHK_LV2 = 'Y'"
                  " AND (D.G6_STAT_DD IS NULL OR D.G6_STAT_DD >= G.G6_STAT_DD)))")
_CO_TASK_IDLE_OPEN = ("EXISTS (SELECT 1 FROM dbo.GPROCESS AS G WHERE " + _co_same("G", "A") +
                      " AND G.SD_PRO_DES = 'Certificate of Occupancy' AND ISNULL(G.SD_CHK_LV1,'N') <> 'Y'"
                      " AND ISNULL(G.SD_CHK_LV2,'N') <> 'Y')")
CO_PARENT_FROM_SQL = (CO_ISSUED_FROM_SQL + "\n  AND (NOT " + _CO_TASK_DONE +
                      "\n       OR " + _CO_TASK_ACTIVE_OPEN + ")")


def _co_fee(condition, codes=CO_FEE_CODES):
    return ("EXISTS (SELECT 1 FROM dbo.F4FEEITEM AS F WHERE " + _co_same("F", "A") +
            " AND F.REC_STATUS = 'A' AND F.GF_COD IN (" + ",".join("'%s'" % code for code in codes) + ") AND " + condition + ")")


# 7.30 (CO2 review): a negative invoiced fee line is a credit, not a
# certificate fee. With no payments its sum (0) was "at least" its amount, so
# it paid itself and the permit could show Ready beside an unpaid line. It now
# reads as credited (FeeState OTHER) and never pays; db_co_fee_negative counts
# such lines. A zero line is still a waived fee that needs nothing paid (case
# F17), and a line with no amount is the fee but never paid.
_CO_INVOICED = _co_fee("F.GF_ITEM_STATUS_FLAG = 'INVOICED' AND ISNULL(F.GF_FEE, 0) >= 0")
# The permits the tab would list (the paid rule is settled by the fee probes).
CO_CANDIDATE_FROM_SQL = CO_PARENT_FROM_SQL + "\n  AND " + _CO_INVOICED


def _co_task(condition):
    return ("EXISTS (SELECT 1 FROM dbo.GPROCESS AS G WHERE " + _co_same("G", "A") +
            " AND G.SD_PRO_DES = " + condition + ")")


def _co_latest_final(alias):
    """The result of `alias`'s most recent resulted Final inspection (as the
    issued inspection summary orders them: completed date, then number)."""
    return ("(SELECT TOP 1 I.G6_STATUS FROM dbo.G6ACTION AS I WHERE " + _co_same("I", alias) +
            " AND I.REC_STATUS = 'A' AND I.G6_ACT_TYP = '" + CO_FINAL_TYPE + "'"
            " AND ISNULL(I.INSP_RESULT_TYPE,'') <> '' AND ISNULL(I.G6_STATUS,'') <> 'Rescheduled'"
            " ORDER BY I.G6_COMPL_DD DESC, I.G6_ACT_NUM DESC)")


def _co_final_approved(alias):
    return _co_norm(_co_latest_final(alias)) + " IN (%s)" % ", ".join("'%s'" % s for s in CO_FINAL_APPROVED)


# The related records of a listed permit (R.REC_STATUS: only live links).
CO_LINKED_FROM_SQL = (r"""FROM dbo.XAPP2REF AS R
JOIN dbo.B1PERMIT AS C ON """ + _co_same("C", "R") + r"""
WHERE R.REC_STATUS = 'A' AND C.REC_STATUS = 'A'
  AND EXISTS (SELECT 1 """ + CO_CANDIDATE_FROM_SQL + "\n      AND " + _co_same("A", "R", "B1_MASTER_ID") + ")")


def _co_linked(condition):
    """`condition` holds for at least one related record C of listed permit A."""
    return ("EXISTS (SELECT 1 FROM dbo.XAPP2REF AS R JOIN dbo.B1PERMIT AS C ON " + _co_same("C", "R") +
            " WHERE R.REC_STATUS = 'A' AND C.REC_STATUS = 'A' AND " + _co_same("A", "R", "B1_MASTER_ID") +
            " AND " + condition + ")")


_CO_OLD_SQL = "DATEADD(year, -3, CAST(GETDATE() AS date))"
_CO_PAID = _co_fee(
    "F.GF_ITEM_STATUS_FLAG = 'INVOICED' AND F.GF_FEE >= 0 AND (SELECT ISNULL(SUM(P.FEE_ALLOCATION),0) "
    "FROM dbo.X4PAYMENT_FEEITEM AS P WHERE " + _co_same("P", "F") +
    " AND P.FEEITEM_SEQ_NBR = F.FEEITEM_SEQ_NBR AND ISNULL(P.REC_STATUS,'A') = 'A') >= F.GF_FEE")
_CO_FIRE = _co_task("'Fire Inspection'")
_CO_FIRE_APPROVED = _co_task("'Fire Inspection' AND G.SD_APP_DES = 'Approved'")
# CO2 (7.29): an Approved Fire Inspection task beside another that is not
# approved. The approved one counts (D-83, maintainer, December 24, 2026); the
# row says "C" so the page can still name the other as a flag.
_CO_FIRE_CONFLICT = _co_task("'Fire Inspection' AND ISNULL(G.SD_APP_DES,'') <> 'Approved'")


def _co_broken_link(result):
    """A field containing either wire delimiter cannot be read reliably."""
    return " OR ".join(field + " LIKE '%[|~]%'" for field in
                       ("C.B1_ALT_ID", "C.B1_PER_CATEGORY", "C.B1_APPL_STATUS", result))


# Keep this count comparable to the trial queue. Missing trades or an absent
# Fire task are manual checks. An unreadable link or closed-out trade blocks.
_CO_BLOCKING_LINK = _co_linked(
    "(" + _co_broken_link(_co_latest_final("C")) + " OR " + _co_norm("C.B1_ALT_ID") + " = '' OR " + _CO_CATEGORY + " = ''"
    " OR (" + _CO_TRADE_IN + " AND (" + _CO_STATUS + " = ''"
    " OR " + _CO_CLOSED + " OR NOT (" + _co_final_approved("C") + "))))")
# 7.30: the page holds a permit with no issue date ("Verify the issue
# date"), so the count does too; they now agree on every CO2 case.
_CO_ISSUE_DATE = ("EXISTS (SELECT 1 FROM dbo.GPROCESS AS G WHERE " + _co_same("G", "A") +
                  " AND G.SD_PRO_DES = 'Permit Issuance' AND " + ISSUED_TASK_STATUS_SQL + " AND G.SD_CHK_LV2 = 'Y'"
                  " AND G.G6_STAT_DD IS NOT NULL)")
# 7.81 (D-117): a permit whose certificate task is at one of these is Clean-Up on
# the page (CONFIG.CO.SETTLED_STATUSES; a test keeps the two lists equal). The
# task read is CO_SQL's own, but for its tie-break on the optional start column.
CO_SETTLED_STATUSES = ("Issued", "No CoO Required", "Closed", "Void")
_CO_SETTLED = (_co_norm("(SELECT TOP 1 G.SD_APP_DES FROM dbo.GPROCESS AS G WHERE " + _co_same("G", "A") +
                        " AND G.SD_PRO_DES = 'Certificate of Occupancy' AND ISNULL(G.SD_CHK_LV2,'N') <> 'Y'"
                        " ORDER BY CASE WHEN G.SD_CHK_LV1 = 'Y' THEN 0 ELSE 1 END, G.G6_STAT_DD DESC,"
                        " G.SD_STP_NUM DESC, G.SD_APP_DES)") +
               " IN (%s)" % ", ".join("'%s'" % s for s in CO_SETTLED_STATUSES))
_CO_READY_SQL = (_CO_PAID + " AND (NOT " + _CO_TASK_DONE + " OR " + _CO_LATER_OPEN + ")"
                 " AND " + _CO_ISSUE_DATE + " AND " + _co_final_approved("A") +
                 " AND (A.B1_ALT_ID LIKE 'BLDNRC%' OR NOT " + _CO_FIRE + " OR " + _CO_FIRE_APPROVED + ")"
                 " AND NOT " + _CO_BLOCKING_LINK + " AND NOT " + _CO_SETTLED)

# The Certificate of Occupancy list (CO1/CO2, 7.26; DATABASE_VIEWS
# "certificates"). One row per issued BLDNRC / BLDNCC permit whose
# certificate task is unfinished (including potential reopenings), with an
# invoiced COO1 or ZNCOO fee (the permits needing a certificate) or has that task open
# without one (the clean-up group the maintainer asked for). 5,279 permits on
# the December 19, 2026 city run. The row carries the facts; the page applies
# the rules (59i-certificates.js), so they are tested in one place:
#   FeeState       INVOICED, NEW (assessed only), OTHER (voided, credited) or
#                  NONE: the best COO1 or ZNCOO line on the permit
#   FeePaid        Y when an invoiced line is covered by its own payments
#                  (X4PAYMENT_FEEITEM; maintainer, December 19: 1,353 of 1,358)
#   CoTaskReopened N without completion, Y for a later open task, U for
#                  uncertain order (verify before issue or clean-up).
#   CoTask*        the open Certificate of Occupancy task: status, active
#                  (CO2, 7.29: the status is '' rather than NULL. An open task
#                  usually has none, and an optional column no row carries
#                  makes the server refuse the whole list.)
#   CoTask{StatusDate,By,Comment}  7.78: when that status was set, by whom, and
#                  the comment entered with it, all from the same task row ('' for
#                  none, for the same reason as the status)
#   Fire*          the Fire Inspection task (BLDNCC only matters): any, and
#                  whether one is Approved (C: an Approved one and another
#                  that is not: approved, with a flag; D-83)
#   CoTaskStart    7.41: when the open certificate task became active (the
#                  Days column counts from it): GPROCESS's track start date
#                  (read so that a table without that column answers NULL
#                  instead of failing: the unqualified name binds to
#                  GPROCESS's column when it has one, and otherwise to the
#                  NULL of the same name on A), or (7.43; Madison's answered
#                  none) the latest completed task earlier in the workflow.
#                  CoTaskStartFrom says which: T, P, or empty.
#   Fire{Status,Date,Inspector}  7.43: the Fire Inspection task that counts
#                  (an Approved one, else the latest), for Full details
#   Final*         the building permit own most recent resulted Final, and
#                  (7.41) the inspector who resulted it
#   Links          its related records (XAPP2REF, the permit as the parent),
#                  one per entry: number ~ category ~ status ~ latest Final
#                  result ~ its date ~ (7.41) its inspector ~ (7.59) its
#                  Accela key as three parts, for its link; entries joined by a vertical bar. The inspector's name has any | or ~
#                  replaced by a space, so a name cannot break the list.
# Read-only, live through ERDBPROD. The contacts come beside it
# (CO_CONTACTS_SQL, 7.41).
# 7.42: without an invoiced fee, only an ACTIVE, unfinished certificate
# task lists the permit (clean-up: "task open, no fee"). Before, any
# certificate task row did, including the inactive one Accela shows under
# "Up Next" while inspections are still in progress, so staff saw thousands
# of newly issued permits as clean-up that had nothing to clean up.
CO_LIST_FROM_SQL = CO_PARENT_FROM_SQL + "\n  AND (" + _CO_INVOICED + "\n       OR " + _CO_TASK_ACTIVE_OPEN + ")"

CO_SQL = remote_batch(r"""
SET NOCOUNT ON;

SELECT A.B1_ALT_ID AS RecordID,
       iss.IssuedDate AS IssuedDate,
       A.B1_APPL_STATUS AS Status,
       A.B1_PER_TYPE AS RecordType, A.B1_PER_SUB_TYPE AS RecordSubType, A.B1_PER_CATEGORY AS RecordCategory,
       ad.AddrLine AS Address, BW.B1_WORK_DESC AS Description,
       A.B1_PER_ID1 AS AccelaID1, A.B1_PER_ID2 AS AccelaID2, A.B1_PER_ID3 AS AccelaID3,
       CASE WHEN /* FEE_INVOICED */ THEN 'INVOICED'
            WHEN /* FEE_NEW */ THEN 'NEW'
            WHEN /* FEE_ANY */ THEN 'OTHER' ELSE 'NONE' END AS FeeState,
       CASE WHEN /* FEE_PAID */ THEN 'Y' ELSE 'N' END AS FeePaid,
       ISNULL(ct.SD_APP_DES, '') AS CoTaskStatus,
       ISNULL(CONVERT(varchar(10), ct.G6_STAT_DD, 23), '') AS CoTaskStatusDate,
       LTRIM(RTRIM(ISNULL(ct.GA_FNAME,'') + ' ' + ISNULL(ct.GA_LNAME,''))) AS CoTaskBy,
       ISNULL(LEFT(ct.SD_COMMENT, 1000), '') AS CoTaskComment,
       CASE WHEN ct.SD_CHK_LV1 = 'Y' THEN 'Y' ELSE 'N' END AS CoTaskActive,
       COALESCE(ct.TrackStart, pv.PreviousDone) AS CoTaskStart,
       CASE WHEN ct.TrackStart IS NOT NULL THEN 'T' WHEN pv.PreviousDone IS NOT NULL THEN 'P' END AS CoTaskStartFrom,
       CASE WHEN NOT /* TASK_DONE */ THEN 'N'
            WHEN /* LATER_OPEN */ THEN 'Y' ELSE 'U' END AS CoTaskReopened,
       CASE WHEN /* FIRE_TASK */ THEN 'Y' ELSE 'N' END AS FireTask,
       CASE WHEN /* FIRE_APPROVED */ AND /* FIRE_CONFLICT */ THEN 'C'
            WHEN /* FIRE_APPROVED */ THEN 'Y' ELSE 'N' END AS FireApproved,
       fi.SD_APP_DES AS FireStatus, fi.G6_STAT_DD AS FireDate,
       NULLIF(LTRIM(RTRIM(ISNULL(fi.GA_FNAME,'') + ' ' + ISNULL(fi.GA_LNAME,''))),'') AS FireInspector,
       fn.G6_STATUS AS FinalResult, fn.G6_COMPL_DD AS FinalDate,
       NULLIF(LTRIM(RTRIM(ISNULL(fn.GA_FNAME,'') + ' ' + ISNULL(fn.GA_LNAME,''))),'') AS FinalInspector,
       STUFF((SELECT '|' + CASE WHEN /* BROKEN_LINK */ THEN '~~~~'
                     ELSE ISNULL(C.B1_ALT_ID, '') + '~' + ISNULL(C.B1_PER_CATEGORY, '') + '~' + ISNULL(C.B1_APPL_STATUS, '')
                     + '~' + ISNULL(cf.G6_STATUS, '') + '~' + ISNULL(CONVERT(varchar(10), cf.G6_COMPL_DD, 23), '')
                     + '~' + REPLACE(REPLACE(LTRIM(RTRIM(ISNULL(cf.GA_FNAME,'') + ' ' + ISNULL(cf.GA_LNAME,''))), '|', ' '), '~', ' ')
                     + '~' + C.B1_PER_ID1 + '~' + C.B1_PER_ID2 + '~' + C.B1_PER_ID3 END
              FROM dbo.XAPP2REF AS R
              JOIN dbo.B1PERMIT AS C ON /* CHILD_KEY */
              OUTER APPLY (SELECT TOP 1 I.G6_STATUS, I.G6_COMPL_DD, I.GA_FNAME, I.GA_LNAME FROM dbo.G6ACTION AS I
                           WHERE /* CHILD_FINAL_KEY */ AND I.REC_STATUS = 'A' AND I.G6_ACT_TYP = 'Final'
                             AND ISNULL(I.INSP_RESULT_TYPE,'') <> '' AND ISNULL(I.G6_STATUS,'') <> 'Rescheduled'
                           ORDER BY I.G6_COMPL_DD DESC, I.G6_ACT_NUM DESC) AS cf
              WHERE R.REC_STATUS = 'A' AND C.REC_STATUS = 'A' AND /* PARENT_KEY */
              ORDER BY C.B1_ALT_ID
              FOR XML PATH(''), TYPE).value('.', 'nvarchar(max)'), 1, 1, '') AS Links
FROM (SELECT A.SERV_PROV_CODE, A.B1_PER_ID1, A.B1_PER_ID2, A.B1_PER_ID3, A.B1_ALT_ID,
             A.B1_APPL_STATUS, A.B1_PER_TYPE, A.B1_PER_SUB_TYPE, A.B1_PER_CATEGORY,
             CAST(NULL AS datetime) AS SD_TRACK_START_DATE   -- CoTaskStart when GPROCESS has none
/* CO_CANDIDATES */) AS A
OUTER APPLY (SELECT MAX(G.G6_STAT_DD) AS IssuedDate FROM dbo.GPROCESS AS G
             WHERE /* TASK_KEY */ AND G.SD_PRO_DES = 'Permit Issuance' AND /* ISSUED_STATUS */
               AND G.SD_CHK_LV2 = 'Y') AS iss
-- Keep the step, status and start together even when status dates tie.
-- The optional unqualified start column binds to A's NULL when absent.
-- An inactive task supplies neither a start nor a previous-step estimate.
OUTER APPLY (SELECT TOP 1 G.SD_APP_DES, G.SD_CHK_LV1, G.SD_STP_NUM, G.G6_STAT_DD, G.GA_FNAME, G.GA_LNAME, G.SD_COMMENT,
                    CASE WHEN G.SD_CHK_LV1 = 'Y' THEN SD_TRACK_START_DATE END AS TrackStart
             FROM dbo.GPROCESS AS G
             WHERE /* TASK_KEY */ AND G.SD_PRO_DES = 'Certificate of Occupancy'
               AND ISNULL(G.SD_CHK_LV2,'N') <> 'Y'
             ORDER BY CASE WHEN G.SD_CHK_LV1 = 'Y' THEN 0 ELSE 1 END, G.G6_STAT_DD DESC,
                      CASE WHEN G.SD_CHK_LV1 = 'Y' THEN SD_TRACK_START_DATE END DESC,
                      G.SD_STP_NUM DESC, G.SD_APP_DES) AS ct
OUTER APPLY (SELECT MAX(G.G6_STAT_DD) AS PreviousDone FROM dbo.GPROCESS AS G
             WHERE /* TASK_KEY */ AND ct.SD_CHK_LV1 = 'Y' AND G.SD_CHK_LV2 = 'Y'
               AND G.SD_PRO_DES <> 'Certificate of Occupancy' AND G.SD_STP_NUM < ct.SD_STP_NUM) AS pv
-- 7.43: the Fire Inspection task as staff read it in Full details: its
-- status, status date and who set it (GPROCESS's action-by names, as
-- TASKS_SQL). The task that counts: an Approved one first (D-83), then the
-- latest status; the Fire rules still use FireTask and FireApproved.
OUTER APPLY (SELECT TOP 1 G.SD_APP_DES, G.G6_STAT_DD, G.GA_FNAME, G.GA_LNAME FROM dbo.GPROCESS AS G
             WHERE /* TASK_KEY */ AND G.SD_PRO_DES = 'Fire Inspection'
             ORDER BY CASE WHEN G.SD_APP_DES = 'Approved' THEN 0 ELSE 1 END, G.G6_STAT_DD DESC,
                      G.SD_APP_DES, G.GA_LNAME, G.GA_FNAME) AS fi
OUTER APPLY (SELECT TOP 1 I.G6_STATUS, I.G6_COMPL_DD, I.GA_FNAME, I.GA_LNAME FROM dbo.G6ACTION AS I
             WHERE /* FINAL_KEY */ AND I.REC_STATUS = 'A' AND I.G6_ACT_TYP = 'Final'
               AND ISNULL(I.INSP_RESULT_TYPE,'') <> '' AND ISNULL(I.G6_STATUS,'') <> 'Rescheduled'
             ORDER BY I.G6_COMPL_DD DESC, I.G6_ACT_NUM DESC) AS fn
LEFT JOIN dbo.BWORKDES AS BW
  ON BW.SERV_PROV_CODE = A.SERV_PROV_CODE AND BW.B1_PER_ID1 = A.B1_PER_ID1
 AND BW.B1_PER_ID2 = A.B1_PER_ID2 AND BW.B1_PER_ID3 = A.B1_PER_ID3
OUTER APPLY (   -- street line, primary address first (as ISSUANCE_SQL)
/* ADDRESS_LINE */
) AS ad
ORDER BY A.B1_ALT_ID;
""".replace("/* ADDRESS_LINE */", ADDRESS_LINE_SQL)
   .replace("/* CO_CANDIDATES */", CO_LIST_FROM_SQL)
   .replace("/* FEE_INVOICED */", _CO_INVOICED)
   .replace("/* FEE_NEW */", _co_fee("F.GF_ITEM_STATUS_FLAG = 'NEW'"))
   .replace("/* FEE_ANY */", _co_fee("1 = 1"))
   .replace("/* FEE_PAID */", _CO_PAID)
   .replace("/* TASK_DONE */", _CO_TASK_DONE)
   .replace("/* LATER_OPEN */", _CO_LATER_OPEN)
   .replace("/* FIRE_TASK */", _CO_FIRE)
   .replace("/* FIRE_APPROVED */", _CO_FIRE_APPROVED)
   .replace("/* FIRE_CONFLICT */", _CO_FIRE_CONFLICT)
   .replace("/* CHILD_KEY */", _co_same("C", "R"))
   .replace("/* BROKEN_LINK */", _co_broken_link("cf.G6_STATUS"))
   .replace("/* CHILD_FINAL_KEY */", _co_same("I", "C"))
   .replace("/* PARENT_KEY */", _co_same("A", "R", "B1_MASTER_ID"))
   .replace("/* TASK_KEY */", _co_same("G", "A")).replace("/* ISSUED_STATUS */", ISSUED_TASK_STATUS_SQL)
   .replace("/* FINAL_KEY */", _co_same("I", "A")))

# The contacts on the permits the Certificate of Occupancy tab lists (7.41):
# the issued-permit contacts query (record_contacts_sql) over CO_SQL's own
# candidates. Until 7.41 the tab had no contacts at all ("No contact on
# file" on every permit), though Accela lists licensed professionals and
# contacts on them; a CO permit issued more than twenty years ago, or closed,
# is not in the Issued permits list, so that list's contacts cannot stand in.
CO_CONTACTS_SQL = record_contacts_sql(CO_LIST_FROM_SQL)


CO_PROBES = (
    # The related-records table alone (no REC_STATUS): fails only if
    # XAPP2REF or its master/record columns are named differently.
    ("db_co_relations_live",
     remote_count("FROM dbo.XAPP2REF AS R WHERE R.SERV_PROV_CODE = 'MADISON' AND EXISTS (SELECT 1 "
                  "FROM dbo.B1PERMIT AS A WHERE " + _co_same("A", "R", "B1_MASTER_ID") +
                  " AND (A.B1_ALT_ID LIKE 'BLDNRC%' OR A.B1_ALT_ID LIKE 'BLDNCC%'))")),
    # The other direction: a BLDNRC / BLDNCC permit listed UNDER another record.
    ("db_co_relations_reverse",
     remote_count("FROM dbo.XAPP2REF AS R WHERE R.SERV_PROV_CODE = 'MADISON' AND EXISTS (SELECT 1 "
                  "FROM dbo.B1PERMIT AS A WHERE " + _co_same("A", "R") +
                  " AND (A.B1_ALT_ID LIKE 'BLDNRC%' OR A.B1_ALT_ID LIKE 'BLDNCC%'))")),
    ("db_co_issued_open", remote_count(CO_PARENT_FROM_SQL)),
    ("db_co_fee_any", remote_count(CO_PARENT_FROM_SQL + "\n  AND " + _co_fee("1 = 1"))),
    ("db_co_fee_new", remote_count(CO_PARENT_FROM_SQL + "\n  AND " + _co_fee("F.GF_ITEM_STATUS_FLAG = 'NEW'"))),
    ("db_co_fee_other",
     remote_count(CO_PARENT_FROM_SQL + "\n  AND " +
                  _co_fee("ISNULL(F.GF_ITEM_STATUS_FLAG,'') NOT IN ('NEW','INVOICED')"))),
    ("db_co_fee_zoning",
     remote_count(CO_CANDIDATE_FROM_SQL + "\n  AND NOT " +
                  _co_fee("F.GF_ITEM_STATUS_FLAG = 'INVOICED' AND ISNULL(F.GF_FEE, 0) >= 0", ("COO1",)))),
    ("db_co_candidates_live", remote_count(CO_CANDIDATE_FROM_SQL)),
    # Paid, two ways: the fee line's own payments (X4PAYMENT_FEEITEM; fails
    # alone if that table differs), and the permit's whole balance.
    ("db_co_fee_paid", remote_count(CO_PARENT_FROM_SQL + "\n  AND " + _CO_PAID)),
    ("db_co_balance_zero",
     remote_count(CO_CANDIDATE_FROM_SQL + "\n  AND EXISTS (SELECT 1 FROM dbo.BPERMIT_DETAIL AS PD WHERE " +
                  _co_same("PD", "A") + " AND ISNULL(PD.BALANCE,0) <= 0)")),
    ("db_co_commercial", remote_count(CO_CANDIDATE_FROM_SQL + "\n  AND A.B1_ALT_ID LIKE 'BLDNCC%'")),
    ("db_co_task_active",
     remote_count(CO_CANDIDATE_FROM_SQL + "\n  AND " +
                  _co_task("'Certificate of Occupancy' AND G.SD_CHK_LV1 = 'Y' AND ISNULL(G.SD_CHK_LV2,'N') <> 'Y'"))),
    ("db_co_no_task",
     remote_count(CO_CANDIDATE_FROM_SQL + "\n  AND NOT " + _co_task("'Certificate of Occupancy'"))),
    ("db_co_task_no_fee",
     remote_count(CO_PARENT_FROM_SQL + "\n  AND " + _co_task("'Certificate of Occupancy'") +
                  "\n  AND NOT " + _CO_INVOICED)),
    ("db_co_older",
     remote_count(CO_CANDIDATE_FROM_SQL + "\n  AND NOT EXISTS (SELECT 1 FROM dbo.GPROCESS AS G WHERE " +
                  _co_same("G", "A") + " AND G.SD_PRO_DES = 'Permit Issuance' AND " + ISSUED_TASK_STATUS_SQL +
                  " AND G.SD_CHK_LV2 = 'Y' AND G.G6_STAT_DD >= " + _CO_OLD_SQL + ")")),
) + tuple(
    ("db_co_linked_" + key, remote_count(CO_CANDIDATE_FROM_SQL + "\n  AND " +
                                         _co_linked(_co_category_in(names))))
    for key, names in CO_TRADES
) + (
    ("db_co_no_trade", remote_count(CO_CANDIDATE_FROM_SQL + "\n  AND NOT " + _co_linked(_CO_TRADE_IN))),
    ("db_co_trade_links", remote_count(CO_LINKED_FROM_SQL + "\n  AND " + _CO_TRADE_IN)),
    ("db_co_other_links", remote_count(CO_LINKED_FROM_SQL + "\n  AND NOT (" + _CO_TRADE_IN + ")")),
    ("db_co_trade_closed_out",
     remote_count(CO_LINKED_FROM_SQL + "\n  AND " + _CO_TRADE_IN + " AND " + _CO_CLOSED)),
    ("db_co_trade_final_approved",
     remote_count(CO_LINKED_FROM_SQL + "\n  AND " + _CO_TRADE_IN + " AND " + _co_final_approved("C"))),
    ("db_co_trade_final_other",
     remote_count(CO_LINKED_FROM_SQL + "\n  AND " + _CO_TRADE_IN + " AND " + _co_latest_final("C") +
                  " IS NOT NULL AND NOT (" + _co_final_approved("C") + ")")),
    ("db_co_building_final",
     remote_count(CO_CANDIDATE_FROM_SQL + "\n  AND " + _co_latest_final("A") + " IS NOT NULL")),
    ("db_co_building_final_approved",
     remote_count(CO_CANDIDATE_FROM_SQL + "\n  AND " + _co_final_approved("A"))),
    ("db_co_fire_task",
     remote_count(CO_CANDIDATE_FROM_SQL + "\n  AND A.B1_ALT_ID LIKE 'BLDNCC%' AND " + _co_task("'Fire Inspection'"))),
    ("db_co_fire_approved",
     remote_count(CO_CANDIDATE_FROM_SQL + "\n  AND A.B1_ALT_ID LIKE 'BLDNCC%' AND " +
                  _co_task("'Fire Inspection' AND G.SD_APP_DES = 'Approved'"))),
    ("db_co_ready", remote_count(CO_CANDIDATE_FROM_SQL + "\n  AND " + _CO_READY_SQL)),
    # 7.26: the permits the Certificate of Occupancy tab lists (CO_SQL).
    ("db_certificates_live", remote_count(CO_LIST_FROM_SQL)),
    # 7.41: the contacts CO_CONTACTS_SQL reads on those permits (licensed
    # professionals and record contacts), as db_issued_contacts_live does
    # for the issued list.
    ("db_certificate_contacts_live",
     remote_count("FROM (SELECT L.B1_PER_ID1 FROM dbo.B3CONTRA AS L WHERE ISNULL(L.REC_STATUS,'A') = 'A' "
     "AND EXISTS (SELECT 1 " + CO_LIST_FROM_SQL + " AND " + _co_same("A", "L") + ") "
     "UNION ALL SELECT C.B1_PER_ID1 FROM dbo.B3CONTACT AS C WHERE C.REC_STATUS = 'A' "
     "AND EXISTS (SELECT 1 " + CO_LIST_FROM_SQL + " AND " + _co_same("A", "C") + ")) AS contacts")),
    # 7.41: the Days column counts from when the open certificate task became
    # active (CoTaskStart, GPROCESS's track start date). 1 when GPROCESS has
    # that column, 0 when it does not (then every row counts from the issue
    # date and says so).
    ("db_co_task_start_column",
     remote_count("FROM sys.columns AS c WHERE c.object_id = OBJECT_ID('dbo.GPROCESS') AND c.name = 'SD_TRACK_START_DATE' "
                  "AND EXISTS (SELECT 1 FROM dbo.GPROCESS AS G WHERE G.SERV_PROV_CODE = 'MADISON')")),
    # Listed permits whose active open certificate task has that date, read
    # as CO_SQL reads it (compare with db_co_task_active).
    ("db_co_task_start",
     remote_count("FROM (SELECT A.SERV_PROV_CODE, A.B1_PER_ID1, A.B1_PER_ID2, A.B1_PER_ID3, "
     "CAST(NULL AS datetime) AS SD_TRACK_START_DATE " + CO_LIST_FROM_SQL + ") AS A "
     "WHERE (SELECT TOP 1 SD_TRACK_START_DATE AS TrackStart FROM dbo.GPROCESS AS G WHERE " + _co_same("G", "A") +
     " AND G.SD_PRO_DES = 'Certificate of Occupancy' AND G.SD_CHK_LV1 = 'Y' AND ISNULL(G.SD_CHK_LV2,'N') <> 'Y'"
     " ORDER BY G.G6_STAT_DD DESC, TrackStart DESC) IS NOT NULL")),
    # 7.43: listed permits whose active open certificate task has a completed
    # task at a lower step, the date Days falls back to (CoTaskStartFrom P).
    # Compare with db_co_task_active: a large gap means the step numbers do
    # not order Madison's workflow the way the query assumes.
    ("db_co_task_start_previous",
     remote_count(CO_LIST_FROM_SQL + "\n  AND EXISTS (SELECT 1 FROM dbo.GPROCESS AS C "
     "JOIN dbo.GPROCESS AS G ON " + _co_same("G", "C") + " AND G.SD_CHK_LV2 = 'Y' "
     "AND G.SD_PRO_DES <> 'Certificate of Occupancy' AND G.SD_STP_NUM < C.SD_STP_NUM "
     "WHERE " + _co_same("C", "A") + " AND C.SD_PRO_DES = 'Certificate of Occupancy' "
     "AND C.SD_CHK_LV1 = 'Y' AND ISNULL(C.SD_CHK_LV2,'N') <> 'Y')")),
    # CO2 (7.29): cases whose handling the owner has not decided yet. Each
    # is a count only; a non-zero number is a question for the owner.
    # Commercial candidates with Approved and not-approved Fire Inspection
    # tasks (the approved one counts, D-83; the row carries a flag).
    ("db_co_fire_conflict",
     remote_count(CO_CANDIDATE_FROM_SQL + "\n  AND A.B1_ALT_ID LIKE 'BLDNCC%' AND " + _CO_FIRE_APPROVED +
                  " AND " + _CO_FIRE_CONFLICT)),
    # Separate verified order from overlaps that require a staff check.
    ("db_co_task_reopened",
     remote_count(CO_ISSUED_FROM_SQL + "\n  AND " + _CO_TASK_DONE + "\n  AND " + _CO_LATER_OPEN)),
    ("db_co_task_uncertain",
     remote_count(CO_ISSUED_FROM_SQL + "\n  AND " + _CO_TASK_DONE + "\n  AND " + _CO_TASK_ACTIVE_OPEN +
                  "\n  AND NOT " + _CO_LATER_OPEN)),
    ("db_co_task_stale",
     remote_count(CO_ISSUED_FROM_SQL + "\n  AND " + _CO_TASK_DONE + "\n  AND " + _CO_TASK_IDLE_OPEN +
                  "\n  AND NOT " + _CO_TASK_ACTIVE_OPEN)),
    # 7.30: listed permits with a negative invoiced fee line (a credit). It
    # never counts as the fee or as paid.
    ("db_co_fee_negative",
     remote_count(CO_LIST_FROM_SQL + "\n  AND " + _co_fee("F.GF_ITEM_STATUS_FLAG = 'INVOICED' AND F.GF_FEE < 0"))),
    # Listed permits with more than 100 live related records: their Links
    # text nears the 16,384-character field limit, which refuses the whole list.
    ("db_co_many_links",
     remote_count(CO_LIST_FROM_SQL + "\n  AND (SELECT COUNT(*) FROM dbo.XAPP2REF AS R JOIN dbo.B1PERMIT AS C ON " +
                  _co_same("C", "R") + " WHERE R.REC_STATUS = 'A' AND C.REC_STATUS = 'A' AND " +
                  _co_same("A", "R", "B1_MASTER_ID") + ") > 100")),
)


# Direct-SQL migration, Phase 1: can this Windows account read each data source
# the dashboard may read directly, and how current is it? Each probe returns
# ONE number and nothing else (no rows, no names), so `--diagnose --database`
# can report it without carrying report data. All are SELECT-only and run
# against LAND_USE_SQL_DATABASE (AccelaReporting) on LAND_USE_SQL_SERVER.
#   db_active_workflow  rows in the view the Permit_Active_Workflow report reads
#                       (the same view, so the same population; it is live)
#   db_copy_age_hours   hours since the newest workflow change in the base
#                       tables, which are a DAILY copy of Accela (December 2026:
#                       a day behind). Measures the latest recorded activity
#                       in the copy, not when the copy ran (roadmap A4).
#   db_site_plan        tasks LAND_USE_SQL lists, from the daily copy: the
#                       active tasks, plus every subtask of an active LM
#                       Agency Verification, finished or not (same record
#                       types, not Closed, opened in the last year; 5.61
#                       counted the whole table: 68,666 on a real PC)
#   db_site_plan_live   the same tasks from LAND_USE_LIVE_SQL's tables. On the
#                       same data the two counts are equal
#                       (tests/test_site_plan_cases.py), so a difference is
#                       what changed since the copy was made. Up to 7.45
#                       db_site_plan left out the inactive subtasks, so do not
#                       compare it with a count recorded before that.
#   db_historic_live    active Landmark / Local Historic Review tasks read live
#                       through the ERDBPROD linked server, the route the
#                       Historic query takes (EXEC ... AT runs it remotely;
#                       OPENQUERY's 8,000-character limit does not apply).
def _issuance_reviews(*tests):
    """The count of permits at Permit Issuance with (EXISTS) or without (NOT
    EXISTS) a workflow task `g` that meets each condition."""
    return remote_count(
        "FROM (SELECT DISTINCT A.SERV_PROV_CODE, A.B1_PER_ID1, A.B1_PER_ID2, A.B1_PER_ID3 " + ISSUANCE_CANDIDATE_FROM_SQL + "".join(
            " AND " + exists + " (SELECT 1 FROM dbo.GPROCESS AS g WHERE g.SERV_PROV_CODE = A.SERV_PROV_CODE AND g.B1_PER_ID1 = A.B1_PER_ID1 "
            "AND g.B1_PER_ID2 = A.B1_PER_ID2 AND g.B1_PER_ID3 = A.B1_PER_ID3 AND " + condition + ")"
            for exists, condition in zip(tests[::2], tests[1::2])) + ") AS permits")


DB_PROBES = (
    ("db_active_workflow",
     "SELECT COUNT_BIG(*) FROM dbo.BI_PERMIT_ACTIVE_WORKFLOW"),
    ("db_copy_age_hours",
     "SELECT DATEDIFF(hour, MAX(REC_DATE), GETDATE()) FROM dbo.GPROCESS "
     "WHERE SERV_PROV_CODE = 'MADISON'"),
    ("db_site_plan",
     "SELECT COUNT_BIG(*) FROM dbo.PL_LAND_WORKFLOW AS wf\n" + LAND_USE_WHERE_SQL),
    # Roadmap B2: active Site Plan tasks whose name repeats on the same record
    # with different workflow keys (T_ID4/T_ID5). Above 0 means real repeated
    # tasks exist, which the page keeps apart by those keys (5.71); 0 means
    # one row per name, so the keys' meaning has not mattered yet.
    ("db_site_plan_repeats",
     "SELECT COUNT_BIG(*) FROM (SELECT RECORD_ID FROM dbo.PL_LAND_WORKFLOW "
     "WHERE TASK_IS_ACTIVE = 'Y' "
     "AND (RECORD_ID LIKE 'LNDUSE%' OR RECORD_ID LIKE 'LNDMAP%' OR RECORD_ID LIKE 'LNDMAC%' "
     "OR RECORD_ID LIKE 'LNDSPR%') AND ISNULL(RECORD_STATUS, '') <> 'Closed' "
     "AND RECORD_OPEN_DATE >= DATEADD(year, -1, CAST(GETDATE() AS date)) "
     "AND RECORD_OPEN_DATE < DATEADD(day, 1, CAST(GETDATE() AS date)) "
     "GROUP BY RECORD_ID, [PARENT_TASK#], TASK "
     "HAVING COUNT(DISTINCT CONCAT(T_ID4, '/', T_ID5)) > 1) AS repeated"),
    ("db_historic_live",
     remote_count("FROM dbo.GPROCESS WHERE SERV_PROV_CODE = 'MADISON' "
     "AND SD_PRO_DES IN ('Landmark Review', 'Local Historic Review') "
     "AND SD_CHK_LV1 = 'Y'")),
    # The live workflow-task list (TASKS_SQL), counted the same way: proves the
    # account can read GPROCESS and B1PERMIT through the link, and gives the
    # row count to compare with Accela (5.69).
    ("db_tasks_live", remote_count(TASKS_CANDIDATE_FROM_SQL)),
    # One shared population: diagnostics count distinct permits, not duplicate
    # active task rows. Fee items are counted once via EXISTS.
    ("db_issuance_live",
     remote_count("FROM (SELECT DISTINCT A.SERV_PROV_CODE, A.B1_PER_ID1, "
     "A.B1_PER_ID2, A.B1_PER_ID3 " + ISSUANCE_CANDIDATE_FROM_SQL + ") AS permits")),
    # 7.73 (D-106): those that Sign/Letter lists. 0 while Accela shows sign permits
    # at Issuance means that their task or record type has another name here.
    ("db_issuance_signs",
     remote_count("FROM (SELECT DISTINCT A.SERV_PROV_CODE, A.B1_PER_ID1, "
     "A.B1_PER_ID2, A.B1_PER_ID3 " + ISSUANCE_CANDIDATE_FROM_SQL + " AND A.B1_ALT_ID LIKE 'ZON%') AS permits")),
    ("db_issuance_fees_new",
     remote_count("FROM dbo.F4FEEITEM AS F WHERE F.REC_STATUS = 'A' "
     "AND F.GF_ITEM_STATUS_FLAG = 'NEW' AND EXISTS (SELECT 1 " + ISSUANCE_CANDIDATE_FROM_SQL +
     " AND A.SERV_PROV_CODE = F.SERV_PROV_CODE AND A.B1_PER_ID1 = F.B1_PER_ID1 "
     "AND A.B1_PER_ID2 = F.B1_PER_ID2 AND A.B1_PER_ID3 = F.B1_PER_ID3)")),
    # Permits there whose Plan or Zoning Review never finished though it is not
    # active: Needs verification since December 24, 2026. A number near
    # db_issuance_live means that Madison leaves such tasks open as a rule.
    ("db_issuance_unfinished_review", _issuance_reviews("EXISTS", ISSUANCE_UNFINISHED_REVIEW_SQL)),
    # Permits whose Plan and Zoning Review were both never started: not held
    # (7.58). 109 on December 26, 2026.
    ("db_issuance_never_started", _issuance_reviews("EXISTS", ISSUANCE_NEVER_STARTED_SQL)),
    # Those with an unfinished review whose every such review reads Approved. Many: the city
    # does not set the flag, and the rule needs another look before release.
    ("db_issuance_approved_unmarked",
     _issuance_reviews("EXISTS", ISSUANCE_UNFINISHED_REVIEW_SQL, "NOT EXISTS",
                       ISSUANCE_UNFINISHED_REVIEW_SQL + " AND UPPER(LTRIM(RTRIM(ISNULL(g.SD_APP_DES,'')))) <> 'APPROVED'")),
    # 7.66 (D-97): trade permits there that wait for a linked building permit, and
    # other permits linked to one (not held: is a trade category missing?).
    ("db_issuance_building_waits",
     remote_count("FROM (SELECT DISTINCT A.SERV_PROV_CODE, A.B1_PER_ID1, A.B1_PER_ID2, A.B1_PER_ID3 " +
                  ISSUANCE_CANDIDATE_FROM_SQL + _iss_waits(True) + ") AS permits")),
    ("db_issuance_building_other",
     remote_count("FROM (SELECT DISTINCT A.SERV_PROV_CODE, A.B1_PER_ID1, A.B1_PER_ID2, A.B1_PER_ID3 " +
                  ISSUANCE_CANDIDATE_FROM_SQL + _iss_waits(False) + ") AS permits")),
    # 7.87 (D-125): permits there, sign permits aside, with no licensed professional.
    ("db_issuance_no_professional",
     remote_count("FROM (SELECT DISTINCT A.SERV_PROV_CODE, A.B1_PER_ID1, A.B1_PER_ID2, A.B1_PER_ID3 " +
                  ISSUANCE_CANDIDATE_FROM_SQL + " AND A.B1_ALT_ID NOT LIKE 'ZON%' AND NOT EXISTS (SELECT 1 FROM dbo.B3CONTRA AS x "
                  "WHERE x.SERV_PROV_CODE = A.SERV_PROV_CODE AND x.B1_PER_ID1 = A.B1_PER_ID1 AND x.B1_PER_ID2 = A.B1_PER_ID2 "
                  "AND x.B1_PER_ID3 = A.B1_PER_ID3 AND ISNULL(x.REC_STATUS,'A') = 'A')) AS permits")),
    # 7.53: ISSUANCE_SQL also reads the applicant, the professional and the
    # Intake history. An account refused one of these tables would lose the whole
    # queue, so this one count reads all three.
    ("db_issuance_people",
     remote_count("FROM (SELECT DISTINCT A.SERV_PROV_CODE, A.B1_PER_ID1, "
     "A.B1_PER_ID2, A.B1_PER_ID3 " + ISSUANCE_CANDIDATE_FROM_SQL +
     " AND (" + " OR ".join(
         "EXISTS (SELECT 1 FROM dbo.%s AS x WHERE x.SERV_PROV_CODE = A.SERV_PROV_CODE AND x.B1_PER_ID1 = A.B1_PER_ID1 "
         "AND x.B1_PER_ID2 = A.B1_PER_ID2 AND x.B1_PER_ID3 = A.B1_PER_ID3 AND %s)" % (table, rule) for table, rule in (
             ("B3CONTACT", "x.REC_STATUS = 'A' AND x.B1_CONTACT_TYPE = 'Applicant'"),
             ("B3CONTRA", "ISNULL(x.REC_STATUS,'A') = 'A'"),
             ("GPROCESS_HISTORY", "x.REC_STATUS = 'A' AND x.SD_PRO_DES = 'Intake'"))) + ")) AS permits")),
    # 6.14: the tasks LAND_USE_LIVE_SQL lists, live; db_site_plan counts the
    # same tasks in the daily copy, so the difference is a day of change.
    ("db_site_plan_live",
     remote_count(LAND_USE_LIVE_CANDIDATE_FROM_SQL)),
    # TRIAL-96-G: the parcels entered on those records (B3PARCEL), which with
    # the addresses find the building plans approved at the same place.
    ("db_site_places_live",
     remote_count("FROM dbo.B3PARCEL AS r WHERE r.REC_STATUS = 'A' AND EXISTS (SELECT 1 " + LAND_USE_LIVE_CANDIDATE_FROM_SQL +
                  " AND A.SERV_PROV_CODE = r.SERV_PROV_CODE AND A.B1_PER_ID1 = r.B1_PER_ID1"
                  " AND A.B1_PER_ID2 = r.B1_PER_ID2 AND A.B1_PER_ID3 = r.B1_PER_ID3)")),
    # Issued-permit summary (S1, 6.10): the same population ISSUED_SQL lists.
    ("db_issued_live",
     remote_count(ISSUED_CANDIDATE_FROM_SQL)),
    # 6.36: how many of them have an Assigned to Staff, and how many of those
    # find a name in G3STAFFS (counts only; the Staff column shows the user
    # id when no name is found).
    # 6.37: sizing for a longer issued list (staff asked about 5 years). The
    # same population with only the window widened; counts only, never rows.
    ("db_issued_one_year", remote_count(issued_candidates_since(1))),
    ("db_issued_two_years", remote_count(issued_candidates_since(2))),
    ("db_issued_five_years", remote_count(issued_candidates_since(5))),
    ("db_issued_assigned",
     remote_count(ISSUED_CANDIDATE_FROM_SQL + " AND NULLIF(LTRIM(RTRIM(PD.B1_ASGN_STAFF)), '') IS NOT NULL")),
    ("db_issued_assigned_named",
     remote_count(ISSUED_CANDIDATE_FROM_SQL + " AND EXISTS (SELECT 1 FROM dbo.G3STAFFS AS S "
     "WHERE S.SERV_PROV_CODE = A.SERV_PROV_CODE AND (S.USER_NAME = PD.B1_ASGN_STAFF OR S.GA_USER_ID = PD.B1_ASGN_STAFF))")),
    # 6.33: the contacts ISSUED_CONTACTS_SQL reads (licensed professionals and
    # record contacts on those permits), and the completed inspections on
    # them, so access to B3CONTRA, B3CONTACT and G6ACTION is checked.
    ("db_issued_contacts_live",
     remote_count("FROM (SELECT L.B1_PER_ID1 FROM dbo.B3CONTRA AS L WHERE ISNULL(L.REC_STATUS,'A') = 'A' "
     "AND EXISTS (SELECT 1 " + ISSUED_CANDIDATE_FROM_SQL + " AND A.SERV_PROV_CODE = L.SERV_PROV_CODE "
     "AND A.B1_PER_ID1 = L.B1_PER_ID1 AND A.B1_PER_ID2 = L.B1_PER_ID2 AND A.B1_PER_ID3 = L.B1_PER_ID3) "
     "UNION ALL SELECT C.B1_PER_ID1 FROM dbo.B3CONTACT AS C WHERE C.REC_STATUS = 'A' "
     "AND EXISTS (SELECT 1 " + ISSUED_CANDIDATE_FROM_SQL + " AND A.SERV_PROV_CODE = C.SERV_PROV_CODE "
     "AND A.B1_PER_ID1 = C.B1_PER_ID1 AND A.B1_PER_ID2 = C.B1_PER_ID2 AND A.B1_PER_ID3 = C.B1_PER_ID3)) AS contacts")),
    ("db_inspections_live",
     remote_count("FROM dbo.G6ACTION AS I WHERE I.REC_STATUS = 'A' AND ISNULL(I.INSP_RESULT_TYPE,'') <> '' "
     "AND ISNULL(I.G6_STATUS,'') <> 'Rescheduled' "
     "AND EXISTS (SELECT 1 " + ISSUED_CANDIDATE_FROM_SQL + " AND A.SERV_PROV_CODE = I.SERV_PROV_CODE "
     "AND A.B1_PER_ID1 = I.B1_PER_ID1 AND A.B1_PER_ID2 = I.B1_PER_ID2 AND A.B1_PER_ID3 = I.B1_PER_ID3)")),
    # 6.39: the inspection summary ISSUED_INSPECTIONS_SQL reads: how many of
    # the issued permits have a completed inspection (counts only).
    ("db_issued_inspections_live",
     remote_count(ISSUED_CANDIDATE_FROM_SQL + " AND EXISTS (SELECT 1 FROM dbo.G6ACTION AS I "
     "WHERE I.SERV_PROV_CODE = A.SERV_PROV_CODE AND I.B1_PER_ID1 = A.B1_PER_ID1 "
     "AND I.B1_PER_ID2 = A.B1_PER_ID2 AND I.B1_PER_ID3 = A.B1_PER_ID3 AND I.REC_STATUS = 'A' "
     "AND ISNULL(I.INSP_RESULT_TYPE,'') <> '' AND ISNULL(I.G6_STATUS,'') <> 'Rescheduled')")),
    # 6.39 timing comparison: the same issued permits counted the 6.38 way
    # (every permit's latest Issued date first, then the window). Its time
    # beside db_issued_live's shows what starting from the date saved.
    ("db_issued_old_form", remote_count(ISSUED_CANDIDATE_PER_PERMIT_SQL)),
    # 6.50: the records the Online intake queue lists (INTAKE_SQL); the
    # maintainer's count on December 11, 2026 was 1,582 (daily copy).
    ("db_intake_live", remote_count(INTAKE_CANDIDATE_FROM_SQL)),
    # 6.55: the same records split as the Online Permits chips split them, so
    # one run compares each queue with Accela. They must add up to the total.
    ("db_intake_queue_intake", remote_count(INTAKE_QUEUE_FROM_SQL + "NOT " + _INTAKE_NEEDS_INFO_SQL +
                                            " AND (" + _INTAKE_ONLINE_SQL + " OR " + _INTAKE_STAYS_SQL + ")")),
    ("db_intake_queue_needinfo", remote_count(INTAKE_QUEUE_FROM_SQL + _INTAKE_NEEDS_INFO_SQL)),
    # The rest: all of them less the two above. Asked for directly (NOT online
    # AND NOT the linked-building rule) it did not answer in 120 seconds on a
    # city PC (7.81, December 29, 2026); the three counts take a second each.
    ("db_intake_queue_other", remote_count(
        "- (SELECT COUNT_BIG(*) " + INTAKE_QUEUE_FROM_SQL + _INTAKE_NEEDS_INFO_SQL + ")"
        " - (SELECT COUNT_BIG(*) " + INTAKE_QUEUE_FROM_SQL + "NOT " + _INTAKE_NEEDS_INFO_SQL +
        " AND (" + _INTAKE_ONLINE_SQL + " OR " + _INTAKE_STAYS_SQL + ")) " + INTAKE_CANDIDATE_FROM_SQL)),
    # 7.68 (D-101): of the trade permits In Process with only Intake open,
    # those waiting for a building permit, and those linked to none, which
    # stay in Intake Task Still Open because nothing says what they wait for.
    ("db_intake_building_waits", remote_count(INTAKE_QUEUE_FROM_SQL + "NOT " + _INTAKE_NEEDS_INFO_SQL +
                                              " AND " + _INTAKE_TRADE_SQL + " AND " + _INTAKE_WAITS_SQL)),
    # (All of them less the linked ones, for the same reason.)
    ("db_intake_building_none", remote_count(
        "- (SELECT COUNT_BIG(*) " + INTAKE_QUEUE_FROM_SQL + "NOT " + _INTAKE_NEEDS_INFO_SQL +
        " AND " + _INTAKE_TRADE_SQL + " AND " + _iss_linked("1 = 1") + ") " +
        INTAKE_QUEUE_FROM_SQL + "NOT " + _INTAKE_NEEDS_INFO_SQL + " AND " + _INTAKE_TRADE_SQL)),
    ("db_issuance_no_review",
     remote_count("FROM (SELECT DISTINCT A.SERV_PROV_CODE, A.B1_PER_ID1, "
     "A.B1_PER_ID2, A.B1_PER_ID3 " + ISSUANCE_CANDIDATE_FROM_SQL +
     " AND nr.REVIEW_BASIS IS NOT NULL) AS permits")),
    # 6.70: today's routed Building inspections, the stops ROUTE_DAY_SQL lists
    # (6.85: and those resulted today that lost their order; 7.54: and today's
    # cancelled and rescheduled ones)
    # (0 is normal before inspectors set their routes, and on weekends).
    ("db_route_day_live",
     remote_count(ROUTE_DAY_CANDIDATE_FROM_SQL + " AND B.G6_ACT_DD >= CAST(GETDATE() AS date) "
     "AND B.G6_ACT_DD < DATEADD(day, 1, CAST(GETDATE() AS date))")),
    # 6.72: yesterday's completed inspections, the actuals the arrival model
    # is trained on (0 after a weekend or holiday).
    ("db_inspection_actuals_live",
     remote_count(INSPECTION_ACTUALS_FROM_SQL + " AND B.G6_COMPL_DD >= DATEADD(day, -1, CAST(GETDATE() AS date)) "
     "AND B.G6_COMPL_DD < CAST(GETDATE() AS date)")),
    # Roadmap D1 (5.75): the review-history statuses HISTORY_SQL starts from
    # (Plan / Zoning Review statuses recorded in the last 180 days).
    ("db_history_live",
     remote_count("FROM dbo.GPROCESS_HISTORY AS H JOIN dbo.B1PERMIT AS A "
     "ON A.SERV_PROV_CODE = H.SERV_PROV_CODE AND A.B1_PER_ID1 = H.B1_PER_ID1 "
     "AND A.B1_PER_ID2 = H.B1_PER_ID2 AND A.B1_PER_ID3 = H.B1_PER_ID3 "
     "WHERE A.SERV_PROV_CODE = 'MADISON' AND A.REC_STATUS = 'A' "
     "AND A.B1_PER_GROUP = 'Permitting' AND A.B1_PER_TYPE IN ('Building','Zoning') "
     "AND H.SD_PRO_DES IN ('Plan Review','Zoning Review') "
     "AND H.SD_APP_DD >= DATEADD(day, -180, CAST(GETDATE() AS date))")),
) + CO_PROBES


# Report-server error pages: what to keep. SSRS lists the error and its causes
# as "<li>Text. (rsSomeCode)</li>" items, outermost first, with links ("Get
# Online Help") and boilerplate around them.
REASON_MAX_CHARS = 400
REASON_SKIP = re.compile(
    r"^(get online help|report server error|for more information about this error"
    r"|power bi report server|sql server reporting services|reporting services error"
    r"|home|back|close)\b", re.I)
# Page titles and footers. Windows PowerShell 5.1 hands the error page over
# with the tags removed and NO line breaks ("Report Server ErrorAn error has
# occurred ...", as the Windows CI test showed), gluing these onto the real
# sentences, so they are removed wherever they appear. None of them is ever
# part of an SSRS error sentence.
REASON_BOILERPLATE = re.compile(
    r"report server error|power bi report server|sql server reporting services"
    r"|reporting services error", re.I)


def report_server_reason(body):
    """The report server's own explanation from an error page, as one line.

    Returns '' when the page has nothing recognisable. Takes the lines that
    carry an SSRS error code ("(rsProcessingAborted)"), innermost cause last,
    else the first meaningful line; strips markup and boilerplate; caps the
    length. Only error-page text is kept: an error page holds no report data.
    """
    if isinstance(body, bytes):
        text = None
        for enc in ("utf-8", "utf-16"):
            try:
                text = body.decode(enc)
                break
            except UnicodeDecodeError:
                continue
        if text is None:
            text = body.decode("latin-1")
    else:
        text = str(body)
    text = re.sub(r"(?is)<(script|style|head)\b.*?</\1>", " ", text)
    text = re.sub(r"(?i)<br\s*/?>|</?(li|ul|ol|p|div|h\d|tr|td|table|title)\b[^>]*>", "\n", text)
    text = re.sub(r"<[^>]+>", " ", text)
    text = (text.replace("&nbsp;", " ").replace("&amp;", "&").replace("&lt;", "<")
                .replace("&gt;", ">").replace("&quot;", '"').replace("&#39;", "'"))
    # Text that arrives already flattened (Windows PowerShell 5.1) has no
    # structure left, so cut it at what SSRS itself marks: the end of each
    # error, "(rsCode)", and its "Get Online Help" link. Leftover style rules
    # ("body{...}") go too.
    text = REASON_BOILERPLATE.sub("\n", text)
    text = re.sub(r"[A-Za-z0-9_.#:,-]*\{[^{}]*\}", " ", text)
    text = re.sub(r"(?i)get online help", "\n", text)
    text = re.sub(r"(\(rs[A-Za-z]+\))", "\\1\n", text)
    lines = []
    for raw in text.splitlines():
        line = re.sub(r"\s+", " ", raw).strip(" \t-*\u2022")
        if len(line) < 3 or REASON_SKIP.match(line) or line in lines:
            continue
        lines.append(line)
    coded = [l for l in lines if re.search(r"\(rs[A-Za-z]+\)", l)]
    picked = coded or lines[:1]
    reason = " ".join(picked)
    if len(reason) > REASON_MAX_CHARS:
        reason = reason[:REASON_MAX_CHARS - 3].rstrip() + "..."
    return reason
