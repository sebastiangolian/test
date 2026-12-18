# GitHub Pages release verification report

**Report date:** 18 December 2026  
**Published URL:** [https://sebastiangolian.github.io/test/](https://sebastiangolian.github.io/test/)  
**Recorded deployment commit:** `650f498346a49a8c61b4fcb63c7bed48546c4997` (`main`)

## Status

- **Pages deployment workflow:** successful for the recorded commit.
- **Production build and static-site validation:** successful.
- **Independent live-site Playwright smoke verification:** **not yet verified**. The dedicated workflow and test implementation are part of open PR [#52](https://github.com/sebastiangolian/test/pull/52), so no smoke run or smoke evidence artifact exists yet.
- **Overall release verification:** **INCOMPLETE** until the live smoke workflow runs successfully against the published URL and its evidence is available.

A successful deployment workflow proves that GitHub Actions built, validated, uploaded and deployed the Pages artifact. It does not by itself prove that the published site renders correctly in a browser or that the new input-dependent playground scenario passes.

## Recorded GitHub Actions evidence

All listed runs are associated with deployment commit `650f498346a49a8c61b4fcb63c7bed48546c4997`.

| Workflow | Run | Conclusion | Verified scope |
|---|---|---|---|
| GitHub Pages | [50246943544](https://github.com/sebastiangolian/test/actions/runs/50246943544) | **success** | Build and validate static site; configure Pages; upload Pages artifact; deploy |
| SupplyLens application CI | [50246943638](https://github.com/sebastiangolian/test/actions/runs/50246943638) | **success** | Application quality, links, production build, homepage browser, accessibility and responsive checks |
| SupplyLens documentation validation | [50246943553](https://github.com/sebastiangolian/test/actions/runs/50246943553) | **success** | Documentation validation |
| Secret scanning | [50246943526](https://github.com/sebastiangolian/test/actions/runs/50246943526) | **success** | Secret scanning |
| Dependency vulnerability scan | [50246943554](https://github.com/sebastiangolian/test/actions/runs/50246943554) | **success** | Dependency vulnerability scan |

The Pages workflow artifact is `github-pages`, artifact ID `17204209906`, attached to [run 50246943544](https://github.com/sebastiangolian/test/actions/runs/50246943544). Retrieve it from the run's **Artifacts** section.

## Pending live-site browser evidence

The implementation is in [PR #52](https://github.com/sebastiangolian/test/pull/52), currently not merged. The workflow `.github/workflows/pages-smoke.yml` is designed to run:
- automatically after a successful Pages workflow triggered by a push to `main`;
- manually only when dispatched from `main`.

It uses read-only repository permissions and cannot deploy Pages. The test target is the exact published URL above. The Playwright suite covers the homepage, navigation, static assets, playground input-driven assessment, console and network errors, internal links and mobile horizontal overflow.

When the workflow has run, its **Artifacts** section will contain an artifact named:

`published-pages-smoke-evidence-<run_id>-<run_attempt>`

The artifact is configured for 30-day retention and includes:
- `test-results/` — screenshots, traces and test output;
- `playwright-report/` — HTML report;
- `playwright-results.json` — machine-readable test results.

**No run ID or artifact URL is available for this smoke workflow yet.** The above is the configured future artifact location, not evidence that an artifact has already been produced.

## Pages configuration / owner action

The repository reports Pages enabled. The recorded deployment run completed both the `Configure GitHub Pages` and `Deploy GitHub Pages` steps successfully. No current Pages-source blocker was observed, and no repository settings were changed.

If Pages is disabled or its source configuration blocks a future deployment, the repository owner must set:

**Settings → Pages → Build and deployment → Source: GitHub Actions**

Until the blocker is resolved, a successful deployment is recorded, and the live Playwright smoke test passes, mark the release deployment **UNVERIFIED**. For the current record, the deployment pipeline is successful but the end-to-end live browser verification remains **NOT VERIFIED**.

## Acceptance condition

Release verification is complete only after a smoke workflow run against the deployed commit has conclusion **success**, and its retained artifact is downloadable and contains the desktop/mobile screenshots plus HTML and JSON reports. Update this report with that run ID, deployed SHA and artifact reference after the run exists.

## Update: PR #52 verification attempt (18 December 2026)

The dedicated smoke-test implementation is still under review in [PR #52](https://github.com/sebastiangolian/test/pull/52), branch `test/issue-14-published-pages-smoke`, HEAD `c3c219616447b2c4491e9378df3b60bf748a2b30`. The PR is **OPEN / NOT MERGED**. Therefore the following checks are not production smoke-test evidence.

| Workflow / run | Result | Verified details |
|---|---|---|
| [GitHub Pages — 50249035003](https://github.com/sebastiangolian/test/actions/runs/50249035003) | Workflow **success**, deploy job **skipped** | `Build and validate static site` succeeded (job 154979751541); `Deploy GitHub Pages` was skipped (job 154979876513). No new deployment was made. |
| [SupplyLens application CI — 50249034959](https://github.com/sebastiangolian/test/actions/runs/50249034959) | **failure** | Homepage browser/accessibility/responsive job 154979714129 succeeded; application quality/links/production-build job 154979714702 failed. The earlier inspected failure was Prettier formatting in `apps/web/e2e/published-pages.spec.ts`. |
| [Documentation validation — 50249034940](https://github.com/sebastiangolian/test/actions/runs/50249034940) | **success** | Documentation validation completed. |
| [Secret scanning — 50249035043](https://github.com/sebastiangolian/test/actions/runs/50249035043) | **success** | Secret scanning completed; artifact is unrelated to browser evidence. |
| [Dependency vulnerability scan — 50249034932](https://github.com/sebastiangolian/test/actions/runs/50249034932) | **in progress at last inspection** | No browser evidence. |

### Artifact inventory for the PR attempt

The artifact inventory for the current PR HEAD contained only `secret-scan-reports`, artifact ID `17205192041`, attached to run `50249035043`. No `published-pages-smoke-evidence-*` artifact exists for this commit. In particular, there are no retrievable desktop/mobile screenshots, Playwright HTML report, JSON result file, or Playwright trace from a production smoke run.

The existing successful deployment remains the earlier deployment from `main` commit `650f498346a49a8c61b4fcb63c7bed48546c4997`, Pages run [50246943544](https://github.com/sebastiangolian/test/actions/runs/50246943544), with successful deploy job 154972918772 and Pages artifact [17204209906](https://github.com/sebastiangolian/test/actions/runs/50246943544). This is a real deployment record, but it predates PR #52 and does not validate the new smoke suite.

**Current conclusion: INCOMPLETE.** The PR's Pages workflow did not deploy, the application CI has a failing quality/build job, and the production Playwright smoke workflow has not produced a run or evidence artifact. Do not infer a successful smoke test from the successful homepage browser job: that job is part of the ordinary application CI, not the dedicated production-URL smoke test.

Issue [#14](https://github.com/sebastiangolian/test/issues/14) remains **OPEN** because its acceptance criteria are not met. Do not close it until the PR is merged, the deployment from the updated default branch succeeds, the dedicated Playwright smoke test against the live URL succeeds, and the retained artifact is verified to contain desktop/mobile screenshots and the HTML/JSON evidence (plus any generated traces).

## Final acceptance checkpoint — 18 December 2026

This checkpoint supersedes earlier pending-status snapshots above. The latest inspected PR revision was `489e40ef19c4e0e98146b33e11b7fea5b85f83da` on `test/issue-14-published-pages-smoke`.

### Pull request and checks

[PR #52](https://github.com/sebastiangolian/test/pull/52) remains **OPEN / NOT MERGED**. The latest observed workflow results for that revision are:

| Workflow | Run | Latest observed result | Notes |
|---|---:|---|---|
| SupplyLens application CI | [#993](https://github.com/sebastiangolian/test/actions/runs/50249370810) | **in progress** | Not a completed green check. |
| SupplyLens documentation validation | [#347](https://github.com/sebastiangolian/test/actions/runs/50249370802) | **failure** | Markdown lint reported `MD012/no-multiple-blanks` at `docs/PAGES_VERIFICATION.md:63` (expected one consecutive blank line; found two). |
| Research validation | [#313](https://github.com/sebastiangolian/test/actions/runs/50249370762) | **failure** | The same `MD012/no-multiple-blanks` finding was reported. |
| Secret scanning | [#120](https://github.com/sebastiangolian/test/actions/runs/50249370801) | **success** | Completed successfully at the latest inspection. |
| Dependency vulnerability scan | [#121](https://github.com/sebastiangolian/test/actions/runs/50249370698) | **in progress** | No final conclusion recorded. |
| GitHub Pages | [#68](https://github.com/sebastiangolian/test/actions/runs/50249370695) | **success** | This PR-associated run is not proof of a new deployment from merged `main`; the PR remains unmerged. |

### Production deployment and browser evidence

The latest verified deployment from the default branch remains [GitHub Pages run #50246943544](https://github.com/sebastiangolian/test/actions/runs/50246943544), for `main` commit `650f498346a49a8c61b4fcb63c7bed48546c4997`. It predates PR #52. It does not contain the production Playwright smoke workflow introduced by that PR.

No successful post-merge deployment exists because PR #52 is not merged. No dedicated production Playwright smoke run has been verified. Consequently, there is no verified smoke artifact containing desktop/mobile screenshots, an HTML report, JSON results, or Playwright traces. Do not treat the earlier `github-pages` deployment artifact as a substitute for this browser evidence.

### Final acceptance decision

**OVERALL STATUS: INCOMPLETE — ACCEPTANCE CRITERIA NOT MET.** The PR is open; documentation and research validation fail; other checks have not all completed successfully; and the required post-merge production smoke run and evidence artifact are absent.

Issue [#14](https://github.com/sebastiangolian/test/issues/14) remains **OPEN**. It must not be closed until PR #52 is merged, the deployment from the updated `main` succeeds, the dedicated live-site Playwright smoke workflow succeeds against the published URL, and its downloadable artifact is inspected to confirm desktop/mobile screenshots, HTML report, JSON results and generated traces.
