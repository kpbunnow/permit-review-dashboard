# Site Plan and approved building plans: the city trial

**Done: 32 pairs are judged and the match is in Site Plan Review (7.59, not yet with staff).** The
result is [below](#the-result-32-judged-pairs). These were the steps; run them on an authorized city PC, in the
developer kit's folder ([how to get it](SQL_DEVELOPMENT_LOOP.md)), with your normal
Windows sign-in. Nothing is installed, and nothing in Accela or the dashboard changes.

The rules of the match and the maintainer's six decisions are in the
[worksheet](SQL_INTAKE_SL1_BUILDING_APPROVAL_AT_SITE.md).

| Step | Command | Time | Send back |
|---|---|---|---|
| 1. Do the fields exist? | `python tools/site_approvals.py fields --live` | a minute | all of it: table and column names only |
| 2. How often does it match? | `python tools/site_approvals.py counts --live` | up to 5 minutes | all of it: counts, forms and status names only |
| 3. Does it read a record as Accela shows it? | `python tools/site_approvals.py lookup --live` | five times | yes or no for each question below, never the screen |
| 4. Make the files to judge | `python tools/site_approvals.py pilot C:\Trial\Approvals --live` | up to 5 minutes | nothing: they hold real record numbers |
| 5. Judge the pairs | by hand, in Excel | an hour or two | nothing |
| 5a. Check the rules on the pairs judged so far | `python tools/site_approvals.py replay C:\Trial\Approvals --live` | up to 5 minutes | all of it: counts and pair numbers only |
| 6. Score | `python tools/site_approvals.py score C:\Trial\Approvals` | seconds | all of it: counts only |

The folder in step 4 must be on the PC itself: a network drive or a Git checkout is
refused. Do not use a folder that OneDrive copies either; the tool cannot see that.
When a step says that the answer holds no permits or no review tasks, stop there and
send that message back: an empty list would look like "nothing found".

Step 1 replaces the seven metadata commands in the worksheet. When a field is
missing it says which one, and no other step reads anything.

## Results so far (December 27, 2026)

Step 1 passed: every field exists, the two optional ones included. Step 2, for 347 Site Plan
records and 33,725 building permits, parcels read both ways:

| Same location | Possible, verify | Contradicted | None found | Cannot tell |
|---|---|---|---|---|
| 14 | 59 | 1 | 247 | 26 |

- 346 records have a parcel and an address, and every parcel is twelve digits. No permit has two Plan Reviews.
- 214 records also have a permit approved before the Site Plan was filed. These are kept apart (decision 2).
- The read and the match took 46 seconds: too slow for each refresh. A narrower query is ready
  for its check on the city PC: `compare` below.
- Four more live permit statuses were added to the matcher after these counts. Step 4 wrote 43 pairs to judge; steps 5 and 6 are next.
- The maintainer confirmed: only permits whose Building Code plan review is approved, never ones still in review (D-88).

## The result: 32 judged pairs

| What the rules do with the pair | Same project | Another project |
|---|---|---|
| Announced on the row | 14 | 3 |
| Not announced | 2 | 13 |

Every pair was at the same place. The rules were made from the first 20 pairs; of the 12 judged after that, 5 of the 7
announced were the same project. The two missed pairs, 4 and 29, are both the same parcel with another address. 7 other pairs
of that kind were not one project, so such a permit gets no notice, but Full details names it as one to check (D-90).

`compare` on the same day: the same result for all 347 records, 19,110 rows in place of 171,588, read in 18.7 seconds in place of
39.7. Its `match_narrow` of 10 seconds was wrong: it also timed the comparison itself. The match takes about 0.3 seconds on
made-up data of that size. The registered query is this narrower one, with the descriptions added.

By kind of evidence, as far as the sheets say it (32 pairs; a small sample, not a rate):

| | Announced | Not announced |
|---|---|---|
| Same project | 14 right | 2 missed, both "same parcel, another address" |
| Another project | 3 wrong; the place was right, the work was not | 13 right, 7 of them "same parcel, another address" |
| Cannot tell | none | none |

## A new, independent sample

No matching rule changes before this is done. The rules were made from the first 20 pairs, so only 12 pairs have tested them.
On a city PC, from a newer version of the kit: run steps 4 to 6 into a **new** folder, judge without opening the key, and leave out
pairs judged before. At least 30 pairs, 10 of them announced. Send back the `score` output (counts only). It answers three
things: how many announced pairs are another project, how many pairs of one project are not announced, and how many nobody can tell,
each by "parcel and address", "address only", "same parcel, another address" and "unclear". **Pending: city validation.**

## The first 20 judged pairs, and the two rules made from them (D-89)

All 20 pairs were at the same place: the location match itself made no mistake. 10 were the
same project and 10 were not, so a location alone does not say that two records belong
together. The maintainer's notes on the other 10:

| Why it was another project | Pairs |
|---|---|
| Same parcel, different addresses | 5 |
| The permit is years older (two of the five above are also of this kind) | 3 |
| Same place, about the same time, other work (a fence and solar panels, a mural and an alteration) | 4 |

1. **Opened within a year of each other.** A permit opened more than a year (366 days) before or
   after the Site Plan is no candidate.
2. **One parcel, two different addresses: not shown.** Only when both records have an address that can
   be read and have no house number in common. One number on two streets may be one place, misspelled.

By the notes, these rules leave out 6 of the 10 wrong pairs. The other 4 have the right place
and the right time. No rule about location can tell them apart: staff need both descriptions side
by side. So the notice may say "a building plan is approved at this location", never "this is its
building permit".

**`replay`** checks this on the city's data, without judging anything again:

- `same_project_but_not_shown` must be empty. A pair there means that a rule is too strict.
- `another_project_but_shown` should be about four.
- `same_project_by` shows, for each fact, how often it was the same project: the place, the time between the two,
  the Site Plan type, and the words that the two descriptions share.
- `judge_next` names the open pairs that the new rules would show. The rules were not made
  from these, so they are the fair test for wrong matches.
- `judge_also` names open pairs that the rules hide although the two were opened within a year. They are the only
  test for lost matches: judge a few.
- `opened_too_far_apart_to_judge` counts the rest: by the first rule they need no judging.

`score` (step 6) measures the list as it was made, before these rules, and wants every sure pair judged. It is not needed now.

## The narrower query: one check

    python tools/site_approvals.py compare --live

It reads the whole list and the narrower one, matches both and prints counts only. Send back all of it. `same` must be
`true`; `milliseconds` says what the narrower one saves. It passed on December 27, 2026. It does not
touch the files being judged. The warning that some approved permits could not be compared is left out: the narrower list
does not hold those permits, so "none found" must never be shown as proof that there is none. A tab or another
unusual character inside a parcel or house number would hide that permit. A permit entered in Accela between the two reads can show as a difference: run it once more.

## Step 2: what the counts mean

- **`match`** has three answers: parcels read through the address (`address`), parcels
  entered on the record (`record`), and both together (`both`).
- **`parcel_forms`** shows how parcels are written: `999999999999` is twelve digits.
  Any other form there needs a rule before it can count as the same.
- **`permit_statuses`** needs a look: Issued, Closed, In Process, Inspections Complete, Ready
  for CoO, Reviews in Process and Pending Payment are taken as live. A name that belongs to them, or that ends a permit, has to be added.
- **`records_where_none_found_is_not_clean`** counts records with nothing found while some
  approved permits could not be compared with them.

## Step 3: five records you know

Useful picks: a building on several parcels, several buildings on one parcel, a building
with units, a corner lot with two addresses, and a permit already issued. For each, open
the record in Accela and answer yes or no:

1. Are the parcels the same as in Accela, and all of them? `Parcels (address)` and
   `Parcels (record)` are two ways to read them: answer for each.
2. Are the addresses the same, and all of them?
3. Is "Filed" the date that staff would call the filing date?

If only one of the two is right, add `--parcels address` or `--parcels record` to step 4.

## Step 5: judge before you look

1. Open `PAIRS_TO_JUDGE.csv` only. Do not open the other two files.
2. For each pair, open both records in Accela. Write yes, no or cannot tell:
   *Same place?* and *Same project?* Do not change the first three columns.
3. Add a line for each match you already knew that is not in the list: leave **Pair**
   empty, write both record numbers and yes in *Same place?*. The score looks up
   whether the matcher named it.
4. Save as CSV and close Excel.

At least 30 pairs need a yes or no, among them at least 10 confident matches;
"cannot tell" counts for neither. The list has up to 50, chosen across confident,
possible and contradicted matches, older approvals, and approved permits on the same
street, or on the same or a neighbouring parcel, that the matcher did not name.

## What the result decides

| `verdict` | Next |
|---|---|
| no wrong confident match in this sample | The query is reviewed and registered as a source, then the filter in Site Plan Review (TRIAL-96-G) |
| blocked: a confident match was wrong | That rule is corrected with a made-up copy of the case, and the trial is repeated |
| too few to decide | There are not enough confident matches, or too many could not be told. Send the counts; the match stays off for now |
| not finished | The lines under `problems` say what is missing |

`missed` counts pairs at the same place that the matcher did not name or called
contradicted, with the matches you added. One whose Site Plan or approved permit was
never read is counted apart (`site_plan_not_read`, `permit_not_approved_or_not_read`). Misses do not block. They say how often staff still have to search.

## Limits

- The query is a **draft**. It was tested only on made-up tables. SQL Server may refuse it;
  the message then gives an error number and a line to send back.
- A neighbouring parcel is one that differs in the last three digits only. That these
  are the lot is assumed; it decides only which neighbours are offered for judging.
- `B3PARCEL` (parcels entered on a record) and `B1_HSE_NBR_END` (the end of an address
  range) are assumed names. Without them the trial still runs and says so.
- It reads every BLDNRC and BLDNCC permit in the city, not only those near a Site Plan,
  because the match needs the whole list. If that is too slow for daily use, a
  narrower query has to give the same results first (`compare`).
- A permit without a record number, and a Site Plan without a filing date, are not read.
