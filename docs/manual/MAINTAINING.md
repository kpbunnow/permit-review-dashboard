# Maintaining the staff manual

The staff guide is [manual.md](manual.md). Build it with:

```sh
python tools/build_manual.py --check
python tools/build_manual.py
```

Share `dist/Permit_Dashboard_User_Manual.html` as one file. Its pictures are
embedded and it makes no outside requests. Staff can search, follow topic links,
enlarge pictures or print/save PDF. They need no build tools. The staff app ZIP
is separate; changing this guide does not deploy or install a new staff app.

## December 12 review against v6.68

Reviewed current main `b55460125d06bfd33bb49e8327f084bf123e6064` against the
visible controls, view/queue definitions, filters, detail windows, source loading,
email/Accela settings and personal storage. Real city access and staff acceptance
retain their existing separate status. In particular, My work & team acceptance
is deferred and arrival predictions are not a released staff view.

The revision corrects Reset's section behavior, refresh/lazy-loading statements,
Site Plan coverage and matching, LM readiness, calendar versus business ages,
intake warnings, issued-queue overlap and scheduled-inspection cases. It adds
quick daily tasks, Accela/Outlook help, saved-view removal and source-failure
limits. It keeps exact control labels so staff can find the right button.

Prose uses short sentences, direct steps and plain words. A local, dictionary-free
Flesch–Kincaid estimate was about grade 5, with about 10 words per sentence;
this is an approximate prose check, not a certified reading-level assessment.
Tables, headings and picture captions were excluded from that estimate;
control names within the prose were kept. Keep the target **grade 10 or lower**, but use judgment rather than
changing a correct control name just to improve a score.

## December 13 follow-up

Corrected against the code: Metrics closes with its button (**Esc** closes an
open count list); badge names (Refresh failed, Not refreshed recently after
4 hours, Downloaded file); Data checks types by their on-screen names. Added
the Needs Review breakdown chips with a picture, Reload saved tracking, and an
A to Z **Index** chapter. Copy list and the report badges were retaken with
more context. `tests/test_manual.py` checks that the Index is sorted and links
every chapter.

## Coverage map

| Staff task | Program reference | Manual section |
|---|---|---|
| Find work, choose a view and queue | `src/js/15-review-types.js`, `80-filtering.js` | A simple daily routine; Sections and views; Finding the permits you need |
| Intake/issuance and age warnings | `59-issuance.js`, `59e-intake.js`, `10-config.js` | Online Permits; Age colours |
| Issued/inspection follow-up and result details | `59a-issued.js`, `59c-inspections.js`, `59d-issued-inspections.js` | Issued permits; Full details |
| Historic unfinished work | `55-historic.js`, selector in `32-records.js` | Historic |
| Site Plan filtering, scope and LM readiness | `56-land-use.js`, `LAND_USE_LIVE_SQL` | Site Plan Review; LM ready to advance |
| Record links, copying and email | `40-accela.js`, `72-contacts.js`, `A0-event-wiring.js` | Reading a permit row; Email templates; Accela and email FAQs |
| Saved filters and personal tracking | `71-saved-filters.js`, `64-work-storage.js`, `65-work-center.js` | Save my filters; My work & team |
| Metrics and daily intake observations | `90-metrics.js`, `91-history.js`, `59e-intake.js` | Metrics |
| Data refresh, missing sources and support | `57-reports.js`, `D0-init.js`, `C5-problem-report.js`, `C6-problem-context.js` | Refreshing data; Recovery; Report a problem |

Paths in the middle column are under `src/js/`, except the fixed SQL in
`report_scripts.py`. This is a documentation map, not another status register.
See [ROADMAP.md](../ROADMAP.md) for development and external acceptance status.

Review and validation: [PR #209](https://github.com/kpbunnow/permit-review-dashboard/pull/209).
Local checks passed: 616 Python tests (18 platform skips), 475 JavaScript tests
and 146 Chromium scenarios. Required Windows/Ubuntu and browser CI is linked
from the PR and must pass on the exact final head before merge.

## Editing and validation

- Lead with what staff need to do. Keep installation, SQL, file settings and
  developer instructions in technical guides. Explain a necessary term once.
- Match the actual control labels and source coverage. A missing or failed
  source must never be described as proving there is no work.
- Add links where one task depends on another. Keep existing heading anchors
  where practical; the builder checks every internal link. Its supported
  Markdown is documented in `tools/build_manual.py`.
- Check each pictured screen. Retake only affected pictures with
  `node tools/manual/capture.cjs [name]`, using its synthetic data. Never use
  real rows, staff names, contacts or credentials. The 29 pictures (the Needs Review breakdown added on December 13)
  remain valid for this revision; counts/dates/version differences are explained.
- Run the repo checks in [AGENTS.md](../../AGENTS.md). The six Python manual
  tests validate assets, link destinations, unique IDs, self-contained output
  and build failures for unsupported syntax. The screen browser area includes
  four manual scenarios on Chromium and Windows Edge: search-hidden links,
  Back/Previous/Next, print, offline assets, picture focus and responsive layout.
- Open the generated HTML, not just Markdown. Check text, zoomed pictures,
  search, keyboard use, office monitor sizes, phone widths and print preview.
  The preview must include every chapter and omit the search's “No matches” box.

No dashboard runtime, SQL source, contact rule, deadline, live connection or
acceptance record changes as part of this manual revision.
