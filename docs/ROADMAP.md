# SupplyLens — Implementation Roadmap

**Status:** Proposed delivery plan for the selected flagship project  
**Product:** SupplyLens — Open-Source Software Supply Chain Evidence Analyzer  
**Decision basis:** [Opportunity research](../research/OPPORTUNITY_RESEARCH.md) and [idea comparison](../research/IDEA_COMPARISON.md)  
**Product baseline:** [Product specification](PRODUCT_SPEC.md)  
**Technical baseline:** [Architecture](ARCHITECTURE.md), [demo boundary](DEMO_PLAYGROUND.md), [security and reliability](SECURITY_RELIABILITY.md)  
**Quality baseline:** [Non-functional requirements and CI acceptance gates](QUALITY_GATES.md)  
**Plan version:** 1.0

## 1. Direction and delivery principles

SupplyLens is the sole selected project. The research scorecard ranks it first at **8.70/10**. This roadmap turns that decision into an incremental, testable implementation sequence; it does not reopen the concept selection or broaden the MVP into a general software-security platform.

The first credible vertical slice is deliberately narrow:

> Assess one generic artifact (using Python wheel fixtures as the first concrete ecosystem), correlate its SHA-256 identity with supplied SBOM and provenance evidence, verify supported Sigstore material under explicit trust constraints in the native runtime, evaluate a small declarative policy, and emit an explainable JSON report.

Delivery principles:

1. Build a reusable Python domain/application core before adding transport or presentation layers.
2. Keep the CLI, optional local API and browser demo as adapters over explicitly defined contracts; do not duplicate authoritative native trust decisions in the UI.
3. Implement evidence formats as documented, versioned subsets and publish the supported matrix.
4. Preserve distinct outcomes: `verified`, `passed`, `failed`, `missing`, `unknown`, `unsupported`, `error` and `not_applicable`.
5. Make every milestone independently testable with fixtures, deterministic reports and negative cases.
6. Prefer established parsers and cryptographic verification libraries; do not implement cryptographic primitives or certificate validation from scratch.
7. Keep local-first behavior as the default. Network access, if introduced for a specific trust workflow, must be explicit, bounded and recorded.
8. Do not claim that a valid signature, provenance statement or passing policy proves an artifact is benign.

## 2. Milestone overview

| Order | Milestone | Main outcome | Depends on |
|---:|---|---|---|
| M0 | Foundations and evidence model | Installable Python package, typed domain model, fixture conventions and versioned report contract | — |
| M1 | Artifact integrity | Real SHA-256 calculation, digest normalization and exact subject binding | M0 |
| M2 | SBOM parsing | Supported SPDX and CycloneDX subsets normalized into the evidence graph | M0, M1 |
| M3 | Provenance ingestion | Supported in-toto statements and SLSA provenance parsed and bound to the artifact | M0, M1 |
| M4 | Native cryptographic verification | Supported Sigstore bundle/signature verification with explicit identity, issuer and trust configuration | M0, M1, M3 |
| M5 | Declarative policy engine | Deterministic, explainable policy outcomes over independent findings | M1–M4 |
| M6 | CLI and local API | Usable local workflow and stable integration boundary | M0–M5 |
| M7 | GitHub Pages playground | Interactive no-credentials browser demo with real bounded local logic and JSON export | M0, M1, M2, M3, M5 |
| M8 | Hardening and publication | Security/reliability gates, documentation, release artifacts and public demo | M0–M7 |

Milestones are ordered by dependency, not by calendar estimate. A milestone is complete only when its exit criteria and automated checks pass; a merged PR or a working happy path alone is insufficient.

## 3. Milestone details

### M0 — Foundations and evidence model

**Objective:** establish the package structure and stable internal vocabulary on which all later capabilities depend.

**Implementation scope**
- Create the Python 3.12+ package, development environment, dependency lock strategy and test layout.
- Define typed domain objects for artifact subjects, digests, evidence documents, evidence subjects, provenance claims, verification findings, policies, assessments and reports.
- Define stable identifiers, status enums, structured error codes and a versioned JSON report schema.
- Establish fixture conventions for valid, invalid, missing, unsupported and adversarial inputs.
- Define canonical serialization and deterministic ordering rules. Volatile run metadata must be isolated from the canonical assessment payload.
- Add a small set of representative Python wheel/generic-blob fixtures without making wheel parsing a prerequisite for the generic artifact model.

**Exit criteria**
- A clean environment can install the package and run the test suite.
- Domain types reject invalid required fields and normalize supported digest representations.
- A minimal assessment can be serialized and validated against the versioned report contract.
- Repeated serialization of the same normalized model produces byte-identical canonical JSON.
- Tests cover every result status and stable error-code behavior.

### M1 — Artifact integrity

**Objective:** establish the artifact as the cryptographic subject of the entire assessment.

**Implementation scope**
- Hash local artifact bytes using SHA-256 with bounded streaming reads.
- Normalize algorithm identifiers and hexadecimal digest representation; reject malformed or unsupported digests.
- Support an explicitly supplied digest when artifact bytes are unavailable, while marking the source and assurance limitation.
- Compare evidence subject digests to the computed or explicitly supplied artifact digest.
- Preserve per-evidence binding results; filenames and package names must never substitute for digest equality.

**Exit criteria**
- SHA-256 passes published known-answer test vectors, including empty input and multi-chunk files.
- Correct, mismatched, missing and malformed digest fixtures produce the expected distinct outcomes.
- Large-file hashing does not require loading the entire artifact into memory.
- A subject mismatch cannot be converted into a match by display metadata or policy configuration.
- Reports identify whether the artifact digest was computed from bytes or supplied by the caller.

### M2 — SBOM parsers: SPDX and CycloneDX

**Objective:** ingest useful SBOM evidence without claiming universal standard conformance.

**Implementation scope**
- Select and pin maintained parser dependencies for the documented SPDX and CycloneDX versions.
- Implement adapters that normalize supported documents into internal evidence and component summaries.
- Extract subject/package identity and supported checksums only from documented format locations.
- Record source format, version, parser version, validation findings and unsupported constructs.
- Define behavior for duplicate identifiers, malformed references, absent checksums and unsupported versions.

**Exit criteria**
- Positive fixtures cover each supported format/version and supported subject-digest location.
- Negative fixtures cover malformed JSON, invalid schema fields, invalid checksums, missing subjects and unsupported versions.
- Parser exceptions are mapped to stable structured findings; malformed input never produces an uncaught application crash.
- Unsupported or ignored fields are visible in diagnostics and are never silently treated as validated.
- The supported-format matrix and parser limitations are documented.

### M3 — Provenance: in-toto and SLSA

**Objective:** interpret supported build provenance and connect its subject and claims to the assessed artifact.

**Implementation scope**
- Parse supported in-toto Statement/envelope structures and the selected SLSA provenance predicate subset.
- Normalize subject digests, predicate type, builder identity, build type, materials and relevant metadata.
- Preserve the original evidence reference and source locations needed for explanations, subject to report-size and privacy limits.
- Distinguish structural validity, supported predicate semantics and artifact binding.
- Treat builder and source claims as untrusted until the applicable authenticity checks pass.

**Exit criteria**
- Valid supported statements normalize into the domain model and bind to the exact artifact digest.
- Wrong-subject, absent-subject, unsupported-predicate and malformed-envelope fixtures produce distinct outcomes.
- Builder identity claims alone never produce a cryptographically verified status.
- Parser and predicate support are documented with versioned fixtures.

### M4 — Native cryptographic verification: Sigstore

**Objective:** verify supported signatures and attestations using maintained native libraries and explicit trust policy.

**Implementation scope**
- Select supported Sigstore bundle/signature profiles and pin the verifier library/version.
- Define a trust configuration model for expected signer identity, issuer and applicable trust roots.
- Verify signed payload/subject binding independently from SBOM/provenance structural parsing.
- Record verifier version, trust configuration identifier, identity/issuer results and any transparency-log or trust-root checks actually performed.
- Define offline behavior: if required trust material is unavailable, return an explicit unknown/error/unsupported result rather than accepting the signature.
- Keep network retrieval disabled by default; any later opt-in retrieval must be bounded and auditable.

**Exit criteria**
- Valid supported fixtures pass only with matching configured identity and issuer constraints.
- Invalid signature, wrong identity, wrong issuer, wrong subject, missing trust material and unsupported bundle fixtures fail or remain indeterminate according to documented semantics.
- No positive verification is possible from unsigned identity fields or a demo fixture.
- Tests prove fail-closed behavior when required trust checks cannot complete.
- Documentation states exactly which cryptographic and transparency checks are performed; no broader claim is made.

### M5 — Declarative policy engine

**Objective:** turn independent evidence findings into a deterministic, explainable decision.

**Implementation scope**
- Implement a small versioned declarative policy schema; policies are data, never executable code.
- Add rules for required evidence, supported-format validation, artifact subject binding, required provenance and configured native signature identity/issuer.
- Define severity and handling for failed, missing, unknown, unsupported and not-applicable findings.
- Keep policy evaluation pure and separate from parsers and cryptographic verification.
- Include stable rule identifiers, explanations, evidence references and an overall policy result.

**Exit criteria**
- Each rule has a stable ID, outcome and non-empty explanation.
- Missing or unsupported evidence is never silently mapped to passed/verified.
- A failed subject-binding or required cryptographic check cannot be overridden by a weaker unrelated finding.
- Same normalized findings and policy version yield identical canonical policy results.
- Unit, contract and scenario tests cover pass, fail, missing, unknown, unsupported and not-applicable cases.

### M6 — CLI and optional local API

**Objective:** expose the native assessment core for maintainers and CI without creating a mandatory hosted service.

**Implementation scope**
- Implement CLI commands for artifact assessment, evidence inputs, policy/trust configuration and JSON/human-readable report output.
- Define stable process exit codes for policy pass, policy failure, invalid input/configuration and operational error.
- Implement a thin optional FastAPI local API only where it materially supports the local React application or automation.
- Validate API request envelopes and enforce the documented file/count/aggregate limits before processing.
- Reuse the same application services and report schema as the CLI; do not fork domain behavior.
- Bind the API to loopback by default and apply restrictive CORS and local-origin protections.

**Exit criteria**
- A clean machine can install and run the CLI using documented instructions.
- CLI integration tests exercise successful, failed-policy, missing-evidence and malformed-input cases.
- Exit codes and JSON output are stable and documented.
- API contract tests validate request/response schemas, status codes and structured error bodies.
- CLI and API produce equivalent canonical assessments for equivalent inputs.
- No remote hosted backend, account or API key is required for local use.

### M7 — GitHub Pages interactive playground

**Objective:** let a repository visitor explore the product immediately without credentials while being honest about browser capabilities.

**Implementation scope**
- Build the TypeScript/React/Vite static application and publish it through GitHub Pages.
- Include clearly labeled valid, digest-mismatch and incomplete-evidence sample scenarios.
- Allow visitors to select a small local artifact or enter sample bytes, paste/upload supported JSON evidence, and edit constrained policy controls.
- Perform real browser-side SHA-256 with Web Crypto, bounded supported-subset validation, subject matching and deterministic demo-policy evaluation.
- Display per-check explanations and an evidence graph; expose execution mode and capability limitations in the UI and exported report.
- Provide downloadable JSON reports with an explicit browser-demo execution mode.
- Mark all signature/trust-root demonstrations as simulated or not checked. Never claim native Sigstore verification in the browser.
- Cache only the static assets needed for the documented offline experience; never upload visitor files or require a network service for the core demo.

**Exit criteria**
- The public Pages URL loads over HTTPS and the core journey works without login, API key or backend.
- Browser E2E tests prove that changing artifact bytes changes the computed digest and changing evidence subject digests changes binding/policy results.
- A visitor can export a valid, versioned JSON report.
- Tests assert that browser reports identify demo execution mode and cannot claim native cryptographic verification.
- Offline tests pass after initial asset load for the supported core workflow.
- Keyboard navigation, visible focus, labels, contrast and responsive layouts meet the documented accessibility baseline.

### M8 — Hardening, release and publication

**Objective:** make the first release safe to evaluate, reproducible to maintain and credible as a public portfolio project.

**Implementation scope**
- Add parser fuzz/property tests, adversarial fixtures, resource-limit tests and dependency/security checks.
- Review filesystem path handling, local API origin protections, temporary-file cleanup, logging/redaction and trust configuration.
- Add full CI for formatting, lint, type checks, unit/integration/contract tests, browser E2E, documentation and static build.
- Verify dependency pinning, least-privilege GitHub Actions permissions and release provenance where feasible.
- Publish installation, supported-format, trust configuration, limitations, threat model and contributor documentation.
- Build the static Pages artifact with an explicit repository subpath, upload only the frontend distribution and deploy through the GitHub Pages Actions environment; keep the Vite base path configurable and verify production asset URLs in Playwright.
- Prepare tagged release, sample evidence corpus and public GitHub Pages demo.

**Exit criteria**
- All required CI jobs pass on the release candidate.
- Security tests cover malformed and oversized inputs, path traversal attempts where relevant, and fail-closed trust behavior.
- No secrets or artifact contents appear in logs or committed fixtures.
- A clean checkout can reproduce documented build/test commands.
- Static site build and deployed Pages smoke test pass.
- Release notes enumerate supported versions, known limitations and breaking report-schema changes.

## 4. Cross-cutting quality gates

These gates apply throughout the roadmap, not only at M8.

| Area | Measurable requirement | CI verification |
|---|---|---|
| Digest correctness | 100% of published SHA-256 known-answer fixtures pass | Unit tests and known-answer vectors |
| Evidence binding | All valid, mismatched, missing and malformed subject fixtures classified correctly | Parser/assessment integration tests |
| Trust semantics | No identity claim or unsupported signature path can yield native verified status | Negative verifier tests |
| Result vocabulary | Missing, unknown, unsupported, failed and error remain distinct in serialized reports | Schema and contract tests |
| Determinism | Equivalent normalized inputs/configuration produce byte-identical canonical assessment payloads | Repeat-run and golden-file tests |
| Policy explainability | Every evaluated rule has stable ID, status and non-empty explanation | Policy contract tests |
| Parser robustness | Malformed inputs produce bounded structured errors, not uncaught crashes | Negative, fuzz and property tests |
| Resource limits | Oversized inputs and excessive document counts are rejected before unbounded processing | Boundary tests at and above each configured limit |
| CLI/API parity | Equivalent native inputs produce equivalent canonical assessment results | Cross-entrypoint contract tests |
| Browser truthfulness | Demo reports declare browser mode and do not claim native signature verification | Browser E2E and report-schema assertions |
| No-credentials demo | Main playground flow works without secrets or backend access | Clean-environment browser E2E |
| Offline behavior | Core demo remains usable after static assets are cached | Offline browser test |
| Accessibility | Core flow is keyboard-operable and controls have accessible names and focus states | axe checks plus keyboard E2E |
| Documentation | Supported formats, trust assumptions, limits and setup instructions are present | Required-section and Markdown/link checks |

Thresholds that depend on measured performance (for example parser throughput) should be set only after representative fixtures and a repeatable CI runner benchmark exist. Do not publish arbitrary performance claims before measurement.

## 4A. Normative non-functional and CI acceptance baseline

The detailed measurable requirements, boundary values, test taxonomy and CI contracts are maintained in [QUALITY_GATES.md](QUALITY_GATES.md). That document is normative for implementation acceptance and must be updated together with the CI workflow whenever tool names, workspace paths, limits or report contracts change.

At minimum, every pull request must verify SHA-256 known-answer vectors, digest/subject mismatch behavior, canonical report determinism, JSON report and policy contracts, adapter negative fixtures, parser resource limits, fail-closed trust scenarios, CLI/API parity where applicable, and browser demo execution-mode honesty. Extended fuzzing and benchmark trend analysis may run on a schedule, but a bounded adversarial corpus remains mandatory on every pull request.

No milestone may be marked complete solely because its happy path works; its acceptance evidence in Sections 3 and 10 of [QUALITY_GATES.md](QUALITY_GATES.md) must be satisfied.

## 5. Release gates and versioning

### Internal milestone gates

A milestone may be marked complete only when:
- its exit criteria are checked against committed tests or reproducible manual evidence;
- its report/API/schema changes are versioned and documented;
- positive and negative fixtures are included;
- relevant security and privacy implications are reviewed;
- dependent milestones can consume its documented contract without undocumented assumptions.

### MVP release gate

The first public MVP is releasable only when M0–M8 are complete and the end-to-end vertical slice works:

1. A user supplies one artifact and supported evidence.
2. SupplyLens computes or explicitly records the artifact digest.
3. SBOM and provenance evidence are parsed within the published support matrix.
4. Evidence subjects are matched to the exact artifact.
5. Native signature verification is performed only for supported Sigstore material and explicit trust configuration.
6. A declarative policy evaluates the findings and explains its decision.
7. CLI and JSON report expose the same native assessment.
8. The Pages playground demonstrates real browser-side hashing, evidence matching and policy evaluation while labeling native cryptographic checks as unavailable/simulated.

The MVP must not be released with a misleading “trusted/safe” summary that hides missing evidence, unsupported formats or incomplete trust checks.

### Compatibility and change management

- Version the JSON report and policy schemas independently from the application version.
- Treat changes to status semantics, required report fields, digest normalization or policy evaluation as contract changes requiring migration notes and fixtures.
- Pin parser/verifier dependency versions and update the supported-format matrix when upgrading them.
- Keep golden fixtures for prior supported report versions where backward compatibility is promised.
- Deprecate formats and fields explicitly; do not silently reinterpret old evidence.

## 6. Risks and scope controls

| Risk | Control |
|---|---|
| Standards support expands beyond solo-MVP capacity | Publish a narrow support matrix; add formats only with fixtures and an adapter |
| Cryptographic verification becomes a bespoke security project | Delegate cryptography and certificate validation to established libraries |
| Browser demo overstates assurance | Enforce execution-mode metadata, explicit labels and tests against native-verified claims |
| UI and Python behavior drift | Share versioned contracts and conformance fixtures; keep native verification authoritative |
| Large or malicious inputs exhaust resources | Stream, cap, timeout and fuzz parser boundaries |
| Users interpret policy pass as software safety | Keep the product language artifact/evidence-specific and document residual risk |
| Optional API becomes an accidental SaaS dependency | Keep CLI/library fully usable without API; bind local API to loopback |
| Roadmap becomes calendar-driven rather than evidence-driven | Use exit criteria and CI gates; do not mark milestones complete based only on elapsed time |

## 7. Explicitly deferred work

The following are not prerequisites for the first MVP unless new evidence changes the product decision:

- OCI registry and container-image integration.
- Broad vulnerability intelligence, CVE enrichment or exploitability scoring.
- Malware scanning, sandboxing or source-code security review.
- SBOM or provenance generation and artifact signing.
- Hosted multi-tenant service, accounts, telemetry or mandatory cloud storage.
- Universal support for all SPDX, CycloneDX, SLSA, in-toto or Sigstore versions and extensions.
- Organization-wide policy management, shared trust services and enterprise governance workflows.
- GitHub Action distribution and additional CI-provider integrations.
- SARIF or other secondary report formats without a concrete consumer requirement.

These may be reconsidered after the MVP demonstrates correctness and usefulness; they must not displace the core artifact-evidence-policy workflow.

## 8. Traceability to the product specification

| Product requirement | Roadmap milestone(s) |
|---|---|
| Exact artifact identity and SHA-256 integrity | M0, M1 |
| SPDX and CycloneDX evidence | M2 |
| SLSA and in-toto provenance | M3 |
| Explicit Sigstore identity/issuer trust | M4 |
| Explainable declarative policy | M5 |
| Local library, CLI and optional API | M0, M6 |
| Deterministic JSON reports | M0, M5, M6 |
| No-credentials, visitor-controlled Pages demo | M1, M2, M3, M5, M7 |
| Honest real-vs-simulated boundary | M4, M7 |
| Security, reliability and operational readiness | All milestones, especially M8 |

---

*This roadmap is an implementation sequence, not a claim that any milestone has already been delivered. Completion must be demonstrated by the stated tests and acceptance evidence.*
