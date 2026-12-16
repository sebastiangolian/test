import { useState } from "react";
import {
  assessBrowserInput,
  type BrowserAssessment,
  type PolicyRule,
} from "./engine";

const ARTIFACT_CONTENT =
  "SupplyLens demo release v1\npackage=payments-api\nversion=2.4.1\n";
const ARTIFACT_DIGEST =
  "104d7689080a65960b3566ddcbaacdd3d9b21cbde12179551116c1d481c86bfc";

const DEFAULT_SBOM = JSON.stringify(
  {
    bomFormat: "CycloneDX",
    specVersion: "1.5",
    version: 1,
    metadata: {
      component: {
        name: "payments-api",
        version: "2.4.1",
        hashes: [{ alg: "SHA-256", content: ARTIFACT_DIGEST }],
      },
    },
    components: [
      { type: "library", name: "payment-core", version: "4.8.0" },
      { type: "library", name: "http-client", version: "3.2.1" },
    ],
  },
  null,
  2,
);

const DEFAULT_PROVENANCE = JSON.stringify(
  {
    _type: "https://in-toto.io/Statement/v1",
    subject: [
      {
        name: "payments-api-2.4.1.bin",
        digest: { sha256: ARTIFACT_DIGEST },
      },
    ],
    predicateType: "https://slsa.dev/provenance/v1",
    predicate: {
      buildDefinition: { buildType: "https://example.invalid/build" },
      runDetails: { builder: { id: "https://builder.example" } },
    },
  },
  null,
  2,
);

const DEFAULT_POLICY = JSON.stringify(
  {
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
    ],
  },
  null,
  2,
);

type Scenario = "aligned" | "digest-mismatch" | "missing-provenance" | "custom";

const SCENARIOS: Array<{ id: Scenario; label: string; description: string }> = [
  {
    id: "aligned",
    label: "Aligned release",
    description: "SBOM and SLSA provenance both reference the computed artifact digest.",
  },
  {
    id: "digest-mismatch",
    label: "Tampered artifact",
    description: "Changes one artifact byte while retaining the original evidence digests.",
  },
  {
    id: "missing-provenance",
    label: "Missing provenance",
    description: "Removes the provenance document so the required-evidence rule is missing.",
  },
];

export function PlaygroundWorkspace() {
  const [artifactName, setArtifactName] = useState("payments-api-2.4.1.bin");
  const [artifactText, setArtifactText] = useState(ARTIFACT_CONTENT);
  const [artifactFile, setArtifactFile] = useState<File | null>(null);
  const [fileInputVersion, setFileInputVersion] = useState(0);
  const [sbomText, setSbomText] = useState(DEFAULT_SBOM);
  const [provenanceText, setProvenanceText] = useState(DEFAULT_PROVENANCE);
  const [policyText, setPolicyText] = useState(DEFAULT_POLICY);
  const [scenario, setScenario] = useState<Scenario>("aligned");
  const [report, setReport] = useState<BrowserAssessment | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function loadScenario(next: Scenario) {
    setScenario(next);
    setArtifactName("payments-api-2.4.1.bin");
    setArtifactText(
      next === "digest-mismatch" ? `${ARTIFACT_CONTENT}tampered\n` : ARTIFACT_CONTENT,
    );
    setArtifactFile(null);
    setFileInputVersion((version) => version + 1);
    setSbomText(DEFAULT_SBOM);
    setProvenanceText(next === "missing-provenance" ? "" : DEFAULT_PROVENANCE);
    setPolicyText(DEFAULT_POLICY);
    setReport(null);
    setError("");
  }

  async function runAssessment() {
    setBusy(true);
    setError("");
    setReport(null);
    try {
      const policyValue: unknown = JSON.parse(policyText);
      if (
        typeof policyValue !== "object" ||
        policyValue === null ||
        !("id" in policyValue) ||
        !("version" in policyValue) ||
        !("rules" in policyValue) ||
        typeof policyValue.id !== "string" ||
        typeof policyValue.version !== "string" ||
        !Array.isArray(policyValue.rules)
      ) {
        throw new Error("POLICY_DOCUMENT_INVALID");
      }

      const evidence = [
        ...(sbomText.trim() ? [{ id: "sbom-cyclonedx", json: sbomText }] : []),
        ...(provenanceText.trim()
          ? [{ id: "provenance-slsa", json: provenanceText }]
          : []),
      ];
      const result = await assessBrowserInput({
        artifactName,
        artifactBytes: artifactFile
          ? await artifactFile.arrayBuffer()
          : new TextEncoder().encode(artifactText),
        evidence,
        policy: {
          id: policyValue.id,
          version: policyValue.version,
          rules: policyValue.rules as PolicyRule[],
        },
      });
      setReport(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "ASSESSMENT_FAILED");
    } finally {
      setBusy(false);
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
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="playground" aria-labelledby="playground-title">
      <div>
        <p className="eyebrow">INTERACTIVE PLAYGROUND · LOCAL ONLY</p>
        <h2 id="playground-title">Explore evidence, not assumptions.</h2>
      </div>
      <p className="workspace-note">
        Edit the release artifact, SBOM, provenance and policy, then run the
        browser assessment. SHA-256, supported-subset parsing, digest matching
        and policy outcomes are computed from these inputs in this tab. Nothing
        is uploaded; signature and issuer authenticity are not verified here.
      </p>

      <div className="scenario-picker" role="group" aria-label="Release assessment scenarios">
        <p className="scenario-picker-label">Start with a deterministic scenario</p>
        <div className="scenario-options">
          {SCENARIOS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={scenario === item.id ? "scenario-option is-active" : "scenario-option"}
              aria-pressed={scenario === item.id}
              onClick={() => loadScenario(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <p className="scenario-description">
          {scenario === "custom"\n            ? "Custom inputs — run the assessment to compute fresh findings from your edits."\n            : SCENARIOS.find((item) => item.id === scenario)?.description}
        </p>
      </div>

      <div className="playground-grid">
        <label className="playground-field">
          <span>Artifact name</span>
          <input
            value={artifactName}
            onChange={(event) => {\n              setArtifactName(event.target.value);\n              setScenario("custom");\n            }}
            aria-label="Artifact name"
          />
        </label>
        <label className="playground-field">
          <span>Optional local artifact file (preferred for binary artifacts)</span>
          <input
            key={fileInputVersion}
            type="file"
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null;
              setArtifactFile(file);
              if (file) setArtifactName(file.name);\n              setScenario("custom");
            }}
            aria-label="Select local artifact file"
          />
        </label>
        <label className="playground-field">
          <span>Or artifact content (UTF-8 demo bytes)</span>
          <textarea
            value={artifactText}
            onChange={(event) => {\n              setArtifactText(event.target.value);\n              if (artifactFile) {\n                setArtifactFile(null);\n                setFileInputVersion((version) => version + 1);\n              }\n              setScenario("custom");\n            }}
            rows={4}
            aria-label="Artifact content"
          />
        </label>
        <label className="playground-field">
          <span>SBOM JSON (CycloneDX 1.5)</span>
          <textarea
            value={sbomText}
            onChange={(event) => {\n              setSbomText(event.target.value);\n              setScenario("custom");\n            }}
            rows={10}
            spellCheck={false}
            aria-label="SBOM JSON"
          />
        </label>
        <label className="playground-field">
          <span>Provenance JSON (in-toto Statement v1 / SLSA v1)</span>
          <textarea
            value={provenanceText}
            onChange={(event) => {\n              setProvenanceText(event.target.value);\n              setScenario("custom");\n            }}
            rows={10}
            spellCheck={false}
            aria-label="Provenance JSON"
            placeholder="Remove this document to explore missing provenance…"
          />
        </label>
        <label className="playground-field">
          <span>Policy JSON (version 1, data-only requirements)</span>
          <textarea
            value={policyText}
            onChange={(event) => {\n              setPolicyText(event.target.value);\n              setScenario("custom");\n            }}
            rows={10}
            spellCheck={false}
            aria-label="Policy JSON"
          />
        </label>
      </div>

      <div className="playground-actions">
        <button type="button" onClick={() => void runAssessment()} disabled={busy}>
          {busy ? "Assessing locally…" : "Run local assessment"}
        </button>
        <button type="button" className="secondary-action" onClick={() => loadScenario("aligned")}>
          Reset scenario
        </button>
        <span>No network · No credentials · No uploads</span>
      </div>
      {error && (
        <p className="playground-error" role="alert">
          {error}
        </p>
      )}
      {report && (
        <div className="playground-results" aria-live="polite">
          <div className="playground-result-heading">
            <div>
              <p className="eyebrow">ASSESSMENT RESULT · COMPUTED FROM CURRENT INPUTS</p>
              <h3>Policy outcome: {report.assessment.policy.status}</h3>
            </div>
            <button type="button" onClick={downloadReport}>
              Download JSON report
            </button>
          </div>
          <p>
            Artifact SHA-256: <code>{report.assessment.subject.digests[0].value}</code>
          </p>
          <p>
            Evidence: {report.assessment.evidence.length} · Checks:{" "}
            {report.assessment.checks.length} · Cryptographic verification: not
            performed
          </p>
          <h4>Evidence assessment</h4>
          {report.assessment.evidence.length ? (
            <ul>
              {report.assessment.evidence.map((item) => (
                <li key={item.id}>
                  <strong>{item.id}</strong> — {item.format} {item.format_version ?? ""}
                  : {item.status}; subject binding: {item.subject_binding}
                </li>
              ))}
            </ul>
          ) : (
            <p>No evidence documents were supplied.</p>
          )}
          <h4>Engine findings</h4>
          <ul>
            {report.assessment.checks.map((check) => (
              <li key={check.id}>
                <strong>{check.reason_code}</strong> — {check.status}: {check.message}
              </li>
            ))}
          </ul>
          <h4>Policy rules</h4>
          <ul>
            {report.assessment.policy.rules.map((rule) => (
              <li key={rule.id}>
                <strong>{rule.id}</strong> — {rule.status}: {rule.explanation}
              </li>
            ))}
          </ul>
          <details>
            <summary>View complete assessment-report-v1 JSON</summary>
            <pre>{JSON.stringify(report, null, 2)}</pre>
          </details>
        </div>
      )}
    </section>
  );
}
