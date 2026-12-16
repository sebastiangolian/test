/**
 * Browser-safe SupplyLens assessment engine.
 *
 * This deliberately implements only a documented subset of evidence parsing
 * and policy evaluation. It performs local SHA-256 and structural checks; it
 * never verifies signatures, certificates, transparency proofs or identities.
 */

export type Outcome =
  | "passed"
  | "failed"
  | "missing"
  | "unknown"
  | "unsupported"
  | "error"
  | "not_applicable";
export type EvidenceKind = "sbom" | "provenance" | "signature_bundle";
export interface Digest {
  algorithm: "sha256";
  value: string;
}
export interface EvidenceResult {
  id: string;
  kind: EvidenceKind;
  format: string;
  formatVersion?: string;
  status: Outcome;
  subjectBinding: Outcome;
  subjectDigests: Digest[];
  diagnostics: string[];
}
export interface PolicyRule {
  id: string;
  requirement:
    | "evidence.required"
    | "digest.match"
    | "schema.valid"
    | "provenance.present"
    | "issuer.identity";
  required?: boolean;
  parameters?: Record<string, string>;
}
export interface RuleResult {
  id: string;
  status: Outcome;
  reasonCode: string;
  explanation: string;
  evidenceRefs: string[];
}
export interface BrowserAssessment {
  schema_version: "1";
  execution_mode: "browser_demo";
  cryptographic_verification: "not_performed";
  tool: { name: "supplylens"; version: string };
  assessment: {
    id: string;
    subject: { name: string; digests: Digest[] };
    evidence: Array<{
      id: string;
      kind: EvidenceKind;
      format: string;
      format_version?: string;
      status: Outcome;
      subject_binding: Outcome;
    }>;
    checks: Array<{
      id: string;
      kind: string;
      status: Outcome;
      reason_code: string;
      message: string;
    }>;
    policy: {
      id: string;
      version: string;
      status: Outcome;
      rules: Array<{
        id: string;
        status: Outcome;
        explanation: string;
        evidence_refs: string[];
      }>;
    };
  };
  limitations: string[];
}

const MAX_EVIDENCE_BYTES = 2_000_000;
const MAX_ARTIFACT_BYTES = 25_000_000;
const MAX_EVIDENCE_DOCUMENTS = 100;
const MAX_RULES = 100;
const SUPPORTED_KINDS = new Set<EvidenceKind>([
  "sbom",
  "provenance",
  "signature_bundle",
]);
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const nonEmpty = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;
const stable = <T>(items: T[], key: (item: T) => string): T[] =>
  [...items].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));

export async function sha256(bytes: ArrayBuffer | Uint8Array): Promise<Digest> {
  if (!globalThis.crypto?.subtle) {
    throw new Error(
      "WEB_CRYPTO_UNAVAILABLE: SHA-256 is unavailable in this browser context.",
    );
  }
  const input: ArrayBuffer =
    bytes instanceof Uint8Array
      ? (new Uint8Array(bytes).buffer as ArrayBuffer)
      : bytes.slice(0);
  let hash: ArrayBuffer;
  try {
    hash = await globalThis.crypto.subtle.digest("SHA-256", input);
  } catch (error) {
    const detail =
      error instanceof Error ? error.message : "unknown Web Crypto failure";
    throw new Error(`WEB_CRYPTO_FAILED: SHA-256 computation failed (${detail}).`);
  }
  return {
    algorithm: "sha256",
    value: Array.from(new Uint8Array(hash), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join(""),
  };
}

function digestList(value: unknown): Digest[] {
  if (!isRecord(value)) return [];
  const result: Digest[] = [];
  for (const [algorithm, raw] of Object.entries(value)) {
    if (algorithm.toLowerCase().replaceAll("-", "") !== "sha256") continue;
    if (typeof raw !== "string" || !/^[a-f\d]{64}$/i.test(raw)) continue;
    result.push({ algorithm: "sha256", value: raw.toLowerCase() });
  }
  return result;
}

function hasUnsupportedDigestAlgorithm(
  document: Record<string, unknown>,
  format: string,
): boolean {
  let digestMaps: unknown[] = [];
  if (format === "spdx") {
    const packages = Array.isArray(document.packages) ? document.packages : [];
    const described = Array.isArray(document.documentDescribes)
      ? document.documentDescribes
      : [];
    digestMaps = packages
      .filter((item) => isRecord(item) && described.includes(item.SPDXID))
      .flatMap((item) => {
        if (!isRecord(item) || !Array.isArray(item.checksums)) return [];
        return item.checksums.flatMap((checksum) => {
          if (!isRecord(checksum) || !nonEmpty(checksum.algorithm)) return [];
          return [checksum.algorithm];
        });
      });
  } else if (format === "cyclonedx") {
    const metadata = isRecord(document.metadata) ? document.metadata : {};
    const component = isRecord(metadata.component) ? metadata.component : {};
    const hashes = Array.isArray(component.hashes) ? component.hashes : [];
    digestMaps = hashes.flatMap((item) =>
      isRecord(item) && nonEmpty(item.alg) ? [item.alg] : [],
    );
  } else {
    const subjects = Array.isArray(document.subject) ? document.subject : [];
    const subject = isRecord(subjects[0]) ? subjects[0] : {};
    const digest = isRecord(subject.digest) ? subject.digest : {};
    digestMaps = Object.keys(digest);
  }
  return digestMaps.some(
    (algorithm) =>
      typeof algorithm !== "string" ||
      algorithm.toLowerCase().replaceAll("-", "") !== "sha256",
  );
}

function extractSubject(document: Record<string, unknown>, format: string): Digest[] {
  if (format === "spdx") {
    const packages = Array.isArray(document.packages) ? document.packages : [];
    const described = Array.isArray(document.documentDescribes)
      ? document.documentDescribes
      : [];
    const subjects: Digest[] = [];
    for (const item of packages) {
      if (!isRecord(item) || !described.includes(item.SPDXID)) continue;
      const checksums = Array.isArray(item.checksums) ? item.checksums : [];
      for (const checksum of checksums) {
        if (!isRecord(checksum)) continue;
        const algorithm = String(checksum.algorithm ?? "")
          .toLowerCase()
          .replaceAll("-", "");
        if (algorithm === "sha256" && typeof checksum.checksumValue === "string") {
          subjects.push(...digestList({ sha256: checksum.checksumValue }));
        }
      }
    }
    return stable(subjects, (item) => item.value);
  }
  if (format === "cyclonedx") {
    const metadata = isRecord(document.metadata) ? document.metadata : {};
    const component = isRecord(metadata.component) ? metadata.component : {};
    const hashes = Array.isArray(component.hashes) ? component.hashes : [];
    return stable(
      hashes.flatMap((item) => {
        if (!isRecord(item) || !nonEmpty(item.alg) || !nonEmpty(item.content)) {
          return [];
        }
        return digestList({ [item.alg]: item.content });
      }),
      (item) => item.value,
    );
  }
  if (format === "in-toto" || format === "slsa-provenance") {
    const subjects = Array.isArray(document.subject) ? document.subject : [];
    return stable(
      subjects.flatMap((item) => (isRecord(item) ? digestList(item.digest) : [])),
      (item) => item.value,
    );
  }
  return [];
}

export function parseEvidence(
  id: string,
  source: string,
  artifactDigest: Digest,
): EvidenceResult {
  if (!nonEmpty(id)) throw new Error("EVIDENCE_ID_INVALID");
  if (typeof source !== "string") throw new Error("EVIDENCE_SOURCE_INVALID");
  const fail = (format: string, status: Outcome, code: string): EvidenceResult => ({
    id,
    kind: "sbom",
    format,
    status,
    subjectBinding: "unknown",
    subjectDigests: [],
    diagnostics: [code],
  });
  if (new TextEncoder().encode(source).byteLength > MAX_EVIDENCE_BYTES) {
    return fail("unknown", "error", "EVIDENCE_SIZE_LIMIT_EXCEEDED");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(source) as unknown;
  } catch {
    return fail("unknown", "failed", "EVIDENCE_JSON_MALFORMED");
  }
  if (!isRecord(parsed)) {
    return fail("unknown", "failed", "EVIDENCE_ROOT_NOT_OBJECT");
  }

  let format = "unknown";
  let version: string | undefined;
  let kind: EvidenceKind = "sbom";
  let supported = true;
  if (parsed.spdxVersion !== undefined) {
    format = "spdx";
    version = String(parsed.spdxVersion);
    supported = version === "SPDX-2.3";
    const packages: unknown[] = Array.isArray(parsed.packages) ? parsed.packages : [];
    const described: unknown[] = Array.isArray(parsed.documentDescribes)
      ? parsed.documentDescribes
      : [];
    supported =
      supported &&
      Array.isArray(parsed.packages) &&
      Array.isArray(parsed.documentDescribes) &&
      described.length > 0 &&
      packages.every(
        (item: unknown) =>
          isRecord(item) &&
          nonEmpty(item.name) &&
          (item.checksums === undefined ||
            (Array.isArray(item.checksums) && item.checksums.every(isRecord))),
      );
    if (supported) {
      const ids = new Set(packages.filter(isRecord).map((item) => item.SPDXID));
      supported =
        described.length === 1 &&
        described.every((item: unknown) => typeof item === "string" && ids.has(item));
    }
  } else if (parsed.bomFormat === "CycloneDX") {
    format = "cyclonedx";
    version = String(parsed.specVersion ?? "");
    supported =
      ["1.5", "1.6"].includes(version) &&
      isRecord(parsed.metadata) &&
      isRecord(parsed.metadata.component) &&
      (() => {
        const metadata = parsed.metadata as Record<string, unknown>;
        const component = metadata.component as Record<string, unknown>;
        const hashes = component.hashes;
        const components = parsed.components;
        return (
          (hashes === undefined || (Array.isArray(hashes) && hashes.every(isRecord))) &&
          (components === undefined ||
            (Array.isArray(components) &&
              components.every((item) => isRecord(item) && nonEmpty(item.name))))
        );
      })();
  } else if (
    parsed._type === "https://in-toto.io/Statement/v1" &&
    parsed.predicateType === "https://slsa.dev/provenance/v1"
  ) {
    format = "slsa-provenance";
    version = "v1";
    kind = "provenance";
    supported =
      Array.isArray(parsed.subject) &&
      parsed.subject.length === 1 &&
      isRecord(parsed.predicate) &&
      (() => {
        const predicate = parsed.predicate as Record<string, unknown>;
        const buildDefinition = isRecord(predicate.buildDefinition)
          ? predicate.buildDefinition
          : {};
        const runDetails = isRecord(predicate.runDetails) ? predicate.runDetails : {};
        const builder = isRecord(runDetails.builder) ? runDetails.builder : {};
        return nonEmpty(buildDefinition.buildType) && nonEmpty(builder.id);
      })();
  } else if (parsed._type === "https://in-toto.io/Statement/v1") {
    format = "in-toto";
    version = "1";
    kind = "provenance";
    supported =
      Array.isArray(parsed.subject) &&
      parsed.subject.length === 1 &&
      nonEmpty(parsed.predicateType) &&
      isRecord(parsed.predicate);
  } else {
    return fail(format, "unsupported", "EVIDENCE_FORMAT_UNSUPPORTED");
  }

  if (!supported) {
    const unsupportedVersion =
      (format === "spdx" && version !== "SPDX-2.3") ||
      (format === "cyclonedx" && !["1.5", "1.6"].includes(version ?? ""));
    return {
      id,
      kind,
      format,
      formatVersion: version,
      status: unsupportedVersion ? "unsupported" : "failed",
      subjectBinding: "unknown",
      subjectDigests: [],
      diagnostics: [
        unsupportedVersion
          ? "EVIDENCE_VERSION_UNSUPPORTED"
          : "EVIDENCE_STRUCTURE_INVALID",
      ],
    };
  }
  if (
    (format === "in-toto" || format === "slsa-provenance") &&
    parsed.predicateType !== "https://slsa.dev/provenance/v1"
  ) {
    return {
      id,
      kind,
      format: "in-toto",
      formatVersion: "1",
      status: "unsupported",
      subjectBinding: "unknown",
      subjectDigests: [],
      diagnostics: ["INTOTO_PREDICATE_UNSUPPORTED"],
    };
  }
  if (hasUnsupportedDigestAlgorithm(parsed, format)) {
    return {
      id,
      kind,
      format,
      formatVersion: version,
      status: "unsupported",
      subjectBinding: "unknown",
      subjectDigests: [],
      diagnostics: ["EVIDENCE_SUBJECT_DIGEST_ALGORITHM_UNSUPPORTED"],
    };
  }
  const subjectDigests = extractSubject(parsed, format);
  if (subjectDigests.length === 0) {
    return {
      id,
      kind,
      format,
      formatVersion: version,
      status: "failed",
      subjectBinding: "missing",
      subjectDigests,
      diagnostics: ["EVIDENCE_SUBJECT_SHA256_MISSING"],
    };
  }
  const matched = subjectDigests.some(
    (item) =>
      item.algorithm === artifactDigest.algorithm &&
      item.value === artifactDigest.value,
  );
  return {
    id,
    kind,
    format,
    formatVersion: version,
    status: "passed",
    subjectBinding: matched ? "passed" : "failed",
    subjectDigests,
    diagnostics: matched ? [] : ["EVIDENCE_SUBJECT_DIGEST_MISMATCH"],
  };
}

function ruleResult(
  rule: PolicyRule,
  status: Outcome,
  reasonCode: string,
  explanation: string,
  refs: string[] = [],
): RuleResult {
  return {
    id: rule.id,
    status,
    reasonCode,
    explanation: `${reasonCode}: ${explanation}`,
    evidenceRefs: [...new Set(refs)].sort(),
  };
}

export function evaluatePolicy(
  rules: PolicyRule[],
  evidence: EvidenceResult[],
): { status: Outcome; rules: RuleResult[] } {
  if (!Array.isArray(rules) || rules.length === 0 || rules.length > MAX_RULES) {
    throw new Error("POLICY_RULE_COUNT_INVALID");
  }
  if (!Array.isArray(evidence)) {
    throw new Error("EVIDENCE_COLLECTION_INVALID");
  }
  const ids = new Set<string>();
  const results = rules.map((rule) => {
    if (!isRecord(rule) || !nonEmpty(rule.id) || ids.has(rule.id)) {
      throw new Error("POLICY_RULE_ID_INVALID");
    }
    if (rule.required !== undefined && typeof rule.required !== "boolean") {
      throw new Error("POLICY_RULE_REQUIRED_FLAG_INVALID");
    }
    ids.add(rule.id);
    const parameters: unknown = rule.parameters ?? {};
    if (!isRecord(parameters)) {
      throw new Error("POLICY_RULE_PARAMETERS_INVALID");
    }
    const allowedParameters: Record<string, string[]> = {
      "evidence.required": ["kind"],
      "digest.match": [],
      "schema.valid": ["kind"],
      "provenance.present": [],
      "issuer.identity": ["issuer"],
    };
    const allowed = allowedParameters[rule.requirement];
    if (
      !allowed ||
      Object.keys(parameters).length !== allowed.length ||
      Object.keys(parameters).some(
        (key) => !allowed.includes(key) || !nonEmpty(parameters[key]),
      )
    ) {
      throw new Error(
        allowed ? "POLICY_RULE_PARAMETERS_INVALID" : "POLICY_REQUIREMENT_UNSUPPORTED",
      );
    }
    const refs = evidence.map((item) => item.id);
    switch (rule.requirement) {
      case "evidence.required": {
        const kind = parameters.kind;
        if (!kind || !SUPPORTED_KINDS.has(kind as EvidenceKind)) {
          throw new Error("POLICY_RULE_PARAMETERS_INVALID");
        }
        const matches = evidence.filter((item) => item.kind === kind);
        if (!matches.length) {
          return ruleResult(
            rule,
            "missing",
            "EVIDENCE_REQUIRED_MISSING",
            "Required " + kind + " evidence was not supplied.",
          );
        }
        const valid = matches.some((item) => item.status === "passed");
        return valid
          ? ruleResult(
              rule,
              "passed",
              "EVIDENCE_REQUIRED_SATISFIED",
              "Required " + kind + " evidence is structurally valid.",
              matches.map((item) => item.id),
            )
          : ruleResult(
              rule,
              matches.some((item) => item.status === "unsupported")
                ? "unsupported"
                : "failed",
              "EVIDENCE_NOT_VALID",
              "No supplied " + kind + " document passed supported validation.",
              matches.map((item) => item.id),
            );
      }
      case "schema.valid": {
        const kind = parameters.kind;
        if (!kind || !SUPPORTED_KINDS.has(kind as EvidenceKind)) {
          throw new Error("POLICY_RULE_PARAMETERS_INVALID");
        }
        const matches = evidence.filter((item) => item.kind === kind);
        if (!matches.length) {
          return ruleResult(
            rule,
            "missing",
            "SCHEMA_EVIDENCE_MISSING",
            "No matching evidence was supplied.",
          );
        }
        const invalid = matches.find((item) => item.status !== "passed");
        return invalid
          ? ruleResult(
              rule,
              invalid.status,
              "SCHEMA_VALIDATION_NOT_PASSED",
              "At least one matching document did not pass supported validation.",
              matches.map((item) => item.id),
            )
          : ruleResult(
              rule,
              "passed",
              "SCHEMA_VALID",
              "All matching documents passed supported validation.",
              matches.map((item) => item.id),
            );
      }
      case "digest.match": {
        if (!evidence.length) {
          return ruleResult(
            rule,
            "missing",
            "DIGEST_SUBJECT_MISSING",
            "No evidence was supplied.",
          );
        }
        const mismatch = evidence.find((item) => item.subjectBinding === "failed");
        if (mismatch) {
          return ruleResult(
            rule,
            "failed",
            "DIGEST_MISMATCH",
            "At least one evidence subject digest conflicts with the artifact.",
            refs,
          );
        }
        const unknown = evidence.find((item) => item.subjectBinding !== "passed");
        return unknown
          ? ruleResult(
              rule,
              unknown.subjectBinding,
              "DIGEST_BINDING_INDETERMINATE",
              "At least one evidence subject could not be matched.",
              refs,
            )
          : ruleResult(
              rule,
              "passed",
              "DIGEST_MATCH",
              "All supplied evidence subject digests match the artifact.",
              refs,
            );
      }
      case "provenance.present": {
        const matches = evidence.filter((item) => item.kind === "provenance");
        return matches.some((item) => item.status === "passed")
          ? ruleResult(
              rule,
              "passed",
              "PROVENANCE_PRESENT",
              "Supported provenance evidence is present.",
              matches.map((item) => item.id),
            )
          : ruleResult(
              rule,
              matches.length ? "unsupported" : "missing",
              "PROVENANCE_NOT_AVAILABLE",
              "No usable supported provenance evidence is available.",
              matches.map((item) => item.id),
            );
      }
      case "issuer.identity":
        if (!nonEmpty(parameters.issuer)) {
          throw new Error("POLICY_RULE_PARAMETERS_INVALID");
        }
        return ruleResult(
          rule,
          "unknown",
          "ISSUER_AUTHENTICITY_NOT_VERIFIED",
          "Browser demo cannot cryptographically verify issuer identity; " +
            "a claim in evidence is not proof.",
        );
      default:
        throw new Error("POLICY_REQUIREMENT_UNSUPPORTED");
    }
  });
  const required = results.filter((_, index) => rules[index].required !== false);
  let status: Outcome = "passed";
  if (required.some((item) => item.status === "failed" || item.status === "error")) {
    status = "failed";
  } else if (required.some((item) => item.status !== "passed")) {
    if (required.some((item) => item.status === "unsupported")) {
      status = "unsupported";
    } else if (required.some((item) => item.status === "missing")) {
      status = "missing";
    } else {
      status = "unknown";
    }
  }
  return { status, rules: results };
}

export interface ExecutionTraceEvent {
  sequence: number;
  stage:
    | "input-validation"
    | "artifact-digest"
    | "evidence-validation"
    | "subject-binding"
    | "policy-evaluation"
    | "policy-rule"
    | "report-generation";
  status: Outcome;
  label: string;
  detail: string;
  subject_id?: string;
  reason_code?: string;
}

export interface BrowserAssessmentExecution {
  report: BrowserAssessment;
  trace: ExecutionTraceEvent[];
}

export interface BrowserAssessmentInput {
  artifactName: string;
  artifactBytes: ArrayBuffer | Uint8Array;
  evidence: Array<{ id: string; json: string }>;
  policy: { id: string; version: string; rules: PolicyRule[] };
}

/**
 * Runs the browser assessment once and returns both the unchanged report
 * contract and an ordered trace derived from the exact domain results.
 */
export async function assessBrowserInputWithTrace(
  input: BrowserAssessmentInput,
): Promise<BrowserAssessmentExecution> {
  const trace: ExecutionTraceEvent[] = [];
  const record = (event: Omit<ExecutionTraceEvent, "sequence">): void => {
    trace.push({ sequence: trace.length + 1, ...event });
  };

  if (!nonEmpty(input.artifactName)) throw new Error("ARTIFACT_NAME_REQUIRED");
  if (!nonEmpty(input.policy.id) || !nonEmpty(input.policy.version)) {
    throw new Error("POLICY_IDENTITY_INVALID");
  }
  if (input.policy.version !== "1") {
    throw new Error("POLICY_VERSION_UNSUPPORTED");
  }
  if (
    !(input.artifactBytes instanceof ArrayBuffer) &&
    !(input.artifactBytes instanceof Uint8Array)
  ) {
    throw new Error("ARTIFACT_BYTES_INVALID");
  }
  if (input.artifactBytes.byteLength > MAX_ARTIFACT_BYTES) {
    throw new Error("ARTIFACT_SIZE_LIMIT_EXCEEDED");
  }
  if (!Array.isArray(input.evidence)) {
    throw new Error("EVIDENCE_COLLECTION_INVALID");
  }
  if (input.evidence.length > MAX_EVIDENCE_DOCUMENTS) {
    throw new Error("EVIDENCE_COUNT_LIMIT_EXCEEDED");
  }
  if (
    !Array.isArray(input.policy.rules) ||
    input.policy.rules.length === 0 ||
    input.policy.rules.length > MAX_RULES
  ) {
    throw new Error("POLICY_RULE_COUNT_INVALID");
  }
  const ruleIds = new Set<string>();
  for (const rule of input.policy.rules) {
    if (!isRecord(rule) || !nonEmpty(rule.id) || ruleIds.has(rule.id)) {
      throw new Error("POLICY_RULE_ID_INVALID");
    }
    ruleIds.add(rule.id);
  }
  const evidenceIds = new Set<string>();
  for (const item of input.evidence) {
    if (!isRecord(item) || !nonEmpty(item.id) || typeof item.json !== "string") {
      throw new Error("EVIDENCE_INPUT_INVALID");
    }
    if (evidenceIds.has(item.id)) throw new Error("EVIDENCE_ID_DUPLICATE");
    evidenceIds.add(item.id);
  }
  record({
    stage: "input-validation",
    status: "passed",
    label: "Assessment inputs validated",
    detail:
      "Artifact, evidence collection, identifiers, rule IDs and input limits passed boundary checks.",
  });

  const artifactDigest = await sha256(input.artifactBytes);
  record({
    stage: "artifact-digest",
    status: "passed",
    label: "Artifact SHA-256 calculated",
    detail: `Computed SHA-256 ${artifactDigest.value} from ${input.artifactBytes.byteLength} artifact bytes using Web Crypto.`,
    subject_id: input.artifactName,
    reason_code: "ARTIFACT_SHA256_COMPUTED",
  });

  const evidence = input.evidence.map((item) =>
    parseEvidence(item.id, item.json, artifactDigest),
  );
  for (const item of stable(evidence, (entry) => entry.id)) {
    record({
      stage: "evidence-validation",
      status: item.status,
      label: `${item.id} · ${item.format} validation`,
      detail:
        item.diagnostics.join("; ") ||
        "Supported evidence structure passed validation.",
      subject_id: item.id,
      reason_code: item.diagnostics[0] ?? "EVIDENCE_VALIDATED",
    });
    record({
      stage: "subject-binding",
      status: item.subjectBinding,
      label: `${item.id} · subject digest binding`,
      detail:
        item.subjectBinding === "passed"
          ? "Evidence subject digest matches the locally computed artifact digest."
          : item.subjectBinding === "failed"
            ? "Evidence subject digest does not match the locally computed artifact digest."
            : item.subjectBinding === "missing"
              ? "Evidence contains no supported SHA-256 subject digest."
              : "Evidence subject relationship could not be established.",
      subject_id: item.id,
      reason_code:
        item.diagnostics.find(
          (code) => code.includes("DIGEST") || code.includes("SUBJECT"),
        ) ?? "SUBJECT_BINDING_" + item.subjectBinding.toUpperCase(),
    });
  }

  const evaluation = evaluatePolicy(input.policy.rules, evidence);
  record({
    stage: "policy-evaluation",
    status: evaluation.status,
    label: "Release policy evaluated",
    detail: `Evaluated ${evaluation.rules.length} configured rules using the validated evidence results.`,
    subject_id: input.policy.id,
  });
  for (const rule of evaluation.rules) {
    record({
      stage: "policy-rule",
      status: rule.status,
      label: `${rule.id} · ${rule.status}`,
      detail: rule.explanation,
      subject_id: rule.id,
      reason_code: rule.reasonCode,
    });
  }

  const checks = evidence.map((item) => ({
    id: `evidence-${item.id}`,
    kind: "evidence_validation",
    status: item.status,
    reason_code: item.diagnostics[0] ?? "EVIDENCE_VALIDATED",
    message: item.diagnostics.join("; ") || "Supported evidence parsed and validated.",
  }));
  checks.push({
    id: "browser-cryptography",
    kind: "cryptographic_verification",
    status: "not_applicable" as Outcome,
    reason_code: "CRYPTOGRAPHIC_VERIFICATION_NOT_PERFORMED",
    message:
      "Browser demo does not perform native signature, certificate-chain or " +
      "transparency-log verification.",
  });
  const report: BrowserAssessment = {
    schema_version: "1",
    execution_mode: "browser_demo",
    cryptographic_verification: "not_performed",
    tool: { name: "supplylens", version: "0.1.0" },
    assessment: {
      id: "browser-assessment",
      subject: { name: input.artifactName, digests: [artifactDigest] },
      evidence: stable(evidence, (item) => item.id).map((item) => ({
        id: item.id,
        kind: item.kind,
        format: item.format,
        ...(item.formatVersion ? { format_version: item.formatVersion } : {}),
        status: item.status,
        subject_binding: item.subjectBinding,
      })),
      checks: stable(checks, (item) => item.id),
      policy: {
        id: input.policy.id,
        version: input.policy.version,
        status: evaluation.status,
        rules: evaluation.rules.map((item) => ({
          id: item.id,
          status: item.status,
          explanation: item.explanation,
          evidence_refs: item.evidenceRefs,
        })),
      },
    },
    limitations: [
      "browser_demo performs local SHA-256 and supported-subset " +
        "structural validation only",
      "native Sigstore, signature, certificate-chain and transparency-log " +
        "verification was not performed",
      "issuer identity claims are not authenticated in browser_demo",
      "unsupported evidence formats, versions and predicates are not treated as valid",
    ],
  };
  record({
    stage: "report-generation",
    status: "passed",
    label: "Assessment report assembled",
    detail:
      "Generated the existing assessment-report-v1 shape from the completed domain evaluation.",
    subject_id: report.assessment.id,
  });
  return { report, trace };
}

/** Backwards-compatible report-only API; report semantics remain unchanged. */
export async function assessBrowserInput(
  input: BrowserAssessmentInput,
): Promise<BrowserAssessment> {
  const execution = await assessBrowserInputWithTrace(input);
  return execution.report;
}
