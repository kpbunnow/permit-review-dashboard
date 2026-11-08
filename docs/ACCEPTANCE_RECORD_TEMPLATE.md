# City Windows release acceptance record

Copy this template for each staff deployment. Leave unperformed checks as
NOT RUN; automated checks do not establish real City integration behavior.
Keep report exports, permit/contact details, credentials, usernames and machine
paths out of this record and its attachments.

- Release version:
- Source commit / main CI run:
- Test date:
- Tester initials or team:
- Python version:
- Windows / browser versions (no device name):
- Environment: City network / City VPN
- Privacy-safe diagnostic result: PASS / FAIL / INCOMPLETE / NOT RUN
- Diagnostic report attached locally: yes / no (do not commit report files)

| Acceptance check | PASS / FAIL / NOT RUN / NOT APPLICABLE | Notes without permit/contact data |
|---|---|---|
| Fresh ZIP extraction; normal-user startup; version matches | NOT RUN | |
| Already-running guidance; shutdown and restart | NOT RUN | |
| SSRS integrated authentication with the staff account | NOT RUN | |
| Representative statuses, reviewer assignments and counts match SSRS | NOT RUN | |
| Same-day workflow ordering (when representative data exists) | NOT RUN | |
| Building / Zoning / Sign views; category and reviewer filters | NOT RUN | |
| Search, saved view, reopen and refresh preservation | NOT RUN | |
| Metrics scope and drill-down navigation | NOT RUN | |
| Network-failure stale notice; reconnect and retry | NOT RUN | |
| Downloaded XML fallback; source label and recovery | NOT RUN | |
| Keyboard navigation, Escape/focus restoration, zoom and themes | NOT RUN | |
| Accela navigation selects the expected test record | NOT RUN | |
| Clipboard copies the intended test value | NOT RUN | |
| Outlook opens the intended draft; no message sent | NOT RUN | |
| Task Scheduler service mode and logs (if used) | NOT RUN | |
| Desktop app: installer needs no admin rights; desktop and Start menu shortcuts appear | NOT RUN | |
| Desktop app: own window, no command window at any time (including Refresh) | NOT RUN | |
| Desktop app: saved filters/theme persist; closing the window ends the program | NOT RUN | |
| Desktop app: second click opens another window on the same program | NOT RUN | |
| Desktop app: update from the shared folder, offline fallback, rollback | NOT RUN | |
| Desktop app: Edge-missing fallback; city policy allows the launcher | NOT RUN | |
| Rollback to the previous accepted ZIP | NOT RUN | |

- Outstanding failures or unverified integrations:
- Distribution decision: NOT APPROVED / APPROVED
- Decision date and responsible team:

Follow [RELEASE_ACCEPTANCE.md](RELEASE_ACCEPTANCE.md) for the procedure.
Run `python serve_dashboard.py --diagnose --diagnostics-output support.json`
from the extracted release folder while the dashboard is running. The command
prints JSON and optionally creates a new local report file; it never uploads
anything. Exit 0 means all diagnostic checks passed, 1 means at least one
failed, and 2 means incomplete checks or a report-file write problem. Passing
diagnostics does not approve distribution or verify Accela/Outlook/clipboard.
