# Build 7.83: header, filter bar and contact email

This is a complete work order for a coding agent (Codex). You need no other conversation.
Read [`AGENTS.md`](../../../AGENTS.md) first: its hard rules, code style and commands all apply.

## Your task

Build everything in sections A, B and C as **one pull request** to `main`, then stop. The maintainer's
own reviewers check it before it is merged.

- **Start from the branch `claude/optimistic-cray-yufwer`,** not from `main`. It holds `main` at 7.82, this
  document and the finished fix C2. Make your own new branch from it. Push nothing to that branch.
- Set `VERSION` to `7.83` in `serve_dashboard.py` and add a `## 7.83` entry at the top of `CHANGELOG.md`, written for staff.
- **Do not** merge, make a staff package, contact a city system, send email, or edit `docs/swarm/`, `.github/`,
  `tools/merge_ready.py`, `tools/evidence.py` or `tools/check-dashboard.sh`.
- **Do not change** which records a view lists, any status rule, any email wording, any SQL, or any Site Plan rule.
- Made-up data only: Pat Example, record numbers with 2099, `example.com`, `555-01xx`.
- If this document and the code disagree, keep the maintainer's decisions below, choose the smallest change, and say so in
  the pull request. If a decision itself cannot be kept, stop and ask.

Line numbers move, so this names functions and element ids. Find a function with `grep -n "^function NAME" src/js/*.js`.

## What the maintainer decided (December 29, 2026)

| | Decision |
|---|---|
| D-118 | The new filter bar, in steady rows. **The search box never has a row to itself** |
| D-119 | Report A Problem, Manual and Display settings go into one **More** menu. The header is one line |
| D-120 | Reset clears everything and **stays in the open view**. Its name stays Reset |
| D-121 | The contact panel chooses the queue's own email template, the two balance emails too **when the amount is known** |
| D-122 | The filters and **Refresh Data are on screen at all times** while staff scroll |

Earlier decisions that still hold:
- Create Email opens the Outlook draft directly. No preview window (D-108).
- The Show row holds only the choices of the selected card (D-110).
- Every permit number shown is a link to Accela (D-87).
- Labels are in Title Case (D-98). WCAG 2.2 AA (D-109).
- No explanatory small text on the screen. The maintainer has had it removed more than once; use hover text.

## What it should look like

Pictures of a rough mock-up with made-up data, 1536 wide (a 1920 screen at 125% scaling). They show the arrangement, not
finished styling. The red source badges are only there because the mock-up had no server.

Today, with a card, a Show choice and a search:

![Today](7_83/today_1536.png)

The target, scrolled down the list:

![Target, review views](7_83/target_review_1536.png)

Site Plan Review, for rows 1 and 2 only. This older picture is wrong in three places: Refresh Data belongs at the right end of row 3, the header is one line with nothing cut off, and "rows skipped" belongs above the list:

![Target, Site Plan Review](7_83/target_site_plan_1536.png)

```
HEADER  Title  [Building Code Review | Site Plan Review]  Loaded 7:59 PM CT        [My Work & Team] [Metrics] [More v]
ROW 1   [view tabs.....................]  [search................] [ ] All Views  [Filters] [Reset]
ROW 2   Queue [list v]  [card] [card] [card] ...
ROW 3   Show (choice) (choice)  (filter x)  Clear Filters          6 of 52 permits shown  Copy List  Save My Filters  [Refresh Data]
```

Target sizes, in CSS pixels at 100% zoom:

| | 7.82 | Target |
|---|---:|---:|
| Header, 1536 and 1920 wide | 104 | about 62 |
| Filter bar in a review view, 1536 wide: nothing selected / card, Show choice and search | 162 / 228 | about 148 / 148 |
| The same, 1920 wide | 117 / 184 | about 148 / 148 |
| Top of the first permit, 1536 wide: nothing selected / selected | 338 / 405 | about 283 / 283 |
| Online Permits bar, 1536 wide | 200 to 228 | about 190 |
| Issued Permits bar, 1536 wide | 146 | about 133 |
| Site Plan Review bar, 1536 wide | 115 to 143 | about 146 |

**The same height whatever is selected matters more than the exact number.** Within 10 pixels is fine.

## A. Header and filter bar

Files: `src/template.html`, `src/styles.css`, `15-review-types.js`, `57-reports.js`, `70-rendering.js`, `80-filtering.js`,
`A0-event-wiring.js`, `B0-theme.js`, `D0-init.js`.

**Move the existing controls; do not make second copies.** Keep every id, because saved settings, scripts and many browser scenarios use them.

### A1. One-line header
- Left: title, section switch, load time. Right: My Work & Team, Metrics, More.
- **More** (`#moreMenuBtn`, `#moreMenu`) holds, directly and not as a menu inside a menu: Report A Problem (`#problemBtn`),
  Manual (`#manualBtn`, still a link to its own window), density, and theme (`#themeToggle`). It replaces `#displayBtn` and `#displayMenu`.
- `aria-expanded` and `aria-controls`; opens by mouse, Enter and Space. Escape closes it and returns the focus to the button.
  A click outside, Report A Problem or Manual closes it. Changing density or theme leaves it open.
- `#problemBtnError` on the error screen stays where it is.
- Load time (`reportLoadedText`): "Loaded 7:59 PM CT" when it was today in Chicago, the full date and time otherwise. The hover text always
  has the full date. What a view adds to that line (`updateLoadedMeta`), such as an unverified date range in Site Plan, stays.
- Below about 1340 wide the header may take two lines. Nothing may be cut off.

### A2. Row 1
- View tabs, search (`#q`), All Views (`#qAll`), Filters (`#moreFilters`), Reset (`#clear`).
- From 1340 wide: always one line, in every view. **At every width from 641 up, the search box shares its line with other controls.** From 641 to 1339
  the tabs may have their own line, and the Queue list then joins the search line. At 640 and below, as today.
- Site Plan Review has few tabs, so its Queue and Open Task Type lists stay in row 1.
- The Reviewer list (`#myReviewerLabel`, shown for My Review Queue) goes to row 2 in every view, also in Site Plan. In row 1 it pushed Reset off the screen at 1366.

### A3. Row 2
- The Queue list (`#queuePreset`), then the status cards (`#cardsArea`).
- **Online Permits:** the queue chips (`#queueChips`) have their own line above the cards. The Queue list stands at the end of that line and
  offers what is not a chip: All, My Review Queue, Unassigned, Waiting On Applicant.
- **Issued Permits and its six queues:** the chips only. The Queue list would only repeat them, so it is hidden.
- Where chips show the queue views, set `hidden` on their options (`value="view:..."`). **Do not remove them:** saved filters store these values and must still open the same queue.
- **Trap:** `#queueChips` is redrawn with `innerHTML`. Put the Queue list beside it, never inside it, or the list is deleted.

### A4. Row 3
- Left: the Show choices (`#subChips`), the active filters, Clear Filters. Right: the count (`#countbar`), Copy List, Save My Filters, Refresh Data.
- The row is always there, also when its left side is empty. That is what stops the list from jumping.
- A selected card and a selected Show choice are lit right above, so they are no longer repeated as filter chips
  (`renderActiveFilters`, kinds `cat` and `needsub`). Search, queue, reviewer, department, district and task type still are. The words "Active Filters:" stay for screen readers only.
- Clear Filters (`#clearFilters`) shows whenever anything narrows the list, a card alone included.
- Save My Filters (`#saveFiltersBtn`) becomes a link and still changes to **Filters Saved** with `aria-pressed`.
- The Filters area (`#moreFilterArea`) opens **below** row 3. The bar is at most 45% of the window and scrolls inside itself, so Refresh Data must not be pushed out of sight.
- The unlisted-permits note (`#dataWarn`), Refresh One Source, the source badges and `#viewIncomplete` stay above the list, as today.
- With many reviewers chosen the row may wrap. Nothing may be cut off.

### A5. Reset stays in the view
- `wireResetButton`: clear the search, All Views, queue, cards, Show choices, reviewers, districts and task type, and **leave the view radio alone**.
  In Online Permits or an Issued Permits queue, staff stay in that queue. Put Days back in the view's own order (`STATE.ageDir`).
- Change its `aria-label`, which says "return to the first view of this section". Reset Filters in the empty list does the same as Reset.
- **Trap:** `#clearPreferencesBtn` presses `#clear` and counts on ending in the first view. Keep that for it alone.
- Several browser scenarios press `#clear` to get back to Building Code. Change them to choose the view themselves.

### A6. The Days heading sorts
- "Days" in `.list-head` becomes a real button with an arrow for the order in use. It does what a day number does (`toggleAgeSort`, `ageDirection`).
- `.list-head` is `aria-hidden="true"`. A button may not be inside a hidden element, so hide the other cells one by one. The button's name says the order,
  such as "Days, oldest first. Reverse the order". Do not put `aria-sort` on it: this is not a table.
- After a reversal by keyboard the focus stays, from the heading and from a row's day number. Today the row loses it.

### A7. Ctrl+K
- Puts the cursor in the search box and selects its text; in Inspections, in `#arrSearch`. Not while Full Details or another window is open.
- Mention it in the box's hover text. No "/" shortcut: WCAG 2.1.4 does not allow a single letter that cannot be turned off.

### A8. Refresh Data is always on screen, in one place
- `#refreshBtn` itself moves to the right end of row 3. The filter bar already sticks to the top (`position:sticky`), so the button is always in view.
- **Inspections** hides the filter bar (`html[data-layout="routes"]`). There `#refreshBtn` goes back to the header. Move the one element when the section changes, and keep the focus if it had it.
- **Phone or very small window** (640 wide or less, or 560 high or less): the bar does not stick. The floating button of 7.81 (`#refreshPin`, `wirePinnedRefresh`) keeps working there, and in Inspections.
  It watches whether `#refreshBtn` is in sight, so in the normal case it never shows.
- Keep all that 7.81 does: "Refreshing…" while busy, one refresh however it is pressed, the place in the list, and the focus. The words "Some Data Was Not Refreshed" (`#refreshPinWarn`,
  `syncPinWarning`) must now also show beside the button in the bar.
- Update the comment above `#refreshPin` that says the filter bar has no room.

## B. Contact panel

Files: `72-contacts.js`, `73-email-model.js`, `A0-event-wiring.js` (`selectedRecipients`), `A1-email-dialog.js` (`emailIssue`), `62-record-ui.js`
(`contactChoices`, `restoreContactChoices`), `75-drawer.js`, `80-filtering.js` (`syncTemplateChoices`).

The panel appears in two places, on a row and in Full Details. Both must behave the same.

### B1. The only address is ticked
- When all contacts of the record give **exactly one** different usable address, tick it. Count addresses, not boxes: one field can hold several (`splitEmails`), and one address can be on two contacts. Ignore capitals. If it is on two contacts, tick the first box only.
- Not when `contactNote` has something to say: loading, failed, old, or in doubt.
- Mark a tick made by the page. After a refresh, work it out again: a second address takes it away. What a person ticked or cleared always stays.

### B2. The queue's own template is chosen
When the open view offers this record (`emailChoices`) **exactly one** template besides Blank Email, and its evidence below holds, choose it. Otherwise Blank Email. The rule reads the record, never which card is selected.

| Template | View | Chosen only when |
|---|---|---|
| Issue Permit Reminder | review views | its present rule in `SUGGESTED_TEMPLATES`, unchanged |
| Historic or Landmark Application Instructions | Historic | as today, unchanged |
| Permit Balance Due | Online Permits | the balance is the current reason (`SUB_ISS_BALANCE`), the issuance data is current (`issuanceDataCurrent`), and `issuanceAmount` is above $0 |
| Sign Permit Balance Due | Sign/Letter | the same |
| Inspection Reminder | Needs Inspection | the inspection evidence below |
| Inspection Follow-Up Reminder | Needs Next Inspection | the same, and the last inspection has a date |
| Failed Inspection Follow-Up Reminder | Failed Inspection Needs Follow-Up | the same, and the last inspection has a date |
| Expiration Reminder | About To Expire | the inspection evidence below |

- **Inspection evidence:** the sources `issued` and `issuedInspections` are both current (`coverageOwnCurrent`), the summary is known, and **no inspection is booked ahead** (`issuedSchedule(...).booked` is false, and `unsure` is false).
  These queues also list permits that already have an inspection scheduled, and the emails ask people to request one.
- Tie the evidence to what the template is (its view, or `{amount}` in its text), not to template ids. The maintainer replaces templates with a Studio tool, and ids change.
- A person's own choice always wins (`data-picked`), as long as the view still offers it.
- When the evidence goes away on a refresh, the page's own choice goes back to Blank Email.
- What is **offered** does not change. Only what is chosen first.

### B3. The template list is open
With three choices or fewer, which today is every view, it is open when the panel opens. The button to fold it stays.

### B4. One line above Create Email
- It says what the button will do: "Permit Balance Due, to 1 address." and, when the text still has a prompt to fill in, "You will fill in: last inspection notes." With nobody ticked: "Choose an address."
- It follows every tick and choice, and a screen reader hears it once. Take the prompts from the text itself (`emailUnresolved`, the `[ENTER ...]` names).
- The button keeps the name **Create Email** and still opens Outlook directly. No message text here: this is not a preview.

### B5. A click on an address ticks its box
Make the address plain text inside its label, not a `mailto:` link. Today the link opens an empty draft and forgets the template. `mailtoHref` stays for other uses.

### B6. An unusable address cannot be ticked
- The page has two tests: `splitEmails` (loose) and the pattern in `emailIssue` (strict), so an address can be ticked and refused later. Make one function for "usable" that passes both tests, and use it in the panel, in B1 and in `selectedRecipients`.
- No usable address in the field: the box is disabled, with "Not a usable address" written beside it, not only in a hover text.
- A field with a good and a bad address: the box works for the good one, and the bad one is named as not usable. Never drop one silently.

### B7. The panel names its record
At the top of a row's panel: the permit number, linked to Accela like every other (`permitNumberHtml`), and the address. Not in Full Details, whose title already has them.

Clicks for one contact go from 3 to 2, and with the queue's own template from 5 to 2.

## C. Two fixes that go along

- **C1 (TRIAL-159-P), to do.** In Certificate Of Occupancy with Ready To Issue selected, a failed refresh empties the list, jumps to the top and says "No permits match this view and your filters", under a banner that says
  the loaded copy is shown. A retry does not bring the place back. Find the cause first. Then: the empty list says that the data could not be refreshed, so nothing can be called ready, and to press Refresh Data; the place in the list comes back once a refresh works.
  **Do not** list permits as ready on old data. Start at `emptyStateText` and `renderEmptyState` (`80-filtering.js`), `readingPosition` (`62-record-ui.js`) and `59i-certificates.js`.
- **C2 (TRIAL-160-P), already done on the starting branch.** The diagnose report reconnects after a timeout, and two slow counts are quicker. Keep it, and mention it in the changelog.

## Considered and left out: do not add

- Captions such as "whole queue" on the screen. Hover text on the chips and cards may say it.
- A count on the Filters button for filters that are not inside it.
- A fade on scrolling strips, a "/" shortcut, the template's name on the Create Email button.
- A compose or preview window, a remembered recipient, one-click drafts, a bar that collapses on scroll, a left rail, a phone redesign.
- Pinning the dark header too.

## How to work

One pull request, commits in this order, so that each can be checked alone:
1. C1.
2. B, the contact panel. Write the decision cases before the code.
3. A, the layout. Then correct the browser scenarios that read positions or labels.
4. Words: `docs/manual/manual.md` and its pictures (`node tools/manual/capture.cjs`), `CHANGELOG.md`, `VERSION`, and the map in `AGENTS.md` where a control moved.

After every change under `src/`: `python tools/build_dashboard.py`, then `node tools/make_email_places.cjs`. Commit the built `Permit_Review_Dashboard.html` with its sources.
**JavaScript under `src/js` uses `var` and `function` only:** no arrow functions, `let`, `const`, template literals or modules. Escape everything with `esc()`. Keep the comments that explain why; correct those that are no longer true.
If the golden rendering changes, refresh it with `UPDATE_GOLDEN=1`, read the difference, and commit it only if every change is meant.

## Tests to add or change

Never weaken, skip or delete a check to get a pass. Where behaviour changes on purpose, change the test to the new behaviour and list it in the pull request.

**Contact panel** (JavaScript tests, and `tools/smoke/issuance.cjs` for the page):
- no address; one; two; one shared by two contacts; two in one field; one unusable; one good and one bad in a field;
- contacts loading, failed and old; a second address arriving on a refresh; a person's tick and a person's cleared box surviving a refresh;
- each of the eight templates chosen, and **not** chosen for each condition in the table; amount missing, zero and known; inspection booked, booked in the past, unsure; no date on the last inspection; evidence lost on a refresh; a person's choice kept;
- the first permit's people never appear in the second permit's panel or draft, also after a refresh with the panel open.

**Layout** (a new browser scenario, in the area `screen`): in every view, at 1920, 1536, 1366, 1280 and 700 wide:
- the search box shares its line with another control;
- nothing is cut off and the page does not scroll sideways;
- from 1366 up, in every view with cards, the bar keeps one height as a card, a Show choice, a search and a queue are chosen;
- from 700 wide up, Refresh Data is on the screen at the top, middle and end of a long list, also with the Filters area open.

**Also:** Refresh Data in Inspections and in a window 500 high; focus kept when the button moves; More by keyboard; Reset in every view; Ctrl+K; the Days heading by keyboard;
saved filters made with 7.82, a queue among them, opening the same place in 7.83.

Known scenarios that will need the new behaviour: those that press `#clear`, `.tmpl-toggle` or `#displayBtn`, the filter chips in `filters.cjs`, the mail link count in `issuance.cjs`, and the pinned button in `screen.cjs`.

Look at the result yourself, light and dark, at 1920 and 1536 wide, at 200% zoom, and in print.

## Before you hand it over

Run every command under "Commands" in `AGENTS.md`, and `node tools/browser_smoke.cjs` for every area. If your environment cannot run one, say which: GitHub Actions runs them all on the pull request, Edge on Windows included. Wait for it and correct what it finds.

Then fill in `.github/pull_request_template.md` and add:
- each item A1 to A8, B1 to B7 and C1: done, or what differs and why;
- the measured heights, in the table above;
- before and after pictures at 1920 and 1536 wide, made-up data;
- every existing test you changed, with the reason;
- under "How it was tested on Windows": not checked, and these need a city PC: the Outlook draft of each chosen template, and the look at 100% and 125%.

**It is not finished if** an email could go to the wrong or another permit's person, a template is chosen without its evidence, a saved filter opens something else, a control cannot be reached by keyboard, or the search box has a row to itself.

Leave the pull request open for review.
