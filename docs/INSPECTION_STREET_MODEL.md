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

This changes the model format. Existing reference packs retain their original
engine until you activate a newly trained street pack. 6.77 packs (model schema
2, fitted day rules) need 6.77 clients: update every client before activating
one; an older client refuses it and keeps its last good model. 6.76 street
packs keep working unchanged on 6.77. They cannot supply
site-duration tables because their transit tables include both site and drive
time. Retrain with 6.76; do not edit an older export to change its allowance.
The existing end-of-day compression rule is unchanged; an overloaded route
can still have optimistic late-day projections and needs separate review.

Since 6.78 the board also follows the day (`arrival_progress.py`): the stops
after an inspector's latest entered result today are projected from that
result (anchored at its entered time; no first-visit table), and each
computer keeps the times it showed (`arrival_history`, `arrival_accuracy.py`)
and compares them with the entered times under **How close were the projected
times?**. Those figures measure what staff actually saw, including the
progress updates; the `train` tables remain the way to compare models.

## Prepare on the city workstation

1. Use the 6.76 application or developer kit. Staff need no extra Python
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
first, **as the morning board projects**: route-sheet visits only, so time
spent on inspections added during the day counts against the projection, as it
does for staff at 8 AM. The second replays every recorded visit, added ones
included. Since 6.77 it also prints two day rules fitted on the training days:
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
