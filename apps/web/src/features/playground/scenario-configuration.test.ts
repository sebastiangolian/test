import { describe, expect, it } from "vitest";
import { assessBrowserInput } from "./engine";
import { createScenarioDocuments } from "./scenarios";
import {
  createScenarioConfiguration,
  MAX_ARTIFACT_BYTES,
  MAX_EVIDENCE_DOCUMENTS,
  MAX_EVIDENCE_BYTES,
  MAX_POLICY_BYTES,
  MAX_SCENARIO_FILE_BYTES,
  parseScenarioConfiguration,
  serializeScenarioConfiguration,
} from "./scenario-configuration";

const policy = JSON.stringify({
  id: "release-baseline",
  version: "1",
  rules: [
    {
      id: "sbom-required",
      requirement: "evidence.required",
      parameters: { kind: "sbom" },
    },
    { id: "subject-bound", requirement: "digest.match" },
  ],
});

function configuration(
  overrides: Partial<Parameters<typeof createScenarioConfiguration>[0]> = {},
) {
  return createScenarioConfiguration({
    artifactName: "release.bin",
    artifactBytes: new TextEncoder().encode("artifact"),
    artifactEncoding: "utf-8",
    artifactText: "artifact",
    sbomText: '{"bomFormat":"CycloneDX"}',
    provenanceText: "",
    policySource: policy,
    ...overrides,
  });
}

describe("scenario configuration v1", () => {
  it("exports only the explicit configuration allowlist, never UI/report metadata", () => {
    const source = configuration();
    const serialized = serializeScenarioConfiguration(source);
    const parsed = JSON.parse(serialized) as Record<string, unknown>;
    expect(Object.keys(parsed).sort()).toEqual([
      "configuration",
      "format",
      "schema_version",
    ]);
    expect(parsed).not.toHaveProperty("signatureDemo");
    expect(parsed).not.toHaveProperty("report");
    expect(parsed).not.toHaveProperty("trace");
    expect(parsed).not.toHaveProperty("shareUrl");
    expect(parsed).not.toHaveProperty("localFilePath");
  });

  it("round-trips supported text configuration without semantic loss", () => {
    const source = configuration();
    const imported = parseScenarioConfiguration(serializeScenarioConfiguration(source));
    expect(imported.artifactText).toBe("artifact");
    expect(imported.artifactName).toBe("release.bin");
    expect(imported.sbomText).toBe('{"bomFormat":"CycloneDX"}');
    expect(imported.provenanceText).toBe("");
    expect(JSON.parse(imported.policySource)).toEqual(JSON.parse(policy));
  });

  it("round-trips binary artifact bytes using canonical Base64", () => {
    const bytes = new Uint8Array([0, 1, 2, 127, 128, 255]);
    const source = configuration({
      artifactBytes: bytes,
      artifactEncoding: "base64",
      artifactText: undefined,
    });
    expect(
      parseScenarioConfiguration(serializeScenarioConfiguration(source)).artifactBytes,
    ).toEqual(bytes);
  });

  it("produces deterministic output for identical configuration", () => {
    expect(serializeScenarioConfiguration(configuration())).toBe(
      serializeScenarioConfiguration(configuration()),
    );
  });

  it("rejects malformed JSON, unknown format and unsupported versions", () => {
    expect(() => parseScenarioConfiguration("{")).toThrow("invalid JSON");
    const valid = serializeScenarioConfiguration(configuration());
    expect(() =>
      parseScenarioConfiguration(valid.replace("supplylens-scenario", "other")),
    ).toThrow("not a SupplyLens");
    expect(() =>
      parseScenarioConfiguration(
        valid.replace('"schema_version": "1"', '"schema_version": "2"'),
      ),
    ).toThrow("Unsupported scenario schema version");
  });

  it("rejects unknown properties and malformed policy/evidence", () => {
    const extra = JSON.parse(serializeScenarioConfiguration(configuration()));
    extra.secret = "must not be accepted";
    expect(() => parseScenarioConfiguration(JSON.stringify(extra))).toThrow(
      "only format",
    );
    const badPolicy = JSON.stringify({
      id: "p",
      version: "1",
      rules: [{ id: "x", requirement: "unknown" }],
    });
    expect(() => configuration({ policySource: badPolicy })).toThrow(
      "unsupported requirement",
    );
    expect(() => configuration({ sbomText: "{broken" })).toThrow("invalid JSON");
  });

  it("enforces existing artifact, evidence and policy byte limits", () => {
    expect(() =>
      configuration({ artifactBytes: new Uint8Array(MAX_ARTIFACT_BYTES + 1) }),
    ).toThrow("25 MB");
    expect(() =>
      configuration({ sbomText: "x".repeat(MAX_EVIDENCE_BYTES + 1) }),
    ).toThrow("2 MB");
    expect(() =>
      configuration({ policySource: " ".repeat(MAX_POLICY_BYTES + 1) }),
    ).toThrow("256 KB");
  });

  it("enforces the complete import file size boundary", () => {
    expect(() =>
      parseScenarioConfiguration(" ".repeat(MAX_SCENARIO_FILE_BYTES + 1)),
    ).toThrow("38 MB");
  });

  it("rejects duplicate evidence kinds, too many rules and non-canonical Base64", () => {
    const duplicate = JSON.parse(
      serializeScenarioConfiguration(configuration({ provenanceText: '{"p":1}' })),
    );
    duplicate.configuration.evidence.push({ kind: "sbom", content: '{"c":3}' });
    expect(() => parseScenarioConfiguration(JSON.stringify(duplicate))).toThrow(
      "at most one SBOM",
    );
    const tooManyRules = {
      id: "p",
      version: "1",
      rules: Array.from({ length: 101 }, (_, i) => ({
        id: String(i),
        requirement: "digest.match",
      })),
    };
    expect(() => configuration({ policySource: JSON.stringify(tooManyRules) })).toThrow(
      "1–100 rules",
    );
    const badBase64 = JSON.parse(
      serializeScenarioConfiguration(
        configuration({
          artifactBytes: new Uint8Array([1]),
          artifactEncoding: "base64",
        }),
      ),
    );
    badBase64.configuration.artifact.content.data = "%%%";
    expect(() => parseScenarioConfiguration(JSON.stringify(badBase64))).toThrow(
      "Base64",
    );
  });

  it("accepts the exact artifact, evidence and policy byte limits", () => {
    const artifactText = "a".repeat(MAX_ARTIFACT_BYTES);
    const evidenceContent = `{"payload":"${"e".repeat(MAX_EVIDENCE_BYTES - 14)}"}`;
    expect(new TextEncoder().encode(evidenceContent)).toHaveLength(MAX_EVIDENCE_BYTES);
    const policyAtLimit =
      policy +
      " ".repeat(MAX_POLICY_BYTES - new TextEncoder().encode(policy).byteLength);

    const result = configuration({
      artifactBytes: new TextEncoder().encode(artifactText),
      artifactText,
      sbomText: evidenceContent,
      policySource: policyAtLimit,
    });
    const parsed = parseScenarioConfiguration(serializeScenarioConfiguration(result));

    expect(parsed.artifactBytes).toHaveLength(MAX_ARTIFACT_BYTES);
    expect(new TextEncoder().encode(parsed.sbomText)).toHaveLength(MAX_EVIDENCE_BYTES);
  });

  it("measures evidence limits in UTF-8 bytes rather than JavaScript characters", () => {
    const multibyteEvidence = JSON.stringify({
      payload: "é".repeat(Math.floor(MAX_EVIDENCE_BYTES / 2)),
    });
    expect(new TextEncoder().encode(multibyteEvidence).byteLength).toBeGreaterThan(
      MAX_EVIDENCE_BYTES,
    );
    expect(() => configuration({ sbomText: multibyteEvidence })).toThrow("2 MB");
  });

  it("accepts a scenario file exactly at the import byte limit", () => {
    const serialized = serializeScenarioConfiguration(configuration());
    const exactBoundary =
      serialized +
      " ".repeat(
        MAX_SCENARIO_FILE_BYTES - new TextEncoder().encode(serialized).byteLength,
      );
    expect(new TextEncoder().encode(exactBoundary)).toHaveLength(
      MAX_SCENARIO_FILE_BYTES,
    );
    expect(parseScenarioConfiguration(exactBoundary).artifactName).toBe("release.bin");
  });

  it("rejects unsafe object shapes, prototype-like keys and non-scalar policy parameters", () => {
    const valid = JSON.parse(serializeScenarioConfiguration(configuration())) as Record<
      string,
      unknown
    >;
    const withPrototypeKey = JSON.parse(JSON.stringify(valid)) as Record<
      string,
      unknown
    >;
    Object.defineProperty(withPrototypeKey, "__proto__", {
      value: { polluted: true },
      enumerable: true,
    });
    expect(() => parseScenarioConfiguration(JSON.stringify(withPrototypeKey))).toThrow(
      "only format, schema_version and configuration",
    );
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();

    const withNestedParameter = JSON.parse(JSON.stringify(valid)) as {
      configuration: {
        policy: {
          rules: Array<{ parameters?: Record<string, unknown> }>;
        };
      };
    };
    withNestedParameter.configuration.policy.rules[0].parameters = {
      kind: { nested: "sbom" },
    };
    expect(() =>
      parseScenarioConfiguration(JSON.stringify(withNestedParameter)),
    ).toThrow("parameter keys must be at most 64 characters");

    const withUnexpectedEvidence = JSON.parse(JSON.stringify(valid)) as {
      configuration: { evidence: Array<Record<string, unknown>> };
    };
    withUnexpectedEvidence.configuration.evidence[0].content = ["not", "a", "document"];
    expect(() =>
      parseScenarioConfiguration(JSON.stringify(withUnexpectedEvidence)),
    ).toThrow("unique SBOM/provenance JSON documents");
  });

  it("enforces the supported evidence count and rejects non-object documents", () => {
    expect(MAX_EVIDENCE_DOCUMENTS).toBe(2);
    expect(() => configuration({ sbomText: "[]" })).toThrow("JSON object at its root");
    const duplicate = JSON.parse(
      serializeScenarioConfiguration(configuration({ provenanceText: '{"p":1}' })),
    );
    duplicate.configuration.evidence.push({
      kind: "provenance",
      content: '{"p":2}',
    });
    expect(() => parseScenarioConfiguration(JSON.stringify(duplicate))).toThrow(
      "at most one SBOM and one provenance",
    );
  });

  it("round-trips an imported configuration into the real browser assessment engine", async () => {
    const artifactText = [
      "SupplyLens demo release",
      "payment-service=payments-api",
      "version=2.4.1",
      "build=release",
    ].join("\n");
    const documents = await createScenarioDocuments("release-ready", artifactText);
    const sourcePolicy = {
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
    };
    const source = configuration({
      artifactName: "payments-api-2.4.1.bin",
      artifactBytes: new TextEncoder().encode(artifactText),
      artifactText,
      sbomText: documents.sbom,
      provenanceText: documents.provenance,
      policySource: JSON.stringify(sourcePolicy),
    });
    const imported = parseScenarioConfiguration(serializeScenarioConfiguration(source));
    const input = {
      artifactName: imported.artifactName,
      artifactBytes: imported.artifactBytes,
      evidence: [
        { id: "sbom-1", json: imported.sbomText },
        { id: "provenance-1", json: imported.provenanceText },
      ],
      policy: JSON.parse(imported.policySource),
    };

    const report = await assessBrowserInput(input);
    expect(report.execution_mode).toBe("browser_demo");
    expect(report.assessment.evidence).toHaveLength(2);
    expect(
      report.assessment.evidence.every((item) => item.subject_binding === "passed"),
    ).toBe(true);
    expect(report.assessment.policy.status).toBe("unknown");
    expect(report.cryptographic_verification).toBe("not_performed");
  });

  it("accepts exact rule, parameter and artifact-name limits and rejects the next value", () => {
    const rulesAtLimit = {
      id: "p",
      version: "1",
      rules: Array.from({ length: 100 }, (_, index) => ({
        id: `rule-${index}`,
        requirement: "digest.match",
      })),
    };
    expect(() =>
      configuration({
        artifactName: "a".repeat(255),
        policySource: JSON.stringify(rulesAtLimit),
      }),
    ).not.toThrow();
    expect(() => configuration({ artifactName: "a".repeat(256) })).toThrow(
      "1–255 characters",
    );

    const issuerAtLimit = {
      id: "p",
      version: "1",
      rules: [
        {
          id: "issuer",
          requirement: "issuer.identity",
          parameters: { issuer: "v".repeat(512) },
        },
      ],
    };
    expect(() =>
      configuration({ policySource: JSON.stringify(issuerAtLimit) }),
    ).not.toThrow();
    issuerAtLimit.rules[0].parameters.issuer += "v";
    expect(() =>
      configuration({ policySource: JSON.stringify(issuerAtLimit) }),
    ).toThrow("values at most 512 characters");
  });
});
