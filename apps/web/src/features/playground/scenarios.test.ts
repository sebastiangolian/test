import { describe, expect, it } from "vitest";
import {
  assessBrowserInput,
  assessBrowserInputWithTrace,
  type PolicyRule,
} from "./engine";
import { createScenarioDocuments, type Scenario } from "./scenarios";

const ARTIFACT =
  "SupplyLens demo release\npayment-service=payments-api\nversion=2.4.1\nbuild=release";

const policy: { id: string; version: string; rules: PolicyRule[] } = {
  id: "release-baseline",
  version: "1",
  rules: [
    {
      id: "sbom-required",
      requirement: "evidence.required" as const,
      parameters: { kind: "sbom" },
    },
    { id: "subject-bound", requirement: "digest.match" as const },
    { id: "provenance-required", requirement: "provenance.present" as const },
    {
      id: "issuer-configured",
      requirement: "issuer.identity" as const,
      parameters: { issuer: "https://issuer.example" },
    },
  ],
};

async function runScenario(scenario: Scenario) {
  const documents = await createScenarioDocuments(scenario, ARTIFACT);
  const evidence = [
    { id: "sbom-1", json: documents.sbom },
    { id: "provenance-1", json: documents.provenance },
  ].filter((item) => item.json.length > 0);
  return assessBrowserInput({
    artifactName: "payments-api-2.4.1.bin",
    artifactBytes: new TextEncoder().encode(ARTIFACT),
    evidence,
    policy,
  });
}

describe("deterministic release showcase scenarios", () => {
  it("binds the generated SBOM and provenance to the locally hashed artifact", async () => {
    const report = await runScenario("release-ready");

    expect(report.execution_mode).toBe("browser_demo");
    expect(report.cryptographic_verification).toBe("not_performed");
    expect(report.assessment.evidence).toHaveLength(2);
    expect(
      report.assessment.evidence.every(
        (item) => item.status === "passed" && item.subject_binding === "passed",
      ),
    ).toBe(true);
    expect(report.assessment.policy.rules).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "sbom-required", status: "passed" }),
        expect.objectContaining({ id: "subject-bound", status: "passed" }),
        expect.objectContaining({ id: "provenance-required", status: "passed" }),
        expect.objectContaining({ id: "issuer-configured", status: "unknown" }),
      ]),
    );
    expect(report.assessment.policy.status).toBe("unknown");
  });

  it("rejects evidence whose subject digest differs from the computed artifact digest", async () => {
    const report = await runScenario("digest-mismatch");

    expect(report.assessment.evidence).toHaveLength(2);
    expect(
      report.assessment.evidence.every((item) => item.subject_binding === "failed"),
    ).toBe(true);
    expect(
      report.assessment.policy.rules.find((rule) => rule.id === "subject-bound")
        ?.status,
    ).toBe("failed");
    expect(report.assessment.policy.status).toBe("failed");
  });

  it("keeps omitted provenance as missing rather than treating absence as success", async () => {
    const report = await runScenario("missing-provenance");

    expect(report.assessment.evidence).toHaveLength(1);
    expect(report.assessment.evidence[0].kind).toBe("sbom");
    expect(
      report.assessment.policy.rules.find((rule) => rule.id === "provenance-required")
        ?.status,
    ).toBe("missing");
    expect(report.assessment.policy.status).toBe("missing");
  });

  it("produces identical evidence documents for identical scenario inputs", async () => {
    await expect(createScenarioDocuments("release-ready", ARTIFACT)).resolves.toEqual(
      await createScenarioDocuments("release-ready", ARTIFACT),
    );
  });
});

describe("browser assessment execution trace", () => {
  it("exposes ordered stages from the same domain execution without changing the report", async () => {
    const documents = await createScenarioDocuments("release-ready", ARTIFACT);
    const input = {
      artifactName: "payments-api-2.4.1.bin",
      artifactBytes: new TextEncoder().encode(ARTIFACT),
      evidence: [
        { id: "sbom-1", json: documents.sbom },
        { id: "provenance-1", json: documents.provenance },
      ],
      policy,
    };
    const [legacyReport, execution] = await Promise.all([
      assessBrowserInput(input),
      assessBrowserInputWithTrace(input),
    ]);

    expect(execution.report).toEqual(legacyReport);
    expect(execution.trace.map((event) => event.sequence)).toEqual(
      execution.trace.map((_, index) => index + 1),
    );
    expect(execution.trace.map((event) => event.stage)).toEqual([
      "input-validation",
      "artifact-digest",
      "evidence-validation",
      "subject-binding",
      "evidence-validation",
      "subject-binding",
      "policy-evaluation",
      "policy-rule",
      "policy-rule",
      "policy-rule",
      "policy-rule",
      "report-generation",
    ]);
    expect(
      execution.trace.find((event) => event.stage === "artifact-digest"),
    ).toMatchObject({
      status: "passed",
      reason_code: "ARTIFACT_SHA256_COMPUTED",
    });
    expect(
      execution.trace
        .filter((event) => event.stage === "subject-binding")
        .every((event) => event.status === "passed"),
    ).toBe(true);
    expect(
      execution.trace.find(
        (event) =>
          event.stage === "policy-rule" && event.subject_id === "issuer-configured",
      ),
    ).toMatchObject({ status: "unknown" });
  });

  it("replays identical inputs into the same ordered execution trace", async () => {
    const documents = await createScenarioDocuments("release-ready", ARTIFACT);
    const input = {
      artifactName: "payments-api-2.4.1.bin",
      artifactBytes: new TextEncoder().encode(ARTIFACT),
      evidence: [
        { id: "sbom-1", json: documents.sbom },
        { id: "provenance-1", json: documents.provenance },
      ],
      policy,
    };

    const first = await assessBrowserInputWithTrace(input);
    const replay = await assessBrowserInputWithTrace(input);

    expect(replay.report).toEqual(first.report);
    expect(replay.trace).toEqual(first.trace);
    expect(replay.trace[0].sequence).toBe(1);
    expect(replay.trace.at(-1)?.stage).toBe("report-generation");
  });

  it("records digest mismatch and missing provenance as actual failed and missing transitions", async () => {
    const mismatchDocuments = await createScenarioDocuments(
      "digest-mismatch",
      ARTIFACT,
    );
    const missingDocuments = await createScenarioDocuments(
      "missing-provenance",
      ARTIFACT,
    );
    const makeInput = (documents: { sbom: string; provenance: string }) => ({
      artifactName: "payments-api-2.4.1.bin",
      artifactBytes: new TextEncoder().encode(ARTIFACT),
      evidence: [
        { id: "sbom-1", json: documents.sbom },
        { id: "provenance-1", json: documents.provenance },
      ].filter((item) => item.json.length > 0),
      policy,
    });
    const [mismatch, missing] = await Promise.all([
      assessBrowserInputWithTrace(makeInput(mismatchDocuments)),
      assessBrowserInputWithTrace(makeInput(missingDocuments)),
    ]);

    expect(
      mismatch.trace.filter((event) => event.stage === "subject-binding"),
    ).toHaveLength(2);
    expect(
      mismatch.trace
        .filter((event) => event.stage === "subject-binding")
        .every((event) => event.status === "failed"),
    ).toBe(true);
    expect(
      mismatch.trace.find(
        (event) =>
          event.stage === "policy-rule" && event.subject_id === "subject-bound",
      ),
    ).toMatchObject({ status: "failed", reason_code: "DIGEST_MISMATCH" });
    expect(
      missing.trace.find(
        (event) =>
          event.stage === "policy-rule" && event.subject_id === "provenance-required",
      ),
    ).toMatchObject({ status: "missing" });
    expect(missing.report.assessment.policy.status).toBe("missing");
  });
});

describe("visitor-controlled input changes and failure diagnostics", () => {
  it("recomputes the artifact digest and fails stale evidence after artifact bytes change", async () => {
    const documents = await createScenarioDocuments("release-ready", ARTIFACT);
    const originalBytes = new TextEncoder().encode(ARTIFACT);
    const changedBytes = new TextEncoder().encode(`${ARTIFACT}\nrevision=visitor-edit`);
    const makeInput = (artifactBytes: Uint8Array) => ({
      artifactName: "payments-api-2.4.1.bin",
      artifactBytes,
      evidence: [
        { id: "sbom-1", json: documents.sbom },
        { id: "provenance-1", json: documents.provenance },
      ],
      policy,
    });

    const original = await assessBrowserInputWithTrace(makeInput(originalBytes));
    const changed = await assessBrowserInputWithTrace(makeInput(changedBytes));

    expect(changed.report.assessment.subject.digests[0]?.value).not.toBe(
      original.report.assessment.subject.digests[0]?.value,
    );
    expect(changed.report.assessment.evidence).toHaveLength(2);
    expect(
      changed.report.assessment.evidence.every(
        (item) => item.subject_binding === "failed",
      ),
    ).toBe(true);
    expect(
      changed.trace.filter((event) => event.stage === "subject-binding"),
    ).toHaveLength(2);
    expect(
      changed.trace
        .filter((event) => event.stage === "subject-binding")
        .every((event) => event.status === "failed"),
    ).toBe(true);
    expect(changed.report.assessment.policy.status).toBe("failed");
  });

  it("records malformed visitor evidence as a failed validation, not a missing or passed result", async () => {
    const execution = await assessBrowserInputWithTrace({
      artifactName: "payments-api-2.4.1.bin",
      artifactBytes: new TextEncoder().encode(ARTIFACT),
      evidence: [{ id: "sbom-1", json: "{ malformed" }],
      policy,
    });

    expect(execution.report.assessment.evidence).toHaveLength(1);
    expect(execution.report.assessment.evidence[0]).toMatchObject({
      id: "sbom-1",
      status: "failed",
    });
    expect(
      execution.trace.find((event) => event.stage === "evidence-validation"),
    ).toMatchObject({ status: "failed" });
    expect(
      execution.report.assessment.policy.rules.find(
        (rule) => rule.id === "sbom-required",
      )?.status,
    ).toBe("failed");
    expect(execution.report.cryptographic_verification).toBe("not_performed");
  });

  it("keeps an empty starter workspace explicitly missing required evidence", async () => {
    const report = await runScenario("starter");

    expect(report.assessment.evidence).toEqual([]);
    expect(
      report.assessment.policy.rules.find((rule) => rule.id === "sbom-required")
        ?.status,
    ).toBe("missing");
    expect(report.assessment.policy.status).toBe("missing");
  });
});
