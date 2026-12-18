# GitHub Pages deployment

SupplyLens publishes its static React playground through GitHub Pages. The deployment does not host the Python package or an assessment API.

**Configured Pages URL (deployment recorded):** [https://sebastiangolian.github.io/test/](https://sebastiangolian.github.io/test/)  
**Workflow:** [`.github/workflows/pages.yml`](../.github/workflows/pages.yml)

## Workflow behavior

The Pages workflow:

1. Installs the locked npm dependencies with `npm ci`.
2. Selects a non-root preview base path for pull requests.
3. On pushes to `main`, reads the configured Pages base path with `actions/configure-pages` and normalizes it.
4. Builds the static web application with `npm run build:web`.
5. Validates the generated assets and base path with `scripts/validate_site.py`.
6. Uploads `apps/web/dist` as a Pages artifact on pushes to `main`.
7. Deploys the validated artifact to the `github-pages` environment.

Pull requests build and validate the site but do not deploy it. Deployment occurs only for a push to `main`.

## Repository setup

A repository administrator must configure **Settings → Pages → Build and deployment → Source → GitHub Actions**. The workflow needs the Pages deployment environment and the permissions declared in the workflow. Do not broaden workflow permissions to work around an unrelated configuration error.

A successful Pages deployment is recorded for commit `07e84b5d689cd4ad751e4b575bf8832be57ff20a` (17 December 2026). This confirms that GitHub published an artifact for that commit; it is not an independent browser smoke test and does not prove that a later commit has been deployed. Verify the deployment commit and render the page before describing the current site as live.

## Release verification record

**Configured public URL:** [https://sebastiangolian.github.io/test/](https://sebastiangolian.github.io/test/)

**Latest verified deployment record in this repository:** commit `650f498346a49a8c61b4fcb63c7bed48546c4997` on `main`, deployed on 18 December 2026.

| Evidence | Workflow run | Result |
|---|---|---|
| GitHub Pages build and deployment | [#50246943544](https://github.com/sebastiangolian/test/actions/runs/50246943544) | **success** — build, validation, Pages artifact upload and deploy jobs succeeded |
| Application CI | [#50246943638](https://github.com/sebastiangolian/test/actions/runs/50246943638) | **success** — quality/build and browser/accessibility/responsive jobs succeeded |
| Documentation validation | [#50246943553](https://github.com/sebastiangolian/test/actions/runs/50246943553) | **success** |
| Secret scanning | [#50246943526](https://github.com/sebastiangolian/test/actions/runs/50246943526) | **success** |
| Dependency vulnerability scan | [#50246943554](https://github.com/sebastiangolian/test/actions/runs/50246943554) | **success** |

The Pages workflow produced the `github-pages` artifact (artifact ID `17204209906`) in run [#50246943544](https://github.com/sebastiangolian/test/actions/runs/50246943544). The artifact is available from that run's **Artifacts** section.

### Live browser smoke-test status

The dedicated live-site Playwright workflow is [`.github/workflows/pages-smoke.yml`](../.github/workflows/pages-smoke.yml). It runs after a successful Pages deployment from a push to `main`; manual dispatch is restricted to `main`. It checks the published URL, homepage, playground, navigation, static resources, a complete user-input assessment, console/network failures and mobile overflow.

**Status: NOT YET VERIFIED by the dedicated live-site browser smoke test.** The workflow and tests are currently being introduced in PR [#52](https://github.com/sebastiangolian/test/pull/52), which is not merged. Consequently, no live smoke-test run ID, Playwright report, screenshot bundle or smoke-test artifact exists to report yet. Do not interpret the successful pre-existing deployment and local-build CI as a successful execution of this new live-site test.

After the PR is merged and a successful deployment triggers the smoke workflow, open the resulting **Published GitHub Pages smoke test** run. Its artifact is named `published-pages-smoke-evidence-<run_id>-<run_attempt>`, contains `test-results/`, `playwright-report/` and `playwright-results.json`, and is retained for 30 days. The HTML report, JSON results, screenshots and failure traces are downloadable from that run's **Artifacts** section. If a test fails, the workflow still attempts to upload available evidence.

### Deployment status and repository settings

**Deployment pipeline: successful for the recorded commit above. Independent HTTP/browser rendering: not yet verified by the new smoke test.** The repository reports Pages enabled, and the recorded Pages run successfully completed both `Configure GitHub Pages` and `Deploy GitHub Pages`. No Pages configuration blocker was observed, and no repository setting was changed.

If a future Pages run is blocked because Pages is disabled or its source is not configured, the repository owner must perform this exact action: **Settings → Pages → Build and deployment → Source: GitHub Actions**. Until that is corrected and the deployment plus live browser smoke test succeed, report the deployment as **unverified**.

For the detailed run IDs, commit, test conclusions, artifact references and explicit verification status, see the [Pages release verification report](PAGES_VERIFICATION.md).

## Local production build

For a project site, build and validate using the intended non-root base path:

```bash
VITE_BASE_PATH=/supplylens-preview/ npm run build:web
python scripts/validate_site.py --base-path /supplylens-preview/
```

The validator checks local Markdown links and generated HTML asset references. It expects `apps/web/dist/index.html` to exist, so run the build first.

To preview the production build locally:

```bash
npm run preview
```

Vite prints the preview URL. The preview command serves the generated web app; it does not emulate GitHub's deployment environment.

## Troubleshooting deployment

- **Assets return 404:** confirm the build's `VITE_BASE_PATH` matches the Pages project-site path, including the leading and trailing slash.
- **Site workflow fails validation:** inspect the failing step and reproduce the build plus `scripts/validate_site.py` locally.
- **Deploy job does not run on a pull request:** this is intentional; PRs validate but do not publish.
- **Pages configuration is missing:** an administrator must select GitHub Actions as the Pages source. Do not change repository settings from a contributor workflow.
- **A workflow succeeds but the page looks stale:** verify the deployed commit and deployment URL in the GitHub Pages environment, then hard-refresh the browser.

For general setup issues, see [troubleshooting](TROUBLESHOOTING.md). For browser trust boundaries, see [playground execution boundary](DEMO_PLAYGROUND.md).
