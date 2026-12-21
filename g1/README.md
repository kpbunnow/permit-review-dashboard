# G1 screenshots and survey

Never merged. Synthetic data. Survey run on main at 7.45 (d5eee1a) plus pull request 310, at 1920 x 1080, every view, all three sections, both themes.

## Waiting for approval: labels on the stacked certificate tables

Problem: below about 1,230 px of window width the sign-off table in Full details stacks and its column headings go, so staff see "Not reported" without knowing it means the inspector. The Reviews and Inspections tables already label stacked values.
Change: the same labels ("Record status: Issued"). `co-details-half-width-before.png` and `-after.png` show it. At 1920 x 1080 the 100% and 125% screenshots are identical before and after. The change is `co-stacked-labels.patch`, on top of pull request 310.

## Survey proposals, ranked

Each would be seen by staff. None changes a rule. None is implemented.

### 1. Do not show 0 while a report is still loading
- Problem: Certificate of Occupancy shows "0 Waiting", "0 Ready to issue" and "0 of 0 permits shown" while its report is loading. That reads as an answer. Issued permits shows "..." in the same state. The wait is also announced four times: a badge, a yellow notice, a banner and the empty box.
- Evidence (run): `survey-1-loading-certificates.png`, `survey-1-loading-issued.png`; `recountCards` in `80-filtering.js`.
- Change: show "..." on the status cards until the view's report has arrived, and keep one of the four messages.
- Risk: low. `80-filtering.js` is lane P's.

### 2. Make a finished stop's projected time readable
- Problem: in Inspections the projected time of a finished stop is faded to 60%. Contrast is 2.88:1 for the time window, 3.11:1 for "Low confidence" and 4.28:1 for the time in the light theme, and 3.49:1 for the window in the dark theme. The accessibility minimum is 4.5:1. This was the only text below it in the survey.
- Evidence (measured): `survey-2-and-5-inspections-stops.png` and `-dark.png`; `.arr-done .arr-when` in `styles.css`.
- Change: use the normal muted text colour and weight instead of fading.
- Risk: very low, styles only.

### 3. Show the right loaded line in Inspections
- Problem: the header line in Inspections belongs to the section staff came from: "35 permits" from Building Code, "Records opened in the past year, 4 records" from Site Plan.
- Evidence (run): `survey-3-header-from-building-code.png`, `survey-3-header-from-site-plan.png`.
- Change: hide that line in Inspections, which already has its own "Routes for ..., read ..." line.
- Risk: low.

### 4. Make "nothing matches" look the same everywhere
- Problem: with no match, the permit lists still draw their column headings under the message. Inspections draws an empty "Unassigned inspections, 0 of 1 stop" table, puts its message below that, and has no Reset button.
- Evidence (run): `survey-4-empty-building-code.png`, `survey-4-empty-inspections.png`; `renderEmptyState` in `80-filtering.js`, `59f-arrivals.js`.
- Change: hide the headings and the empty group, and use the same box and Reset filters button in Inspections.
- Risk: low to medium. Touches lanes P and I.

### 5. One size and wording for the same button
- Problem: the button that opens Full details is "Full details", 28 px tall, in the permit lists and "Details", 14 px tall with 11 px text, in Inspections. Labels also mix styles: "Copy Permit Number" beside "Copy address", and "Create Email" in Full details but "Create email" in Report a problem.
- Evidence (measured): `survey-2-and-5-inspections-stops.png`, `survey-5-full-details-buttons.png`, `survey-5-report-a-problem-buttons.png`.
- Change: use the permit lists' button in Inspections, and sentence case for button labels.
- Risk: low, but tests, the manual's text and its pictures name these buttons. The larger button may make the Permit column wider.

## Questions for the maintainer
- Proposal 1: which of the four loading messages should stay?
- Proposal 5: sentence case ("Copy permit number") or title case?
