import type { PolicyRule } from "./engine";

export const SCENARIO_FORMAT = "supplylens-scenario";
export const SCENARIO_SCHEMA_VERSION = "1";
export const MAX_ARTIFACT_BYTES = 25_000_000;
export const MAX_EVIDENCE_BYTES = 2_000_000;
export const MAX_POLICY_BYTES = 256_000;
export const MAX_EVIDENCE_DOCUMENTS = 2;
export const MAX_POLICY_RULES = 100;
export const MAX_SCENARIO_FILE_BYTES = 38_000_000;

type ArtifactContent =
  { encoding: "utf-8"; data: string } | { encoding: "base64"; data: string };

export interface ScenarioConfiguration {
  format: typeof SCENARIO_FORMAT;
  schema_version: typeof SCENARIO_SCHEMA_VERSION;
  configuration: {
    artifact: { name: string; content: ArtifactContent };
    evidence: Array<{ kind: "sbom" | "provenance"; content: string }>;
    policy: { id: string; version: string; rules: PolicyRule[] };
  };
}

export interface ParsedScenarioConfiguration {
  artifactName: string;
  artifactBytes: Uint8Array;
  artifactEncoding: "utf-8" | "base64";
  artifactText: string | null;
  sbomText: string;
  provenanceText: string;
  policySource: string;
}

const encoder = new TextEncoder();
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const hasExactKeys = (value: Record<string, unknown>, keys: string[]) =>
  Object.keys(value).length === keys.length &&
  keys.every((key) => Object.prototype.hasOwnProperty.call(value, key));
function fail(message: string): never {
  throw new Error(message);
}

function decodeBase64(value: string): Uint8Array {
  if (
    value.length % 4 !== 0 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)
  ) {
    return fail("Artifact content is not canonical Base64.");
  }
  let binary: string;
  try {
    binary = atob(value);
  } catch {
    return fail("Artifact content is not valid Base64.");
  }
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  if (encodeBase64(bytes) !== value) {
    return fail("Artifact content is not canonical Base64.");
  }
  return bytes;
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function validatePolicy(value: unknown): asserts value is {
  id: string;
  version: string;
  rules: PolicyRule[];
} {
  if (!isRecord(value)) {
    fail("Policy must be an object.");
  }
  if (
    !hasExactKeys(value, ["id", "version", "rules"]) ||
    typeof value.id !== "string" ||
    !value.id.trim() ||
    typeof value.version !== "string" ||
    !value.version.trim() ||
    !Array.isArray(value.rules) ||
    value.rules.length < 1 ||
    value.rules.length > MAX_POLICY_RULES
  ) {
    fail("Policy must contain non-empty id and version fields and 1–100 rules.");
  }

  const ids = new Set<string>();
  const requirements = new Set([
    "evidence.required",
    "digest.match",
    "schema.valid",
    "provenance.present",
    "issuer.identity",
  ]);
  for (const candidate of value.rules) {
    if (
      !isRecord(candidate) ||
      Object.keys(candidate).some(
        (key) => !["id", "requirement", "required", "parameters"].includes(key),
      ) ||
      typeof candidate.id !== "string" ||
      !candidate.id.trim() ||
      candidate.id.length > 128 ||
      ids.has(candidate.id) ||
      typeof candidate.requirement !== "string" ||
      candidate.requirement.length > 64 ||
      !requirements.has(candidate.requirement) ||
      (candidate.required !== undefined && typeof candidate.required !== "boolean")
    ) {
      fail(
        "Policy contains an invalid rule, duplicate rule id or unsupported requirement.",
      );
    }
    ids.add(candidate.id);

    if (candidate.parameters !== undefined && !isRecord(candidate.parameters)) {
      fail("Policy parameters must be an object of scalar strings.");
    }
    const parameters = candidate.parameters ?? {};
    if (!isRecord(parameters) || Object.keys(parameters).length > 8) {
      fail("Each policy rule may contain at most 8 scalar parameters.");
    }
    for (const [key, parameter] of Object.entries(parameters)) {
      if (
        !key ||
        key.length > 64 ||
        typeof parameter !== "string" ||
        parameter.length > 512
      ) {
        fail(
          "Policy parameter keys must be at most 64 characters and values at most 512 characters.",
        );
      }
    }

    const keys = Object.keys(parameters);
    const expected =
      candidate.requirement === "evidence.required" ||
      candidate.requirement === "schema.valid"
        ? ["kind"]
        : candidate.requirement === "issuer.identity"
          ? ["issuer"]
          : [];
    if (
      keys.length !== expected.length ||
      expected.some((key) => !Object.prototype.hasOwnProperty.call(parameters, key))
    ) {
      fail(
        `Policy requirement "${candidate.requirement}" has missing or unsupported parameters.`,
      );
    }
    if (
      expected[0] === "kind" &&
      !["sbom", "provenance", "signature_bundle"].includes(String(parameters.kind))
    ) {
      fail("Policy evidence kind is not supported.");
    }
    if (expected[0] === "issuer" && !(parameters.issuer as string).trim()) {
      fail("Policy issuer parameter must not be empty.");
    }
  }
}

function validateEvidence(value: unknown): asserts value is Array<{
  kind: "sbom" | "provenance";
  content: string;
}> {
  if (!Array.isArray(value) || value.length > MAX_EVIDENCE_DOCUMENTS) {
    fail("Scenario must contain at most one SBOM and one provenance document.");
  }
  const kinds = new Set<string>();
  for (const item of value) {
    if (!isRecord(item)) {
      fail("Evidence entries must be objects.");
    }
    if (
      !hasExactKeys(item, ["kind", "content"]) ||
      (item.kind !== "sbom" && item.kind !== "provenance") ||
      typeof item.content !== "string" ||
      kinds.has(item.kind)
    ) {
      fail("Evidence must contain unique SBOM/provenance JSON documents only.");
    }
    kinds.add(item.kind);
    const size = encoder.encode(item.content).byteLength;
    if (size > MAX_EVIDENCE_BYTES) {
      fail(`${item.kind.toUpperCase()} document exceeds the 2 MB size limit.`);
    }
    if (!item.content.trim()) {
      fail(`${item.kind.toUpperCase()} evidence content must not be empty.`);
    }
    {
      let parsed: unknown;
      try {
        parsed = JSON.parse(item.content) as unknown;
      } catch {
        fail(`${item.kind.toUpperCase()} document contains invalid JSON.`);
      }
      if (!isRecord(parsed)) {
        fail(
          `${item.kind.toUpperCase()} document must have a JSON object at its root.`,
        );
      }
    }
  }
}

export function createScenarioConfiguration(input: {
  artifactName: string;
  artifactBytes: Uint8Array;
  artifactEncoding: "utf-8" | "base64";
  artifactText?: string;
  sbomText: string;
  provenanceText: string;
  policySource: string;
}): ScenarioConfiguration {
  if (!input.artifactName.trim() || input.artifactName.length > 255) {
    fail("Artifact name must contain 1–255 characters.");
  }
  if (input.artifactBytes.byteLength > MAX_ARTIFACT_BYTES) {
    fail("Artifact exceeds the 25 MB size limit.");
  }
  if (encoder.encode(input.policySource).byteLength > MAX_POLICY_BYTES) {
    fail("Policy exceeds the 256 KB size limit.");
  }
  let policy: unknown;
  try {
    policy = JSON.parse(input.policySource) as unknown;
  } catch {
    fail("Policy contains invalid JSON.");
  }
  validatePolicy(policy);

  const evidence = [
    ...(input.sbomText.trim()
      ? [{ kind: "sbom" as const, content: input.sbomText }]
      : []),
    ...(input.provenanceText.trim()
      ? [{ kind: "provenance" as const, content: input.provenanceText }]
      : []),
  ];
  validateEvidence(evidence);

  const artifactContent: ArtifactContent =
    input.artifactEncoding === "utf-8"
      ? {
          encoding: "utf-8",
          data:
            input.artifactText ??
            new TextDecoder("utf-8", { fatal: true }).decode(input.artifactBytes),
        }
      : { encoding: "base64", data: encodeBase64(input.artifactBytes) };

  return {
    format: SCENARIO_FORMAT,
    schema_version: SCENARIO_SCHEMA_VERSION,
    configuration: {
      artifact: { name: input.artifactName, content: artifactContent },
      evidence,
      policy: policy as ScenarioConfiguration["configuration"]["policy"],
    },
  };
}

export function serializeScenarioConfiguration(
  configuration: ScenarioConfiguration,
): string {
  const serialized = `${JSON.stringify(configuration, null, 2)}\n`;
  if (encoder.encode(serialized).byteLength > MAX_SCENARIO_FILE_BYTES) {
    fail("Exported scenario exceeds the 38 MB file limit.");
  }
  return serialized;
}

export function parseScenarioConfiguration(
  source: string,
): ParsedScenarioConfiguration {
  if (encoder.encode(source).byteLength > MAX_SCENARIO_FILE_BYTES) {
    fail("Scenario file exceeds the 38 MB import limit.");
  }
  let value: unknown;
  try {
    value = JSON.parse(source) as unknown;
  } catch {
    fail("Scenario file contains invalid JSON.");
  }
  if (!isRecord(value)) {
    fail("Scenario file must contain a JSON object.");
  }
  if (!hasExactKeys(value, ["format", "schema_version", "configuration"])) {
    fail("Scenario file must contain only format, schema_version and configuration.");
  }
  if (value.format !== SCENARIO_FORMAT) {
    fail("This file is not a SupplyLens scenario configuration.");
  }
  if (value.schema_version !== SCENARIO_SCHEMA_VERSION) {
    fail(
      `Unsupported scenario schema version: ${String(value.schema_version)}. This playground supports version 1.`,
    );
  }

  const configuration = value.configuration;
  if (
    !isRecord(configuration) ||
    !hasExactKeys(configuration, ["artifact", "evidence", "policy"])
  ) {
    fail("Scenario configuration must contain artifact, evidence and policy only.");
  }
  const artifact = configuration.artifact;
  if (!isRecord(artifact)) {
    fail("Scenario artifact configuration must be an object.");
  }
  if (!hasExactKeys(artifact, ["name", "content"])) {
    fail("Scenario artifact configuration must contain name and content only.");
  }
  if (
    typeof artifact.name !== "string" ||
    !artifact.name.trim() ||
    artifact.name.length > 255
  ) {
    fail("Scenario artifact name must contain 1–255 characters.");
  }

  const artifactContent = artifact.content;
  if (!isRecord(artifactContent)) {
    fail("Scenario artifact content must be an object.");
  }
  if (
    !hasExactKeys(artifactContent, ["encoding", "data"]) ||
    typeof artifactContent.data !== "string"
  ) {
    fail("Scenario artifact content is invalid.");
  }
  const artifactEncoding = artifactContent.encoding;
  let artifactBytes: Uint8Array = new Uint8Array();
  let artifactText: string | null = null;
  if (artifactEncoding === "utf-8") {
    artifactText = artifactContent.data;
    artifactBytes = encoder.encode(artifactContent.data);
  } else if (artifactEncoding === "base64") {
    artifactBytes = decodeBase64(artifactContent.data);
  } else {
    fail("Artifact encoding must be utf-8 or base64.");
  }
  if (artifactBytes.byteLength > MAX_ARTIFACT_BYTES) {
    fail("Artifact exceeds the 25 MB size limit.");
  }

  validateEvidence(configuration.evidence);
  validatePolicy(configuration.policy);
  const sbomText =
    configuration.evidence.find((item) => item.kind === "sbom")?.content ?? "";
  const provenanceText =
    configuration.evidence.find((item) => item.kind === "provenance")?.content ?? "";
  const policySource = JSON.stringify(configuration.policy);
  if (encoder.encode(policySource).byteLength > MAX_POLICY_BYTES) {
    fail("Policy exceeds the 256 KB size limit.");
  }

  return {
    artifactName: artifact.name,
    artifactBytes,
    artifactEncoding,
    artifactText,
    sbomText,
    provenanceText,
    policySource,
  };
}
