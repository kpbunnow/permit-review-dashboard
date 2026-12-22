# Swarm performance directive

The maintainer's directive, copied word for word from the description of
[#330](https://github.com/kpbunnow/permit-review-dashboard/pull/330) and ordered
into effect on December 22, 2026 ([record](BACKLOG.md#the-maintainers-instruction)).
The [brief](BRIEF.md), the [coordinator's rules](COORDINATOR.md) and the agents'
prompts carry it out. Where one of them seems to say otherwise, this page governs
until the difference is settled, and where an existing rule is stricter, the stricter one applies; [AGENTS.md](../../AGENTS.md) governs above both.
Its text changes only with the maintainer's approval.

**The coordinator must implement this directive for the next swarm round.** It supersedes the recommendations in the 7.48 performance review. Keep the six specialist roles and independent V. Reduce the time from a finished change to a verified merge without reducing coverage or staff safety.

## 1. Reconcile the queue before assigning work

- Fetch current main, all open PR heads and active coordinator work. Preserve concurrent changes. Read AGENTS.md and docs/swarm including the brief, backlog, coordinator instructions and every role prompt.
- Verify ancestry of #319, #322–327 and #329 through #330. Record delivered work once. Keep the historical V findings and the one-time 7.48 exception distinct from V sign-off. Check TRIAL-21-S and TRIAL-22-G against current transition tests before closing either. Do not reopen delivered changes or infer workstation acceptance.
- Make a focused operating-rules PR first. Put this directive in `docs/swarm/PERFORMANCE_DIRECTIVE.md`, link it from the swarm README and align the brief, coordinator, backlog and affected role prompts. Replace conflicting instructions and preserve decision history. Use existing rules for that PR. Record the maintainer instruction and obtain any still-required approvals. A prior release exception grants no standing waiver. Keep unrelated feature work paused while the queue is reconciled.

**Done when** the backlog matches GitHub, each open item has one owner and reviewer, and the merged rules have one unambiguous assignment and merge procedure.

## 2. Control work entering verification

- Coordinator starts with two writers. Permit a third only for disjoint work when nobody is waiting for V. At two waiting candidates, stop new writing assignments. Prioritize blockers, fixes and verification until the queue drops below two.
- Reserve source files, shared symbols, fixtures and smoke areas before work begins. Serialize overlapping edits. Name dependencies, boundary reviewers and acceptance cases on each assignment. Regenerate HTML and fixtures from source after integration. Check backlog tables, links and task IDs automatically.
- Preserve P, S, L, I, O and G. S owns timing and CI implementation, G reviews browser coverage and usability, and P owns the Issued Permits investigation. V remains fresh, independent and read-only for each candidate. Use a second independent V only for disjoint candidates if measured V wait is the largest delay. Carry all unresolved holds forward.
- Record UTC ready time, V start and finish, head and base, review evidence, test counts, skips, approvals, last green check and merge time in each PR. Separate queue, execution, V and decision delays.

**Done when** the coordinator can report waiting, active, held and delivered work without relying on chat history.

## 3. Verify the exact change that will merge

Keep separate PRs and serial squash merges for independent work. For coupled PRs only, establish an approved batch procedure. Until that procedure is adopted, follow the existing merge rules.

1. Freeze the ordered constituent SHAs, base, dependency order, resolved files and final candidate SHA. For shipped changes reserve one approved, unused version and changelog entry.
2. Require boundary reviews, independent V, full local checks, adverse cases, decision replay and all required GitHub jobs on the combined revision. Check contact replacement, removal and unchanged responses in both directions. Retain all visual, performance, package and workstation requirements that apply.
3. Recheck every head and main immediately before merging. If any moved, rebuild and reverify. Split a failing batch at dependency boundaries. Never bypass a hold or count a skipped required job as green.
4. Use a merge commit for an approved batch to preserve ancestry. Confirm source PR status and verify main including the staff ZIP. Never deploy automatically.

## 4. Reduce GitHub Actions latency

### Baseline

Runs sampled from the eight source PRs, in seconds from job start to finish. Runner wait is measured separately from job creation to start.

[#319](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/51071607635) · [#322](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/51066077464) · [#323](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/50999825245) · [#324](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/51066218025) · [#325](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/51066662206) · [#326](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/51063533802) · [#327](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/51063841998) · [#329](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/51071038023)

| Job | Median seconds | Range |
| --- | ---: | ---: |
| Windows Python job | 446 | 385–511 |
| Edge on Windows | 419.5 | 371–450 |
| Ubuntu Python job | 140 | 89–161 |

The jobs overlap. Six PRs waited at most three seconds for Edge. #324 and #325 waited 255 and 251 seconds. Ubuntu on #324 waited 301 seconds. On [main after #328](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/51069374652), Python tests alone consumed 343 of 401 Windows seconds and Edge scenarios took 300 of 324 seconds. The old PRs have different bases, so use the post-merge run below as a further reference. The backlog's round two median of 6.1 hours includes a usage pause and review waits. Faster runners alone cannot resolve that delay.


### Required experiments

S must run these in order, with G reviewing coverage and V independently testing each candidate. Use separate, reversible changes. Keep all existing gates during measurement.

1. **Cancel only obsolete PR runs.** Add the following at workflow level in `.github/workflows/ci.yml` after approval. Test two pushes to one PR and a separate PR. Only the older run of the first PR should stop. Main builds must keep running. Check the current head again before merging.

```yaml
concurrency:
  group: dashboard-ci-${{ github.event.pull_request.number || github.run_id }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}
```

2. **Profile Windows on ten runs.** Add `--durations 25` to unittest discovery. Record per-area Edge elapsed times and queue times. Investigate the PowerShell binding timeout under TRIAL-56-S. Measure cold process startup separately from script execution. Reuse expensive immutable synthetic inputs where justified, while keeping process lifecycle and cold-start tests isolated. Keep timeout limits until the evidence supports a change.
3. **Pilot two balanced Edge groups and two Windows test groups only if capacity allows.** First try two isolated processes within each existing job. Use separate temporary directories, ports and profiles. Keep Windows-only tests in the Windows suite. Check discovered test IDs against the union and reject omissions, duplicates, empty selections or any failed child. Extend `tests/test_browser_ci.py` to verify all Edge areas exactly once. Preserve job names, the browser aggregate, all four Chromium groups, memory audits and the main-only staff ZIP gate. If parallelism causes timing flakes or raises queue time, revert it.
4. **Protect the gate.** Confirm branch rules require current Windows, Ubuntu and aggregate browser success. Test on a disposable branch that failure or cancellation blocks merging. Do not skip all checks for docs, drop Edge, or widen timeouts as a speed shortcut. Document gaps for the maintainer. Changing repository protection or enabling a merge queue requires separate approval.


### Acceptance and rollback

Measure from the recorded ready time to the last required green result on the accepted head. Compare ten comparable PRs before and after each change. If ready timestamps are missing, collect a prospective baseline. Report sample sizes, median, p95, retries, coverage, billed minutes and separate ready-to-merge time. Target at least **25% lower median ready-to-green time** overall. Require no worse p95, no extra flaky reruns, no lost coverage and no unexpected cost increase. Revert unsafe changes. Keep unproven speedups marked pending and report when the sample is incomplete.

## 5. Check Issued Permits and report back

P and S must repeat the comparison below on an idle machine with the same synthetic data and browser. Alternate versions for five paired runs. Record open, first row, single-source refresh, full refresh and recipient correctness. Reproduce any regression before changing code. V must verify any correction independently.

Report PR links and SHAs, queue state, timing data, test evidence, reversions, outstanding decisions and the next assignment. Use only synthetic data, mocks and loopback. No live city services, staff data, email sending or deployment.

## 7.48 verification evidence

[Combined PR checks](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/51074993335) passed before merge. GitHub marked all eight source PRs merged. [Main checks](https://github.com/kpbunnow/permit-review-dashboard/actions/runs/51076685208) passed all nine jobs at `fd963d6`, including the staff ZIP. Edge took 447 seconds and the Windows Python job took 396. No staff deployment.

The clean rerun at `8abfe07` passed 222 Chromium scenarios and 744 JS tests. Python ran 1,104 tests with 20 platform skips. Decision replay with browser seed 41, load limits, build, lint, manifest and temporary package update, incomplete update refusal and rollback passed. Eight general comparison scenarios with 18 screens each had no differences.

One synthetic timing pass during concurrent tests saw the Issued Permits open time rise from 6.84 to 8.59 seconds and single-source refresh from 5.95 to 8.55 seconds at 50,000 permits. This is inconclusive. Repeat five alternating runs on an idle machine before attributing a slowdown. Check overlapping and disjoint contact lists separately.
