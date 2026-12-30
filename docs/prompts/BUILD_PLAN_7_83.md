# Build plan for 7.83: header, filters and contact email

Planned December 29, 2026, to be built next as **one release**. Nothing here is built yet.
It replaces the three-release proposal ("next round of work") after a check against the code
of 7.82 and measurements of the page. Made-up data only; no real records.

## What the maintainer decided

| Decision | Answer, December 29, 2026 |
|---|---|
| D-118 Layout | The new three-row filter bar. The search box never has a row to itself |
| D-119 Header | Report A Problem, Manual and Display settings go into one **More** menu; the header is one line |
| D-120 Reset | Clears everything and **stays in the open view**. It keeps its name |
| D-121 Email | The panel chooses the queue's own template, the two balance emails too when the amount is known |

These stay: Create Email goes straight to Outlook, no preview (D-108); the Show row holds only the
selected card's choices (D-110); permit numbers link to Accela (D-87); capitals (D-98); WCAG 2.2 AA (D-109).

## What the measurements showed

Chromium, city PC sizes, height in pixels. "Selected" is one card, one Show choice and a search.

| | Today | Mock-up of this plan |
|---|---:|---:|
| Header, 1920 and 1536 wide | 104 | 62 |
| Bar that stays on screen, 1536 wide, nothing selected | 162 | 148 |
| The same, selected | 228 | 148 |
| Bar, 1920 wide, nothing selected / selected | 117 / 184 | 148 / 148 |
| First permit, 1536 wide, nothing selected / selected | 338 / 405 | 283 / 283 |
| Online Permits, 1536 wide | 200 to 228 | 190 |
| Issued Permits, 1536 wide | 146 | 133 |
| Site Plan Review, 1536 wide, nothing selected / with a card | 115 / 143 | 146 / 146 |

1536 wide is a 1920 screen at 125% scaling. The cost: at 100% scaling with nothing selected, and in Site
Plan, the bar is about 31 taller than today, because the count, Copy List and Save My Filters now stay on screen.

## A. Header and filter bar

**A1. One-line header.** Title, section switch and load time on the left; My Work & Team,
Metrics and **More** on the right (Refresh Data: see A8).
- More holds Report A Problem, Manual, density and theme, directly, not a menu inside a menu. It closes on Escape
  (focus back on the button), on a click outside and after a choice. Ids stay (`#problemBtn`, `#manualBtn`, `#themeToggle`, density radios).
- The load time says "Loaded 7:59 PM CT" when it was today and keeps the date otherwise; the hover text always has the full date. Notes in that line, such as an unverified date range, stay.
- `#problemBtnError` on the error screen stays. Inspections and My Work & Team use the same header.
- Files: `template.html`, `styles.css`, `A0-event-wiring.js`, `B0-theme.js`, `70-rendering.js`.

**A2. Row 1: where and what.** View tabs, search, All Views, Filters, Reset.
- From 1340 wide it is one line, always. Below that the Queue list joins the search line, so the search still shares its line. Below 640 as today.
- Site Plan Review has few tabs: its Queue and Open Task Type stay in row 1. The Reviewer list goes to row 2 in every view.

**A3. Row 2: the Queue list, then the cards.**
- Online Permits: the queue chips have their own line above the cards, with the Queue list at the end of that line.
- Issued Permits: the chips only. Its Queue list repeats them, so it is hidden there.
- The queue views leave the Queue list wherever chips show them. Hide those options, do not delete them: saved filters store their values.
- The list must sit **beside** `#queueChips`, not inside it: that box is redrawn and would delete the control (found in the mock-up).

**A4. Row 3: always there, one height.** Left: the Show choices, then active filters and Clear Filters. Right: the count, Copy List, Save My Filters, **Refresh Data** (A8).
- A selected card and Show choice are lit just above, so they are no longer repeated as chips. Search, queue, reviewer, department, district and task type still are.
- Clear Filters shows whenever anything narrows the list, a card included.
- Save My Filters is a link here and still says **Filters Saved** when it is on.
- The unlisted-permits note (`#dataWarn`), the source badges and the incomplete-information flag stay above the list.
- With many reviewers chosen the row may wrap; nothing may be cut off.

**A8. Refresh Data has one fixed place: the right end of row 3.** The bar stays on screen, so the button does too, always in the same spot (the maintainer: "available to them on the screen at all times").
- It replaces the header's button and the floating one of 7.81 wherever the bar stays on screen. It fits at 1366 with a search, a card and a Show choice.
- It keeps what the floating one does: "Refreshing…", "Some Data Was Not Refreshed" (the row may wrap for that), the place in the list and the focus.
- Inspections and My Work & Team have no filter bar, and a very small window does not pin it: there the header's button and the floating one stay.
- `#refreshBtn` stays the one control behind them, so its scenarios hold.

**A5. Reset stays in the view** (`wireResetButton`). It also turns the order of Days back to the view's own. "Reset Filters" in the empty list does the same. The recovery button that clears saved preferences still goes to the first view.

**A6. The Days heading sorts.** It becomes a button with an arrow that does what a day number does. Only that cell leaves the hidden heading row; it says the order in words to a screen reader. The focus stays after a reversal, from the keyboard too (TRIAL-146-P, TRIAL-150-P).

**A7. Ctrl+K goes to the search box,** in Inspections to its own. Not while a window is open. The hover text mentions it.

## B. Contact panel

**B1. The only address is ticked** when the record's contacts give exactly one usable address. The same address on two contacts counts once and is ticked once.
- Not while the contacts are loading, failed or old (when `contactNote` has something to say).
- A tick made by the page is worked out again after a refresh; what a person ticked or cleared stays.

**B2. The queue's own template is chosen** when the open view offers this record exactly one besides Blank Email. The rule reads the record, not which card is selected, so one permit always gets the same choice.
- Issue Permit Reminder keeps its own evidence rule; Historic instructions stay as they are.
- The balance emails: only with a known amount above $0.
- The four inspection and expiration emails: only while the issued and inspection data are current.
- **Not when an inspection is already scheduled ahead.** The queues still list those permits, and the emails ask people to request one. (New; not in the proposal.)
- Failed Inspection and Inspection Follow-Up: not when the last inspection has no date. Otherwise "several weeks" is true: the queues start after 30 and 45 days.
- A person's own choice always wins. If a later Studio export gives a view two templates, neither is chosen.

**B3. The template list is open** when it has three choices or fewer, which today is everywhere.

**B4. One line above Create Email says what will happen:** "Permit Balance Due, to 1 address. You will fill in: last inspection notes." It follows each tick and choice. The button keeps its name. With nobody ticked it says "Choose an address." This is not a preview: no message text.

**B5. An address is plain text that ticks its box.** Clicking it no longer opens an empty draft.

**B6. An unusable address cannot be ticked,** and "Not a usable address" is written beside it, not only in a hover text. The test is the one Create Email uses, so nothing fails later.

**B7. The panel names its record:** the number, linked to Accela, and the address. Not in Full Details, whose title has them.

Files: `72-contacts.js`, `73-email-model.js`, `A1-email-dialog.js`, `62-record-ui.js`, `75-drawer.js`, `80-filtering.js` (`syncTemplateChoices`).

Clicks for one contact: 3 to 2. For a queue's own template: 5 to 2.

## C. Already waiting for this release

- **C1. TRIAL-159-P.** When a refresh fails in Certificate Of Occupancy, the empty list says why and what to press, and the place comes back after a retry.
- **C2. TRIAL-160-P.** The diagnose report reconnects after a timeout. Already written on the branch; its counts answered live in 5 seconds together.

## Left out of the proposal, and why

| Idea | Why |
|---|---|
| Cut the header padding from 20 to 12 | Already 12 on a desktop. The second line is what costs the height (A1) |
| Save My Filters beside Filters | No room at 1536. It is in row 3 |
| The Filters button counts every filter | It counts what is chosen inside it. "2" on a button that opens to nothing chosen would mislead |
| Grey captions "whole queue" and "in this list" | The maintainer has had such small text removed (6.21, 7.77). Hover text on the chips and cards says it instead |
| A fade on strips that scroll | Nothing scrolls sideways at city sizes with this layout |
| The "/" key for search | A single-letter shortcut that cannot be turned off fails WCAG 2.1.4 |
| The template named on the button | Too long for a 300 wide panel. The line above it says more (B4) |
| Measuring first, then deciding on a second release | Measured now; the layout changes are in this release |
| The compose sheet and the Filters popover | Nothing shows a need after this release |

Dropped in the proposal and still dropped: one-click draft, live preview, remembered recipient, row shortcuts, collapse on scroll, left rail, phone redesign.

## How it is built

One writer, one pull request, four commits, so that each can be checked alone:
1. **C2 and C1.** Small, no layout.
2. **B, the contact panel.** Hand-written cases first, among them: no address, one, two, one shared by two contacts, one unusable; amount known, zero, missing; inspection scheduled; data old or failed; the second permit's panel never shows the first one's people.
3. **A, the layout.** Move the controls and keep every id, then fix the scenarios that read positions.
4. **Words.** Manual and its pictures, changelog, history (D-118 to D-121), backlog, `VERSION` 7.83.

Before the merge:
- every required command of `AGENTS.md`, all browser areas in Chromium and Edge, and the comparison with 7.82: only the changes above may differ;
- a new browser scenario that measures the layout at 1920, 1536, 1366 and 1280 in every view: the search box shares its line; Refresh Data is on screen at the top, halfway and at the end of the list; the bar keeps one height as cards, Show choices and a filter change; nothing is cut off;
- light and dark, 100% and 125%, keyboard only, 200% zoom, printing;
- saved filters made with 7.82 open the same view and queue;
- an independent review, and a staff walkthrough before any package.

**The release is held** by any wrong or cross-permit recipient, a template chosen without its evidence, a saved filter that opens something else, or a control that cannot be reached by keyboard.

Not checkable here: the Outlook draft from each chosen template, and the look on a city PC. Both go on the rollout sheet.
Site Plan rules, what a view lists, email wording and SQL do not change.
