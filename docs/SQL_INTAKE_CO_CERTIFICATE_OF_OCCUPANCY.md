# SQL intake: Certificate of Occupancy (CO1)

Working document for the planned **Certificate of Occupancy** tab. It follows
the [intake template](SQL_SOURCE_INTAKE_TEMPLATE.md). Rules marked
**Decided** come from the maintainer (December 19, 2026). Facts marked
**Unknown** are what the counts-only probes in 7.25 are meant to settle on a
city PC. There is no list query or page code yet. The tab is built only after
the probe results are recorded here.

Real record numbers, addresses and names stay out of this document. The
maintainer's Accela screenshots were used to work out the rules and are not
kept in the repository.

## Request and ownership

- **Working source ID:** `certificates` (proposed). The tab is named
  **Certificate of Occupancy** (Decided).
- **Staff question:** which issued building permits need a certificate of
  occupancy, and which of those are ready to issue now? Today staff check by
  hand, and the maintainer describes that as not a good process.
- **Audience:** the staff who issue certificates. It will become a clerical
  responsibility. Agency MADISON.
- **Owner:** the maintainer decides the rules. The source owner/DBA confirms
  the tables.
- **Reuse:** issued status, fee lines, workflow tasks and Final inspections
  are read the way the Issuance, Issued permits and inspection queries already
  read them. Related records are new: no current query reads them.

## Rules (Decided)

| Rule | Decision |
|---|---|
| Record types | Building permits whose number starts **BLDNRC** (residential) or **BLDNCC** (commercial). No other permit has a certificate of occupancy. |
| Needs a certificate | The permit has a **COO1** fee line ("First Certificate of Occupancy"), **invoiced and paid**. A voided line never counts. No other fee code matters. |
| Listed | From the day the permit is **issued** (Permit Issuance completed as Issued). |
| Removed | When the **Certificate of Occupancy** workflow task is completed. |
| Trade permits | The permit's **related records** in Accela: electrical, HVAC and plumbing permits (for example BLDNRE/BLDNRH/BLDNRP under BLDNRC, BLDNCE/BLDNCH/BLDNCP under BLDNCC). Staff link them when the records are made, and the maintainer considers the links generally reliable. |
| Not a trade permit | Any other related record, such as an Early Start permit (BLDCES). It is shown in Full details but never decides readiness. |
| Finished | The most recent **Final** inspection (the same inspection type on every permit) has the result **Approved**, **CO Approved Open** or **CO Approved Closed**. If there is more than one Final, the most recent one decides. |
| Building permit | Needs its own finished Final as well. |
| Fire | On **BLDNCC** permits only, the **Fire Inspection** workflow task must be **Approved**. Residential permits never need it. |
| Missing trade | If a permit has no linked electrical, HVAC or plumbing permit, the row says so, for example "No plumbing permit linked". Staff check it by hand when they issue. |
| Closed-out trade | A linked trade permit that is voided, withdrawn or expired is **flagged** for a manual check, never ignored. It cannot be finished, so the permit stays Waiting. |

### Groups and flags

- **Ready to issue:** the fee is invoiced and paid, the building permit's own
  Final is finished, every linked trade permit's Final is finished and, on
  BLDNCC, Fire Inspection is Approved.
- **Waiting:** everything else that is listed. The row names what is still
  open, for example "Electric: latest Final Failed" or "Fire Inspection not
  approved".
- **Flags:** a missing trade, a closed-out trade, or a fee that is invoiced
  but not paid. Flags appear in either group. A permit with no trade linked is
  never called ready silently: it is Ready with the flag shown.

### Proposed row (for discussion when the tab is built)

Record number, address, description, issued date and days since; chips for
Building, Electric, HVAC and Plumbing (plus Fire on BLDNCC), each Finished,
Waiting (with the latest result) or Not linked; the flags. Full details lists
the linked permits with their status and latest Final result, and the
Inspections links already in Full details.

## Schema and meaning

| Fact | Assumed mapping | Status |
|---|---|---|
| Source | Live Accela through the ERDBPROD linked server, as every live query | Same route as existing queries |
| Issued | `GPROCESS` task Permit Issuance, `SD_APP_DES` Issued, `SD_CHK_LV2` Y (as `ISSUED_CANDIDATE_FROM_SQL`) | Verified for the issued list |
| Certificate task | `GPROCESS` task named **Certificate of Occupancy**; completed = `SD_CHK_LV2` Y | Name seen in Accela; completion flag as other tasks |
| Fire task | `GPROCESS` task **Fire Inspection**, status `SD_APP_DES` Approved | Name seen in Accela; status Decided, **Unknown** in data |
| Fee line | `F4FEEITEM`: `GF_COD` = COO1, `GF_ITEM_STATUS_FLAG` INVOICED, `REC_STATUS` A | `F4FEEITEM` and the status flag are verified; `GF_COD` **Unknown** |
| Paid | Payments on the line (`X4PAYMENT_FEEITEM.FEE_ALLOCATION` by `FEEITEM_SEQ_NBR`) at least the fee, or the permit balance (`BPERMIT_DETAIL.BALANCE`) at zero | **Unknown** which is reliable |
| Related records | `XAPP2REF`: parent in `B1_MASTER_ID1..3`, related record in `B1_PER_ID1..3`, `REC_STATUS` A | **Unknown** (Accela's standard table, not yet checked here) |
| Trade of a related record | `B1PERMIT.B1_PER_CATEGORY`: New Electrical, New HVAC, New Plumbing (seen in Accela's record type) | **Unknown** whether other categories also occur |
| Final inspection | `G6ACTION`: `G6_ACT_TYP` Final, result in `G6_STATUS`, resulted = `INSP_RESULT_TYPE` set and not Rescheduled, latest by completed date then number (as the issued inspection summary) | Type and results Decided; mapping as existing queries |
| Closed-out statuses | `B1_APPL_STATUS` Void, Voided, Withdrawn or Expired | **Unknown** exact wording |

## Counts-only probes (7.25)

Run on a city PC:

```bash
python serve_dashboard.py --diagnose --database
```

The 28 checks named `db_co_*` come last. Each returns a single number and
nothing else, with no names, addresses or record numbers. "Candidates" are
issued BLDNRC/BLDNCC permits with the Certificate of Occupancy task not
completed and the COO1 fee invoiced; these are the permits the tab would list.
A check that says a table "was not found under the name the dashboard
expected" is itself an answer: send it as it is.

| Check | Counts | Settles |
|---|---|---|
| `db_co_relations_live` | related-record links under BLDNRC/BLDNCC permits, using only the table and its key columns | whether `XAPP2REF` is the table |
| `db_co_relations_reverse` | links with a BLDNRC/BLDNCC permit as the related record | the direction of the link |
| `db_co_issued_open` | issued BLDNRC/BLDNCC permits with the certificate task not completed | the population before the fee |
| `db_co_fee_any`, `db_co_fee_new`, `db_co_fee_other` | those with a COO1 line at all, one not yet invoiced, one neither new nor invoiced (voided, credited) | the fee code and its statuses |
| `db_co_candidates_live` | candidates | the list size |
| `db_co_fee_paid`, `db_co_balance_zero` | candidates whose COO1 line is fully paid; candidates owing nothing on the permit | which "paid" test to use |
| `db_co_commercial` | candidates that are BLDNCC | the split |
| `db_co_task_active`, `db_co_no_task`, `db_co_task_no_fee` | certificate task active now; no certificate task at all; a task but no invoiced COO1 line | whether fee and task always agree |
| `db_co_older` | candidates issued more than 3 years ago | whether old records need a cut-off or clean-up |
| `db_co_linked_electrical`, `_hvac`, `_plumbing`, `db_co_no_trade` | candidates with each trade linked; with none | how often a trade is missing |
| `db_co_trade_links`, `db_co_other_links` | linked trade permits; other related records | whether other categories occur |
| `db_co_trade_closed_out` | linked trade permits voided, withdrawn or expired | the closed-out wording |
| `db_co_trade_final_approved`, `db_co_trade_final_other` | linked trade permits whose latest Final is finished, or another result | the Final type and results |
| `db_co_building_final`, `db_co_building_final_approved` | candidates with a resulted Final; with a finished one | the same, on the building permit |
| `db_co_fire_task`, `db_co_fire_approved` | BLDNCC candidates with a Fire Inspection task; with it Approved | the Fire wording |
| `db_co_ready` | candidates meeting every rule except paid | the size of Ready to issue |

### What to send back

The `db_co_*` lines of the result (counts only). Also say whether, for a few
permits you know, the Accela Related Records tab agrees with what you would
expect. Do not send record numbers.

Things to look for:

- If `db_co_relations_live` fails, the related-records table has another
  name. The DBA can say which table holds Accela's related records.
- If `db_co_fee_any` is 0, the fee code is in another column.
- If `db_co_building_final` is 0 while `db_co_candidates_live` is not, the
  Final type or result is stored differently.
- If `db_co_fee_paid` fails and `db_co_balance_zero` passes, the permit balance
  is the paid test.
- A large `db_co_other_links` means more related-record categories than
  electrical, HVAC, plumbing and Early Start; their names are then needed.

## Results (city PC)

| Date | Version | Check | Count | Notes |
|---|---|---|---|---|
| Unknown | 7.25 | — | — | Not run yet |

## After the probe run

1. Record the counts above and correct the mapping table.
2. Settle the paid test and any cut-off for old records.
3. Then build the tab: a fixed list query with one row per candidate (its
   trades, latest Final results, fire and fee state), a companion source for
   the linked permits, a `REVIEW_TYPES` entry with its own selector, the two
   groups and the flags, a browser scenario and the manual. That build is a
   separate change.
