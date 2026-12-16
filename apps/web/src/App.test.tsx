import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import App from "./App";

describe("App", () => {
  it("renders the product promise and editable release assessment playground", () => {
    const markup = renderToStaticMarkup(<App />);
    expect(markup).toContain("Trust the evidence.");
    expect(markup).toContain("Understand the gaps.");
    expect(markup).toContain("Artifact identity");
    expect(markup).toContain("Evidence relationships");
    expect(markup).toContain("Explainable policy");
    expect(markup).toContain("Start with a deterministic scenario");
    expect(markup).toContain("Aligned release");
    expect(markup).toContain("Tampered artifact");
    expect(markup).toContain("Missing provenance");
    expect(markup).toContain("Artifact content");
    expect(markup).toContain("SBOM JSON");
    expect(markup).toContain("Provenance JSON");
    expect(markup).toContain("Policy JSON");
    expect(markup).toContain("Run local assessment");
    expect(markup).toContain(
      "signature and issuer authenticity are not verified here.",
    );
  });
});
