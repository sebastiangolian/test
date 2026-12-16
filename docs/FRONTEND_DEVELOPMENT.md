# Frontend development

The browser application lives in `apps/web` and uses React, TypeScript and Vite. The repository root owns the npm workspace and committed `package-lock.json`.

## Requirements and setup

- Node.js 22.13.0 or newer
- npm 10.9.0 or newer

From the repository root:

```bash
npm ci
npm run dev
```

## Quality checks

Run the complete cross-project quality gate from the repository root:

```bash
npm run format
npm run format:check
npm run lint
npm run typecheck
npm run test
npm run build
npm run check
```

The frontend uses Prettier for formatting, ESLint with the TypeScript and React Hooks recommended rules for linting, TypeScript strict mode for static checks, and Vitest for unit/component-render tests. Browser journeys run with Playwright and axe-core; CI checks keyboard navigation, the local assessment flow, digest changes, evidence mismatch, invalid input, JSON report export, external-request isolation, offline interaction and six responsive viewports. CI uploads desktop/mobile screenshots and Playwright diagnostics as `playground-browser-evidence` for 14 days. Run the browser suite locally after installing its pinned CI tooling with `npm install --no-save --package-lock=false @playwright/test@1.57.0 @axe-core/playwright@4.10.2`, then install Chromium with `npx playwright install chromium` and run `npx playwright test --config apps/web/playwright.config.ts`. The Python package uses Ruff, mypy and pytest. The production build command builds both the static frontend and the Python source distribution/wheel. To verify a repository-style Pages path, run `VITE_BASE_PATH=/supplylens-preview/ npm run build:web`; the Playwright configuration builds that production variant and serves it under `/supplylens-preview/`, checking the app journey and every generated entry/style asset URL. The deployment workflow uses `/test/` for this repository and deploys `apps/web/dist` from `main`. Before the first deployment, enable **Settings → Pages → Build and deployment → Source: GitHub Actions**; the workflow intentionally does not alter repository settings.

## Product name and GitHub Pages base path

The application display name and Vite base path are build-time settings:

- `VITE_APP_NAME` controls the HTML document title and visible product name. Defaults to `SupplyLens`.
- `VITE_BASE_PATH` controls the Vite public base path. Defaults to `/` for root hosting.

Copy `apps/web/.env.example` to `apps/web/.env.local` for local overrides. For a GitHub Pages project site, set `VITE_BASE_PATH` to the desired absolute path with leading and trailing slashes, for example `/your-project/`. The path is deliberately not inferred from the repository name. A custom-domain/root deployment uses `/`.

Example:

```bash
VITE_APP_NAME="SupplyLens Demo" VITE_BASE_PATH="/your-project/" npm run build:web
```

The Vite config rejects relative paths and protocol-relative paths. The static build has no Python runtime or hosted backend dependency.

## Scenario configuration privacy

The playground exports scenario configurations as a JSON file generated locally in the browser. The file is not uploaded by the application and scenario contents are never encoded into a share URL. The temporary `blob:` URL used by the browser download is an in-memory download handle, not a network destination or share link.

There is deliberately no URL-based scenario sharing in schema version 1. Do not add query-string, fragment, clipboard-link or remote-persistence sharing for scenario contents without a separate privacy design and explicit consent. In particular, artifact bytes, evidence contents, secrets, personal data and local filesystem paths must never be placed in URLs.

A downloaded scenario JSON is a portable copy of the configured inputs. It can contain the complete artifact bytes (Base64 for file-backed binary artifacts), evidence documents and policy values. Treat it as sensitive: inspect it and remove credentials, personal data and private artifact content before sending it to another person. The app does not claim to automatically detect or redact arbitrary secrets or personal data. Import is local and applies validated values only after the complete file passes size, version and schema checks.
