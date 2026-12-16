# SupplyLens — Execution Boundary and Demo Playground

**Status:** Implemented capability boundary and roadmap notes  
**Related documents:** [Product specification](PRODUCT_SPEC.md), [Technical architecture](ARCHITECTURE.md)  
**Scope:** Define which results are genuinely computed, which require native cryptographic verification, and which are illustrative in the GitHub Pages playground.

## 1. Purpose and non-negotiable trust boundary

SupplyLens has two execution environments with deliberately different capabilities:

1. **Python package (current implementation):** provides an in-memory domain/application pipeline, supported-subset evidence adapters, digest-value normalization/correlation, deterministic policy evaluation and report serialization. It does not currently hash artifact files or implement a Sigstore verifier. The CLI currently exposes only `--version` and `info`; an operational local HTTP API is not implemented.
2. **Static browser execution (GitHub Pages):** performs real SHA-256 hashing with Web Crypto, supported-subset JSON checks, evidence-to-artifact digest matching and deterministic demo-policy evaluation on visitor-controlled inputs. It does not perform native Sigstore trust verification. The current signature controls are illustrative UI state only and do not participate in the assessment.

The interface and report must make the execution mode visible. A result from the browser demo must never be mistaken for a native cryptographic verification.

### Trust labels

Use these labels consistently in UI, report metadata and documentation:

- **Computed locally:** derived by SupplyLens from bytes or input fields in the current runtime.
- **Validated (supported subset):** checked against the documented subset/schema and semantic constraints.
- **Matched:** evidence subject digest equals the digest computed for the selected artifact.
- **Cryptographically verified (native):** verified by the native backend/CLI using supported Sigstore libraries and explicit trust configuration.
- **Simulated (demo only):** illustrative result that is not a cryptographic verification.
- **Not checked / unsupported:** the feature is outside the runtime's supported capability or required input is unavailable.

Do not use the unqualified word "verified" for a browser demo signature result.

## 2. Execution capability matrix

| Capability | Browser playground (current) | Python package (current) | CLI / local API (current) |
|---|---|---|---|
| Read visitor-selected artifact bytes | **Yes**, local File API or editable UTF-8 text | No artifact-file adapter in the current pipeline | CLI has no assessment command; no local API |
| Compute SHA-256 from artifact bytes | **Yes**, Web Crypto `crypto.subtle.digest` | No; the domain `Digest` value object validates/normalizes a supplied digest and does not hash bytes | Not available |
| Parse and validate evidence JSON | **Yes**, limited TypeScript demo subset | **Yes**, supported Python SPDX/CycloneDX/in-toto/SLSA adapters | No assessment entry point |
| Bind evidence subject to artifact | **Yes**, compares extracted evidence SHA-256 to the digest computed from the actual browser artifact bytes | **Yes**, correlates normalized digest values supplied in the in-memory assessment payload; does not establish that a digest came from the artifact bytes | Not available |
| Evaluate declarative policy | **Yes**, constrained browser policy evaluator over browser findings | **Yes**, pure deterministic policy evaluator over normalized facts | No assessment command/API |
| Native signature or certificate-chain verification | **No** | **Not implemented** | **Not available** |
| Authenticate signer identity / issuer | **No**; editable identity is illustrative text only | **Not implemented** | **Not available** |
| Verify transparency-log inclusion / trusted roots | **No** | **Not implemented** | **Not available** |
| Fetch registries, trust roots or remote evidence | No; assessment uses current browser inputs | No network verifier in current implementation | No service exists |
| Export assessment JSON | **Yes**, browser-demo report explicitly says crypto was not performed | Report serialization library exists for normalized domain assessments | No CLI report command/API |

A feature marked "Yes" is still subject to the supported-format matrix and input limits. The demo subset must not be presented as complete conformance to a standard.


## 2.1 What is implemented in this repository revision

The table above describes the code that exists today, not the intended end-state architecture. The following details are deliberately explicit so that a static demo or a Python domain object is not mistaken for an end-to-end native verifier.

### Browser engine: real operations

The browser workbench calls `assessBrowserInputWithTrace()` from `apps/web/src/features/playground/engine.ts`. For each run it:

1. Reads the selected local `File` with `File.arrayBuffer()`, or encodes the editable artifact text as UTF-8 bytes.
2. Computes SHA-256 from those bytes using the browser Web Crypto API (`crypto.subtle.digest`).
3. Parses the supplied SBOM and provenance JSON and checks only the explicitly implemented TypeScript subset.
4. Extracts supported SHA-256 subject values and compares them with the digest computed in step 2.
5. Evaluates the constrained policy rules against those computed evidence findings.
6. Builds a browser-demo report and ordered execution trace from that same run.

The current interactive evidence inputs are one CycloneDX SBOM editor and one SLSA/in-toto provenance editor. The generated payments-api examples are educational fixtures: names, component metadata, builder URL, build type, serial number and provenance claims are representative placeholders, not evidence from a real build or publisher. Their subject digest is calculated for the current sample bytes so visitors can exercise genuine digest matching. The digest-mismatch scenario deliberately inserts a fixed incorrect digest. Editing a fixture does not turn its claims into authenticated facts.

The browser enforces a 25 MB artifact limit, a 2 MB per-evidence-document limit, a 256 KB policy limit, and a maximum of 100 policy rules. The current workspace supplies at most two evidence documents (SBOM and provenance); the engine also has a 100-document boundary. Web Crypto must be available in the browser context. If it is unavailable or fails, the assessment reports an error; no fallback or fabricated digest is used.

### Python package: real operations and current gaps

The Python package currently provides:
- immutable domain values and validation for artifact/evidence/policy facts;
- supported-subset JSON adapters for SPDX 2.3, CycloneDX 1.5/1.6 and supported in-toto/SLSA provenance structures;
- digest normalization and comparison between supplied artifact and evidence digest values;
- deterministic in-memory processing transitions and policy evaluation;
- versioned report projection and canonical JSON serialization.

Important distinction: the current Python `Digest` value object validates a digest string; it does not calculate a digest from file bytes. The current application pipeline accepts normalized mappings containing digest values and correlates them. It is not yet a file-reading artifact assessment service. The Python evidence adapters mark authenticity as `not_evaluated`; they do not verify signatures.

The current CLI only provides `--version` and `info`. It does not expose an `assess` command. There is no implemented local HTTP API, remote verifier service, hosted backend, database, registry integration or trust-root retrieval service in this revision.

### Signature demonstration: UI only

The controls labelled “Show simulated signature status”, “Demo signer identity” and “Simulated bundle state” are teaching controls. Their values are not evidence documents, are not passed to the browser assessment engine, do not alter policy results, and are not included as cryptographic findings in the current report. The adjacent boundary explanation is authoritative: signature presence, signer identity and bundle state are illustrative only.

No browser operation verifies a signature, certificate chain, Fulcio identity, issuer, Rekor inclusion proof, checkpoint or trusted root. The current Python package also has no implemented Sigstore verifier or verifier dependency. Therefore **native cryptographic verification is not currently available in this repository revision**; it is an architectural target, not a feature visitors can invoke today.

## 3. Browser playground: actual computation

### 3.1 Artifact digest

- Visitor selects a local file or enters sample bytes/text in an editor.
- The browser reads the selected bytes via the File API and computes SHA-256 with `crypto.subtle.digest("SHA-256", bytes)`.
- The digest displayed in the UI is the computed digest, not a visitor-supplied claim.
- Compare the computed artifact digest with SHA-256 subject values extracted from the supplied supported evidence.
- The artifact bytes remain in browser memory; do not upload them to a server.
- Enforce a documented maximum file size and handle unsupported browser crypto contexts gracefully.

### 3.2 Evidence parsing and validation

The current browser workbench accepts JSON evidence in text editors and validates only the explicitly supported demo subset. Local file selection is currently provided for the artifact, not for SBOM or provenance documents.

Current browser workbench inputs:

- A compact CycloneDX 1.5 SBOM example (component metadata and SHA-256 subject digest).
- An in-toto Statement v1 with the SLSA provenance v1 predicate subset.
- A constrained SupplyLens policy document. The browser evaluator currently supports `evidence.required`, `digest.match`, `schema.valid`, `provenance.present` and `issuer.identity`; the issuer rule deliberately returns `unknown` because no identity is authenticated.

SPDX 2.3 is supported by the Python evidence adapter, but it is not currently exposed as an interactive browser input.

The execution trace and assessment report expose the detected evidence format, supported-subset validation status, subject-binding status and available diagnostic codes. The current UI does not provide a complete field-by-field schema diff or a listing of every ignored field.

A successful JSON parse is not a successful schema validation. A valid document is not automatically bound to the selected artifact.

### 3.3 Evidence-to-artifact binding

- Extract subject digests only from supported, documented locations.
- Normalize algorithm names and hexadecimal representation.
- Compare the evidence digest with the digest computed from the selected artifact bytes.
- Show `matched`, `mismatch`, `missing` or `unsupported` distinctly.
- Do not use filenames, package names, labels or visitor-provided digest values as substitutes for a digest match.
- A mismatched subject must remain a failed binding finding and must not be overridden by policy UI defaults.

### 3.4 Policy evaluation

The browser demo evaluates a deliberately small, declarative, non-executable policy language. Example rules:

- require a computed SHA-256 digest;
- require at least one supported SBOM;
- require the SBOM subject to match the artifact;
- require supported provenance;
- require provenance subject to match the artifact;
- require a native signature verification (which the browser cannot satisfy);
- optionally treat unsupported evidence as indeterminate or blocking.

The visitor can edit the policy through constrained controls and/or a JSON editor. Do not evaluate JavaScript, Python, templates, expressions, plugins or arbitrary code from visitor input.

Policy outcomes are computed from the actual current findings. Missing evidence is not silently treated as success. The policy evaluator must preserve the difference between `failed`, `missing`, `unknown`, `unsupported` and `not_applicable`.

## 4. Simulated signature scenarios (design target; current controls are UI-only)

The playground may teach the native verification workflow using pre-authored, clearly labeled scenarios:

1. **Illustrative valid-looking bundle:** show what a native successful verification report might contain, but label the result "SIMULATED — not cryptographically verified in this browser demo".
2. **Identity mismatch:** show a simulated policy failure when the claimed signer identity differs from the configured expected identity.
3. **Issuer mismatch / missing trust material:** show a simulated indeterminate or failed native check, clearly stating that no certificate chain or trust root was checked in the browser.
4. **Malformed or unsupported bundle:** perform real JSON/shape validation where supported, but do not infer cryptographic validity from its structure.

Simulation rules:

- Scenario data is fixed, local fixture data; it is not generated by trusting visitor-supplied signer fields.
- A visitor may change the expected identity/issuer to see how a policy would respond to a *claimed* identity, but the result remains simulated.
- The demo must not display a green "signature verified" badge or the native `verified` status.
- Use an explicit status such as `simulated` / `not_checked` in the playground report.
- Exported report metadata must include `execution_mode: "browser_demo"`, `cryptographic_verification: "not_performed"` and a list of simulated findings.
- The report must include a limitation statement adjacent to every simulated signature outcome.

The browser demo does not validate Sigstore certificate chains, Fulcio identity claims, Rekor inclusion proofs, trusted root metadata or bundle signatures. These are native-backend/CLI responsibilities for supported profiles and explicit trust settings.

## 5. Interactive playground UX

### 5.1 Main layout

The page should be a focused workbench rather than a static product landing page:

- **Left / input panel:** artifact selector or byte editor; evidence tabs for SBOM, provenance and signature scenario; policy editor.
- **Center / analysis panel:** digest computation, document validation, subject-binding results and evidence relationship graph.
- **Right / result panel:** policy decision, per-rule explanations, capability labels and JSON export.
- **Scenario controls:** load a sample fixture, deliberately break a digest, remove required evidence, switch policy requirements and select a simulated signature scenario.
- **Reset:** restore a known deterministic sample state.

At narrow viewports, stack panels in this order: artifact and evidence inputs, analysis findings, policy/result. Keep the primary action and export accessible without horizontal scrolling.

### 5.2 Visitor-controlled inputs

The playground must not be a canned animation. A visitor can materially change the assessment by:

- selecting a local artifact file or editing sample bytes;
- pasting or editing SBOM JSON;
- pasting or editing provenance JSON;
- selecting a signature teaching scenario;
- changing expected signer/issuer claims for the simulated scenario;
- editing supported policy rules;
- removing or adding supported evidence documents.

Every change that affects a finding must trigger a new deterministic assessment. Clearly indicate when input is invalid and preserve the visitor's text so it can be corrected. Provide a one-click reset to a working example.

### 5.3 Guided scenarios

Ship at least these bundled scenarios:

| Scenario | Visitor action | Expected computed learning outcome |
|---|---|---|
| All evidence aligned | Load baseline fixture | Artifact digest computed; supported SBOM/provenance subjects match; demo policy passes only rules it can genuinely evaluate |
| Tampered artifact | Change one byte | Computed digest changes; evidence subject binding fails |
| Wrong SBOM subject | Edit subject digest | SBOM parses but binding mismatches |
| Missing provenance | Remove provenance | Required provenance rule is missing/failed, not passed |
| Unsupported format | Paste an unknown predicate/format | Parser reports unsupported rather than guessing |
| Signature teaching example | Select a simulated scenario | UI explains native verification steps without claiming browser verification |

### 5.4 Report export

A "Download JSON report" action exports the exact current playground state and findings. The browser report is a distinct schema/profile from the native assessment report or uses the same top-level envelope with an explicit execution-mode discriminator.

Required browser report metadata:

```json
{
  "schema_version": "1",
  "tool": { "name": "supplylens", "mode": "browser-demo" },
  "execution": {
    "execution_mode": "browser_demo",
    "artifact_digest": "computed",
    "evidence_validation": "supported_subset",
    "cryptographic_verification": "not_performed"
  },
  "limitations": [
    "This report was produced by the browser demo.",
    "Sigstore cryptographic verification was not performed.",
    "Any signature scenario results are simulated."
  ],
  "assessment": {
    "subject": {},
    "evidence": [],
    "checks": [],
    "policy": { "rules": [] }
  }
}
```

The example is illustrative; the final JSON Schema must define the exact shape. Include the computed digest, evidence parse/validation/binding statuses, policy and per-rule explanations, scenario/simulation flags, supported-subset limitations and a timestamp only if the product accepts non-deterministic metadata. Do not include raw artifact bytes by default. Do not include secrets or claim a native verification.

## 6. Future native verifier: cryptographic verification boundary (not implemented)

The following is the intended native-verifier design, not an available feature in the current repository revision. No native Sigstore verifier, assessment CLI command or local API is implemented yet.

### Native verification responsibilities

- Parse supported Sigstore bundle profiles using maintained, established libraries.
- Verify signatures over the correct artifact/statement payload according to the supported profile.
- Validate certificate chains against explicitly configured/accepted trust roots and relevant validity constraints.
- Verify expected signer identity and issuer constraints; identity matching must be exact or use a documented, narrowly scoped matcher.
- Validate transparency-log inclusion and checkpoint/proof data where required and supported by the selected profile.
- Bind the verified signature/attestation to the exact artifact digest and relevant statement subject.
- Report each verification dimension separately: payload/signature, certificate/trust, identity/issuer, transparency evidence, subject binding.
- Return `verified` only when all required cryptographic checks for the selected supported profile pass.

### Native verification limitations

- Unsupported bundle versions, predicate types, algorithms, identity providers or trust profiles return `unsupported` or `unknown`, not success.
- Missing trust material or unavailable required online trust data cannot be silently ignored.
- Network-dependent verification is opt-in and must record what was fetched, from where, and whether it was required.
- A successful signature proves only the defined cryptographic and identity claims under the selected trust configuration; it does not prove that the artifact is vulnerability-free or benign.
- SupplyLens does not mint certificates, sign content, create transparency-log entries or act as a certificate authority.

### Native verification result shape

A native signature check should expose separate fields such as:

- `signature_integrity`: passed / failed / unknown;
- `certificate_trust`: passed / failed / missing / unknown;
- `identity_match`: passed / failed / missing;
- `issuer_match`: passed / failed / missing;
- `transparency_evidence`: passed / failed / missing / not_applicable / unsupported;
- `subject_binding`: passed / failed / missing;
- `overall_status`: verified / failed / unknown / unsupported / error;
- `trust_profile_id` and verifier/library version.

Do not collapse these into one opaque boolean.

## 7. Data flow and runtime boundary

```mermaid
flowchart TD
    Visitor[Visitor input: bytes + JSON + policy] --> Browser[Browser demo engine]
    Browser --> SHA[Web Crypto SHA-256]
    Browser --> JSON[Supported-subset parsers and validators]
    SHA --> Bind[Digest subject binding]
    JSON --> Bind
    Bind --> Policy[Deterministic demo policy evaluator]
    Policy --> Report[Browser-demo JSON report]
    Report --> Download[Download locally]
    NativeUser[Local user / CI] --> CLI[Python CLI]
    NativeUser --> API[Optional loopback API]
    CLI --> Core[Shared Python core]
    API --> Core
    Core --> Parse[Native evidence adapters]
    Core --> Crypto[Sigstore libraries + explicit trust]
    Parse --> NativePolicy[Native policy evaluator]
    Crypto --> NativePolicy
    NativePolicy --> NativeReport[Native JSON report]
```

There is no arrow from the browser playground to the native API in the default Pages workflow. The browser demo is self-contained and cannot delegate cryptographic verification to a hidden hosted service.

## 8. Report compatibility and provenance of results (contract requirements)

Every report must identify its execution environment and capability boundary. The browser report currently declares `execution_mode: "browser_demo"` and `cryptographic_verification: "not_performed"`.

- Planned native report: `execution_mode: "native"`, tool version, report schema version, policy version, verifier/library version and trust profile reference (not secret contents). The current CLI does not produce native assessment reports.
- Browser report: `execution_mode: "browser_demo"`, `cryptographic_verification: "not_performed"` and supported-subset limitations. The current signature-demo controls are UI-only and are not serialized as findings or simulation flags.
- Reports must not be interchangeable without retaining this discriminator.
- A downstream consumer must be able to reject browser-demo reports where native verification is required.
- Never represent a simulated finding as a native `verified` check.

## 9. Privacy, safety and resource constraints

- Artifact bytes and pasted evidence remain in browser memory; no upload, telemetry or analytics is required for the playground.
- No API keys, account, backend or user-provided credentials are needed.
- Enforce file size, text length, JSON nesting, evidence count and component-count limits.
- Do not evaluate arbitrary code in policy or evidence input.
- Escape untrusted strings in UI; render evidence as text, never raw HTML.
- Export only normalized findings and metadata by default; raw input inclusion must be an explicit opt-in if ever added.
- Do not store visitor inputs in localStorage by default.
- Use bundled fixtures and avoid external scripts/CDNs in the critical execution path.
- If Web Crypto is unavailable, show an actionable unsupported-runtime message; never substitute an unverified digest.

## 10. Automated browser validation and screenshot evidence

The repository runs the production Vite build under the configured `/supplylens-preview/` base path before launching Playwright. The browser workflow checks:

- keyboard reachability of the skip link and accessible names for the form controls;
- keyboard activation of scenario selection, execution-stage navigation and trace reset;
- axe-core WCAG 2.0/2.1 A/AA rules on the rendered assessment view at 320, 375, 430, 768, 1024 and 1440 CSS pixels;
- horizontal overflow at each of those viewport widths;
- the complete visitor journey, report export, malformed and missing evidence, replay determinism, and local-only operation;
- continued assessment and JSON export after the already-loaded page is switched offline.

Each viewport test writes a full-page PNG to Playwright's `test-results` output directory. The `Browser accessibility and responsive checks` GitHub Actions job uploads `test-results/` and `playwright-report/` as the `playground-browser-evidence` artifact (14-day retention), including screenshots and failure diagnostics. Screenshots are generated from the production build on every CI run rather than committed as brittle binary snapshots.

The `Application quality gates` job runs `npm run check`, which includes formatting checks, lint, Python and TypeScript type checks, Vitest/Pytest and production builds. The accessibility job separately installs pinned Playwright and axe dependencies, installs Chromium and executes `apps/web/playwright.config.ts`.

## 11. Acceptance criteria

The playground design is ready for implementation when all criteria below can be verified:

- [ ] A visitor can select a local file or edit sample bytes and the browser computes the actual SHA-256 digest.
- [ ] A one-byte artifact change changes the digest and invalidates matching evidence subjects.
- [ ] A visitor can edit/paste SBOM and provenance JSON; malformed, unsupported and supported-subset-valid inputs are distinguished.
- [ ] Evidence binding uses the computed artifact digest, not a filename or caller-provided digest alone.
- [ ] A visitor can modify policy rules and observe updated per-rule results and explanations.
- [ ] Missing evidence never silently passes a required rule.
- [ ] Signature scenarios are labeled simulated and never show native cryptographic `verified`.
- [ ] The UI clearly states that native Sigstore verification is not implemented in the current repository revision; any future verifier must be a separate, explicitly configured capability.
- [ ] The visitor can export the current assessment as JSON with execution mode and limitations.
- [ ] Core demo operation requires no API key, account, backend or upload.
- [ ] No artifact/evidence content is sent over the network during the assessment.
- [ ] Input limits and malformed-input handling are tested.
- [ ] Browser and native reports cannot be confused because execution mode is explicit.

## 12. Implementation sequence

1. Define a shared, versioned demo report schema and reason-code vocabulary.
2. Implement browser SHA-256 and artifact input with limits.
3. Implement small pure TypeScript parsers/validators for the selected SBOM and provenance subsets.
4. Implement subject digest extraction and matching.
5. Implement a non-executable policy evaluator with unit tests.
6. Build React input panels, result explanations and evidence graph from engine outputs.
7. Add bundled scenarios and explicit simulated signature education.
8. Add JSON export and report-schema validation.
9. Add browser E2E tests for tampering, malformed inputs, policy edits, no-network behavior and export metadata.

Keep the browser engine's supported subset intentionally small. Native adapter capability must not be inferred from what the demo can parse.
