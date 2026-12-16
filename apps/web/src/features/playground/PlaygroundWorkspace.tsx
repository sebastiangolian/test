import { useCallback, useEffect, useRef, useState } from "react";
import {
  createScenarioConfiguration,
  parseScenarioConfiguration,
  serializeScenarioConfiguration,
  MAX_SCENARIO_FILE_BYTES,
} from "./scenario-configuration";
import { createScenarioDocuments, type Scenario } from "./scenarios";
import {
  assessBrowserInputWithTrace,
  type BrowserAssessment,
  type ExecutionTraceEvent,
  type PolicyRule,
} from "./engine";

const MAX_ARTIFACT_BYTES = 25_000_000;
const MAX_EVIDENCE_BYTES = 2_000_000;
const MAX_POLICY_BYTES = 256_000;
const MAX_EVIDENCE_DOCUMENTS = 100;
const MAX_POLICY_RULES = 100;
const DEFAULT_ARTIFACT_NAME = "payments-api-2.4.1.bin";
const DEFAULT_ARTIFACT_TEXT = [
  "SupplyLens demo release",
  "payment-service=payments-api",
  "version=2.4.1",
  "build=release",
].join("\n");

const DEFAULT_POLICY = {
  id: "release-baseline",
  version: "1",
  rules: [
    {
      id: "sbom-required",
      requirement: "evidence.required",
      parameters: { kind: "sbom" },
    },
    { id: "subject-bound", requirement: "digest.match" },
    { id: "provenance-required", requirement: "provenance.present" },
    {
      id: "issuer-configured",
      requirement: "issuer.identity",
      parameters: { issuer: "https://issuer.example" },
    },
  ],
} satisfies { id: string; version: string; rules: PolicyRule[] };

type SignatureDemo = {
  enabled: boolean;
  signer: string;
  outcome: "presented" | "missing" | "invalid";
};

function json(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

function policyText(): string {
  return json(DEFAULT_POLICY);
}

function assessmentErrorMessage(error: unknown): string {
  const message =
    error instanceof Error ? error.message : "Assessment could not be completed.";
  if (
    message.includes("WEB_CRYPTO_UNAVAILABLE") ||
    message.includes("WEB_CRYPTO_FAILED")
  ) {
    return "Web Crypto could not compute SHA-256 in this browser context. Check that the page is running in a secure context (HTTPS or localhost) and that browser cryptographic operations are available, then retry.";
  }
  if (
    message.includes("EVIDENCE_FORMAT_UNSUPPORTED") ||
    message.includes("EVIDENCE_VERSION_UNSUPPORTED") ||
    message.includes("INTOTO_PREDICATE_UNSUPPORTED")
  ) {
    return "The evidence format, version or predicate is not supported by this browser demo. No successful validation is claimed.";
  }
  if (
    message.includes("EVIDENCE_JSON_MALFORMED") ||
    message.includes("EVIDENCE_ROOT_NOT_OBJECT")
  ) {
    return "An evidence document contains invalid JSON or does not have a JSON object at its root.";
  }
  return message;
}

function parseJsonObject(
  source: string,
  label: string,
): Record<string, unknown> | null {
  if (!source.trim()) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(source) as unknown;
  } catch {
    throw new Error(`${label}: invalid JSON syntax.`);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`${label}: expected a single JSON object.`);
  }
  return parsed as Record<string, unknown>;
}

export function PlaygroundWorkspace() {
  const [scenario, setScenario] = useState<Scenario>("starter");
  const [scenarioRevision, setScenarioRevision] = useState(0);
  const [artifactName, setArtifactName] = useState(DEFAULT_ARTIFACT_NAME);
  const [artifactText, setArtifactText] = useState(DEFAULT_ARTIFACT_TEXT);
  const [artifactFile, setArtifactFile] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [sbomText, setSbomText] = useState("");
  const [provenanceText, setProvenanceText] = useState("");
  const [policySource, setPolicySource] = useState(policyText);
  const [signatureDemo, setSignatureDemo] = useState<SignatureDemo>({
    enabled: true,
    signer: "release-bot@example.invalid",
    outcome: "presented",
  });
  const [report, setReport] = useState<BrowserAssessment | null>(null);
  const [trace, setTrace] = useState<ExecutionTraceEvent[]>([]);
  const [selectedTraceSequence, setSelectedTraceSequence] = useState(1);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [transferMessage, setTransferMessage] = useState("");
  const [transferError, setTransferError] = useState("");
  const scenarioImportInputRef = useRef<HTMLInputElement>(null);
  const assessmentRunId = useRef(0);
  const scenarioLoadId = useRef(0);

  function invalidateReport() {
    assessmentRunId.current += 1;
    scenarioLoadId.current += 1;
    setBusy(true);
    setReport(null);
    setTrace([]);
    setSelectedTraceSequence(1);
    setError("");
  }

  async function applyScenario(next: Scenario) {
    const scenarioId = ++scenarioLoadId.current;
    assessmentRunId.current += 1;
    setBusy(true);
    setScenario(next);
    setArtifactName(DEFAULT_ARTIFACT_NAME);
    setArtifactText(DEFAULT_ARTIFACT_TEXT);
    setArtifactFile(null);
    setFileInputKey((key) => key + 1);
    setError("");
    setReport(null);
    setTrace([]);
    setSelectedTraceSequence(1);
    try {
      const documents = await createScenarioDocuments(next, DEFAULT_ARTIFACT_TEXT);
      if (scenarioId === scenarioLoadId.current) {
        setSbomText(documents.sbom);
        setProvenanceText(documents.provenance);
        setScenarioRevision((revision) => revision + 1);
      }
    } catch (caught) {
      if (scenarioId === scenarioLoadId.current) {
        setError(
          caught instanceof Error
            ? caught.message
            : "Could not prepare the selected scenario.",
        );
        setBusy(false);
      }
    }
  }

  const evaluateCurrentInput = useCallback(async () => {
    if (!artifactName.trim()) throw new Error("Enter an artifact name.");
    if (artifactName.length > 255)
      throw new Error("Artifact name must be 255 characters or fewer.");
    const artifactBytes = artifactFile
      ? await artifactFile.arrayBuffer()
      : new TextEncoder().encode(artifactText);
    if (artifactBytes.byteLength > MAX_ARTIFACT_BYTES) {
      throw new Error("Artifact exceeds the 25 MB size limit.");
    }

    const policyBytes = new TextEncoder().encode(policySource).byteLength;
    if (policyBytes > MAX_POLICY_BYTES)
      throw new Error("Policy exceeds the 256 KB size limit.");
    const policyValue = parseJsonObject(policySource, "Policy");
    if (!policyValue) throw new Error("A policy document is required.");
    if (
      typeof policyValue.id !== "string" ||
      typeof policyValue.version !== "string" ||
      !Array.isArray(policyValue.rules)
    ) {
      throw new Error(
        "Policy must contain string id and version fields and a rules array.",
      );
    }
    if (policyValue.rules.length === 0 || policyValue.rules.length > MAX_POLICY_RULES) {
      throw new Error("Policy must contain between 1 and 100 rules.");
    }
    const ruleIds = policyValue.rules.map((rule) =>
      typeof rule === "object" && rule !== null && "id" in rule ? rule.id : null,
    );
    if (
      ruleIds.some((id) => typeof id !== "string" || !id.trim()) ||
      new Set(ruleIds).size !== ruleIds.length
    ) {
      throw new Error("Every policy rule must have a unique, non-empty id.");
    }

    const evidence = [
      { id: "sbom-1", source: sbomText, label: "SBOM" },
      { id: "provenance-1", source: provenanceText, label: "Provenance" },
    ]
      .filter((item) => item.source.trim())
      .map((item) => {
        if (new TextEncoder().encode(item.source).byteLength > MAX_EVIDENCE_BYTES) {
          throw new Error(`${item.label} exceeds the 2 MB size limit.`);
        }
        parseJsonObject(item.source, item.label);
        return { id: item.id, json: item.source };
      });
    if (evidence.length > MAX_EVIDENCE_DOCUMENTS)
      throw new Error("The 100-document evidence limit was exceeded.");

    return assessBrowserInputWithTrace({
      artifactName: artifactName.trim(),
      artifactBytes,
      evidence,
      policy: {
        id: policyValue.id,
        version: policyValue.version,
        rules: policyValue.rules as PolicyRule[],
      },
    });
  }, [
    artifactName,
    artifactFile,
    artifactText,
    policySource,
    provenanceText,
    sbomText,
  ]);

  async function runAssessment() {
    const runId = ++assessmentRunId.current;
    setBusy(true);
    setError("");
    try {
      const execution = await evaluateCurrentInput();
      if (runId === assessmentRunId.current) {
        setReport(execution.report);
        setTrace(execution.trace);
        setSelectedTraceSequence(1);
      }
    } catch (caught) {
      if (runId === assessmentRunId.current) {
        setReport(null);
        setTrace([]);
        setError(assessmentErrorMessage(caught));
      }
    } finally {
      if (runId === assessmentRunId.current) setBusy(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const runId = ++assessmentRunId.current;
      setBusy(true);
      setError("");
      try {
        const execution = await evaluateCurrentInput();
        if (!cancelled && runId === assessmentRunId.current) {
          setReport(execution.report);
          setTrace(execution.trace);
          setSelectedTraceSequence(1);
        }
      } catch (caught) {
        if (!cancelled && runId === assessmentRunId.current) {
          setReport(null);
          setTrace([]);
          setError(assessmentErrorMessage(caught));
        }
      } finally {
        if (!cancelled && runId === assessmentRunId.current) setBusy(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      assessmentRunId.current += 1;
      window.clearTimeout(timer);
    };
  }, [evaluateCurrentInput, scenarioRevision]);

  async function exportScenarioConfiguration() {
    setTransferMessage("");
    setTransferError("");
    try {
      const artifactBytes = artifactFile
        ? new Uint8Array(await artifactFile.arrayBuffer())
        : new TextEncoder().encode(artifactText);
      const configuration = createScenarioConfiguration({
        artifactName,
        artifactBytes,
        artifactEncoding: artifactFile ? "base64" : "utf-8",
        artifactText: artifactFile ? undefined : artifactText,
        sbomText,
        provenanceText,
        policySource,
      });
      const blob = new Blob([serializeScenarioConfiguration(configuration)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "supplylens-scenario-v1.json";
      anchor.style.display = "none";
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
      setTransferMessage("Scenario configuration exported as JSON.");
    } catch (caught) {
      setTransferError(
        caught instanceof Error ? caught.message : "Scenario export failed.",
      );
    }
  }

  async function importScenarioConfiguration(file: File) {
    setTransferMessage("");
    setTransferError("");
    try {
      if (file.size > MAX_SCENARIO_FILE_BYTES) {
        throw new Error("Scenario file exceeds the 38 MB import limit.");
      }
      const source = new TextDecoder("utf-8", { fatal: true }).decode(
        await file.arrayBuffer(),
      );
      const parsed = parseScenarioConfiguration(source);
      const importedFile =
        parsed.artifactEncoding === "base64"
          ? new File(
              [parsed.artifactBytes.slice().buffer as ArrayBuffer],
              parsed.artifactName,
              {
                type: "application/octet-stream",
              },
            )
          : null;
      const importedArtifactText = parsed.artifactText ?? "";

      // All parsing and validation completes before any workspace state changes.
      setArtifactName(parsed.artifactName);
      setArtifactText(importedArtifactText);
      setArtifactFile(importedFile);
      setFileInputKey((key) => key + 1);
      setSbomText(parsed.sbomText);
      setProvenanceText(parsed.provenanceText);
      setPolicySource(parsed.policySource);
      invalidateReport();
      setScenarioRevision((revision) => revision + 1);
      setTransferMessage("Scenario configuration imported. Reassessing locally…");
    } catch (caught) {
      setTransferError(
        caught instanceof Error ? caught.message : "Scenario import failed.",
      );
    }
  }

  function downloadReport() {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "supplylens-assessment-report-v1.json";
    anchor.style.display = "none";
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }

  const evidenceCount = report?.assessment.evidence.length ?? 0;
  const checkCount = report?.assessment.checks.length ?? 0;
  const outcome = report?.assessment.policy.status ?? "not run";

  return (
    <section className="playground" aria-labelledby="playground-title">
      <div className="playground-heading">
        <div>
          <p className="eyebrow">SUPPLY CHAIN WORKBENCH</p>
          <h2 id="playground-title">Inspect an artifact. Follow its evidence.</h2>
          <p className="workspace-note">
            A focused, local workspace for understanding what an artifact's evidence
            can—and cannot—establish.
          </p>
        </div>
        <span className="local-pill">
          <span aria-hidden="true" /> Runs in this browser
        </span>
      </div>

      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {busy
          ? "Assessment in progress."
          : error
            ? "Assessment unavailable. Review the error message."
            : report
              ? "Assessment updated. Policy outcome: " +
                outcome +
                ". " +
                evidenceCount +
                " evidence records and " +
                checkCount +
                " checks."
              : "No assessment report is currently available."}
      </p>
      <div className="workbench-grid" aria-busy={busy}>
        <section
          className="workbench-panel configuration-panel"
          aria-labelledby="configuration-title"
        >
          <div className="panel-heading">
            <span className="panel-index">01</span>
            <div>
              <p className="eyebrow">INPUT</p>
              <h3 id="configuration-title">Artifact &amp; evidence</h3>
            </div>
          </div>
          <p className="panel-description">
            Choose a scenario or configure the artifact and evidence documents yourself.
          </p>

          <label className="playground-field">
            <span>Example scenario</span>
            <select
              value={scenario}
              onChange={(event) => void applyScenario(event.target.value as Scenario)}
            >
              <option value="starter">Empty workspace</option>
              <option value="release-ready">SBOM + matching provenance</option>
              <option value="missing-provenance">SBOM without provenance</option>
              <option value="digest-mismatch">Evidence digest mismatch</option>
            </select>
          </label>
          <p className="panel-description privacy-notice">
            Scenario JSON is downloaded only to your device; it is never uploaded or
            placed in a share URL. The file contains the configured artifact bytes,
            evidence and policy, which may include sensitive data. Review it and remove
            secrets, personal data and private artifacts before sharing the file.
            SupplyLens does not create URL-based scenario sharing.
          </p>
          <div className="scenario-actions">
            <button
              type="button"
              className="text-button"
              onClick={() => void applyScenario("release-ready")}
            >
              Load example
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => {
                void applyScenario("starter");
                setPolicySource(policyText());
                setSignatureDemo({
                  enabled: true,
                  signer: "release-bot@example.invalid",
                  outcome: "presented",
                });
              }}
            >
              Reset to defaults
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => void exportScenarioConfiguration()}
            >
              Export scenario JSON
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => scenarioImportInputRef.current?.click()}
            >
              Import scenario JSON
            </button>
            <input
              ref={scenarioImportInputRef}
              className="sr-only"
              type="file"
              accept=".json,application/json"
              aria-label="Choose a SupplyLens scenario JSON file"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void importScenarioConfiguration(file);
                event.target.value = "";
              }}
            />
          </div>

          {transferError && (
            <p className="playground-error transfer-feedback" role="alert">
              {transferError}
            </p>
          )}
          {transferMessage && (
            <p
              className="field-hint transfer-feedback"
              role="status"
              aria-live="polite"
            >
              {transferMessage}
            </p>
          )}
          <label className="playground-field">
            <span>Artifact name</span>
            <input
              id="artifact-name"
              name="artifactName"
              autoComplete="off"
              maxLength={255}
              value={artifactName}
              onChange={(event) => {
                setArtifactName(event.target.value);
                invalidateReport();
              }}
            />
          </label>
          <label className="playground-field">
            <span>
              Local artifact file{" "}
              <span className="field-hint">Optional · max 25 MB</span>
            </span>
            <input
              key={fileInputKey}
              type="file"
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null;
                if (file && file.size > MAX_ARTIFACT_BYTES) {
                  assessmentRunId.current += 1;
                  setBusy(false);
                  setReport(null);
                  setTrace([]);
                  setError("Selected file exceeds the 25 MB size limit.");
                  event.target.value = "";
                  return;
                }
                setArtifactFile(file);
                if (file) setArtifactName(file.name);
                invalidateReport();
              }}
              aria-label="Select local artifact file"
            />
          </label>
          {artifactFile && (
            <p className="field-hint" role="status">
              Selected file: {artifactFile.name}{" "}
              <button
                type="button"
                className="inline-button"
                onClick={() => {
                  setArtifactFile(null);
                  setFileInputKey((key) => key + 1);
                  invalidateReport();
                }}
              >
                Remove selected file
              </button>
            </p>
          )}
          <label className="playground-field">
            <span>Or UTF-8 artifact content</span>
            <textarea
              value={artifactText}
              onChange={(event) => {
                setArtifactText(event.target.value);
                setArtifactFile(null);
                invalidateReport();
              }}
              rows={3}
            />
            <span className="field-hint">
              Text input is encoded as UTF-8 before hashing.
            </span>
          </label>
          <label className="playground-field">
            <span>
              SBOM document <span className="field-hint">JSON · max 2 MB</span>
            </span>
            <textarea
              value={sbomText}
              onChange={(event) => {
                setSbomText(event.target.value);
                invalidateReport();
              }}
              rows={7}
              spellCheck={false}
              id="sbom-json"
              name="sbom"
              placeholder="Paste SPDX 2.3 or CycloneDX 1.5/1.6 JSON…"
            />
          </label>
          <label className="playground-field">
            <span>
              Provenance document <span className="field-hint">JSON · max 2 MB</span>
            </span>
            <textarea
              value={provenanceText}
              onChange={(event) => {
                setProvenanceText(event.target.value);
                invalidateReport();
              }}
              rows={7}
              spellCheck={false}
              id="provenance-json"
              name="provenance"
              placeholder="Paste in-toto Statement v1 / SLSA v1 JSON…"
            />
          </label>
          <p className="field-hint">
            Maximum 100 evidence documents. The browser demo currently accepts one SBOM
            and one provenance document per run.
          </p>
        </section>

        <section
          className="workbench-panel analysis-panel"
          aria-labelledby="analysis-title"
        >
          <div className="panel-heading">
            <span className="panel-index">02</span>
            <div>
              <p className="eyebrow">INSPECTION</p>
              <h3 id="analysis-title">Evidence analysis</h3>
            </div>
          </div>
          <p className="panel-description">
            See the artifact identity, parsed evidence and subject relationships
            produced by the browser engine.
          </p>
          <div className="analysis-summary">
            <div className="summary-item">
              <span>Artifact</span>
              <strong>{artifactName || "Unnamed artifact"}</strong>
            </div>
            <div className="summary-item">
              <span>Evidence records</span>
              <strong>{report ? evidenceCount : "—"}</strong>
            </div>
            <div className="summary-item">
              <span>Engine checks</span>
              <strong>{report ? checkCount : "—"}</strong>
            </div>
          </div>
          {report ? (
            <>
              <div className="digest-card">
                <span className="result-label">
                  LOCALLY COMPUTED SHA-256 ·{" "}
                  {report.assessment.subject.digests[0]?.algorithm ?? "sha256"}
                </span>
                <code>
                  {report.assessment.subject.digests[0]?.value ?? "Unavailable"}
                </code>
                <span className="field-hint">
                  Subject: {report.assessment.subject.name}
                </span>
              </div>
              <div className="results-section">
                <h4>Document validation</h4>
                {report.assessment.evidence.length ? (
                  <div className="evidence-list">
                    {report.assessment.evidence.map((item) => {
                      const validation = report.assessment.checks.find(
                        (check) => check.id === `evidence-${item.id}`,
                      );
                      return (
                        <article className="evidence-result" key={item.id}>
                          <div className="evidence-row">
                            <span className="evidence-symbol" aria-hidden="true">
                              {item.kind === "provenance" ? "↗" : "▤"}
                            </span>
                            <div className="evidence-main">
                              <strong>
                                {item.id} · {item.kind}
                              </strong>
                              <span>
                                {item.format}
                                {item.format_version ? ` · ${item.format_version}` : ""}
                              </span>
                            </div>
                            <span className={`state-tag state-${item.status}`}>
                              {item.status}
                            </span>
                          </div>
                          <div className="binding-line">
                            <span>Subject → artifact</span>
                            <strong className={`state-${item.subject_binding}`}>
                              {item.subject_binding}
                            </strong>
                          </div>
                          {validation && (
                            <p className="result-explanation">
                              <code>{validation.reason_code}</code> ·{" "}
                              {validation.message}
                            </p>
                          )}
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <p className="empty-state">
                    No evidence documents were supplied. No document validation or
                    subject relationship can be established.
                  </p>
                )}
              </div>
              <div className="results-section">
                <h4>Evidence relationships</h4>
                <div
                  className="relationship-map"
                  role="list"
                  aria-label="Evidence subject relationships"
                >
                  <div className="relationship-node artifact-node" role="listitem">
                    <strong>Artifact</strong>
                    <span>{report.assessment.subject.name}</span>
                    <code>
                      SHA-256 ·{" "}
                      {report.assessment.subject.digests[0]?.value.slice(0, 16) ??
                        "unavailable"}
                      …
                    </code>
                  </div>
                  {report.assessment.evidence.map((item) => (
                    <div className="relationship-edge" role="listitem" key={item.id}>
                      <span aria-hidden="true">↳</span>
                      <strong>{item.id}</strong>
                      <span>subject binding: {item.subject_binding}</span>
                    </div>
                  ))}
                </div>
                {report.assessment.evidence.length > 1 && (
                  <p className="result-explanation">
                    {report.assessment.evidence.every(
                      (item) => item.subject_binding === "passed",
                    )
                      ? "All supplied evidence documents independently reference the computed artifact digest. They are connected through the same artifact subject."
                      : "At least one evidence-to-artifact binding is not confirmed. Shared subject identity must not be assumed."}
                  </p>
                )}
              </div>
              <div className="results-section">
                <h4>Engine checks</h4>
                <div className="check-list">
                  {report.assessment.checks.map((check) => (
                    <article className="check-row" key={check.id}>
                      <div>
                        <strong>{check.kind}</strong>
                        <code>{check.reason_code}</code>
                        <p>{check.message}</p>
                      </div>
                      <span className={`state-tag state-${check.status}`}>
                        {check.status}
                      </span>
                    </article>
                  ))}
                </div>
              </div>
              <div className="execution-boundaries">
                <h4>What this result means</h4>
                <div className="boundary-item actual">
                  <strong>Performed locally</strong>
                  <p>
                    Web Crypto SHA-256 over the selected artifact bytes,
                    supported-subset JSON parsing, digest matching and deterministic
                    policy evaluation.
                  </p>
                </div>
                <div className="boundary-item simulated">
                  <strong>Illustrative only</strong>
                  <p>
                    Signature bundle presence, signer identity and bundle state shown in
                    the signature demonstration are UI simulation. They are not evidence
                    and do not affect this assessment.
                  </p>
                </div>
                <div className="boundary-item native">
                  <strong>Requires native verification backend</strong>
                  <p>
                    Signature and certificate-chain verification, Sigstore identity
                    authentication, transparency-log proof verification and trusted
                    issuer validation are not performed in this browser demo.
                  </p>
                </div>
                <p className="execution-note">
                  <strong>Cryptographic verification:</strong>{" "}
                  {report.cryptographic_verification}. This report does not claim that
                  signatures or artifact safety have been verified.
                </p>
              </div>
              <div className="results-section">
                <h4>Assessment limitations</h4>
                <ul className="limitations-list">
                  {report.limitations.map((limitation) => (
                    <li key={limitation}>{limitation}</li>
                  ))}
                </ul>
              </div>
            </>
          ) : (
            <div className="empty-workspace">
              <span className="empty-icon" aria-hidden="true">
                ⌁
              </span>
              <strong>
                {busy
                  ? "Assessment in progress"
                  : error
                    ? "Results unavailable"
                    : "Preparing local assessment"}
              </strong>
              <p>
                {error
                  ? "No stale result is shown or exported. Fix the input or browser capability issue to retry."
                  : "The current input is assessed locally. An empty evidence collection is reported as missing, never as verified."}
              </p>
            </div>
          )}
        </section>

        <section
          className="execution-panel"
          aria-labelledby="execution-title"
          aria-describedby="execution-description"
        >
          <div className="execution-panel-heading">
            <div>
              <p className="eyebrow">LIVE EXECUTION TRACE</p>
              <h3 id="execution-title">How the assessment reached its decision</h3>
              <p id="execution-description">
                Ordered events emitted by the browser assessment engine. Select a stage
                to inspect its actual result and diagnostic.
              </p>
            </div>
            <span className="trace-count">{trace.length} events</span>
          </div>
          {report && trace.length > 0 ? (
            <div className="trace-layout">
              <ol className="trace-steps" aria-label="Assessment processing stages">
                {trace.map((event) => (
                  <li key={event.sequence}>
                    <button
                      type="button"
                      className={
                        selectedTraceSequence === event.sequence
                          ? "trace-step selected"
                          : "trace-step"
                      }
                      aria-current={
                        selectedTraceSequence === event.sequence ? "step" : undefined
                      }
                      onClick={() => setSelectedTraceSequence(event.sequence)}
                    >
                      <span className="trace-step-number">
                        {String(event.sequence).padStart(2, "0")}
                      </span>
                      <span className="trace-step-copy">
                        <strong>{event.label}</strong>
                        <small>{event.stage.replace(/-/g, " ")}</small>
                      </span>
                      <span className={`state-tag state-${event.status}`}>
                        {event.status}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
              {(() => {
                const selected =
                  trace.find((event) => event.sequence === selectedTraceSequence) ??
                  trace[0];
                return (
                  <article
                    className="trace-inspector"
                    aria-live="polite"
                    aria-atomic="true"
                  >
                    <div className="trace-inspector-top">
                      <span>
                        EVENT {String(selected.sequence).padStart(2, "0")} /{" "}
                        {String(trace.length).padStart(2, "0")}
                      </span>
                      <span className={`state-tag state-${selected.status}`}>
                        {selected.status}
                      </span>
                    </div>
                    <h4>{selected.label}</h4>
                    <p>{selected.detail}</p>
                    {selected.reason_code && (
                      <p className="trace-code">
                        Diagnostic: <code>{selected.reason_code}</code>
                      </p>
                    )}
                    {selected.subject_id && (
                      <p className="trace-code">
                        Subject: <code>{selected.subject_id}</code>
                      </p>
                    )}
                    <div className="trace-navigation">
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={selected.sequence <= 1}
                        onClick={() => setSelectedTraceSequence(selected.sequence - 1)}
                      >
                        Previous stage
                      </button>
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={selected.sequence >= trace.length}
                        onClick={() => setSelectedTraceSequence(selected.sequence + 1)}
                      >
                        Next stage
                      </button>
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => setSelectedTraceSequence(1)}
                      >
                        Reset inspection
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setSelectedTraceSequence(1);
                          void runAssessment();
                        }}
                      >
                        Replay assessment
                      </button>
                    </div>
                  </article>
                );
              })()}
            </div>
          ) : (
            <p className="trace-empty">
              {busy
                ? "Inputs changed or replay started — the local engine is recalculating the trace…"
                : error
                  ? "The latest inputs could not be assessed. Correct the input to regenerate the trace."
                  : "Run an assessment to inspect its processing stages and intermediate results."}
            </p>
          )}
          <div className="trace-legend" aria-label="Execution status legend">
            {["passed", "failed", "missing", "unknown"].map((status) => (
              <span key={status} className={`state-tag state-${status}`}>
                {status}
              </span>
            ))}
            <span className="state-tag state-simulated">simulated · not verified</span>
          </div>
          <p className="trace-boundary">
            <strong>Cryptographic boundary:</strong> SHA-256 is computed locally with
            Web Crypto. Signature, certificate-chain, issuer and transparency-log
            verification are not performed; any signature demo state is illustrative
            only.
          </p>
        </section>

        <section
          className="workbench-panel decision-panel"
          aria-labelledby="decision-title"
        >
          <div className="panel-heading">
            <span className="panel-index">03</span>
            <div>
              <p className="eyebrow">DECISION</p>
              <h3 id="decision-title">Policy &amp; report</h3>
            </div>
          </div>
          <p className="panel-description">
            Configure deterministic policy requirements and inspect each rule's outcome.
          </p>
          <label className="playground-field">
            <span>
              Policy definition{" "}
              <span className="field-hint">Version 1 · max 256 KB</span>
            </span>
            <textarea
              value={policySource}
              onChange={(event) => {
                setPolicySource(event.target.value);
                invalidateReport();
              }}
              rows={12}
              spellCheck={false}
              id="policy-json"
              name="policy"
            />
          </label>
          <details className="signature-demo">
            <summary>Signature demonstration parameters</summary>
            <label className="signature-toggle">
              <input
                type="checkbox"
                checked={signatureDemo.enabled}
                onChange={(event) =>
                  setSignatureDemo((current) => ({
                    ...current,
                    enabled: event.target.checked,
                  }))
                }
              />{" "}
              Show simulated signature status
            </label>
            <label className="playground-field">
              <span>Demo signer identity</span>
              <input
                value={signatureDemo.signer}
                maxLength={200}
                onChange={(event) =>
                  setSignatureDemo((current) => ({
                    ...current,
                    signer: event.target.value,
                  }))
                }
              />
            </label>
            <label className="playground-field">
              <span>Simulated bundle state</span>
              <select
                value={signatureDemo.outcome}
                onChange={(event) =>
                  setSignatureDemo((current) => ({
                    ...current,
                    outcome: event.target.value as SignatureDemo["outcome"],
                  }))
                }
              >
                <option value="presented">Bundle presented (simulated)</option>
                <option value="missing">No bundle supplied (simulated)</option>
                <option value="invalid">Invalid bundle (simulated)</option>
              </select>
            </label>
            <p className="execution-note">
              Simulation is illustrative UI state only. It is not sent to the assessment
              engine and never represents cryptographic verification.
            </p>
          </details>
          <div className="simulation-status">
            <span>Signature demo</span>
            <strong>
              {signatureDemo.enabled
                ? `${signatureDemo.outcome} · ${signatureDemo.signer || "unnamed signer"}`
                : "Hidden"}
            </strong>
            <span className="field-hint">Simulated · not verified</span>
          </div>
          <div className="decision-outcome" aria-live="polite">
            <span>Policy outcome</span>
            <strong className={report ? `state-${outcome}` : "state-idle"}>
              {outcome}
            </strong>
          </div>
          {report ? (
            <div className="rule-list">
              {report.assessment.policy.rules.map((rule) => (
                <article className="rule-row" key={rule.id}>
                  <div>
                    <strong>{rule.id}</strong>
                    <p>{rule.explanation}</p>
                    {rule.evidence_refs.length > 0 && (
                      <span className="rule-evidence">
                        Evidence: {rule.evidence_refs.join(", ")}
                      </span>
                    )}
                  </div>
                  <span className={`state-tag state-${rule.status}`}>
                    {rule.status}
                  </span>
                </article>
              ))}
            </div>
          ) : (
            <p className="empty-state compact-empty">
              Policy results will appear here after a local run.
            </p>
          )}
          <div className="playground-actions">
            <button type="button" onClick={() => void runAssessment()} disabled={busy}>
              {busy ? "Assessing locally…" : "Re-run assessment"}
            </button>
            {report && (
              <button
                className="secondary-button"
                type="button"
                onClick={downloadReport}
                aria-label="Download current assessment report as JSON"
              >
                Download JSON report
              </button>
            )}
          </div>
          <p className="privacy-note">
            <span aria-hidden="true">●</span> No network · No credentials · No uploads
          </p>
        </section>
      </div>
      {error && (
        <div className="playground-error" role="alert" aria-live="assertive">
          <strong>Assessment unavailable</strong>
          <p>{error}</p>
          <span>
            The previous report has been cleared. Correct the input and the local
            assessment will run again automatically.
          </span>
        </div>
      )}
      {report && (
        <details className="raw-report">
          <summary>Inspect complete assessment-report-v1 JSON</summary>
          <pre>{JSON.stringify(report, null, 2)}</pre>
        </details>
      )}
    </section>
  );
}
