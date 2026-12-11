"""Fixed text the Permit Review Dashboard server runs, kept out of the server code.

Part of every release (tools/make_release.py VERSION_FILES): serve_dashboard.py
imports it from the same folder. Nothing here is ever read from the shared
drive or any other file at run time - changing what every computer runs
against the report server or the database takes a new release.

  LAND_USE_SQL       the Land Use report's query on the daily copy (fallback)
  LAND_USE_LIVE_SQL  Site Plan Review read live through ERDBPROD (6.14)
  ACTIVE_WORKFLOW_SQL the active workflow report's query (ACTIVE_WORKFLOW_SOURCE)
  HISTORIC_SQL       the Historic view's live query (HISTORIC_SOURCE)
  TASKS_SQL          the live workflow-task list (/db/tasks.xml)
  ISSUANCE_SQL       the live permit-issuance queue (/db/issuance.xml)
  INTAKE_SQL         BLD records left at an open Intake task (/db/intake.xml, 6.50)
  HISTORY_SQL        review history for the Metrics panel (/db/history.xml)
  PS_FETCH_SCRIPT    PowerShell that fetches a report as the signed-in user
  PS_SQL_SCRIPT      PowerShell that runs a report's query and writes report XML
  DB_PROBES          read-only checks for --diagnose --database (one number each)
  PS_DB_PROBE_SCRIPT PowerShell that runs DB_PROBES, prints name=number lines
  remote_batch()     wraps ordinary T-SQL as one batch run on a linked server
  remote_count()     the count-only probe of a shared candidate FROM ... WHERE
  report_server_reason()  the report server's own explanation from an error page

Standard library only. The PowerShell must stay ASCII-only Windows PowerShell
5.1 syntax (tests/test_land_use_database.py and tests/test_server.py check).
"""

import re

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
    the order of its "?" markers (serve_dashboard.binding_problems checks it).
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
# change what every computer runs against the database by editing a file. Change it together with the report. The
# column aliases are what the dashboard reads (56-land-use.js). For strict
# readiness it also includes inactive unfinished children of an active LM
# Agency Verification parent; mirror that coverage when publishing SSRS.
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
WHERE (   wf.RECORD_ID LIKE 'LNDUSE%'
       OR wf.RECORD_ID LIKE 'LNDMAP%'
       OR wf.RECORD_ID LIKE 'LNDMAC%'
       OR wf.RECORD_ID LIKE 'LNDSPR%')
  AND ISNULL(wf.RECORD_STATUS, '') <> 'Closed'
  AND wf.RECORD_OPEN_DATE >= DATEADD(day, -30, CAST(GETDATE() AS date))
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
ORDER BY wf.RECORD_ID, TRY_CAST(wf.STEPORDER AS int), wf.[PARENT_TASK#], wf.TASK;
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
#                              ''Responsible Party'' (none had two)
# Two deliberate differences from LAND_USE_SQL, both to be seen in acceptance:
#   - Contacts come for every Site Plan record. PL_LNDUSE covers only some
#     record types, so the daily-copy query showed no contact for the others.
#   - Tasks are sorted in workflow order (GPROCESS.SD_PRO_ORD). The view's
#     STEPORDER is that number as 15 digits, which TRY_CAST(... AS int) in
#     LAND_USE_SQL turns into NULL, so tasks there came out by name.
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
  AND A.B1_FILE_DD >= DATEADD(day, -30, CAST(GETDATE() AS date))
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
    ORDER BY c.B1_CONTACT_NBR) AS ap
OUTER APPLY (SELECT TOP 1 c.B1_FNAME, c.B1_LNAME, c.B1_BUSINESS_NAME, c.B1_EMAIL
    FROM dbo.B3CONTACT AS c
    WHERE c.SERV_PROV_CODE = T.SERV_PROV_CODE AND c.B1_PER_ID1 = T.B1_PER_ID1
      AND c.B1_PER_ID2 = T.B1_PER_ID2 AND c.B1_PER_ID3 = T.B1_PER_ID3
      AND c.B1_CONTACT_TYPE = 'Responsible Party' AND c.REC_STATUS = 'A'
    ORDER BY c.B1_CONTACT_NBR) AS rp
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

# Every active workflow task on a Building or Zoning permit, one row per task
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
# dropped. Record facts are fetched once per distinct permit, parents per process. Column names are CONFIG.TASKS.COLUMNS in the page.
# One shared record/task predicate for the actual query and count-only probe.
# Complete=Y is finished context, not current assignment work. Missing flags
# remain missing and must be verified; never silently turn them into N.
TASKS_CANDIDATE_FROM_SQL = r"""FROM dbo.B1PERMIT AS A
JOIN dbo.GPROCESS AS B
  ON A.SERV_PROV_CODE = B.SERV_PROV_CODE AND A.B1_PER_ID1 = B.B1_PER_ID1
 AND A.B1_PER_ID2 = B.B1_PER_ID2 AND A.B1_PER_ID3 = B.B1_PER_ID3
WHERE A.SERV_PROV_CODE = 'MADISON' AND A.REC_STATUS = 'A'
  AND A.B1_PER_GROUP = 'Permitting' AND A.B1_PER_TYPE IN ('Building','Zoning')
  AND (A.B1_APPL_STATUS NOT IN ('VOID','VOIDED') OR A.B1_APPL_STATUS IS NULL)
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
#     still open), inspection and closing stages left out as in TASKS_SQL.
#   - NoReview: 'Y' when no Plan/Zoning Review tasks exist, or every reported
#     task of those types is Not Required. NoReviewReason distinguishes
#     'no_tasks' from 'not_required'. Unknown/blank/other review statuses do
#     not qualify. The verified Permitting/Building and Permitting/Zoning
#     population applies to reviewed and no-review permits alike (6.05).
#     Active Permit Issuance remains mandatory. Missing review tasks alone
#     outside that stage do not establish issuance eligibility.
# Read-only: the temporary #iss, #fee and #hold tables are the only things it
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
ISSUANCE_CANDIDATE_FROM_SQL = r"""FROM dbo.B1PERMIT AS A
JOIN dbo.GPROCESS AS B
  ON A.SERV_PROV_CODE = B.SERV_PROV_CODE AND A.B1_PER_ID1 = B.B1_PER_ID1
 AND A.B1_PER_ID2 = B.B1_PER_ID2 AND A.B1_PER_ID3 = B.B1_PER_ID3
CROSS APPLY (SELECT /* REVIEW_BASIS */ AS REVIEW_BASIS) AS nr
WHERE A.SERV_PROV_CODE = 'MADISON' AND A.REC_STATUS = 'A'
  AND A.B1_PER_GROUP = 'Permitting'
  AND A.B1_PER_TYPE IN ('Building','Zoning')
  AND (A.B1_APPL_STATUS NOT IN ('VOID','VOIDED') OR A.B1_APPL_STATUS IS NULL)
  AND B.SD_CHK_LV1 = 'Y' AND B.SD_CHK_LV2 = 'N'
  AND B.SD_PRO_DES = 'Permit Issuance'""".replace("/* REVIEW_BASIS */", ISSUANCE_REVIEW_BASIS_SQL)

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

SELECT A.B1_ALT_ID AS RecordID,
       CONVERT(varchar(20), t.RELATION_SEQ_ID) AS ProcessId, CONVERT(varchar(20), t.SD_STP_NUM) AS StepId,
       t.TASK AS Task, t.STATUS AS Status, t.STATUS_DT AS StatusDate,
       A.B1_PER_GROUP AS RecordGroup, A.B1_PER_TYPE AS RecordType,
       t.IS_ACTIVE AS Active, t.IS_DONE AS Complete,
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
       CASE WHEN t.REVIEW_BASIS IS NOT NULL THEN 'Y' END AS NoReview,
       t.REVIEW_BASIS AS NoReviewReason,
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
OUTER APPLY (   -- other open tasks: how many
    SELECT COUNT(*) AS N
    FROM dbo.GPROCESS AS g
    WHERE g.SERV_PROV_CODE = t.SERV_PROV_CODE AND g.B1_PER_ID1 = t.B1_PER_ID1
      AND g.B1_PER_ID2 = t.B1_PER_ID2 AND g.B1_PER_ID3 = t.B1_PER_ID3
      AND g.SD_CHK_LV1 = 'Y' AND g.SD_PRO_DES <> 'Permit Issuance'
      AND g.SD_PRO_DES NOT LIKE '%Inspect%' AND g.SD_PRO_DES NOT LIKE '%Clos%'
) AS oo
OUTER APPLY (   -- and which (names, comma separated)
    SELECT STUFF((
        SELECT ', ' + g.SD_PRO_DES
        FROM dbo.GPROCESS AS g
        WHERE g.SERV_PROV_CODE = t.SERV_PROV_CODE AND g.B1_PER_ID1 = t.B1_PER_ID1
          AND g.B1_PER_ID2 = t.B1_PER_ID2 AND g.B1_PER_ID3 = t.B1_PER_ID3
          AND g.SD_CHK_LV1 = 'Y' AND g.SD_PRO_DES <> 'Permit Issuance'
          AND g.SD_PRO_DES NOT LIKE '%Inspect%' AND g.SD_PRO_DES NOT LIKE '%Clos%'
        ORDER BY g.SD_PRO_DES
        FOR XML PATH(''), TYPE).value('.', 'nvarchar(max)'), 1, 2, '') AS NAMES
) AS op
OUTER APPLY (   -- street line, primary address first (as TASKS_SQL)
/* ADDRESS_LINE */
) AS ad
ORDER BY A.B1_ALT_ID, t.RELATION_SEQ_ID, t.SD_STP_NUM;

DROP TABLE #hold;
DROP TABLE #fee;
DROP TABLE #iss;
""".replace("/* ADDRESS_LINE */", ADDRESS_LINE_SQL).replace("/* ISSUANCE_CANDIDATES */", ISSUANCE_CANDIDATE_FROM_SQL))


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

# PowerShell does the actual HTTP request. It authenticates as the account this
# process runs under, then writes either "OK:<base64-bytes>" or
# "ERR:<code>:<message>" to stdout. Base64 avoids binary-vs-text corruption.
# On an HTTP error it ALSO sends the error page the report server returned,
# after a line "BODY64:<base64>": SSRS puts the real reason there
# ("An error has occurred during report processing. (rsProcessingAborted)"),
# while the .NET message only says "(500) Internal Server Error". In November
# 2026 that difference cost a round of manual testing in a browser. Reading
# the page is wrapped in its own try, so a problem there can never hide the
# error itself; the success path is untouched.
PS_FETCH_SCRIPT = r"""
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
# Windows PowerShell 5.1 still defaults to TLS 1.0/1.1, which modern
# HTTPS servers refuse. Force TLS 1.2 (and 1.3 where available) or the
# request fails with a vague "underlying connection was closed" error.
try {
    [Net.ServicePointManager]::SecurityProtocol =
        [Net.SecurityProtocolType]::Tls12 -bor [Net.ServicePointManager]::SecurityProtocol
} catch {}
try {
    $timeout = [int]$env:SSRS_TIMEOUT_SEC
    $resp = Invoke-WebRequest -Uri $env:SSRS_URL `
        -UseDefaultCredentials `
        -UseBasicParsing `
        -TimeoutSec $timeout `
        -ErrorAction Stop
    $bytes = $resp.Content
    if ($bytes -is [string]) {
        $bytes = [System.Text.Encoding]::UTF8.GetBytes($bytes)
    }
    [Console]::Out.Write("OK:")
    [Console]::Out.Write([Convert]::ToBase64String($bytes))
} catch [System.Net.WebException] {
    $code = 0
    $msg = $_.Exception.Message
    $errResp = $_.Exception.Response
    # Windows PowerShell 5.1 reads the error page itself before throwing: the
    # text is in the error record's ErrorDetails.Message and the response
    # stream is already at its end (found by the Windows CI test, which saw
    # an empty page). So take ErrorDetails first, and only then the stream,
    # rewound when it can be.
    $errText = $null
    try { if ($_.ErrorDetails -ne $null) { $errText = $_.ErrorDetails.Message } } catch {}
    $detail = ""
    if ($errResp -ne $null) {
        try { $code = [int]$errResp.StatusCode } catch {}
    }
    if ($errText) {
        try {
            if ($errText.Length -gt 65536) { $errText = $errText.Substring(0, 65536) }
            $detail = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($errText))
        } catch {}
    } elseif ($errResp -ne $null) {
        try {
            $stream = $errResp.GetResponseStream()
            if ($stream.CanSeek) { $stream.Position = 0 }
            $buf = New-Object byte[] 65536
            $total = 0
            while ($total -lt $buf.Length) {
                $n = $stream.Read($buf, $total, $buf.Length - $total)
                if ($n -le 0) { break }
                $total += $n
            }
            if ($total -gt 0) { $detail = [Convert]::ToBase64String($buf, 0, $total) }
        } catch {}
    }
    [Console]::Out.Write("ERR:" + $code + ":" + $msg)
    if ($detail) { [Console]::Out.Write("`nBODY64:" + $detail) }
} catch {
    [Console]::Out.Write("ERR:0:" + $_.Exception.Message)
}
"""


# Runs a report's query (LAND_USE_SQL or ACTIVE_WORKFLOW_SQL) with the user's
# Windows sign-in through .NET's SqlClient, which every Windows PowerShell 5.1
# has (nothing to install), and writes the rows as that report's own XML
# export would look - same namespace (REPORT_XML_NS), report name, table
# element (REPORT_XML_TABLIX) and attribute names (REPORT_XML_PREFIX + column:
# "Det_RecordId" for Land Use, plain "RECORD_ID" for the active workflow) - so
# the page reads it exactly like the published report. The root also carries
# DashboardSource="database" so the page can say where the data came from.
# SSRS leaves a NULL value's attribute out entirely; REPORT_XML_OMIT_NULL=1
# does the same (the active workflow report), otherwise NULL is written as "".
# Values go through XmlWriter (escaped); control characters XML cannot hold
# become spaces. ASCII only, PowerShell 5.1 syntax. REPORT_SQL_SELFTEST reads
# a small built-in table instead of the database, so the Windows CI runner
# can check the XML writing without a SQL Server.
PS_SQL_SCRIPT = r"""
$ErrorActionPreference = "Stop"
$conn = $null
$cmd = $null
$reader = $null
$w = $null
$ms = $null
$limited = $false
# Roadmap Q2 (6.00): request values arrive as typed parameters, never as SQL
# text. serve_dashboard.py has already checked and normalized each one; this
# binds it with an explicit type and length and refuses anything else.
function Add-DashboardParams($command, $b64) {
    $json = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($b64))
    $inv = [System.Globalization.CultureInfo]::InvariantCulture
    # Assigned first: Windows PowerShell 5.1 writes a JSON array as ONE object,
    # so wrapping the call in an array subexpression gives one item: the array.
    $list = ConvertFrom-Json $json
    foreach ($p in $list) {
        $name = [string]$p.n
        if (-not ($name -cmatch '^@p_[a-z][a-z0-9_]{0,30}$')) { throw "DASHBOARD_PARAMETER" }
        $t = [string]$p.t
        if ($t -ceq "NVarChar") {
            $size = [int]$p.s
            if ($size -lt 1 -or $size -gt 4000) { throw "DASHBOARD_PARAMETER" }
            $q = New-Object System.Data.SqlClient.SqlParameter($name, [System.Data.SqlDbType]::NVarChar, $size)
            if ($null -ne $p.v) {
                if (([string]$p.v).Length -gt $size) { throw "DASHBOARD_PARAMETER" }
                $q.Value = [string]$p.v
            }
        } elseif ($t -ceq "Date") {
            $q = New-Object System.Data.SqlClient.SqlParameter($name, [System.Data.SqlDbType]::Date)
            if ($null -ne $p.v) { $q.Value = [datetime]::ParseExact([string]$p.v, "yyyy-MM-dd", $inv) }
        } elseif ($t -ceq "Int") {
            $q = New-Object System.Data.SqlClient.SqlParameter($name, [System.Data.SqlDbType]::Int)
            if ($null -ne $p.v) { $q.Value = [int]::Parse([string]$p.v, [System.Globalization.NumberStyles]::AllowLeadingSign, $inv) }
        } else { throw "DASHBOARD_PARAMETER" }
        if ($null -eq $p.v) { $q.Value = [System.DBNull]::Value }
        [void]$command.Parameters.Add($q)
    }
}
# The row writer (6.44): the loop below, compiled. Same output, same budget
# refusals (DASHBOARD_PAYLOAD_LIMIT). C# 5 syntax for .NET Framework's csc.
$DashboardXmlSource = @'
using System;
using System.Data;
using System.Globalization;
using System.IO;
using System.Text.RegularExpressions;
using System.Xml;
public static class DashboardXmlRows {
    static readonly Regex Bad = new Regex("[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F]");
    public static int Write(IDataReader reader, XmlWriter w, Stream ms, string ns, string prefix,
                            bool omitNull, int maxRows, long maxBytes, int maxChars) {
        int count = reader.FieldCount;
        string[] names = new string[count];
        bool[] isText = new bool[count];
        for (int i = 0; i < count; i++) {
            names[i] = prefix + reader.GetName(i);
            isText[i] = reader.GetFieldType(i) == typeof(string);
        }
        bool sqlReader = reader is System.Data.SqlClient.SqlDataReader;
        CultureInfo inv = CultureInfo.InvariantCulture;
        int rows = 0;
        while (reader.Read()) {
            rows++;
            if (maxRows > 0 && rows > maxRows) throw new InvalidOperationException("DASHBOARD_PAYLOAD_LIMIT");
            w.WriteStartElement("Details", ns);
            for (int i = 0; i < count; i++) {
                string v = "";
                if (reader.IsDBNull(i)) {
                    if (omitNull) continue;
                } else {
                    if (maxChars > 0 && isText[i]) {
                        long chars = sqlReader ? reader.GetChars(i, 0, null, 0, 0) : reader.GetString(i).Length;
                        if (chars > maxChars) throw new InvalidOperationException("DASHBOARD_PAYLOAD_LIMIT");
                    }
                    object o = reader.GetValue(i);
                    if (o is DateTime) v = ((DateTime)o).ToString("yyyy-MM-ddTHH:mm:ss", inv);
                    else v = Bad.Replace(Convert.ToString(o, inv), " ");
                }
                w.WriteAttributeString(names[i], v);
            }
            w.WriteEndElement();
            if (maxBytes > 0 && (rows % 256) == 0) {
                w.Flush();
                if (ms.Length > maxBytes) throw new InvalidOperationException("DASHBOARD_PAYLOAD_LIMIT");
            }
        }
        return rows;
    }
}
'@
try {
    $sql = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($env:REPORT_SQL_B64))
    if ($env:REPORT_SQL_SELFTEST -eq "1" -and $env:REPORT_SQL_PARAMS_B64) {
        # Self-test of the binding (Windows CI): bind onto a command that is
        # never connected, and answer with what was bound.
        $cmd = New-Object System.Data.SqlClient.SqlCommand
        $cmd.CommandText = $sql
        Add-DashboardParams $cmd $env:REPORT_SQL_PARAMS_B64
        $table = New-Object System.Data.DataTable
        foreach ($c in @("Name", "SqlDbType", "Size", "IsNull", "Value", "Text")) { [void]$table.Columns.Add($c, [string]) }
        foreach ($q in $cmd.Parameters) {
            $isNull = ($q.Value -is [System.DBNull])
            $val = ""
            if (-not $isNull) {
                if ($q.Value -is [datetime]) { $val = $q.Value.ToString("yyyy-MM-dd", [System.Globalization.CultureInfo]::InvariantCulture) }
                else { $val = [string]$q.Value }
            }
            [void]$table.Rows.Add($q.ParameterName, [string]$q.SqlDbType, [string]$q.Size, [string]$isNull, $val, [string]($cmd.CommandText -ceq $sql))
        }
        $reader = $table.CreateDataReader()
    } elseif ($env:REPORT_SQL_SELFTEST -eq "1") {
        $table = New-Object System.Data.DataTable
        [void]$table.Columns.Add("RecordId", [string])
        [void]$table.Columns.Add("RecordOpenDate", [datetime])
        [void]$table.Columns.Add("Comments", [string])
        [void]$table.Rows.Add("LNDUSE-2026-1", (Get-Date -Year 2026 -Month 11 -Day 2 -Hour 0 -Minute 0 -Second 0), ("A & B <c> " + [char]7 + "d"))
        [void]$table.Rows.Add("LNDUSE-2026-2", [System.DBNull]::Value, [System.DBNull]::Value)
        $reader = $table.CreateDataReader()
    } else {
        $conn = New-Object System.Data.SqlClient.SqlConnection $env:REPORT_SQL_CONNECTION
        $conn.Open()
        $cmd = $conn.CreateCommand()
        $cmd.CommandText = $sql
        $cmd.CommandTimeout = [int]$env:REPORT_SQL_TIMEOUT_SEC
        if ($env:REPORT_SQL_PARAMS_B64) { Add-DashboardParams $cmd $env:REPORT_SQL_PARAMS_B64 }
        $reader = $cmd.ExecuteReader()
    }
    $ns = $env:REPORT_XML_NS
    $prefix = [string]$env:REPORT_XML_PREFIX
    $omitNull = ($env:REPORT_XML_OMIT_NULL -eq "1")
    $settings = New-Object System.Xml.XmlWriterSettings
    $settings.Encoding = New-Object System.Text.UTF8Encoding($false)
    $ms = New-Object System.IO.MemoryStream
    $w = [System.Xml.XmlWriter]::Create($ms, $settings)
    $w.WriteStartElement("Report", $ns)
    $w.WriteAttributeString("Name", $env:REPORT_XML_NAME)
    $w.WriteAttributeString("DashboardSource", "database")
    $w.WriteStartElement($env:REPORT_XML_TABLIX, $ns)
    $w.WriteStartElement("Details_Collection", $ns)
    $bad = New-Object System.Text.RegularExpressions.Regex "[\x00-\x08\x0B\x0C\x0E-\x1F]"
    $inv = [System.Globalization.CultureInfo]::InvariantCulture
    $maxRows = [int]$env:REPORT_MAX_ROWS
    $maxBytes = [long]$env:REPORT_MAX_BYTES
    $maxChars = [int]$env:REPORT_MAX_VALUE_CHARS
    $rows = 0
    # 6.44: the rows are written by DashboardXmlRows (C#, compiled below) when
    # this computer allows it. The interpreted loop cost about 0.1 ms per
    # value: 36,821 issued permits of 15 columns took most of 82 seconds just
    # to write (city PC, December 10, 2026), and the list timed out in the
    # app. Where compiling is not allowed (or REPORT_XML_WRITER=script, so the
    # Windows tests run both), the same rules run in the loop below.
    $fast = $false
    if ($env:REPORT_XML_WRITER -ne "script") {
        try {
            if (-not ("DashboardXmlRows" -as [type])) {
                Add-Type -TypeDefinition $DashboardXmlSource -ReferencedAssemblies System.Data, System.Xml
            }
            $fast = $true
        } catch { $fast = $false }
    }
    if ($fast) {
        $rows = [DashboardXmlRows]::Write($reader, $w, $ms, $ns, $prefix, $omitNull, $maxRows, $maxBytes, $maxChars)
    } else {
        $count = $reader.FieldCount
        $names = @(for ($i = 0; $i -lt $count; $i++) { $prefix + $reader.GetName($i) })
        $isText = @(for ($i = 0; $i -lt $count; $i++) { $reader.GetFieldType($i) -eq [string] })
        while ($reader.Read()) {
            $rows++
            if ($maxRows -gt 0 -and $rows -gt $maxRows) { throw "DASHBOARD_PAYLOAD_LIMIT" }
            $w.WriteStartElement("Details", $ns)
            for ($i = 0; $i -lt $count; $i++) {
                $v = ""
                if ($reader.IsDBNull($i)) {
                    if ($omitNull) { continue }
                } else {
                    # GetChars(null) reads length without materializing a huge
                    # SQL string. The normal history columns are much smaller.
                    if ($maxChars -gt 0 -and $isText[$i]) {
                        if ($env:REPORT_SQL_SELFTEST -eq "1") {
                            # DataTableReader.GetChars expects char[], unlike
                            # SqlDataReader's SQL string support. Self-test data
                            # is already a small fixed in-memory table.
                            $chars = $reader.GetString($i).Length
                        } else {
                            $chars = $reader.GetChars($i, 0, $null, 0, 0)
                        }
                        if ($chars -gt $maxChars) { throw "DASHBOARD_PAYLOAD_LIMIT" }
                    }
                    $o = $reader.GetValue($i)
                    if ($o -is [datetime]) { $v = $o.ToString("yyyy-MM-ddTHH:mm:ss", $inv) }
                    else { $v = $bad.Replace([System.Convert]::ToString($o, $inv), " ") }
                }
                $w.WriteAttributeString($names[$i], $v)
            }
            $w.WriteEndElement()
            # The byte budget is checked every 256 rows and again at the end
            # (flushing after every row was itself slow); over it, nothing is sent.
            if ($maxBytes -gt 0 -and ($rows % 256) -eq 0) {
                $w.Flush()
                if ($ms.Length -gt $maxBytes) { throw "DASHBOARD_PAYLOAD_LIMIT" }
            }
        }
    }
    $reader.Close()
    $w.WriteEndElement()
    $w.WriteEndElement()
    $w.WriteEndElement()
    $w.Flush()
    if ($maxBytes -gt 0 -and $ms.Length -gt $maxBytes) { throw "DASHBOARD_PAYLOAD_LIMIT" }
    # Separate writes avoid another full UTF-16 base64 concatenation copy.
    [Console]::Out.Write("OK:")
    [Console]::Out.Write([System.Convert]::ToBase64String($ms.ToArray()))
} catch {
    $e = $_.Exception
    while ($e -and -not ($e -is [System.Data.SqlClient.SqlException]) -and $e.InnerException) { $e = $e.InnerException }
    $code = 0
    $diag = ""
    if ($e -is [System.Data.SqlClient.SqlException]) {
        $n = $e.Number
        # Roadmap DEV2 (6.28): the error number and batch line are numbers,
        # never names or data, so a failed run says where it failed.
        $diag = "SQL#" + [string]$n + "@" + [string]$e.LineNumber + ":"
        if ($n -eq 18456 -or $n -eq 18452 -or $n -eq 229 -or $n -eq 230 -or $n -eq 4060 -or $n -eq 916 -or $n -eq 7416 -or $n -eq 15274) { $code = 403 }
        elseif ($n -eq -2) { $code = 504 }
        elseif ($n -eq 53 -or $n -eq -1 -or $n -eq 2 -or $n -eq 10054 -or $n -eq 10060 -or $n -eq 10061 -or $n -eq 11001) { $code = 0 }
        else { $code = 500 }
    }
    $msg = ($e.Message -replace "[\r\n]+", " ")
    if ($msg -like "*DASHBOARD_PARAMETER*" -or ($_.Exception.Message -like "*DASHBOARD_PARAMETER*")) {
        $code = 500
        $diag = ""
        $msg = "A request parameter could not be bound with its declared type; the query was not run."
    }
    if ($msg -like "*DASHBOARD_PAYLOAD_LIMIT*") {
        $limited = $true
        $code = 413
        $diag = ""
        $msg = "Report exceeded the configured safe row, byte or value limit; no partial answer was returned."
    }
    [Console]::Out.Write("ERR:" + $code + ":" + $diag + $msg)
} finally {
    if ($limited -and $cmd) { try { $cmd.Cancel() } catch {} }
    if ($reader) { try { $reader.Close() } catch {} }
    if ($w) { try { $w.Dispose() } catch {} }
    if ($ms) { try { $ms.Dispose() } catch {} }
    if ($conn) { $conn.Close() }
}
"""


# Issued-permit summary (roadmap S1, 6.10; trial). One row per permit
# issued in the last three years (1,097 calendar days, so the day exactly 36
# months back is always inside; 90 before 6.38, 730 in 6.38-6.39, widened at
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
#     empty means still open.
#   - BPERMIT_DETAIL's primary key is B1PERMIT's, so the join cannot repeat a
#     permit, and the task date is one aggregate per permit (CROSS APPLY
#     always yields one row; NULL when never issued). BWORKDES is joined as ISSUANCE_SQL does.
# The window is fixed here (no request parameter): 1,097 days including today,
# by the linked server's clock. Read-only; no temporary tables.
# 6.39 (the two-year list timed out): the search starts from the date. Only
# Permit Issuance tasks completed as Issued inside the window are read and
# grouped per permit, then joined to their permits. Before, every Building
# and Zoning permit ever issued had its latest date worked out first and was
# filtered afterwards. Same permits, same dates: a permit whose latest Issued
# date is in the window has that date among its in-window rows, and one whose
# latest date is older has none (a later re-issue still wins). A future-dated
# task still leaves its permit out, as before (the upper bound reads the
# latest in-window date).
ISSUED_CANDIDATE_FROM_SQL = r"""FROM (SELECT G.SERV_PROV_CODE, G.B1_PER_ID1, G.B1_PER_ID2, G.B1_PER_ID3,
             MAX(G.G6_STAT_DD) AS IssuedDate
      FROM dbo.GPROCESS AS G
      WHERE G.SERV_PROV_CODE = 'MADISON'
        AND G.SD_PRO_DES = 'Permit Issuance' AND G.SD_APP_DES = 'Issued'
        AND G.SD_CHK_LV2 = 'Y'
        AND G.G6_STAT_DD >= DATEADD(day, -1096, CAST(GETDATE() AS date))
      GROUP BY G.SERV_PROV_CODE, G.B1_PER_ID1, G.B1_PER_ID2, G.B1_PER_ID3) AS iss
JOIN dbo.B1PERMIT AS A
  ON A.SERV_PROV_CODE = iss.SERV_PROV_CODE AND A.B1_PER_ID1 = iss.B1_PER_ID1
 AND A.B1_PER_ID2 = iss.B1_PER_ID2 AND A.B1_PER_ID3 = iss.B1_PER_ID3
JOIN dbo.BPERMIT_DETAIL AS PD
  ON PD.SERV_PROV_CODE = A.SERV_PROV_CODE AND PD.B1_PER_ID1 = A.B1_PER_ID1
 AND PD.B1_PER_ID2 = A.B1_PER_ID2 AND PD.B1_PER_ID3 = A.B1_PER_ID3
WHERE A.SERV_PROV_CODE = 'MADISON' AND A.REC_STATUS = 'A'
  AND A.B1_PER_GROUP = 'Permitting' AND A.B1_PER_TYPE IN ('Building','Zoning')
  AND (A.B1_APPL_STATUS NOT IN ('VOID','VOIDED') OR A.B1_APPL_STATUS IS NULL)
  AND iss.IssuedDate < DATEADD(day, 1, CAST(GETDATE() AS date))
  AND PD.B1_CLOSED_DATE IS NULL"""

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
      AND G.SD_PRO_DES = 'Permit Issuance' AND G.SD_APP_DES = 'Issued'
      AND G.SD_CHK_LV2 = 'Y') AS iss
WHERE A.SERV_PROV_CODE = 'MADISON' AND A.REC_STATUS = 'A'
  AND A.B1_PER_GROUP = 'Permitting' AND A.B1_PER_TYPE IN ('Building','Zoning')
  AND (A.B1_APPL_STATUS NOT IN ('VOID','VOIDED') OR A.B1_APPL_STATUS IS NULL)
  AND iss.IssuedDate >= DATEADD(day, -1096, CAST(GETDATE() AS date))
  AND iss.IssuedDate < DATEADD(day, 1, CAST(GETDATE() AS date))
  AND PD.B1_CLOSED_DATE IS NULL"""

ISSUED_WINDOW_START_SQL = "DATEADD(day, -1096, CAST(GETDATE() AS date))"


def issued_candidates_since(years):
    """ISSUED_CANDIDATE_FROM_SQL with the window widened to `years` years
    (6.37 sizing probes; the issued list itself reads 1,097 days since 6.43)."""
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
ISSUED_CONTACTS_SQL = remote_batch(r"""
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
""".replace("/* ISSUED_CANDIDATES */", ISSUED_CANDIDATE_FROM_SQL))

# The inspection summary of the issued permits (6.39; the 6.38 queues).
# One row per permit ISSUED_SQL lists (the same candidates), loaded beside
# it like the contacts, so a slow inspection read never holds up the list:
#   InspectionsDone     completed inspections, as Full details lists them
#                       (a result recorded, not Rescheduled; INSPECTIONS_SQL)
#   InspectionsPending  inspections still Scheduled with no result
#   NextInspectionDate  the earliest scheduled date among those
#   LastInspection*     the latest completed one: date, type and result, in
#                       the order Full details lists them (newest first)
# 6.38 read these with two lookups per permit inside ISSUED_SQL, and the
# two-year list timed out. Here the candidates go into a temporary table
# once (as ISSUED_CONTACTS_SQL), and the inspection table is read in ONE pass
# for all of them, numbered newest first per permit. A permit with no
# inspections still has its row (zeros), so a missing row means not reported.
# Counts, dates, the type and the result only.
ISSUED_INSPECTIONS_SQL = remote_batch(r"""
SET NOCOUNT ON;

SELECT A.SERV_PROV_CODE, A.B1_PER_ID1, A.B1_PER_ID2, A.B1_PER_ID3, A.B1_ALT_ID
INTO #c
/* ISSUED_CANDIDATES */;

CREATE CLUSTERED INDEX ix_c ON #c (SERV_PROV_CODE, B1_PER_ID1, B1_PER_ID2, B1_PER_ID3);

SELECT k.B1_ALT_ID AS RecordID,
       CONVERT(varchar(20), ISNULL(s.Done, 0)) AS InspectionsDone,
       CONVERT(varchar(20), ISNULL(s.Pending, 0)) AS InspectionsPending,
       s.NextDate AS NextInspectionDate,
       s.LastDate AS LastInspectionDate, s.LastType AS LastInspectionType,
       s.LastResult AS LastInspectionResult
FROM #c AS k
LEFT JOIN (
    SELECT i.SERV_PROV_CODE, i.B1_PER_ID1, i.B1_PER_ID2, i.B1_PER_ID3,
           SUM(i.Done) AS Done, SUM(i.Pending) AS Pending,
           MIN(CASE WHEN i.Pending = 1 THEN i.G6_ACT_DD END) AS NextDate,
           MAX(CASE WHEN i.Done = 1 AND i.Newest = 1 THEN i.G6_COMPL_DD END) AS LastDate,
           MAX(CASE WHEN i.Done = 1 AND i.Newest = 1 THEN i.G6_ACT_TYP END) AS LastType,
           MAX(CASE WHEN i.Done = 1 AND i.Newest = 1 THEN i.G6_STATUS END) AS LastResult
    FROM (
        SELECT I.SERV_PROV_CODE, I.B1_PER_ID1, I.B1_PER_ID2, I.B1_PER_ID3,
               I.G6_ACT_DD, I.G6_COMPL_DD, I.G6_ACT_TYP, I.G6_STATUS, d.Done, d.Pending,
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

# Online intake (6.50, trial; maintainer scope December 11, 2026). One row per
# BLD record (building, plumbing, electrical and HVAC permits: every record
# number starting BLD) whose Intake workflow task is active and not complete,
# read live through ERDBPROD. The clerical staff who accept online
# submittals work this list; it sits in the Ready To Issue tab as a queue.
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
#   - Nobody is assigned on Intake, so no assignee is read.
#   - One record had two open Intake tasks: the latest one (by status date)
#     is read, so a record is listed once.
# Contacts come with each row (at most one of each kind): the record Applicant
# (B3CONTACT), the primary licensed professional (B3CONTRA) and the application
# contact custom fields (BCHCKBOX, as HISTORIC_SQL reads them). PRIVACY: named
# columns only, never c.* (tests/test_intake_source.py checks); only type,
# name, business, phone and email leave the database. Read-only.
INTAKE_CANDIDATE_FROM_SQL = r"""FROM dbo.B1PERMIT AS A
WHERE A.SERV_PROV_CODE = 'MADISON' AND A.REC_STATUS = 'A'
  AND A.B1_ALT_ID LIKE 'BLD%'
  AND EXISTS (SELECT 1 FROM dbo.GPROCESS AS G
              WHERE G.SERV_PROV_CODE = A.SERV_PROV_CODE AND G.B1_PER_ID1 = A.B1_PER_ID1
                AND G.B1_PER_ID2 = A.B1_PER_ID2 AND G.B1_PER_ID3 = A.B1_PER_ID3
                AND G.SD_PRO_DES = 'Intake' AND G.SD_CHK_LV1 = 'Y'
                AND ISNULL(G.SD_CHK_LV2,'N') <> 'Y')"""

INTAKE_SQL = remote_batch(r"""
SET NOCOUNT ON;

SELECT A.B1_ALT_ID AS RecordID,
       A.B1_FILE_DD AS FiledDate,
       A.B1_APPL_STATUS AS RecordStatus, A.B1_APPL_STATUS_DATE AS RecordStatusDate,
       A.B1_PER_GROUP AS RecordGroup, A.B1_PER_TYPE AS RecordType,
       A.B1_PER_SUB_TYPE AS RecordSubType, A.B1_PER_CATEGORY AS RecordCategory,
       ad.AddrLine AS Address, BW.B1_WORK_DESC AS Description,
       CONVERT(varchar(30), PD.BALANCE) AS Balance,
       it.SD_APP_DES AS IntakeStatus, it.G6_STAT_DD AS IntakeStatusDate,
       it.SD_COMMENT AS IntakeComment,
       A.B1_PER_ID1 AS AccelaID1, A.B1_PER_ID2 AS AccelaID2, A.B1_PER_ID3 AS AccelaID3,
       ap.Name AS ApplicantName, ap.Business AS ApplicantBusiness,
       ap.Phone AS ApplicantPhone, ap.Email AS ApplicantEmail,
       pr.ContactType AS ProfType, pr.Name AS ProfName, pr.Business AS ProfBusiness,
       pr.Phone AS ProfPhone, pr.Email AS ProfEmail,
       ac.Name AS AppContactName, ac.Phone AS AppContactPhone, ac.Email AS AppContactEmail
FROM (SELECT A.SERV_PROV_CODE, A.B1_PER_ID1, A.B1_PER_ID2, A.B1_PER_ID3, A.B1_ALT_ID,
             A.B1_FILE_DD, A.B1_APPL_STATUS, A.B1_APPL_STATUS_DATE, A.B1_PER_GROUP,
             A.B1_PER_TYPE, A.B1_PER_SUB_TYPE, A.B1_PER_CATEGORY
/* INTAKE_CANDIDATES */) AS A
CROSS APPLY (   -- the open Intake task, the latest by status date
    SELECT TOP 1 G.SD_APP_DES, G.G6_STAT_DD, G.SD_COMMENT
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
OUTER APPLY (   -- street line, primary address first (as ISSUANCE_SQL)
/* ADDRESS_LINE */
) AS ad
OUTER APPLY (   -- the record Applicant, active and not ended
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
    ORDER BY C.B1_CONTACT_NBR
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
    ORDER BY CASE WHEN COALESCE(NULLIF(L.B1_PRINT_FLAG,''),'N') = 'Y' THEN 0 ELSE 1 END, L.B1_BUS_NAME
) AS pr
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
""".replace("/* ADDRESS_LINE */", ADDRESS_LINE_SQL).replace("/* INTAKE_CANDIDATES */", INTAKE_CANDIDATE_FROM_SQL))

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
#   db_site_plan        active tasks LAND_USE_SQL would list (same record
#                       types, not Closed, opened in the last 30 days; 5.61
#                       counted the whole table: 68,666 on a real PC)
#   db_historic_live    active Landmark / Local Historic Review tasks read live
#                       through the ERDBPROD linked server, the route the
#                       Historic query will take (EXEC ... AT runs it remotely;
#                       OPENQUERY's 8,000-character limit does not apply).
DB_PROBES = (
    ("db_active_workflow",
     "SELECT COUNT_BIG(*) FROM dbo.BI_PERMIT_ACTIVE_WORKFLOW"),
    ("db_copy_age_hours",
     "SELECT DATEDIFF(hour, MAX(REC_DATE), GETDATE()) FROM dbo.GPROCESS "
     "WHERE SERV_PROV_CODE = 'MADISON'"),
    ("db_site_plan",
     "SELECT COUNT_BIG(*) FROM dbo.PL_LAND_WORKFLOW WHERE TASK_IS_ACTIVE = 'Y' "
     "AND (RECORD_ID LIKE 'LNDUSE%' OR RECORD_ID LIKE 'LNDMAP%' OR RECORD_ID LIKE 'LNDMAC%' "
     "OR RECORD_ID LIKE 'LNDSPR%') AND ISNULL(RECORD_STATUS, '') <> 'Closed' "
     "AND RECORD_OPEN_DATE >= DATEADD(day, -30, CAST(GETDATE() AS date))"),
    # Roadmap B2: active Site Plan tasks whose name repeats on the same record
    # with different workflow keys (T_ID4/T_ID5). Above 0 means real repeated
    # tasks exist, which the page keeps apart by those keys (5.71); 0 means
    # one row per name, so the keys' meaning has not mattered yet.
    ("db_site_plan_repeats",
     "SELECT COUNT_BIG(*) FROM (SELECT RECORD_ID FROM dbo.PL_LAND_WORKFLOW "
     "WHERE TASK_IS_ACTIVE = 'Y' "
     "AND (RECORD_ID LIKE 'LNDUSE%' OR RECORD_ID LIKE 'LNDMAP%' OR RECORD_ID LIKE 'LNDMAC%' "
     "OR RECORD_ID LIKE 'LNDSPR%') AND ISNULL(RECORD_STATUS, '') <> 'Closed' "
     "AND RECORD_OPEN_DATE >= DATEADD(day, -30, CAST(GETDATE() AS date)) "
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
    ("db_issuance_fees_new",
     remote_count("FROM dbo.F4FEEITEM AS F WHERE F.REC_STATUS = 'A' "
     "AND F.GF_ITEM_STATUS_FLAG = 'NEW' AND EXISTS (SELECT 1 " + ISSUANCE_CANDIDATE_FROM_SQL +
     " AND A.SERV_PROV_CODE = F.SERV_PROV_CODE AND A.B1_PER_ID1 = F.B1_PER_ID1 "
     "AND A.B1_PER_ID2 = F.B1_PER_ID2 AND A.B1_PER_ID3 = F.B1_PER_ID3)")),
    # Issued-permit summary (S1, 6.10): the same population ISSUED_SQL lists.
    # 6.14: the tasks LAND_USE_LIVE_SQL lists, live; compare with db_site_plan
    # (the daily copy) to see a day of change.
    ("db_site_plan_live",
     remote_count(LAND_USE_LIVE_CANDIDATE_FROM_SQL)),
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
    ("db_issuance_no_review",
     remote_count("FROM (SELECT DISTINCT A.SERV_PROV_CODE, A.B1_PER_ID1, "
     "A.B1_PER_ID2, A.B1_PER_ID3 " + ISSUANCE_CANDIDATE_FROM_SQL +
     " AND nr.REVIEW_BASIS IS NOT NULL) AS permits")),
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
)


# Runs each DB_PROBES query (DB_PROBE_<n>_NAME / DB_PROBE_<n>_SQL_B64) on one
# Windows-sign-in connection and prints one line per probe: "name=<number>",
# or "name=!<code>" when it failed (403 access refused, 404 linked server or
# object missing, 504 timeout, 0 server not reached, 500 anything else). The
# error text itself is never printed: support output must not carry server
# names or messages. A failed connection marks every probe with its code.
# DB_PROBE_SELFTEST answers fixed numbers without connecting, for Windows CI.
PS_DB_PROBE_SCRIPT = r"""
$ErrorActionPreference = "Stop"
function Get-ProbeCode($err) {
    $e = $err
    while ($e -and -not ($e -is [System.Data.SqlClient.SqlException]) -and $e.InnerException) { $e = $e.InnerException }
    if (-not ($e -is [System.Data.SqlClient.SqlException])) { return 500 }
    $n = $e.Number
    if ($n -eq 18456 -or $n -eq 18452 -or $n -eq 229 -or $n -eq 230 -or $n -eq 4060 -or $n -eq 916 -or $n -eq 7416 -or $n -eq 15274) { return 403 }
    if ($n -eq 7202 -or $n -eq 208 -or $n -eq 7314) { return 404 }
    if ($n -eq -2) { return 504 }
    if ($n -eq 53 -or $n -eq -1 -or $n -eq 2 -or $n -eq 10054 -or $n -eq 10060 -or $n -eq 10061 -or $n -eq 11001) { return 0 }
    return 500
}
$count = [int]$env:DB_PROBE_COUNT
$conn = $null
try {
    if ($env:DB_PROBE_SELFTEST -ne "1") {
        $conn = New-Object System.Data.SqlClient.SqlConnection $env:DB_PROBE_CONNECTION
        $conn.Open()
    }
    for ($i = 1; $i -le $count; $i++) {
        $name = [Environment]::GetEnvironmentVariable("DB_PROBE_" + $i + "_NAME")
        $sw = [System.Diagnostics.Stopwatch]::StartNew()
        try {
            if ($env:DB_PROBE_SELFTEST -eq "1") {
                $value = $i * 10
            } else {
                $sql = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String([Environment]::GetEnvironmentVariable("DB_PROBE_" + $i + "_SQL_B64")))
                $cmd = $conn.CreateCommand()
                $cmd.CommandText = $sql
                $cmd.CommandTimeout = [int]$env:DB_PROBE_TIMEOUT_SEC
                $value = $cmd.ExecuteScalar()
            }
            if ($value -eq $null -or $value -is [System.DBNull]) { [Console]::Out.Write($name + "=!500@" + $sw.ElapsedMilliseconds + "`n") }
            else { [Console]::Out.Write($name + "=" + [System.Convert]::ToInt64($value) + "@" + $sw.ElapsedMilliseconds + "`n") }
        } catch {
            [Console]::Out.Write($name + "=!" + (Get-ProbeCode $_.Exception) + "@" + $sw.ElapsedMilliseconds + "`n")
        }
    }
} catch {
    $code = Get-ProbeCode $_.Exception
    for ($i = 1; $i -le $count; $i++) {
        [Console]::Out.Write([Environment]::GetEnvironmentVariable("DB_PROBE_" + $i + "_NAME") + "=!" + $code + "`n")
    }
} finally {
    if ($conn) { $conn.Close() }
}
"""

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
