# Accela navigation investigation — 2026-12-11

Scope: main v6.47 (`5440cc4a3c5485e9a9082d9c7d101035d31057c0`), with 6.48
recovery corrections. Related issue: [#124](https://github.com/kpbunnow/permit-review-dashboard/issues/124).
Current status belongs to M1 in [ROADMAP](ROADMAP.md); these are dated findings.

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
  Accela scripts. No response-body reason has been supplied yet.

The installed version was not supplied. The last observation supersedes any
interpretation that ordinary Edge or a summary-only A/B/A proves resolution.
The trigger implicates record navigation/session/window state; the server-side
mechanism is not established. The HTTP 400 establishes a rejected document
request in the city path, beyond the synthetic WindowProxy refusal. Cookie/header
limits, invalid session state and gateway validation are hypotheses until the
generic response reason is inspected. Unload-policy warnings are not proof of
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
may have a separate session problem. Keep the issue open for city retesting.

### Uncertain desktop handoff opens the wrong profile

In the app's private browser profile (`?window=app`), links POST to the fixed
loopback `/open-accela` endpoint, which asks the OS default browser to open the
record. An HTTP or network failure formerly reopened it in the private profile.
An acknowledgement can also be lost after an OS launch, producing duplicates.

6.48 removes that fallback. A visible notice offers a manual Copy record link
action and explains that an existing opened tab should be used. Same-record
overlapping requests share one promise, double clicks are suppressed, and an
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
`mode=list`, the confirmed module remains unchanged, and the prior unsuccessful
V360/global-search routes are not reintroduced. Browser-launch defaults and
personal storage locations are unchanged; the proposed optional browser-mode
launcher is withheld because ordinary Edge did not resolve the workflow case.

## Validation and remaining work

Synthetic unit and browser coverage checks uncertain/refused handoffs, modifier
clicks, double clicks, copy recovery, stale acknowledgements, opener isolation,
closed/independent target handling and the real cross-origin policy refusal.
No city SQL, SSRS or Accela requests are made. Fixtures contain synthetic keys.
Local checks: 456 Python tests (16 Windows/PowerShell skips), 416 JavaScript
tests and all 127 Chromium browser scenarios passed, together with the HTML
build check, syntax, pyflakes, source-manifest and changed-link checks. Local
Python is 3.12 and Node is 24; supported Python 3.14, native Windows and Node 22
CI evidence belongs to the linked pull request. No city acceptance is inferred.

Follow [Next session](NEXT_SESSION.md#accela-navigation-after-workflow) for the
one-at-a-time sanitized 400-response inspection and candidate retest.
Do not navigate away from unsaved staff work or change a real status just to
exercise a link. Cold/warm authentication, profile differences and correct
post-Workflow record rendering remain real-workstation acceptance, separate
from synthetic success. No cookies, credentials, full record URLs, HAR exports
or real report rows are needed in the repository or feedback.
