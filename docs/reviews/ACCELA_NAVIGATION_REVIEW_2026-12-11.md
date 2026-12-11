# Accela navigation investigation — 2026-12-11

Scope: main v6.47 (`5440cc4a3c5485e9a9082d9c7d101035d31057c0`), with 6.48
recovery corrections in [#176](https://github.com/kpbunnow/permit-review-dashboard/pull/176). Related issue: [#124](https://github.com/kpbunnow/permit-review-dashboard/issues/124).
Current status belongs to M1 in [ROADMAP](../ROADMAP.md); these are dated findings.

## Workstation evidence

The maintainer reported:

- A blank Accela tab stays blank after Ctrl+R; several record tabs may be open.
- The original classic `mode=list` link worked after closing the Accela tabs
  and pasting it into a new ordinary Edge window. That is not evidence that
  the route should be changed to `tabSummary`.
- With the desktop dashboard still running, its localhost page in ordinary
  Edge opened A → B → A correctly with the other Accela tabs closed.
- Opening A, navigating from Summary to Workflow and updating its status,
  then opening B from the dashboard produced a blank page again.
- Changing only B's mode to `tabSummary` in the affected Edge session also
  stayed blank. The alternate mode is not a sufficient fix.
- After saving and closing only the earlier Workflow tab, keeping Edge and
  the dashboard running, B still went blank. The corrected reuse policy alone
  therefore does not establish recovery of the affected city session.
- Console then showed the record-summary GET returning **HTTP 400 Bad Request**,
  plus repeated “unload is not allowed” permissions-policy warnings in legacy
  Accela scripts.
- The supplied page source was a Workflow Task Status List, not a generic
  400 explanation. It declared the native module as `Permitting` and included
  a window-focus handler that activates a record workspace. Only these generic
  observations are retained; no raw page, session values or case data are stored.
- In the same affected session, changing **only** the classic link module from
  `Enforcement` to `Permitting` opened the intended record. The existing saved
  override allowed a full Workflow sequence test without a new deployment.
- After opening the ordinary Edge dashboard with `?module=Permitting`, the
  maintainer confirmed **A → Workflow → B → A all displayed the intended records**.
  This is own-account browser acceptance of the existing override, not native
  desktop acceptance of the new 6.48 setting control or other accounts.

The installed version was not supplied. The Workflow failure supersedes any
interpretation that ordinary Edge or a summary-only A/B/A proves resolution.
The trigger implicates record navigation/session/window state; the server-side
mechanism is not established. The HTTP 400 establishes a rejected document
request in the city path, beyond the synthetic WindowProxy refusal. A native
module/context mismatch now has a successful controlled comparison; the precise
server validation mechanism is not established. Header/cookie-limit theories
are not confirmed, and the supplied Workflow source is not a generic error reason. Unload-policy warnings are not proof of
the 400 cause; do not disable browser protections on that basis.
Closing tabs does not normally clear HTTP cache,
and repeated reloads did not recover the page. Do not prescribe cache clearing.

## Verified dashboard defects and corrections

### Browser refuses reuse of an isolated external tab

The ordinary-browser path retained a WindowProxy, cleared its opener and later
assigned its location. In a real Chromium regression with an entirely fake,
intercepted external origin, an internal Workflow navigation was followed by a
`SecurityError`: the dashboard was neither same-origin with the target nor its
parent/opener. The handler then retried the same named window. That name can
refer to the same uncontrollable window and fail again or leave a blank tab.

6.48 bypasses the stale name after refusal and uses `_blank` with `noopener`
for subsequent requests in that dashboard session. The external page never
receives a live opener to the local dashboard. Reuse remains a best effort;
one reusable tab is not guaranteed. The regression checks the intended synthetic
B and A URLs, unchanged prior Workflow tab, no extra blank page and null openers.
It failed before the fallback correction and passes afterwards.

This reproduces a browser-policy defect, not Accela's proprietary workflow or
authentication code. Desktop OS handoffs already open independent tabs, and
may have a separate session problem. Keep the issue open for the desktop/cold-session/other-account checks.

### Uncertain desktop handoff opens the wrong profile

In the app's private browser profile (`?window=app`), links POST to the fixed
loopback `/open-accela` endpoint, which asks the OS default browser to open the
record. An HTTP or network failure formerly reopened it in the private profile.
An acknowledgement can also be lost after an OS launch, producing duplicates.

6.48 removes that fallback. A visible notice offers a manual Copy record link
action and explains that an existing opened tab should be used. Same-record
consecutive pending clicks share one promise, double clicks are suppressed, and an
older failed request cannot overwrite the newest attempt's support status.
App modifier/middle clicks follow the handoff instead of private-profile native
navigation; ordinary-browser modifier behavior is retained. List and detail
drawer links share these handlers.

Support details record only channel, outcome category and time, without URLs,
record keys or response contents. A launch request/OS acknowledgement is labelled
as such; cross-origin page content and case identity cannot be verified by the
dashboard. No automatic cross-origin retries or record mutations are added.

## Route research and limits

A [public community helper](https://github.com/grayquarter/LeonAccelaScripts/blob/03253c206e4496f8f0d15b998f69bb2e1c917531/INCLUDES_CUSTOM/getAARecordUrl.js)
uses the classic entry point with `mode=tabSummary` and `requireNotice=YES`.
That is a candidate for a controlled manual comparison, not official guidance
for this tenant. The maintainer tested changing only the
mode in the affected post-Workflow session and it stayed blank. The production URL remains
`mode=list` and the shared default module remains unchanged. The maintainer's
`Permitting` comparison does not prove access for other accounts. The prior unsuccessful
V360/global-search routes are not reintroduced. Browser-launch defaults and
personal storage locations are unchanged; the proposed optional browser-mode
launcher is withheld because ordinary Edge did not resolve the workflow case.

## Per-profile module override and desktop control

For the current ordinary Edge dashboard, open
`http://localhost:8765/?module=Permitting` (substitute the actual port).
`applyModuleOverride` already validates and remembers this in localStorage; no
release was required for the successful own-account A → Workflow → B → A
comparison. Visiting Workflow is enough; do not change status solely for testing.
Use `?module=reset` to restore the shipped default if necessary. This changes
link context, not Accela authorization.

The setting belongs to the dashboard's origin and browser profile. It does not
carry from ordinary Edge into the desktop app's private profile, from localhost
to 127.0.0.1, or across ports. Do not claim the installed desktop links changed
merely because this ordinary-Edge comparison passed. Historical cross-account
permission differences are why the shared default is not changed globally.
6.48 also exposes this same mechanism inside the desktop app: Support details
→ Accela link module → Permitting → Apply and reload. The current local URL
retains its other parameters, including `window=app`, and the existing validated
override remembers the choice on page initialization. Use default resets only
that override; personal notes and other preferences remain. Existing uncommon
module overrides remain selectable. Support details states the effective default
link module. New UI/private-profile acceptance is pending; the ordinary Edge
result must not be credited to this unreleased control.

The earlier one-tab policy followed wrong-record session-context reports in
#124; current evidence supports neither unlimited reuse nor a blanket route swap.

## Validation and remaining work

Synthetic unit and browser coverage checks uncertain/refused handoffs, modifier
clicks, double clicks, copy recovery, stale acknowledgements, opener isolation,
closed/independent target handling and the real cross-origin policy refusal.
A view-matrix regression checks the selected module and exact keys in both
list and detail builders for all 14 registered views/queues. Every view uses
those builders; My work opens the same Full details dialog and Metrics jumps
to the shared list. The browser checks the desktop detail link too, including
middle-click handoff. No view-specific URL builder bypasses the setting.

No city SQL, SSRS or Accela requests are made. The browser harness refuses any
unmocked off-loopback network request, including native popup regressions.
Fixtures contain synthetic keys.
Local checks: 456 Python tests (16 Windows/PowerShell skips), 417 JavaScript
tests and all 128 Chromium browser scenarios passed, together with the HTML
build check, syntax, pyflakes, source-manifest and changed-link checks. Local
Python is 3.12 and Node is 24; supported Python 3.14, native Windows and Node 22
CI evidence belongs to the linked pull request. No city acceptance is inferred.

Follow [Next session](../NEXT_SESSION.md#accela-navigation-after-workflow) for the
one-at-a-time desktop-profile configuration and candidate retest.
Do not navigate away from unsaved staff work or change a real status just to
exercise a link. Cold/warm authentication, profile differences and correct
post-Workflow record rendering remain real-workstation acceptance, separate
from synthetic success. No cookies, credentials, full record URLs, HAR exports
or real report rows are needed in the repository or feedback.
