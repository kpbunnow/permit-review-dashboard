# What is proven for every view

<!-- Made by node tools/view_coverage.cjs --write. Do not edit: change docs/VIEW_COVERAGE.json or the tests. -->

Direct: **C** compared now on the synthetic records the view lists (`tools/view_coverage.cjs`), **D** hand-written decision cases
([DECISION_COVERAGE.json](DECISION_COVERAGE.json)), **T** a test of that page alone. Shared and verified: **S** a test of many views that
fails unless it had this one. Referenced: **R** a test about it ([VIEW_COVERAGE.json](VIEW_COVERAGE.json)) that does not say it had this
view; it proves nothing alone. **n/a** the view does not have it, **GAP** it is missing; the number names the reason below. A view that
only declares something has no letter for it. To add a view, see [ADDING_A_VIEW.md](ADDING_A_VIEW.md).

| Capability | `plan` | `zon` | `sign` | `hist` | `issue` | `intake` | `needinfo` | `intakeother` | `issued` | `needinsp` | `nextinsp` | `failinsp` | `expiring` | `renewal` | `expired` | `co` | `lu` | `insp` | `act` |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Records compared | 104 | 42 | 26 | 33 | 133 | 25 | 29 | 11 | 141 | 31 | 32 | 22 | 9 | 7 | 9 | 296 | 50 |  |  |
| Data source | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | T | T |
| Record grain and identity | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | T | T |
| Duplicate prevention | C | C | C | C | C | C | C | C | C | C | C | C | C | C | C | C | C | T | T |
| Eligibility and exclusion | CD | CD | CD | CD | CD | CD | CD | CD | CD | CD | CD | CD | CD | CD | CD | CD | CD | T | T |
| Assignment and ownership | CDR | CDR | CDR | CDR | CDR | CDR | CDR | DR | CDR | DR | DR | DR | DR | DR | DR | CDR | CDR | T | T |
| Status | CD | CD | CD | CD | CD | CD | CD | CD | CD | CD | CD | CD | CD | CD | CD | CD | CD | T | T |
| Primary action | CR | CR | CR | CR | CR | CR | CR | CR | n/a 1 | CR | CR | CR | CR | CR | CR | CR | CR | T | T |
| Aging and date basis | CDR | CDR | CDR | CDR | CDR | CDR | CDR | CDR | CDR | CDR | CDR | CDR | CDR | CDR | CDR | CDR | CDR | n/a 2 | T |
| Warnings and deadlines | CR | CR | CR | CR | CR | CR | CR | CR | n/a 3 | n/a 3 | n/a 3 | n/a 3 | n/a 3 | n/a 3 | n/a 3 | n/a 4 | CR | T | T |
| Sorting | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | T | T |
| Search | CS | CS | CS | CS | CS | CS | CS | CS | CS | CS | CS | CS | CS | CS | CS | CS | CS | T | T |
| Filters and Reset | S | S | S | S | S | S | S | S | S | S | S | S | S | S | S | S | S | T | T |
| Saved filters | S | S | S | S | S | S | S | S | S | S | S | S | S | S | S | S | S | T | T |
| Record counts | S | S | S | S | S | S | S | S | S | S | S | S | S | S | S | S | S | T | T |
| Full Details | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | T | T |
| Contact information | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | n/a 5 | n/a 6 |
| Email eligibility and recipients | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | n/a 7 | T |
| Copy List | CS | CS | CS | CS | CS | CS | CS | CS | CS | CS | CS | CS | CS | CS | CS | CS | CS | T | T |
| Accela links | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | CR | T | T |
| Action Center | CR | CR | CR | CR | CR | CR | CR | CR | n/a 8 | CR | CR | CR | CR | CR | CR | CR | CR | n/a 9 | T |
| Changed and Daily Briefing | CR | CR | CR | CR | CR | CR | CR | CR | n/a 10 | n/a 10 | n/a 10 | n/a 10 | n/a 10 | n/a 10 | n/a 10 | CR | CR | n/a 11 | T |
| Empty results | S | S | S | S | S | S | S | S | S | S | S | S | S | S | S | S | S | T | T |
| Loading | S | S | S | S | S | S | S | S | S | S | S | S | S | S | S | S | S | T | T |
| Failed data | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | T | T |
| Old data | S | S | S | S | S | S | S | S | S | S | S | S | S | S | S | S | S | T | T |
| Partial data | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | T | T |
| Refresh and recovery | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | T | T |
| Accessibility and keyboard | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | SR | T | T |

## Reasons

1. The whole list of issued permits asks for nothing; its six queues do.
2. An inspection has a scheduled day, not an age.
3. Its records have no age limit; the queue itself is the deadline.
4. A certificate has no age limit.
5. A stop shows no contacts; its permit's Full Details does.
6. It shows no contacts; Full Details does.
7. No message is sent from the board.
8. The whole list of issued permits asks for nothing; its six queues are in the Action Center.
9. Inspections are not in the Action Center.
10. Issued Permits are not compared between checks (D-129).
11. Inspections are not compared between checks.

## What each asks

- **Data source**: Its report and companions are registered, declared and agree with the server.
- **Record grain and identity**: The row, the copied row and Full Details are of one record, under one number.
- **Duplicate prevention**: An answer that gives every row twice lists each record once, or is refused whole.
- **Eligibility and exclusion**: The selection, the drawn row and the recommendations name the same records.
- **Assignment and ownership**: The person is the same on the row, in the copy, in Full Details and in the Action Center.
- **Status**: The status is the same on the row, in the copy and in Full Details, and has a card.
- **Primary action**: Full Details says the next step that the Action Center recommends.
- **Aging and date basis**: The days and the date are the same on the row, in the copy, in Full Details and in the Action Center, and Full Details says what they count from.
- **Warnings and deadlines**: An age past its limit is marked in Full Details exactly when the Action Center says so.
- **Sorting**: One order by age, the same in the list and the copy, whatever order the records arrive in.
- **Search**: A record is found by its number, address and person.
- **Filters and Reset**: A choice narrows the list, and Reset brings every record back without leaving the view.
- **Saved filters**: Save My Filters opens the view again with the card chosen in it.
- **Record counts**: The number shown is the number of records copied.
- **Full Details**: It opens on the record, says where it stands first, and leaves nothing out.
- **Contact information**: Full Details shows every address the record has, and no other record's.
- **Email eligibility and recipients**: A message offered names this record alone; an address is never ticked while the record is in doubt.
- **Copy List**: One line for each record, with the list's columns.
- **Accela links**: The row, the copy and Full Details open the same Accela record, or none.
- **Action Center**: Each recommendation is of this record, with a reason and evidence.
- **Changed and Daily Briefing**: Its state is kept for comparison, and every number of the briefing is the number of records shown.
- **Empty results**: An answer without rows says that there are none.
- **Loading**: No number and no "none" before its report is here.
- **Failed data**: A report that never loaded, or a refresh that failed, is said and is never an empty list.
- **Old data**: An old report says how old it is.
- **Partial data**: A companion that failed is named.
- **Refresh and recovery**: After a failure the next good answer brings the whole list back.
- **Accessibility and keyboard**: By keyboard alone: into Full Details, which takes the focus, and back to the same row.

## Views

- `plan`: Building Code
- `zon`: Zoning
- `sign`: Sign/Letter
- `hist`: Historic
- `issue`: Online Permits
- `intake`: Intake
- `needinfo`: Needs Information
- `intakeother`: Intake Task Still Open
- `issued`: Issued Permits
- `needinsp`: Needs Inspection
- `nextinsp`: Needs Next Inspection
- `failinsp`: Failed Inspection Needs Follow-Up
- `expiring`: About To Expire
- `renewal`: Need Renewal Or Final Inspection
- `expired`: Expired Close Permit
- `co`: Certificate Of Occupancy
- `lu`: Site Plan
- `insp`: Inspections (a page of its own)
- `act`: Action Center (a page of its own)
