# Site Plan and approved building plans: the city trial

Everything that can be done without the city's data is done. These steps decide
whether the match may be shown to staff. Run them on an authorized city PC, in the
developer kit's folder ([how to get it](SQL_DEVELOPMENT_LOOP.md)), with your normal
Windows sign-in. Nothing is installed, and nothing in Accela or the dashboard changes.

The rules of the match and the maintainer's six decisions are in the
[worksheet](SQL_INTAKE_SL1_BUILDING_APPROVAL_AT_SITE.md).

| Step | Command | Time | Send back |
|---|---|---|---|
| 1. Do the fields exist? | `python tools/site_approvals.py fields --live` | a minute | all of it: table and column names only |
| 2. How often does it match? | `python tools/site_approvals.py counts --live` | up to 5 minutes | all of it: counts, forms and status names only |
| 3. Does it read a record as Accela shows it? | `python tools/site_approvals.py lookup --live` | five times | yes or no for each question below, never the screen |
| 4. Make the two files to judge | `python tools/site_approvals.py pilot C:\Trial\Approvals --live` | up to 5 minutes | nothing: they hold real record numbers |
| 5. Judge the pairs | by hand, in Excel | an hour or two | nothing |
| 6. Score | `python tools/site_approvals.py score C:\Trial\Approvals` | seconds | all of it: counts only |

Step 1 replaces the seven metadata commands in the worksheet. When a field is
missing it says which one, and no other step reads anything.

## Step 2: what the counts mean

- **`match`** has three answers: parcels read through the address (`address`), parcels
  entered on the record (`record`), and both together (`both`).
- **`parcel_forms`** shows how parcels are written: `999999999999` is twelve digits.
  Any other form there needs a rule before it can count as the same.
- **`permit_statuses`** needs a look: only Issued, Closed and In Process are known to be
  live. A name that belongs to them, or that ends a permit, has to be added.
- **`records_where_none_found_is_not_clean`** counts records with nothing found while some
  approved permits could not be compared with them.

## Step 3: five records you know

Useful picks: a building on several parcels, several buildings on one parcel, a building
with units, a corner lot with two addresses, and a permit already issued. For each, open
the record in Accela and answer yes or no:

1. Are the parcels the same as in Accela, and all of them?
2. Are the addresses the same, and all of them?
3. Is "Filed" the date that staff would call the filing date?

If the parcels differ, say whether they were right under `address` or `record` in step 2,
and add `--parcels address` or `--parcels record` to step 4.

## Step 5: judge before you look

1. Open `PAIRS_TO_JUDGE.csv` only. Do not open `DO_NOT_OPEN_UNTIL_JUDGED.csv`.
2. For each pair, open both records in Accela. Write yes, no or cannot tell:
   *Same place?* and *Same project?* Do not change the first three columns.
3. Add a line for each match you already knew that is not in the list: leave **Pair**
   empty, write yes in *Same place?*. After judging, open the other file and write
   `named` or `missed` in **Note**.
4. Save as CSV and close Excel.

At least 30 pairs have to be judged. The list has up to 44, chosen across confident,
possible and contradicted matches, older approvals, and neighbours the matcher did not name.

## What the result decides

| `verdict` | Next |
|---|---|
| no wrong confident match in this sample | The query is reviewed and registered as a source, then the filter in Site Plan Review (TRIAL-96-G) |
| blocked: a confident match was wrong | That rule is corrected with a made-up copy of the case, and the trial is repeated |
| not finished | The lines under `problems` say what is missing |

`missed` counts pairs at the same place that the matcher did not name or called
contradicted. Misses do not block. They say how often staff still have to search.

## Limits

- The query is a **draft**. It was tested only on made-up tables. SQL Server may refuse it;
  the message then gives an error number and a line to send back.
- `B3PARCEL` (parcels entered on a record) and `B1_HSE_NBR_END` (the end of an address
  range) are assumed names. Without them the trial still runs and says so.
- It reads every BLDNRC and BLDNCC permit in the city, not only those near a Site Plan,
  because the match needs the whole list. If that is too slow for daily use, a
  narrower query has to give the same results first.
- A permit without a record number, and a Site Plan without a filing date, are not read.
