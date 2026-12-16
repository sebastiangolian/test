import { describe, expect, it } from "vitest";
import parityVectors from "../../../../../contracts/test-vectors/policy-parity-v1.json";
import {
  assessBrowserInput,
  evaluatePolicy,
  parseEvidence,
  sha256,
  type EvidenceResult,
  type PolicyRule,
} from "./engine";

const artifactDigest = "a".repeat(64);
const cyclonedx = (digest: string) =>
  JSON.stringify({
    bomFormat: "CycloneDX",
    specVersion: "1.5",
    version: 1,
    metadata: {
      component: {
        name: "release",
        hashes: [{ alg: "SHA-256", content: digest }],
      },
    },
  });

describe("browser assessment engine", () => {
  it("computes standard SHA-256 locally", async () => {
    const digest = await sha256(new TextEncoder().encode("abc"));
    expect(digest).toEqual({
      algorithm: "sha256",
      value: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    });
  });

  it("parses supported CycloneDX and binds the subject digest", () => {
    const result = parseEvidence("sbom-1", cyclonedx(artifactDigest), {
      algorithm: "sha256",
      value: artifactDigest,
    });
    expect(result.status).toBe("passed");
    expect(result.subjectBinding).toBe("passed");
    expect(result.format).toBe("cyclonedx");
  });

  it("does not pass mismatched or unsupported evidence", () => {
    const mismatch = parseEvidence("sbom-1", cyclonedx("b".repeat(64)), {
      algorithm: "sha256",
      value: artifactDigest,
    });
    const unsupported = parseEvidence(
      "sbom-2",
      JSON.stringify({ bomFormat: "CycloneDX", specVersion: "9.9" }),
      { algorithm: "sha256", value: artifactDigest },
    );
    expect(mismatch.subjectBinding).toBe("failed");
    expect(unsupported.status).toBe("unsupported");
  });

  it("returns structured failure for malformed JSON and size overflow", () => {
    expect(
      parseEvidence("bad", "{", {
        algorithm: "sha256",
        value: artifactDigest,
      }).status,
    ).toBe("failed");
    expect(
      parseEvidence("large", " ".repeat(2_000_001), {
        algorithm: "sha256",
        value: artifactDigest,
      }).diagnostics,
    ).toContain("EVIDENCE_SIZE_LIMIT_EXCEEDED");
  });

  it("evaluates materially different evidence inputs differently", () => {
    const matching: EvidenceResult = parseEvidence(
      "sbom-1",
      cyclonedx(artifactDigest),
      { algorithm: "sha256", value: artifactDigest },
    );
    const missing = evaluatePolicy(
      [
        {
          id: "required",
          requirement: "evidence.required",
          parameters: { kind: "sbom" },
        },
      ],
      [],
    );
    const present = evaluatePolicy(
      [
        {
          id: "required",
          requirement: "evidence.required",
          parameters: { kind: "sbom" },
        },
      ],
      [matching],
    );
    expect(missing.status).toBe("missing");
    expect(present.status).toBe("passed");
  });

  it("does not authenticate issuer claims in browser mode", () => {
    const result = evaluatePolicy(
      [
        {
          id: "issuer",
          requirement: "issuer.identity",
          parameters: { issuer: "https://issuer.example" },
        },
      ],
      [],
    );
    expect(result.status).toBe("unknown");
    expect(result.rules[0].reasonCode).toBe("ISSUER_AUTHENTICITY_NOT_VERIFIED");
  });

  it("executes aligned, mismatched and missing-evidence release scenarios from actual bytes", async () => {
    const artifactBytes = new TextEncoder().encode(
      "SupplyLens demo release v1\\npackage=payments-api\\nversion=2.4.1\\n",
    );
    const digest = await sha256(artifactBytes);
    const sbom = JSON.stringify({
      bomFormat: "CycloneDX",
      specVersion: "1.5",
      version: 1,
      metadata: {
        component: {
          name: "payments-api",
          version: "2.4.1",
          hashes: [{ alg: "SHA-256", content: digest.value }],
        },
      },
      components: [{ type: "library", name: "payment-core", version: "4.8.0" }],
    });
    const provenance = JSON.stringify({
      _type: "https://in-toto.io/Statement/v1",
      subject: [{ name: "payments-api-2.4.1.bin", digest: { sha256: digest.value } }],
      predicateType: "https://slsa.dev/provenance/v1",
      predicate: {
        buildDefinition: { buildType: "https://example.invalid/build" },
        runDetails: { builder: { id: "https://builder.example" } },
      },
    });
    const policy = {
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
      ],
    };

    const aligned = await assessBrowserInput({
      artifactName: "payments-api-2.4.1.bin",
      artifactBytes,
      evidence: [
        { id: "sbom-cyclonedx", json: sbom },
        { id: "provenance-slsa", json: provenance },
      ],
      policy,
    });
    expect(aligned.assessment.policy.status).toBe("passed");
    expect(aligned.assessment.evidence).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "sbom-cyclonedx", subject_binding: "passed" }),
        expect.objectContaining({ id: "provenance-slsa", subject_binding: "passed" }),
      ]),
    );

    const tampered = await assessBrowserInput({
      artifactName: "payments-api-2.4.1.bin",
      artifactBytes: new TextEncoder().encode(
        "SupplyLens demo release v1\\npackage=payments-api\\nversion=2.4.1\\ntampered\\n",
      ),
      evidence: [
        { id: "sbom-cyclonedx", json: sbom },
        { id: "provenance-slsa", json: provenance },
      ],
      policy,
    });
    expect(tampered.assessment.policy.status).toBe("failed");
    expect(tampered.assessment.policy.rules.find((rule) => rule.id === "subject-bound")?.status)
      .toBe("failed");

    const missing = await assessBrowserInput({
      artifactName: "payments-api-2.4.1.bin",
      artifactBytes,
      evidence: [{ id: "sbom-cyclonedx", json: sbom }],
      policy,
    });
    expect(missing.assessment.policy.status).toBe("missing");
    expect(
      missing.assessment.policy.rules.find((rule) => rule.id === "provenance-required")?.status,
    ).toBe("missing");
  });

  it("creates a deterministic browser report with crypto limitation", async () => {
    const input = {
      artifactName: "artifact.bin",
      artifactBytes: new TextEncoder().encode("abc"),
      evidence: [{ id: "sbom", json: cyclonedx(artifactDigest) }],
      policy: {
        id: "baseline",
        version: "1",
        rules: [{ id: "digest", requirement: "digest.match" as const }],
      },
    };
    const first = await assessBrowserInput(input);
    const second = await assessBrowserInput(input);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(first.execution_mode).toBe("browser_demo");
    expect(first.cryptographic_verification).toBe("not_performed");
    expect(first.assessment.checks).toContainEqual(
      expect.objectContaining({
        reason_code: "CRYPTOGRAPHIC_VERIFICATION_NOT_PERFORMED",
        status: "not_applicable",
      }),
    );
  });

  it("rejects unsupported policy versions and rule parameters", async () => {
    await expect(
      assessBrowserInput({
        artifactName: "artifact.bin",
        artifactBytes: new TextEncoder().encode("abc"),
        evidence: [],
        policy: {
          id: "baseline",
          version: "2",
          rules: [{ id: "digest", requirement: "digest.match" }],
        },
      }),
    ).rejects.toThrow("POLICY_VERSION_UNSUPPORTED");
    expect(() =>
      evaluatePolicy(
        [
          {
            id: "digest",
            requirement: "digest.match",
            parameters: { javascript: "return true" },
          },
        ],
        [],
      ),
    ).toThrow("POLICY_RULE_PARAMETERS_INVALID");
  });

  it("rejects oversized artifacts and excessive evidence collections before processing", async () => {
    await expect(
      assessBrowserInput({
        artifactName: "large.bin",
        artifactBytes: new Uint8Array(25_000_001),
        evidence: [],
        policy: {
          id: "baseline",
          version: "1",
          rules: [{ id: "digest", requirement: "digest.match" }],
        },
      }),
    ).rejects.toThrow("ARTIFACT_SIZE_LIMIT_EXCEEDED");

    await expect(
      assessBrowserInput({
        artifactName: "artifact.bin",
        artifactBytes: new Uint8Array(),
        evidence: Array.from({ length: 101 }, (_, index) => ({
          id: `evidence-${index}`,
          json: "{}",
        })),
        policy: {
          id: "baseline",
          version: "1",
          rules: [{ id: "digest", requirement: "digest.match" }],
        },
      }),
    ).rejects.toThrow("EVIDENCE_COUNT_LIMIT_EXCEEDED");
  });

  it("rejects duplicate policy rule identifiers at the public assessment boundary", async () => {
    await expect(
      assessBrowserInput({
        artifactName: "artifact.bin",
        artifactBytes: new Uint8Array(),
        evidence: [],
        policy: {
          id: "baseline",
          version: "1",
          rules: [
            { id: "same", requirement: "digest.match" },
            { id: "same", requirement: "provenance.present" },
          ],
        },
      }),
    ).rejects.toThrow("POLICY_RULE_ID_INVALID");
  });

  it("rejects unknown policy requirements", () => {
    expect(() =>
      evaluatePolicy([{ id: "bad", requirement: "user.javascript" as never }], []),
    ).toThrow("POLICY_REQUIREMENT_UNSUPPORTED");
  });
});

describe("browser evidence standards boundaries", () => {
  it("supports the SPDX 2.3 described-package subject subset", () => {
    const source = JSON.stringify({
      spdxVersion: "SPDX-2.3",
      packages: [
        {
          name: "release",
          SPDXID: "SPDXRef-Release",
          checksums: [{ algorithm: "SHA256", checksumValue: artifactDigest }],
        },
      ],
      documentDescribes: ["SPDXRef-Release"],
    });
    const result = parseEvidence("spdx", source, {
      algorithm: "sha256",
      value: artifactDigest,
    });
    expect(result.status).toBe("passed");
    expect(result.subjectBinding).toBe("passed");
  });

  it("supports SLSA provenance v1 in an in-toto Statement v1", () => {
    const source = JSON.stringify({
      _type: "https://in-toto.io/Statement/v1",
      subject: [{ name: "release", digest: { sha256: artifactDigest } }],
      predicateType: "https://slsa.dev/provenance/v1",
      predicate: {
        buildDefinition: { buildType: "https://example.invalid/build" },
        runDetails: { builder: { id: "https://builder.example" } },
      },
    });
    const result = parseEvidence("provenance", source, {
      algorithm: "sha256",
      value: artifactDigest,
    });
    expect(result.format).toBe("slsa-provenance");
    expect(result.status).toBe("passed");
    expect(result.subjectBinding).toBe("passed");
  });

  it("fails malformed supported evidence structures", () => {
    const malformedSlsa = parseEvidence(
      "slsa",
      JSON.stringify({
        _type: "https://in-toto.io/Statement/v1",
        subject: [{ name: "release", digest: { sha256: artifactDigest } }],
        predicateType: "https://slsa.dev/provenance/v1",
        predicate: { buildDefinition: {}, runDetails: {} },
      }),
      { algorithm: "sha256", value: artifactDigest },
    );
    expect(malformedSlsa.status).toBe("failed");
  });

  it("rejects unsupported in-toto predicates and digest algorithms", () => {
    const statement = JSON.stringify({
      _type: "https://in-toto.io/Statement/v1",
      subject: [{ name: "release", digest: { sha256: artifactDigest } }],
      predicateType: "https://example.invalid/custom/v1",
      predicate: {},
    });
    const unsupportedPredicate = parseEvidence("custom", statement, {
      algorithm: "sha256",
      value: artifactDigest,
    });
    const unsupportedDigest = parseEvidence(
      "sha512",
      cyclonedx(artifactDigest).replace("SHA-256", "SHA-512"),
      { algorithm: "sha256", value: artifactDigest },
    );
    expect(unsupportedPredicate.status).toBe("unsupported");
    expect(unsupportedDigest.status).toBe("unsupported");
  });
});

describe("shared Python/TypeScript policy contract vectors", () => {
  it.each(parityVectors.cases)("$id has the shared outcome", (vector) => {
    const evidence: EvidenceResult[] = vector.evidence.map((item) => ({
      id: item.id,
      kind: item.kind as EvidenceResult["kind"],
      format: item.kind === "provenance" ? "slsa-provenance" : "cyclonedx",
      status: item.status as EvidenceResult["status"],
      subjectBinding: item.subject_binding as EvidenceResult["subjectBinding"],
      subjectDigests:
        "digest" in item && typeof item.digest === "string"
          ? [{ algorithm: "sha256", value: item.digest }]
          : [],
      diagnostics: [],
    }));
    const rule: PolicyRule = {
      id: vector.rule.id,
      requirement: vector.rule.requirement as PolicyRule["requirement"],
      ...("parameters" in vector.rule && vector.rule.parameters
        ? {
            parameters: Object.entries(vector.rule.parameters).reduce<
              Record<string, string>
            >((normalized, [key, value]) => {
              if (typeof value !== "string") {
                throw new Error(
                  `Invalid policy parity parameter for ${vector.id}: ${key}=${JSON.stringify(value)}`,
                );
              }
              normalized[key] = value;
              return normalized;
            }, {}),
          }
        : {}),
    };
    expect(evaluatePolicy([rule], evidence).status).toBe(vector.expected);
  });
});

describe("browser engine fail-closed and failure boundaries", () => {
  it("does not promote unsupported or invalid evidence to a required-evidence pass", () => {
    const unsupported: EvidenceResult = {
      id: "unsupported",
      kind: "sbom",
      format: "cyclonedx",
      status: "unsupported",
      subjectBinding: "unknown",
      subjectDigests: [],
      diagnostics: ["EVIDENCE_VERSION_UNSUPPORTED"],
    };
    const invalid: EvidenceResult = {
      ...unsupported,
      id: "invalid",
      status: "failed",
      diagnostics: ["EVIDENCE_STRUCTURE_INVALID"],
    };
    const rule: PolicyRule = {
      id: "required",
      requirement: "evidence.required",
      parameters: { kind: "sbom" },
    };
    expect(evaluatePolicy([rule], [unsupported]).status).toBe("unsupported");
    expect(evaluatePolicy([rule], [invalid]).status).toBe("failed");
  });

  it("does not pass schema validity when any supplied matching document is invalid", () => {
    const good = parseEvidence("good", cyclonedx(artifactDigest), {
      algorithm: "sha256",
      value: artifactDigest,
    });
    const bad: EvidenceResult = {
      ...good,
      id: "bad",
      status: "failed",
      diagnostics: ["EVIDENCE_STRUCTURE_INVALID"],
    };
    expect(
      evaluatePolicy(
        [
          {
            id: "schema",
            requirement: "schema.valid",
            parameters: { kind: "sbom" },
          },
        ],
        [good, bad],
      ).status,
    ).toBe("failed");
  });

  it("rejects empty rule lists and duplicate evidence IDs at assessment boundary", async () => {
    const base = {
      artifactName: "artifact.bin",
      artifactBytes: new Uint8Array([1, 2, 3]),
      evidence: [],
      policy: { id: "baseline", version: "1", rules: [] },
    };
    await expect(assessBrowserInput(base)).rejects.toThrow("POLICY_RULE_COUNT_INVALID");
    await expect(
      assessBrowserInput({
        ...base,
        policy: {
          id: "baseline",
          version: "1",
          rules: [{ id: "digest", requirement: "digest.match" }],
        },
        evidence: [
          { id: "duplicate", json: "{}" },
          { id: "duplicate", json: "{}" },
        ],
      }),
    ).rejects.toThrow("EVIDENCE_ID_DUPLICATE");
  });

  it("changes the computed artifact digest when the supplied bytes change", async () => {
    const common = {
      artifactName: "artifact.bin",
      evidence: [],
      policy: {
        id: "baseline",
        version: "1",
        rules: [{ id: "digest", requirement: "digest.match" as const }],
      },
    };
    const first = await assessBrowserInput({
      ...common,
      artifactBytes: new TextEncoder().encode("first"),
    });
    const second = await assessBrowserInput({
      ...common,
      artifactBytes: new TextEncoder().encode("second"),
    });
    expect(first.assessment.subject.digests[0].value).not.toBe(
      second.assessment.subject.digests[0].value,
    );
    expect(first.assessment.policy.status).toBe("missing");
    expect(second.assessment.policy.status).toBe("missing");
  });
});
