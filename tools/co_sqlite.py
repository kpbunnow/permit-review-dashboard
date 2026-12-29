"""Run the Certificate of Occupancy SQL on SQLite (CO2, 7.29; development only).

The Certificate of Occupancy list (report_scripts.CO_SQL) is written for SQL
Server: OUTER APPLY, TOP 1, ISNULL, CONVERT and a FOR XML PATH string list.
This module gives the shared translator (tools/sql_emulate.py, DV1)
the certificate tables and translates that exact text into SQLite so the
decision audit (tests/test_co_cases.py, tools/make_co_cases.py) runs the
query itself on synthetic tables rather than a hand-written copy of it:

  - OUTER APPLY (SELECT [TOP 1] cols FROM ... ORDER BY ...) AS x becomes one
    correlated scalar subquery per x.col that the query reads;
  - STUFF((SELECT '|' + e FROM ... ORDER BY ... FOR XML PATH(''), TYPE)
    .value(...), 1, 1, '') becomes group_concat over the same ordered rows;
  - ISNULL, TOP 1, CONVERT(varchar(10), x, 23), "+" between strings, dbo.
    and COUNT_BIG get their SQLite spelling.

Madison's database compares text without regard to case or trailing spaces
(a case-insensitive SQL Server collation). The tables made by make_tables
use the "CI" collation, which does the same, and every translated ISNULL
and scalar subquery is given it, so 'approved' and 'Approved ' compare as
SQL Server compares them. The street address (ADDRESS_LINE_SQL) is not
part of any decision and is returned as NULL.

It proves what the query text decides on these tables. It does NOT prove
SQL Server will compile or plan it, or that Madison's tables hold these
columns; that is the city-PC run (docs/SQL_INTAKE_CO_CERTIFICATE_OF_OCCUPANCY.md).
"""

import sql_emulate

# The audit's names for the shared translation.
members, rows, translate, unwrap = sql_emulate.members, sql_emulate.rows, sql_emulate.translate, sql_emulate.unwrap

KEY = "SERV_PROV_CODE, B1_PER_ID1, B1_PER_ID2, B1_PER_ID3"
TABLES = {
    "B1PERMIT": KEY + ", B1_ALT_ID, REC_STATUS, B1_APPL_STATUS, B1_PER_TYPE, B1_PER_SUB_TYPE, B1_PER_CATEGORY",
    "GPROCESS": KEY + ", SD_PRO_DES, SD_APP_DES, SD_CHK_LV1, SD_CHK_LV2, G6_STAT_DD, SD_TRACK_START_DATE, SD_STP_NUM, GA_FNAME, GA_LNAME, SD_COMMENT",
    "F4FEEITEM": KEY + ", FEEITEM_SEQ_NBR, REC_STATUS, GF_COD, GF_ITEM_STATUS_FLAG, GF_FEE",
    "X4PAYMENT_FEEITEM": KEY + ", FEEITEM_SEQ_NBR, FEE_ALLOCATION, REC_STATUS",
    "BPERMIT_DETAIL": KEY + ", BALANCE",
    "G6ACTION": KEY + ", REC_STATUS, G6_ACT_TYP, INSP_RESULT_TYPE, G6_STATUS, G6_COMPL_DD, G6_ACT_NUM, GA_FNAME, GA_LNAME",
    "XAPP2REF": "SERV_PROV_CODE, B1_MASTER_ID1, B1_MASTER_ID2, B1_MASTER_ID3, B1_PER_ID1, B1_PER_ID2, B1_PER_ID3, REC_STATUS",
    "BWORKDES": KEY + ", B1_WORK_DESC",
}
NUMERIC = {"GF_FEE", "FEE_ALLOCATION", "BALANCE", "G6_ACT_NUM", "FEEITEM_SEQ_NBR", "SD_STP_NUM"}


def connect():
    """The tables, empty. Each has an index on its record key, only for speed:
    the audit's query looks every record up in each table. Rows with one key
    still come in the order they were inserted, so a shuffled load still shows
    an ORDER BY the query has lost."""
    db = sql_emulate.connect(TABLES, NUMERIC)
    for table in TABLES:
        key = "B1_MASTER_ID" if table == "XAPP2REF" else "B1_PER_ID"
        db.execute("CREATE INDEX %s_KEY ON %s (%s1, %s2, %s3)" % (table, table, key, key, key))
    return db
