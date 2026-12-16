import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import App from "./App";

function expectMarkupToContain(markup: string, expected: string) {
  const containsExpectedText = markup.includes(expected);
  expect(
    containsExpectedText,
    [
      `Expected server-rendered App markup to contain: ${JSON.stringify(expected)}`,
      `Measured includes result: ${containsExpectedText}`,
      `Measured markup length: ${markup.length} characters`,
      `Measured markup: ${markup}`,
    ].join("\n"),
  ).toBe(true);
}

describe("App", () => {
  it("renders the product promise and current local assessment playground", () => {
    const markup = renderToStaticMarkup(<App />);

    for (const expected of [
      "Trust the evidence.",
      "Understand the gaps.",
      "One artifact. Connected evidence.",
      "Artifact identity",
      "Evidence relationships",
      "Explainable policy",
      "Inspect an artifact. Follow its evidence.",
      "Artifact &amp; evidence",
      "Example scenario",
      "Artifact name",
      "Or UTF-8 artifact content",
      "SBOM document",
      "Provenance document",
      "Policy definition",
      "Load example",
      "Re-run assessment",
      "Signature demonstration parameters",
      "Simulated · not verified",
      "No network · No credentials · No uploads",
    ]) {
      expectMarkupToContain(markup, expected);
    }
  });
});
