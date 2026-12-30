# SQL intake: Building Code approval at a Site Plan location (SL1)

Worksheet, December 23, 2026. **No query is written yet, on purpose**: the
location fields and the rules below come first. It follows the
[intake template](SQL_SOURCE_INTAKE_TEMPLATE.md) and the
[SL1 proposal](reviews/SWARM_PRIORITIES_2026-12-23.md#sl1--verify-approval-and-location-sources).
SL2 is tested on synthetic records. The SQL adapter and SL3 staff filter still need city evidence.

- **Known** means a query that already ships reads it this way. It does not mean
  that it was checked for this use.
- **Unknown** stays unknown until somebody confirms it on a city PC.
- Every example is synthetic. Real addresses, parcels and record numbers stay out
  of this document.

## The staff question

"I am working on this Site Plan record. Has a building plan already been
approved at the same place?"

The answer is a hint to look, not a clearance. It never changes a record, its
tasks or the LM readiness.

**What already exists cannot answer it:**

| Source today | Why it is not enough |
|---|---|
| Building Code list | A permit can leave it after its approval |
| Review history in Metrics | Holds review tasks with a status in the last 180 days, and at most 40,000 of them |
| Issued permits | An issued permit does not prove which review approved it, or in which round. The list also ends after twenty years (three until 7.79) or when the permit closes |
| Site Plan query | Returns one display address, and no parcel |

## Decisions for the maintainer

**Decided:** the maintainer approved **A** for all six (D-76). For decision 1 the
types are `BLDNRC` and `BLDNCC`, in one list, so that more can be added. An
approval on the filing date counts.

| # | Question | Example | Options |
|---|---|---|---|
| 1 | Which permits count as building plans? | A new house, a deck, a sign and an electrical permit at the same address | **A:** only record types that you list by name, starting with new buildings and additions. B: every Building record that has a Building Code review |
| 2 | How old may the approval be? | Site Plan filed on March 10; one building plan approved on April 2, another two years earlier | **A:** approved on or after the Site Plan filing date counts; earlier ones are shown separately, as older. B: only on or after. C: any date |
| 3 | Does "Approved with Conditions" count as approved? | The review ends with that status | **A:** yes, and it says so. B: no. Today the Building Code list shows that status on the Other card, while Metrics counts it as an approval |
| 4 | The permit was approved, then issued or closed. Does it still count? | Approved in April, issued in May, closed in June | **A:** yes, by its approval, with its current status beside it. B: only permits not yet closed |
| 5 | The review was approved and later reopened | Approved on April 2; revisions received on April 20 | **A:** no approval until it is approved again. B: approved, marked as reopened |
| 6 | What if a permit's Building Code review is Not Required? | Only Zoning reviewed it | **A:** never counts (the proposal says the same) |

Not a question: void, withdrawn and expired permits never count, nor does a
zoning approval on its own.

## Fields: what is known and what is missing

### Site Plan record and building permit (the two sides)

| Fact | Where | State |
|---|---|---|
| Full key of each record: agency and three ID parts | `B1PERMIT`: `SERV_PROV_CODE`, `B1_PER_ID1`, `B1_PER_ID2`, `B1_PER_ID3` | Known; every live query joins by it |
| Which Site Plan records | `LNDUSE`, `LNDMAP`, `LNDMAC`, `LNDSPR`, opened in the last year, not Closed | Known; `LAND_USE_LIVE_SQL`. SL1 keeps this scope |
| Site Plan filing date | `B1PERMIT.B1_FILE_DD` | Known as "record opened". **Unknown:** is it the filing date that staff mean in decision 2? |
| Building permit type | `B1PERMIT.B1_PER_GROUP`, `B1_PER_TYPE`, `B1_PER_SUB_TYPE`, `B1_PER_CATEGORY`, and the number's prefix | Known as columns. **Unknown:** which values are building plans (decision 1) |
| Permit status now | `B1PERMIT.B1_APPL_STATUS`; inactive records have `REC_STATUS` other than `A` | Known. **Unknown:** the full list of ended statuses. The queries know Void, Voided, Withdrawn, Expired and Closed |

### Approval

| Fact | Where | State |
|---|---|---|
| Current state of the Building Code review | `GPROCESS`, task `Plan Review`: status `SD_APP_DES`, active `SD_CHK_LV1`, complete `SD_CHK_LV2`, status date `G6_STAT_DD` | Known |
| Earlier rounds | `GPROCESS_HISTORY`: status `SD_APP_DES`, date `SD_APP_DD` | Known. **Unknown:** does every completed approval leave a row there, also years ago? |
| One review or several on a permit | Process and step: `RELATION_SEQ_ID`, `SD_STP_NUM` | Known that several can exist. **Unknown:** what a second Plan Review task means at Madison: a new round, or another part of the building |
| Completed means approved | A complete task whose status is Approved | **Unknown:** can a task be complete and still say Approved after a later round began on another task? |

### Location

| Fact | Where | State |
|---|---|---|
| A record's site addresses | `B3ADDRES`, `REC_STATUS = 'A'`; primary flag `B1_PRIMARY_ADDR_FLG`; row number `B1_ADDRESS_NBR` | Known. A record can have several; today's queries show one |
| Parts of an address | number, fraction, direction, street, suffix, suffix direction, unit type, unit, city, state, ZIP (`B1_HSE_NBR_START`, `B1_HSE_FRAC_NBR_START`, `B1_STR_DIR`, `B1_STR_NAME`, `B1_STR_SUFFIX`, `B1_STR_SUFFIX_DIR`, `B1_UNIT_TYPE`, `B1_UNIT_START`, `B1_SITUS_CITY`, `B1_SITUS_STATE`, `B1_SITUS_ZIP`) | Known as columns. **Unknown:** how often each is filled, and whether a range has an end number |
| The city's own address number | `B3ADDRES.L1_ADDRESS_NBR` | Known as a join: the Historic query uses it. **Unknown:** how often it is filled on Site Plan records and on building permits |
| Parcel of an address | `XPARADDR`: `L1_ADDRESS_NBR` to `L1_PARCEL_NBR`, `SOURCE_SEQ_NBR = 155`, `REC_STATUS = 'A'` | Known that the Historic query joins it, for districts. **Unknown:** is this the parcel staff rely on, can an address have several, and what do 155 and the other sources mean? |
| Parcel entered on the record itself | A table is expected; its name is not known here | **Unknown.** The search below looks for it |
| Parcel number format | | **Unknown:** length, leading zeroes, dashes, one form everywhere |
| Split, merged or retired parcels | | **Unknown:** does the old number stay on old permits? |

Never used as a location: an owner's or a professional's mailing address. No
contact field is needed at all.

## What to run on a city PC

One command, in the developer kit's folder. It reads table and column names only, no
permit rows, and says which expected field is missing:

```powershell
python tools/site_approvals.py fields --live
```

The other steps, up to the blind trial, are in the
[city trial](SITE_PLAN_APPROVAL_TRIAL.md). A table that is not listed can also mean
that the account may not see it.

## What to look up in Accela by hand

Ten minutes with five Site Plan records that you know. Write down only yes, no
or a count, never the address:

| Question | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| Does the record show a parcel? How many? | | | | | |
| How many addresses does it have? | | | | | |
| Is a building permit for the same project known? | | | | | |
| Do both show the same parcel, written the same way? | | | | | |
| Do both show the same address, unit included? | | | | | |
| Was the building plan approved before or after the Site Plan filing? | | | | | |

Useful picks: one building on several parcels, several buildings on one parcel, a
building with units, a corner lot with two addresses, and a permit that has
already been issued.

The match also needs these answers about parcel numbers, from anyone who knows them
(forms only, never a real number):

- **Fillers:** what is typed when the parcel is not known? The match knows zeros,
  one digit repeated, digits in order and a prefix filled up with zeros or nines.
- **Length and prefixes:** is a parcel always twelve digits? Do some carry a county
  number in front, or a shorter or older form? May a real one end in five zeros or nines?
- **Split, merged and retired parcels:** how is one marked, and does the old number
  stay on old permits?
- **One parcel on several streets:** how common is it apart from corner lots and
  campuses? The match calls such a parcel weak evidence.

## Planned source (only after the answers)

- **Its own fixed, read-only query**, loaded with Site Plan Review only, one
  request for all listed records and never one per row.
- **Start from the Site Plan locations**, then look for permits there. Never
  read every approval in the city first.
- **One row per pair** of Site Plan record and building permit, both with their
  full key. Columns: permit number, the evidence (same parcel, same address),
  approval status and date, permit status, and the address parts needed to
  compare. No contacts.
- **Every active address and parcel** of both sides, not only the primary one.
- **An empty answer** means "no approved building plan found at the listed
  places", and only when the read is complete and the record has a usable
  location. A failed, old or cut-off read says that it cannot tell.
- Limits, time and cache come from measured counts, not from a guess.

**Counts to ask for once the fields are confirmed** (not written yet): Site Plan
records with a parcel, with an address, with neither; pairs by parcel only, by
address only, by both; the largest number of permits at one location; approvals
with no history row; time and size of the answer.

## Cases the tests will need

Written by hand before the query, all synthetic: the same parcel and address; the
same parcel with another unit; one address on two parcels; two buildings on one
parcel; the same address in another year; "100 E Example St" beside "100 W
Example St"; a fraction in the number; a leading zero in the parcel; a missing
parcel on one side; approved, reopened and approved again; approved with
conditions; Not Required; void after approval; two permits with one public number;
rows in another order; and a read that is cut off or fails.

## The match (SL2)

`location_match.py` ships from 7.59; `site_plan_approvals.py` reads the places for it and writes what
Site Plan Review shows. From the Site Plan records and the building
permits it gives one result per Site Plan record:

| Result | When |
|---|---|
| Same location | One approved permit with the same parcels and exactly the same addresses, unit included, approved on or after filing |
| Possible, verify | Parcel only when an address is missing or cannot be read, address only, a part or a unit left out on one side, a range, a parcel of unknown form, a split one or one written differently (dashes, no leading zeros), further parcels or addresses, an unknown date, an unclear review, a permit status that is unclear or not recognised, several permits, or several Site Plan records for one permit |
| No alert, kept for diagnosis | Only permits with an explicitly different unit of the same kind, the same address on different known parcels, or the same parcel with readable addresses that have no house number in common (D-89) |
| Unable to verify | A source that is not complete, an approved permit row without its full key anywhere in the source (also beside a good match), no usable location, a location that is partly unreadable with nothing found, or more than 500 approved permits at the place |
| None found | Both sources complete, a usable location, no approval since filing; older ones are listed apart. The result carries the number of approved permits it could not be compared with: above 0 it is no clean answer |

A permit opened more than 366 days before or after the Site Plan is no candidate and does not compete (D-89). When its opening date is unknown the match is "possible" at most.

The limit counts distinct permit keys, even when a permit matches both the parcel and address. A second plausible Site Plan record makes the match uncertain even if only one record has an exact address and parcel. A known older approval or a conflicting unit does not compete. A Site Plan record that is over the limit, or whose row has no full key, still competes for its permits.

A **placeholder** is no parcel: no digit 1 to 9 (`N/A`, zeros), one digit repeated,
the digits in order (`123456789012`), or a prefix filled up with zeros or nines
(`070000000000`). It never matches and never contradicts, and its side is "possible"
at most.

A **parcel on different streets** is weak evidence. When two records in either source,
whatever their type or status, put one parcel on streets that cannot be the same (another
name, direction or street type), it may be a filler nobody listed. It is "possible" at
most, never a conflict, and a Site Plan record on it with nothing found is "unable to
verify". A large real parcel, such as a campus, is treated the same.

Two records were **compared** when both have an address, or both have a parcel. The
permit's parcels must be unchanged, not on different streets, and in a comparable form:
twelve digits, with or without dashes and the one leading zero. A permit with an
unreadable address was compared with nothing. "None found" and "no alert" count, for
each Site Plan record, the approved permits it was not compared with: an address
alone says nothing about a permit that has only a parcel.

**Answered by the city's counts of December 27, 2026:**

- A parcel is twelve digits without dashes. Any other form is "possible" at most.
- Issued, Closed, In Process, Inspections Complete, Ready for CoO, Reviews in Process and Pending Payment are the live permit statuses. Void, Voided,
  Withdrawn, Expired, Permit Expired, Cancelled and Canceled never count. Any other
  status is "possible" at most.

**Assumed until the city answers:**

- No real parcel ends in five zeros or five nines. A filler that no rule names
  (`121212121212`) and that stands on one street only is taken for a real parcel.
- An approved permit row without a record number is "possible" at most.
- Equal spellings are the abbreviations of USPS Publication 28 in the file, no others.
- A part that **both** sides leave out, such as the direction, cannot be noticed:
  two buildings on one real parcel can then be called the same location.
- An approved permit without any location is counted, and does not turn every
  "none found" into "unable". The count goes with the answer.

**Known limits, all on the side of a missed match without a shared parcel:** another
spelling of the street name itself or of the city, a fraction typed into the house
number (counted as unreadable), "100A" beside 100 unit A, a direction or unit that
says one thing in its field and another in the street name.

## What can go wrong

- **A false match is worse than a missed one.** Staff could take an approval for
  another project as their own. So parcel alone, or address alone, will be "possible,
  verify" in SL2.
- **A parcel is not a project.** A campus or a shopping center has many permits on
  one parcel.
- **"None found" is easily read as "none exists".** The words must name what was
  searched and when.

## Status

| Step | State |
|---|---|
| Worksheet | This document |
| Fields confirmed on a city PC | Done, December 27, 2026 |
| Decisions 1 to 6 | Approved as recommended (D-76) |
| Match (SL2) | Written; 32 real pairs judged ([result](SITE_PLAN_APPROVAL_TRIAL.md#the-result-32-judged-pairs)) |
| Hand lookup of five records | **Open** |
| Draft query, adapter, trial tool | Written; run on a city PC ([city trial](SITE_PLAN_APPROVAL_TRIAL.md)) |
| Registered query, contract, probe | `site_places` and `/site_approvals.xml` (7.59). 3 of 17 announced pairs were another project, so the words say "at this location", never "this record's permit". Its live check is still to be run |
