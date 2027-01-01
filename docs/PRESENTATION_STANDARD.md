# Presentation standard

How facts look, so that the same fact looks the same everywhere. It describes what the dashboard does today and is used when
something is added or corrected; it is no reason to redraw what works. Names in `code` are in `src/styles.css` or `src/js`.

## Words

Title Case for headings, buttons, cards and statuses (7.58); sentences for explanations. Say what to do, not only what is wrong.

| Situation | The words | Never |
|---|---|---|
| The source says nobody has it | **Unassigned** | a dash, or "not reported" |
| The source does not say who has it | **Not Reported** (a filter: Assignment Not Reported) | "Unassigned" |
| Two sources name different people | **Check Assignment In Accela** | one of the two without a note |
| No contact on the record | **No contact on file** | the same words while contacts are loading or failed |
| A date the source leaves out | **Date not reported** | today, or an age of 0 |
| Does not apply to this record | **Not applicable**, or leave the line out | "None" |
| Still coming | **Loading**, with no count | 0 |
| Came, but old | its time and "ago", and that it may be out of date | nothing |
| Partly here | **Incomplete information**, naming the missing part | a total as if it were whole |
| Could not be read | that it could not be loaded, and **Try Again** | an empty list |

An unavailable source is never shown as a confirmed "none" (`viewCompleteness`, `sourceWait`).

## Type and space

- Rows take their sizes and spacing from the density variables: `--fs-primary` (record number), `--fs-row`, `--fs-track`,
  `--fs-meta`, `--row-pad-*`, `--row-gap`. A fixed size does not follow Compact and Comfortable.
- Elsewhere: 18 px window titles, 15 px text and section headings, 13 px secondary text, 12 px labels. Nothing smaller for
  information staff need.
- Corners: `--radius` for panels, `--radius-sm` for cards and buttons, `--radius-xs` for small controls, full for statuses.
- Dates MM/DD/YYYY; ages as whole days with their unit ("business days" where they are); money with a dollar sign.

## Colour

Colour always comes with words. Use the variables: they hold the light and the dark value, both at the contrast of WCAG 2.2 AA.

| Meaning | Status (`statusPillHtml`) | Variables |
|---|---|---|
| The City's work | `st-city` | `--chip-bg`, `--chip-ink` |
| Waits for the applicant; due soon | `st-warn` | `--warn-chip-bg`, `--warn-chip-ink` |
| Done or ready | `st-ok` | `--success-bg`, `--success` |
| Verify first | `st-check` (an outline) | `--check` |
| At another stage | `st-stage` | `--line` |
| Overdue | the age, never the status | `--alert-chip-ink` |

## Controls

- **One filled button** in a place: what most people do next (**Refresh Data**). The rest are outlined; a link opens or goes somewhere.
- A control looks the same wherever it is, has the edge `--ctl` and shows the focus ring `--focus`. Its name says what it does
  ("Copy Permit Number"), and the same action has one name.
- Everything works by keyboard. A window takes the focus, closes with Escape and gives the focus back.
- Tables have a heading for each column. A wide one stacks its cells with `data-label` instead of scrolling sideways.

## Full Details, in this order

1. **Which record**: number, address, description, and its actions.
2. **Where it stands**: status and **Next Step** (or Waiting On). Always visible, with blockers and critical warnings.
3. **Who and how long**: the person, and the age with what it counts from.
4. **Evidence**: the view's own section (reviews, inspections, sign-offs, agencies).
5. **Contacts And Email**, beside it.
6. **Progress and related records.**
7. **Facts and values as reported**, folded.

`drawerHtml` keeps this order for every kind of record. Leave a section out when it has nothing to say; `tests/fixtures/details_inventory.json`
says what each kind of record must show.

## Inventory of January 1, 2027

Every view, Full Details of 11 kinds of records, at 1920x1080, 1366x768, 125% scaling, compact, and dark. Nothing is cut off, no
page scrolls sideways, and each action is there once. What was found:

| # | Found | Kind | What becomes of it |
|---|---|---|---|
| 1 | Full Details of a permit in an Issued Permits queue does not say the queue's step, which the Action Center does | missing information | corrected in the presentation pull request |
| 2 | Full Details of a Site Plan record says how far the agencies are, not the step; a Planning Review beside LM Agency Verification shows neither its step nor its person at the top | missing information | the same |
| 3 | "Unassigned" in the filter, Copy List and the Action Center, "Not Yet Assigned" in the row's hover text and Full Details | two words for one fact | the same |
| 4 | An empty view without any filter says "match this view and your filters" and offers Reset | wrong reason | the same |
| 5 | Certificate Of Occupancy says "Confirm in Accela before issuing" twice in Full Details | repetition | kept: one is the step, the other belongs to the source's sentence |
| 6 | Small text in three sizes (12, 12.5 and 13 px); phones show few records | density | TRIAL-157-P |
| 7 | The queue list and the queue buttons of Online Permits have one name | terminology | TRIAL-163-P |
| 8 | Colours outside the variables: the header, the print rules, birthday decoration, two shades and one hover | colour | accepted with reasons in [SAFEGUARDS.json](SAFEGUARDS.json) |
