# SupplyLens

**Understand the evidence behind a software artifact.**

SupplyLens is an open-source, local-first software supply-chain evidence analyzer. It is designed to help maintainers and consumers inspect whether SBOMs, build provenance and signing evidence relate to one exact artifact, what checks were actually performed, and why a declared release policy passed, failed or remained inconclusive.

> **Project status:** the repository now includes an immutable Python domain model, deterministic assessment pipeline, supported-subset evidence adapters, declarative policy evaluation, versioned assessment/digest reporting, and a browser-only TypeScript playground for local SHA-256 and constrained evidence/policy processing. Native signature, certificate-chain and transparency-log verification must be treated as a separate capability and is not performed by the browser demo. See the [implemented domain model and API](docs/DOMAIN_MODEL.md) for exact coverage and limitations.

## Why SupplyLens?

A software release may include several independent evidence documents: an SBOM, build provenance and a signature/attestation. Individually well-formed documents can still refer to another artifact, assert an unexpected identity, omit required claims or fail a consumer's policy.

SupplyLens is intended to make those distinctions visible. It is an evidence-correlation layer, not an artifact registry, SBOM generator, vulnerability scanner, malware detector or universal software-safety certification.

Core principles:

- **Artifact-specific:** assessments are scoped to the exact artifact and its digest.
- **Evidence before assertion:** show the checks and source evidence behind each conclusion.
- **Explicit trust:** signer identity, issuer, trust roots and policy are configuration, never hidden defaults.
- **Unknown is not safe:** missing and unsupported evidence are not treated as successful verification.
- **Reproducible:** equivalent normalized inputs and configuration should produce equivalent reports.
- **Local-first:** process user-selected artifacts locally by default, without a hosted account or telemetry.
- **Honest browser demo:** distinguish real browser-side computation from illustrative signature scenarios and native cryptographic verification.

## Architecture

The repository is a monorepo with explicit runtime boundaries:

| Area | Responsibility |
|---|---|
| `packages/supplylens/` | Python domain/application package and CLI; future native evidence adapters and cryptographic verification |
| `apps/web/` | React + TypeScript UI and static GitHub Pages playground |
| `contracts/` | Versioned, language-neutral JSON Schemas and examples shared across runtimes |
| `fixtures/` | Deterministic test evidence and artifact fixtures; never production trust material |
| `tests/` | Cross-runtime conformance and end-to-end tests |
| `docs/adr/` | Accepted architecture decisions |

The Python core is the authoritative native path. CLI and any future local API should use the same application services. The browser application is a separate, bounded runtime: the planned Pages demo can perform local SHA-256, supported-subset validation, subject matching and constrained demo-policy evaluation, but it does not perform native Sigstore certificate-chain or transparency-log verification and must not claim that it does.

Read the [product specification](docs/PRODUCT_SPEC.md), [technical architecture](docs/ARCHITECTURE.md), [repository structure](docs/REPOSITORY_STRUCTURE.md), [demo boundary](docs/DEMO_PLAYGROUND.md), [security and reliability requirements](docs/SECURITY_RELIABILITY.md) and [implementation roadmap](docs/ROADMAP.md) for details. The six accepted decisions are in [docs/adr](docs/adr/).

## Requirements

- Python **3.12+**
- [uv](https://docs.astral.sh/uv/) for reproducible Python environments and builds
- Node.js **22.13+**
- npm **10.9+**

Versions of project dependencies are pinned in `pyproject.toml` / `uv.lock` and the npm manifests / `package-lock.json`.

## Quick start

Clone the repository, then from its root:

```bash
npm ci
uv sync --locked --all-groups
```

Start the web development server:

```bash
npm run dev
```

The Python package and CLI can be exercised in the managed environment:

```bash
uv run supplylens --help
```

## Commands

Run these commands from the repository root.

| Command | Description |
|---|---|
| `npm run dev` | Start the Vite development server for the web workspace |
| `npm run preview` | Preview the production web build |
| `VITE_BASE_PATH=/test/ npm run build:web` | Build the frontend for the repository GitHub Pages subpath |
| `npx playwright test --config apps/web/playwright.config.ts` | Build and test the production frontend under `/supplylens-preview/` (after installing the pinned Playwright tooling used by CI) |
| `npm run format` | Apply Prettier and Ruff formatters |
| `npm run format:check` | Check formatting without modifying files |
| `npm run lint` | Run ESLint and Ruff |
| `npm run typecheck` | Run TypeScript and mypy checks |
| `npm run test` | Run Vitest and pytest |
| `npm run build` | Build the static web application and Python distributions |
| `npm run check` | Run the complete formatting, lint, type, test and build gate |

Python-specific commands:

```bash
uv run ruff check packages/supplylens
uv run ruff format --check packages/supplylens
uv run mypy
uv run pytest
uv build
```

## Configuration and GitHub Pages

The product identity and deployment path are configuration values, not assumptions based on this repository's temporary name.

For a local web build, Vite reads the following optional variables:

- `VITE_APP_NAME` — display name; defaults to `SupplyLens`.
- `VITE_BASE_PATH` — absolute deployment path beginning with one slash; defaults to `/`. A trailing slash is normalized.

Example:

```bash
VITE_APP_NAME="SupplyLens Preview" VITE_BASE_PATH="/preview/" npm run build:web
```

The static frontend build is prepared for GitHub Pages through the configurable base path. The Pages workflow builds the repository project site with `VITE_BASE_PATH=/test/`, uploads only `apps/web/dist`, and deploys after changes reach `main`. The Playwright suite also builds and serves the production app under `/supplylens-preview/` to verify that the entry point and generated assets remain beneath the configured subpath. The workflow deliberately does not change repository Pages settings: before the first deployment, a repository administrator must enable **Settings → Pages → Build and deployment → Source: GitHub Actions**. The built app is static and does not require a Python server.

Do not place secrets in `VITE_*` variables: Vite embeds these values into public client-side assets.

## Testing and CI

GitHub Actions runs the application quality workflow on pull requests and branch pushes. It uses npm and uv caches, locked dependency installation, read-only repository permissions and the same root quality gate documented above.

The full local equivalent is:

```bash
npm ci
uv sync --locked --all-groups
npm run check
```

The repository also retains separate documentation and research validation workflows; application changes should not weaken or replace those checks.

## Security and privacy

- Do not commit credentials, API tokens, private keys, real private artifacts or production trust roots.
- Local environment files are ignored by Git; commit only non-secret examples.
- Treat evidence documents, manifests, archives and policies as untrusted input.
- Never treat parser success, evidence presence or digest matching as proof of signer authenticity.
- Keep `verified`, `passed`, `failed`, `missing`, `unknown`, `unsupported`, `error` and `not_applicable` semantically distinct.
- The browser demo must explicitly identify simulated signature outcomes and its cryptographic limitations.
- Keep default workflows local and free of telemetry or implicit network uploads.

See [AGENTS.md](AGENTS.md), [CONTRIBUTING.md](CONTRIBUTING.md) and [security/reliability requirements](docs/SECURITY_RELIABILITY.md).

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md) before making changes. Architectural changes to trust boundaries, evidence standards, policy semantics or deployment should be supported by an ADR.

## License

SupplyLens is released under the [MIT License](LICENSE).
