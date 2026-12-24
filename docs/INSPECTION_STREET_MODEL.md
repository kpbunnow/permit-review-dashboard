# Use street-network travel in inspection predictions

Version 6.76 connects the street model to the staff Inspections board. The
calculator finds the quickest mapped route, applies the approved street
speeds and departure-time slowdown, then adds **three minutes** for leaving
one site and entering the next. Site duration is learned separately.
The first visit's arrival remains learned from approved days; the model does
not assume an office/depot location or calculate an unknown first journey.
Consecutive inspections at the same address share one arrival; all inspection
rows stay visible. Trips without usable coordinates or a mapped route use
the model's typical calculated travel time, including one transition. The
board and connection checks identify this fallback.

Reference packs retain their original combined-transit engine; they cannot
supply the separate site-duration tables. Street packs from 6.76 (model schema
1) and 6.77 onward (schema 2 with fitted day rules) remain supported by 6.81.
Update all clients before activating a newer-format pack. Version 6.81 fixes
live progress and local comparison/history handling; it does not retrain,
activate or change the parameters in the existing street-001 pack. The fitted
end-of-day compression policy still applies to the morning plan. It can
make overloaded routes look optimistic.

Since 6.78 the board also follows the day (`arrival_progress.py`): the stops
after an inspector's latest entered result today are projected from that
result (anchored at its entered time; no first-visit table), and each
computer keeps the times it showed (`arrival_history`, `arrival_accuracy.py`)
and compares them with the entered times under **How close were the projected
times?**. These figures compare retained forecasts supplied to this computer, including
progress updates; the `train` tables remain the way to compare models.

### What changes in 7.40

- After an entered result, start from its recorded minute. Add the learned
  time at that site, any fitted adjustment and the calculated trip. Repeat
  for each remaining site. Keep the full trip and the uncertainty in the
  estimate even near the planned finish. A result one minute before that
  finish used to squeeze all remaining work into one minute.
- The updated window starts no earlier than the last entry plus the trips
  to that stop. It can end after 4:15 PM. An entered time can itself be late.
  An update is an estimate, never evidence that the inspector left a site.
- Existing street packs use these live rules on updated clients. Their
  coefficients, morning limits and three-minute transitions are unchanged.
  Compare like client versions. Reverting a pack alone cannot undo a client
  change.
- For future training, use the first routed entry and routed site count
  when available. Days without order retain the all-visit fallback. Site
  durations still use added work. Consecutive tasks at one address share
  the first entry time and use the lowest numbered inspection for type and
  location. The drive check follows that same rule. Paired replays give
  every eligible entry at that site the same prediction.

## Prepare on the city workstation

1. Use the reviewed 7.40 or newer application or developer kit. Staff need no extra Python
   packages, map download, Git or database permissions beyond the existing
   approved sources. Update pilot clients before activating the new format;
   an older client rejects it and uses its compatible last-good pack, if any.
2. Locate the model folder used by `arrival_model_source`, or the
   `arrival_model` subfolder of `update_source`. In the commands below,
   replace `MODEL_FOLDER` with that path. Run commands from the 6.76 folder.
3. Back up `approved_days.json`, `current.txt` and the pack named by that
   pointer together with its `.sha256` file. Keep the previous pack for
   rollback. Do not copy actuals, approvals, trained packs or maps into Git.
4. Keep the reviewed `street_map.json` in the model folder. Map building
   remains a developer task using `tools/make_street_map.py`. Its public map
   download is separate from city source access; it is not run by staff.
5. Review/reapprove older five-field approval digests as described in the
   [remaining plan](PLAN_INSPECTION_ARRIVALS.md#maintainer-training-next-real-workstation-run).
   Preserve exclusions. Approval requires explicit review; training never
   approves a day for you. Three-minute transitions require new training,
   but unchanged v2 row approvals do not need another reapproval solely for
   this setting change.

## Train and inspect the results

```text
python arrival_admin.py streets --folder "MODEL_FOLDER"
python arrival_admin.py drives --folder "MODEL_FOLDER" 2026-12-11
python arrival_admin.py train --folder "MODEL_FOLDER" --holdout 10 --export street-002 --refit
```

Replace the example date with an available completed day. `train` rereads
only explicitly approved days, refuses changed inputs, holds out the most
recent ten usable days and learns on the earlier days. It prints the errors
and comparison coverage. Added visits remain in the route calculation but
are excluded from primary routed-visit errors. A day with no usable visits
does not replace a holdout workday. Invalid or insufficient inputs do not
produce an export.

`train` prints two score tables, each beside the published pack. Compare on the
first, **routed visits replayed in recorded order**: route-sheet visits only,
so time spent on inspections added during the day counts against the projection.
This is not the planned route order staff saw at 8 AM. The second replays every
recorded visit, added ones included. Since 6.77 it also prints two day rules fitted on the training days:
extra minutes per visit beyond learned site time and drive (lunch, meetings,
added work, visits without coordinates) and the end-of-day compression point
(3:15 to 4:15 PM). Both are chosen for the lowest average error on the
board's visits, not for zero bias: most days run to plan and a few lose an
hour, so a zero-bias correction would make the typical day late. The window
carries the late days.

`--export` creates one immutable `arrival_model_…json` file and its matching
`.sha256` file. It does **not** activate it. With `--refit` (6.77), the scores
are computed exactly as without it, then the model is refitted on every
approved day, the held-out ones included, and that model is exported; its
validation records `holdout-then-refit`. Use it once the scores support the
model, so staff get the most recent weeks. Without `--refit` the exported
tables are exactly those scored. It contains the exact scored
tables (or, with `--refit`, the refitted ones), the full checked map, written
drive settings, input/approval/code fingerprints and a dated held-out summary.
Holdout days are never silently refitted: only `--refit` does it, and the pack
says so. This is replay of recorded visit order; it does not
prove the accuracy of a forecast made from that morning's route sheet.

Review street coverage and a representative set of short/downtown/highway/
lake-crossing trips. Check the 1,500-foot snapping limit, one-way access,
unrepresented turn/conditional restrictions, noon/afternoon factors and the
three-minute transition. Recorded inspection gaps include site work and
cannot independently validate drive times. There is no live traffic feed.

## Calibrate before changing the model (7.24, INSP3)

```text
python arrival_admin.py calibrate --folder "MODEL_FOLDER" --holdout 10 --out calibration.json
python arrival_admin.py calibrate --folder "MODEL_FOLDER" --holdout 10 --expect REPORT_HASH
```

`calibrate` answers whether a change would help staff before anything is
exported, refitted or activated. It compares the **current** (published)
model with a **candidate** trained only on the approved days before the
held-out ones. Both replay the same held-out days. The training and held-out
days must be distinct and oldest first. Scoring happens before any refit.
From 7.28, a published street pack trained on any test day blocks a decision.
Check `current_training_overlap` in the report. A null value means the pack
has no training dates to compare. Verify those dates independently before
using a legacy comparison. Only days with paired routed visits count. The
three-minute transition per leg is the baseline: the report states it and
refuses a decision if it differs.

- **Primary replay:** routed visits (those with a route order) in recorded
  order. **All-visit replay**, added inspections included, is reported apart.
  Both are replays: only the original snapshots in each computer's
  `arrival_history` folder show what staff saw when a forecast was made.
- For each model, overall and by trade, time of day (before 9 AM, 9 to 11, 11
  to 1, 1 PM or later) and route position (1st, 2nd to 3rd, 4th to 6th, 7th or
  later): sample size, mean, median and 90th-percentile absolute error,
  **signed bias as predicted minus actual** (positive means the projection was
  later than the recorded entry), window width and the share inside the
  window. A row with fewer than 30 visits is marked `*`.
- Check the counts before and after the window. A well-calibrated central
  75% window aims for roughly one in eight entries on each side. Compare
  `interval75` on the same observations. This is the mean window width
  plus eight minutes for each minute an entry falls outside it, averaged
  over all observations. Lower is better. This catches improvements in
  coverage bought by making the window too wide.
- **Next stop** compares the morning and updated estimates for the same
  visits, excluding the first stop. For each street model the replay uses
  only the preceding entry as an anchor. It excludes inspector-days with
  added work, unusable addresses, consecutive tasks at one site, tied times
  or orders that are missing, fractional or out of sequence. Read the pair
  count first. Surviving rows can omit visits and the result may have been
  entered late. Treat this as a diagnostic for orderly routes. It does
  not affect the promotion decision or establish live accuracy.
- Exclusions and coverage: inspector-days the current model cannot project,
  added visits left out of the primary replay, and inspector-days or whole days
  with no route order (flagged as missing original orders).
- **Decision:** `keep`, `change` or `insufficient evidence`, against the
  thresholds in `arrival_calibration.THRESHOLDS`. These are placeholders until
  the maintainer and the source owner agree real ones: at least 5 held-out days
  and 200 paired routed visits; mean error at least 2 minutes better; the 90th
  percentile no worse; the absolute bias no more than 2 minutes worse; and at
  most 5 points fewer actual times inside the window. `change` only says the
  candidate met them. Exporting and activating still need their own approval
  (the steps above and below).

`--out` requires a new filename to avoid overwriting inputs or earlier reports. It records counts, errors and the inputs'
hashes (each day's approval fingerprint, the street map and the published
pack), with no record numbers and no clock time. Its `report_hash` covers all
of it. `--expect` reruns the report from the same approved inputs and says
whether it reproduces that hash. Compare runs from the same tool version. A different answer can mean an input changed
(a day corrected in Accela, a new map or pack). Record the decision, the hash
and the agreed thresholds with the release notes.

## Check the windows staff saw (TRIAL-114)

`calibrate` rebuilds predictions; this reads the ones a computer really showed
and compares them with the entered results of the approved days. It is in the
SQL Developer Kit, changes nothing, and trains, publishes and activates nothing.

```powershell
python tools/arrival_windows.py --history "$env:LOCALAPPDATA\PermitDashboard\arrival_history" --folder "MODEL_FOLDER" --live --out windows.json
```

1. Use a computer on which the dashboard was open most of the day; histories are
   kept per computer. Read each computer's report by itself: added up, the same
   days and visits would count twice. Approve the days first (`arrival_admin.py approve`).
2. Read `plan_and_progress_on_the_same_stops`: for the same stops, the last
   morning-plan window and the last live-progress window saved before the
   result. The basis is the saved one, not "first" and "last".
3. Read `inside` together with `median_width`: a wider window holds more results
   without being better. The report calls plan or progress better only when none of
   error, share inside and width is clearly worse (by 2 minutes, 5 points, 15
   minutes); otherwise it says "Mixed" and gives all three. A smaller
   error alone counts as better only when it holds on most days.
4. The numbers count visits: several inspections at one place, one after the other,
   are one. `entered_together` counts results entered within three minutes of each
   other at different places. They were not all entered on site, so the main
   numbers leave them out and a second table includes them.
5. A group marked `small` has under 30 visits. With fewer than 5 days, 200 visits
   that have both windows, or 3 inspectors, the report says "Not enough evidence"
   and no more. It gives the number of inspectors, never who.
6. The time before the result and the size of an error are both measured from the
   result, so read that table as where windows were weak, not why.

The histories do not hold trade, route position, stops that never got a window,
or arrival itself (only entry); the report lists this. To judge those, run
`calibrate`, or have someone note real arrival times for a few routes. Never change
a model on this report alone: it says where to look, `calibrate` decides.

## Activate and verify

Once you have reviewed the run, use the exact basename printed by export:

```text
python arrival_admin.py activate --folder "MODEL_FOLDER" EXPORTED_PACK_BASENAME.json
```

The command rejects paths, checksum failures and incompatible data before
changing `current.txt`. It uses the approvals folder's single-writer lock and
an atomic pointer replacement. Only the maintainer needs share write access;
staff readers still use their own Windows access. Verify actual shared-folder
locking/permissions separately with city accounts.

After one minute, refresh the dashboard. Check:

- Inspections names the intended model version and says **Street-network
  travel with a 3-minute transition between visits**.
- Connection checks report the numbers of street-network and fallback legs.
  Investigate unexpected fallback coverage before relying on its times.
- Two inspections at the same consecutive address share an arrival. A return
  to that address after another visit remains a separate visit.
- Turning `arrival_times = off` still shows route order without times.
- Refresh and saved-model recovery preserve the map/model identity together.

The exported map is embedded in the pack: editing the loose `street_map.json`
does not change staff predictions. Export and activate a new checked pack for
a new map or training run. Raw coordinates, map data and training rows are
not sent to the browser. Personal tracking and Accela workflow are unchanged.

## Roll back

Run `activate` with the previous checked pack's basename, then wait one minute
and refresh. A compatible legacy pack restores its original reference engine
and original combined-transit behavior. Invalid/missing/slow shared packs
leave a compatible per-user last-good copy in use; its map and model are one
atomic bundle. With neither usable pack nor saved copy, staff see routes with
no times. Real city accuracy, two-account/share recovery and SA18 acceptance
remain separate from automated tests.

## Final-review checks (6.81)

- A pending inspection at the anchor's same address shares that visit, without
  a second drive/site duration. The full visit count sets its confidence band.
- Earlier-day fallback matching requires a different type, the same inspector,
  Accela parent and address, and an unambiguous match on both sides. Other cases
  stay unpaired. An inspector with zero entered results remains selectable.
- Local accuracy keeps the first forecast and up to sixteen latest distinct
  revisions per inspection, inside the existing file/retention limits. Only
  observations strictly before the entered minute qualify. Old files remain
  readable; they cannot recover revisions that older versions never retained.
- Scores become final only after at least two calendar days and after the
  following city working day has ended. Older cached scores are recomputed
  once under the corrected policy. Damaged files are ignored rather than
  allowed to break the board; a slow accuracy read stops starting more queries
  after its budget. Existing individual source deadlines are unchanged.
- A read crossing midnight does not write the previous day's answer with the
  new day's timestamp. Busy past-day/accuracy reads do not hold the board lock.

Use the [deployment checklist](DEPLOYMENT_CHECKS_2026-12-14.md) for the actual
city source, second-account, progress, matching and rollback checks. Automated
fixtures do not establish those results.
