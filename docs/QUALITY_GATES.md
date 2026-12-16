# SupplyLens — Non-functional Requirements and CI Acceptance Gates

**Status:** Normative implementation and release-quality baseline  
**Applies to:** Python core, evidence adapters, CLI, optional local API and GitHub Pages playground  
**Product:** SupplyLens — Open-Source Software Supply Chain Evidence Analyzer  
**Related documents:** [Product specification](PRODUCT_SPEC.md), [architecture](ARCHITECTURE.md), [demo boundary](DEMO_PLAYGROUND.md), [security and reliability](SECURITY_RELIABILITY.md), [implementation roadmap](ROADMAP.md)

This document turns the architecture and roadmap into measurable requirements. A requirement is considered satisfied only when the named automated test or CI check exists and passes. A manual assertion or a successful happy-path demonstration is not sufficient.

## 1. Requirement levels and status semantics

- **MUST**: release-blocking requirement.
- **SHOULD**: expected for the MVP; any exception must be documented with a reason and follow-up issue.
- **MAY**: optional or deferred capability.

The implementation must preserve these independent outcomes: `verified`, `passed`, `failed`, `missing`, `unknown`, `unsupported`, `error` and `not_applicable`. Parsing success, digest binding, cryptographic authenticity and policy compliance are separate dimensions. A policy pass must never be serialized as proof that software is safe.

## 2. Measurable non-functional requirements

| ID | Area | Requirement / target | Verification |
|---|---|---|---|
| NFR-001 | Determinism | Same normalized inputs, policy, trust configuration and tool/schema versions produce byte-identical canonical assessment JSON in 100 repeated runs. Volatile timestamps/run IDs are excluded from canonical payload. | Repeat-run golden test |
| NFR-002 | Digest correctness | SHA-256 output matches all committed NIST/RFC-compatible known-answer fixtures; zero mismatches across empty, short, multi-chunk and binary inputs. | Unit tests against fixed vectors |
| NFR-003 | Streaming memory | Hashing a file up to the configured 100 MiB native limit uses a fixed read chunk (maximum 1 MiB) and does not read the entire file into one buffer. | Instrumented stream test; optional memory benchmark |
| NFR-004 | Artifact limits | Native artifact inputs above 100 MiB are rejected; browser demo inputs above 10 MiB are rejected before digest computation. Boundary-sized inputs are accepted where otherwise valid. | Limit tests at limit and limit + 1 byte |
| NFR-005 | Evidence limits | Enforce 10 MiB per evidence document, 50 MiB aggregate evidence, 20 documents, JSON depth 64 and JSON string length 1 MiB. | Boundary and adversarial input tests |
| NFR-006 | Domain scale | Reject SBOMs above 100,000 components, provenance above 10,000 subjects/materials and policies above 500 rules. | Adapter/schema boundary tests |
| NFR-007 | Availability / bounded work | One assessment has a 60-second default wall-clock budget; local API defaults to at most 2 concurrent assessments. Limit exhaustion yields structured result/error, never a partial success. | Timeout and concurrency tests |
| NFR-008 | Temporary storage | Native temporary data for one assessment is capped at 250 MiB and cleaned on success, failure and cancellation. | Filesystem quota/cleanup tests |
| NFR-009 | Error isolation | A malformed optional evidence document does not erase findings from independent valid documents; process-level crashes are not acceptable for malformed fixtures. | Multi-document negative integration tests |
| NFR-010 | Parser safety | No supplied artifact, evidence or policy is executed. Parsers enforce input limits and reject invalid encoding, excessive nesting and unsupported formats without uncaught exceptions. | Negative/property/fuzz tests |
| NFR-011 | Trust safety | Missing trust roots, unsupported signature profile, identity mismatch, issuer mismatch, invalid signature or incomplete required verification cannot result in `verified`. | Fail-closed verifier tests |
| NFR-012 | Network privacy | Core native assessment, CLI and browser demo perform no implicit network requests. Network-enabled trust retrieval, if implemented later, must be opt-in, bounded and recorded. | Network-denial tests / browser request interception |
| NFR-013 | Data privacy | Artifact bytes, evidence contents, secrets and absolute local paths are absent from ordinary logs. No telemetry or upload is performed by default. | Captured-log redaction tests; browser network assertions |
| NFR-014 | API safety | Local API binds to loopback by default, rejects untrusted origins, does not expose arbitrary server filesystem paths and enforces the same intake limits as the CLI. | API integration and origin/path tests |
| NFR-015 | Report compatibility | Every report validates against its declared JSON Schema version; schema changes require versioning and fixture updates. | JSON Schema contract tests |
| NFR-016 | CLI stability | Exit codes are stable and documented for pass, policy failure, invalid input/configuration and operational error. | CLI subprocess contract tests |
| NFR-017 | CLI/API parity | Equivalent native inputs through CLI and API produce byte-identical canonical assessment payloads. | Cross-entrypoint contract test |
| NFR-018 | Browser truthfulness | Every browser report declares browser/demo execution mode and marks native-only cryptographic checks as not checked/simulated/unsupported; it must never emit a native `verified` signature result. | Browser E2E and report-schema assertions |
| NFR-019 | No-credential usability | Main Pages journey (select/edit artifact, provide evidence, evaluate policy, export JSON) succeeds with no account, API key or backend. | Clean-browser E2E with backend/network blocked |
| NFR-020 | Offline behavior | After the application has loaded, the supported browser assessment and report export complete with network disabled; no offline-first reload or persistent-cache guarantee is implied. | Playwright offline test |
| NFR-021 | Accessibility | Core journey is keyboard operable; all controls have accessible names; focus is visible; automated axe scan has zero critical/serious violations on core views. | axe plus keyboard E2E |
| NFR-022 | Responsive UI | Core playground remains usable at 320 CSS px viewport width without horizontal page overflow. | Playwright viewport assertion |
| NFR-023 | Build reproducibility | CI installs from committed dependency lockfiles and runs the same documented commands as a clean developer checkout. | CI clean install/build |
| NFR-024 | Documentation | Supported format versions, limitations, trust assumptions, input limits, error/status semantics and execution boundary are documented. | Required-section/document-link checks |
| NFR-025 | Fixture performance | On a documented reference CI runner, at least 99% of repeated small-fixture assessments complete within 5 seconds for a 10 MiB artifact and three small evidence files. Do not enforce a hard threshold until 10 stable baseline runs exist. | Benchmark trend job; promote to blocking threshold after baseline is established |

Performance targets are intentionally expressed as bounded behavior and deterministic budgets first. Throughput claims (for example, SBOM components/second) MUST NOT be published until measured against a committed representative fixture on a documented CI runner. The initial benchmark job SHOULD report trends without a brittle hard-fail threshold; a regression threshold can be introduced after at least 10 stable baseline runs.

## 3. Test architecture and required suites

Use a layered test strategy. Tests must exercise public contracts and adversarial inputs, not only private helper functions.

| Suite | Scope | Required content | Blocks |
|---|---|---|---|
| Unit | Domain, digest, normalization, policy | Digest vectors; normalization; all status values; policy truth tables; canonical serialization | Every PR |
| Contract | JSON report, policy schema, API request/response, CLI exit codes | Valid and invalid schema fixtures; backward-compatibility fixtures; structured errors | Every PR |
| Adapter integration | SPDX, CycloneDX, in-toto/SLSA, Sigstore | Versioned positive/negative fixture corpus; unsupported constructs explicit | Every PR |
| Security negative | Parsers, paths, limits, trust configuration, output escaping | Malformed JSON/UTF-8, deep nesting, oversized values, traversal, malicious strings, identity/issuer mismatch | Every PR |
| Property/fuzz | Input normalization and parser boundaries | Hypothesis properties; bounded fuzz corpus for parser adapters; no uncaught exceptions or hangs | Every PR (bounded corpus); scheduled extended run |
| Cross-entrypoint | Python API, CLI and optional HTTP API | Same inputs/config produce same canonical report; errors map consistently | Every PR |
| Browser E2E | Pages playground | Visitor-controlled bytes/evidence/policy; changed bytes alter digest; wrong subject fails binding; JSON export correct | Every PR |
| Offline/accessibility | Static demo | Assessment and report export after initial asset load with network disabled; keyboard journey; axe scan at six viewports; responsive width; desktop/mobile screenshots uploaded as CI artifacts | Every PR |
| Build/docs | Package, docs and Pages | Install, type/lint, build; Playwright serves a production build under `/supplylens-preview/` and asserts all entry/style assets use that prefix; Pages workflow builds `/test/` and uploads the static artifact | Every PR / deploy on main |

### Required fixture taxonomy

For each evidence adapter, commit fixtures in clearly named groups:

- `valid/`: supported and semantically valid examples.
- `invalid/`: malformed encoding/JSON, schema violations and invalid field types.
- `mismatch/`: valid evidence bound to a different artifact digest.
- `missing/`: required subject/digest/identity material absent.
- `unsupported/`: unknown version, predicate, algorithm or extension.
- `adversarial/`: deeply nested JSON, oversized strings/collections, duplicate identifiers, path traversal strings and UI injection payloads.

Fixtures must be synthetic or otherwise redistributable, contain no credentials or private artifacts, and state their source/license when copied from external projects.

## 4. Digest and artifact-integrity acceptance criteria

The digest implementation MUST satisfy all of the following:

1. SHA-256 is computed from the exact selected artifact bytes, not its filename, metadata or a claimed digest.
2. Known-answer vectors include empty input, ASCII input, binary input and content spanning multiple read chunks.
3. Chunk boundaries do not change the result; tests include sizes immediately below, at and above the configured chunk size.
4. Digest parser accepts only the documented algorithm and exact hexadecimal length; normalization is deterministic and case handling is explicit.
5. Malformed hex, wrong digest length and unsupported algorithm produce distinct structured errors/statuses.
6. Evidence subject matching compares normalized algorithm/value pairs. A matching filename or package name cannot override a digest mismatch.
7. If artifact bytes are absent and a caller-supplied digest is used, report provenance marks it as caller-supplied and policy cannot describe it as recomputed.
8. Browser Web Crypto and native implementation pass the same shared known-answer fixture set.

**CI implementation:** run native known-answer/unit tests and browser tests against a shared JSON vector file. Include a mutation test or explicit negative assertion proving that changing one artifact byte changes the digest and invalidates a previously matching subject digest.

## 5. Deterministic report and policy acceptance criteria

Canonical report generation MUST:

- sort evidence, checks, findings, policy rules and references by documented stable keys;
- use normalized digest representation and stable enum/error identifiers;
- serialize numbers/strings consistently and reject NaN/Infinity;
- avoid environment-specific absolute paths and nondeterministic object iteration;
- exclude wall-clock timestamps, random IDs and host details from the canonical assessment payload, or place them in a clearly separated non-canonical metadata envelope;
- include schema version, tool version, policy identity/version and execution mode;
- preserve the distinction between absent, null, empty and unsupported fields where the contract requires it.

Required tests:

1. Serialize the same model 100 times and compare bytes.
2. Shuffle input evidence order and verify canonical assessment output remains byte-identical where order is semantically irrelevant.
3. Run equivalent CLI/API assessments and compare canonical payloads.
4. Validate every golden report against the versioned JSON Schema.
5. Verify policy results are stable for a fixed normalized finding set and policy version.
6. Assert every evaluated rule includes a stable rule ID, status and non-empty explanation.
7. Assert `missing`, `unknown`, `unsupported` and `error` never silently become `passed`.

## 6. Contract acceptance criteria

### JSON report contract

- Every successful assessment conforms to the declared schema.
- Error responses conform to a separate versioned error schema with stable `code`, safe `message` and optional bounded `details`.
- Unknown fields are handled according to the schema's explicit compatibility policy; no permissive coercion of security-relevant values.
- Golden fixtures cover every status and at least one multi-evidence assessment.
- A breaking change to required fields, status semantics or digest representation increments the report major/schema version.

### Policy contract

- Policy documents are declarative data; no Python, JavaScript, shell, templates or dynamic expression evaluation.
- Unknown rule types are rejected or marked unsupported, never ignored as a pass.
- Duplicate rule IDs are rejected.
- Policy schema has explicit version and bounded rule count.
- Every rule result contains rule ID, status, explanation and evidence references.

### CLI contract

- `--help` and documented subcommands are smoke-tested.
- Stable exit codes distinguish policy failure from malformed input and operational error.
- JSON output is schema-valid and written to the selected output stream/file without contaminating it with progress logs.
- Equivalent CLI and application-service inputs produce identical canonical reports.

### Local API contract (if implemented)

- Request/response/error models are validated against versioned schemas.
- HTTP status mapping is stable and documented.
- File/count/aggregate limits are enforced during streaming, not solely from headers.
- API cannot read arbitrary server paths supplied by a remote caller.
- Origin/CORS and loopback protections have explicit negative tests.

## 7. Parser and evidence-adapter security acceptance criteria

For every parser/adapter release:

1. Positive fixtures prove only documented format versions and fields are normalized.
2. Invalid UTF-8, malformed JSON, wrong field types, missing required fields and unsupported versions produce structured outcomes.
3. Depth, string, collection, file and aggregate limits are tested at boundary and boundary + 1.
4. Duplicate IDs/references and ambiguous subject structures are rejected or reported as ambiguous; never silently select a favorable interpretation.
5. Parser exceptions are caught at the adapter boundary and mapped to stable errors without swallowing process-control exceptions.
6. Parsing one bad evidence document does not discard independent valid evidence.
7. Fuzz/property tests have fixed time/memory budgets and fail on crashes, hangs or unbounded allocation.
8. Untrusted text is rendered as text; HTML/script-like fixture values cannot execute in the browser.
9. No parser follows remote URLs or resolves external references implicitly.
10. A dependency update reruns the complete positive, negative and adversarial corpus.

For filesystem-backed inputs, canonical path resolution MUST prevent path traversal and symlink escape outside the explicitly selected workspace. The first MVP does not extract archives; archive-specific defenses become mandatory before archive inspection is implemented.

## 8. Cryptographic verification and trust acceptance criteria

- Use established, maintained Sigstore verification libraries; no custom certificate-chain or signature primitive implementation.
- Trust configuration is explicit and validated. Identity and issuer constraints cannot default to broad wildcard acceptance.
- A signature is checked against the exact artifact/payload subject, independently of parsed identity strings.
- Tests cover valid signature, invalid/tampered signature, wrong subject, wrong identity, wrong issuer, missing trust roots, expired/not-yet-valid certificate where relevant, unsupported profile and unavailable required transparency/trust data.
- Any required verification step that cannot complete yields failed/unknown/error according to the documented semantics, never `verified`.
- Verification reports identify the trust profile/configuration and verifier/library version without exposing private keys or secrets.
- Browser demo reports cannot produce native cryptographic verification results.

## 9. CI pipeline contract

The implementation CI MUST expose separate named jobs (or clearly named steps) for:

1. Python formatting, lint and static/type checks.
2. Python unit and digest-vector tests.
3. Report/policy/API contract tests.
4. Evidence adapter positive and negative integration tests.
5. Security/resource-limit tests.
6. Determinism and cross-entrypoint tests.
7. Browser unit/E2E tests, including no-backend/no-credentials behavior.
8. Offline and accessibility checks.
9. Frontend type/lint/build checks.
10. Documentation completeness, Markdown lint, link checks and Mermaid syntax/render validation.
11. Dependency vulnerability/license checks where tooling and ecosystem support permit.

All required jobs MUST run on pull requests and block merge. Extended fuzzing and benchmark trend jobs MAY run on a schedule, but a small deterministic adversarial corpus must run on every PR.

CI must use pinned or lockfile-resolved dependencies, least-privilege GitHub Actions permissions, no production secrets for test workflows and explicit timeouts. Upload only sanitized diagnostic artifacts; never upload user artifacts or evidence from real assessments.

## 10. Roadmap milestone acceptance mapping

| Roadmap milestone | Mandatory acceptance evidence |
|---|---|
| M0 Foundations | Package clean install; domain validation; report/policy schema contracts; deterministic canonical JSON; all status values covered |
| M1 Artifact integrity | Known-answer SHA-256 vectors; chunked-stream tests; malformed digest tests; subject match/mismatch/missing tests; caller-supplied digest provenance |
| M2 SBOM parsers | SPDX and CycloneDX supported-version positive/negative fixtures; malformed/unsupported/oversized/deep JSON tests; duplicate and missing subject handling |
| M3 Provenance | in-toto/SLSA positive, wrong-subject, missing-subject, unsupported-predicate and malformed-envelope fixtures; claims remain untrusted absent crypto verification |
| M4 Sigstore | Valid/tampered signature; identity/issuer/subject mismatch; absent trust roots; unavailable transparency data; fail-closed tests |
| M5 Policy engine | Rule truth tables; all status combinations; deterministic outcomes; explanations; unknown rules and duplicate IDs rejected |
| M6 CLI/API | CLI exit-code/output contract; JSON schema; API request/response/error contracts; limits/origin/path tests; CLI/API canonical parity |
| M7 Pages demo | Visitor input mutation changes SHA-256; evidence mismatch affects policy; export demo report with browser execution metadata; no external application requests; offline interaction, accessibility and responsive E2E; screenshot artifacts |
| M8 Hardening/release | Full required CI matrix green; extended fuzz corpus; dependency/security checks; reproducible clean build; deployed Pages smoke test |

## 11. CI command interface

The exact toolchain may be selected during implementation, but CI and contributor documentation MUST expose equivalent stable commands. The following command interface is the expected target:

```bash
# Python
python -m pytest -q
python -m ruff check .
python -m mypy src
python -m pytest tests/contracts tests/security tests/determinism -q

# Frontend (from the web workspace)
npm ci
npm run lint
npm run typecheck
npm run test
npm run build
npm run test:e2e

# Documentation
python scripts/validate_docs.py
markdownlint-cli2 "**/*.md"
lychee --no-progress "**/*.md"

# Mermaid syntax (pinned parser installed in CI)
npm install --no-save --no-package-lock mermaid@12.4.1 jsdom@26.1.0 dompurify@3.3.1
node scripts/validate_mermaid.mjs
```

If selected tools or workspace paths differ, update this document and CI together; do not silently omit a gate. Mermaid diagrams must be syntax-checked or rendered in CI using a pinned validator. Commands for components not yet implemented are target commands, not claims that the current repository already contains those toolchains.

## 12. Release acceptance checklist

An MVP release candidate is accepted only when:

- [ ] Every MUST NFR has an automated test or CI check.
- [ ] All roadmap milestone acceptance evidence is present.
- [ ] Native SHA-256 and evidence subject binding pass known-answer and negative tests.
- [ ] Canonical reports are deterministic and schema-valid.
- [ ] Parsers pass the committed malformed, oversized, unsupported and adversarial corpus.
- [ ] Native cryptographic verification fails closed under all negative trust scenarios.
- [ ] CLI/API contracts and parity tests pass (API criteria apply if API is implemented).
- [ ] Pages demo performs real bounded browser computation and reports its reduced capability accurately.
- [ ] No-credentials and offline demo journeys pass.
- [ ] Accessibility and responsive checks pass.
- [ ] Documentation and supported-format matrix match actual tested behavior.
- [ ] No secrets, private evidence or artifact bytes are present in logs, fixtures or CI artifacts.

*These requirements define future implementation acceptance. They do not assert that the tests, application code or CI jobs already exist.*

## 13. Bootstrap quality commands

The initial repository bootstrap implements a blocking baseline for both maintained application components. From the repository root, `npm run check` executes:

1. Prettier format verification for frontend source/configuration and Ruff format verification for the Python package.
2. ESLint (TypeScript and React Hooks rules) and Ruff linting.
3. TypeScript strict type checking and strict mypy checking of the Python package source.
4. Vitest frontend unit/render smoke tests and pytest Python package/CLI tests.
5. A production Vite build and Python wheel/source-distribution build.

The individual commands are documented in [frontend development](FRONTEND_DEVELOPMENT.md) and [Python development](PYTHON_DEVELOPMENT.md). The application CI also runs Playwright browser journeys, request-isolation/offline checks, keyboard navigation, axe scans and responsive viewport checks; it uploads desktop/mobile screenshots and failure diagnostics as a short-lived workflow artifact. The broader contract, adapter, security and fuzz gates remain subject to their own implementation milestones and must not be inferred from the browser checks.
