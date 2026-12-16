import { sha256 } from "./engine";

export type Scenario =
  "starter" | "release-ready" | "missing-provenance" | "digest-mismatch";

export interface ScenarioDocuments {
  sbom: string;
  provenance: string;
}

const ARTIFACT_NAME = "payments-api-2.4.1.bin";

function json(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

/**
 * Builds deterministic, illustrative evidence for the supplied artifact bytes.
 * Digest values are computed locally; builder and issuer authenticity are not
 * asserted by these sample documents.
 */
export async function createScenarioDocuments(
  scenario: Scenario,
  artifactText: string,
): Promise<ScenarioDocuments> {
  const digest = await sha256(new TextEncoder().encode(artifactText));
  const subjectDigest = scenario === "digest-mismatch" ? "0".repeat(64) : digest.value;

  const sbom = {
    bomFormat: "CycloneDX",
    specVersion: "1.5",
    serialNumber: "urn:uuid:8b8b0e8a-5e75-4a2d-8f25-2c4a4b8f2401",
    version: 1,
    metadata: {
      component: {
        type: "application",
        name: "payments-api",
        version: "2.4.1",
        hashes: [{ alg: "SHA-256", content: subjectDigest }],
      },
    },
    components: [
      {
        type: "library",
        name: "payment-core",
        version: "4.8.2",
        purl: "pkg:npm/payment-core@4.8.2",
      },
    ],
  };

  const provenance = {
    _type: "https://in-toto.io/Statement/v1",
    subject: [{ name: ARTIFACT_NAME, digest: { sha256: subjectDigest } }],
    predicateType: "https://slsa.dev/provenance/v1",
    predicate: {
      buildDefinition: {
        buildType: "https://example.invalid/build-types/containerized-release/v1",
      },
      runDetails: {
        builder: { id: "https://builder.example.invalid/payments-api" },
      },
    },
  };

  return {
    sbom: scenario === "starter" ? "" : json(sbom),
    provenance:
      scenario === "starter" || scenario === "missing-provenance"
        ? ""
        : json(provenance),
  };
}
