import { expect, test, type Locator, type Page } from "@playwright/test";

async function expectVisibleWithDiagnostics(
  page: Page,
  locator: Locator,
  description: string,
) {
  const pageState = await page.evaluate(() => ({
    url: window.location.href,
    title: document.title,
    readyState: document.readyState,
    bodyText: document.body?.innerText.slice(0, 500) ?? "",
    scripts: Array.from(document.scripts, (script) => script.src),
    stylesheets: Array.from(
      document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'),
      (link) => link.href,
    ),
  }));
  await expect(
    locator,
    `${description}; browser page state: ${JSON.stringify(pageState)}`,
  ).toBeVisible();
}

test("visitor can assess, mutate inputs, inspect failures and export a local report", async ({
  page,
}, testInfo) => {
  const externalRequests: string[] = [];
  page.on("request", (request) => {
    if (!request.url().startsWith("http://127.0.0.1:4173/supplylens-preview/")) {
      externalRequests.push(request.url());
    }
  });

  await page.goto("./");
  await expectVisibleWithDiagnostics(
    page,
    page.getByRole("heading", { name: /Inspect an artifact/ }),
    "playground heading should render before the visitor journey",
  );

  await page.getByRole("button", { name: "Load example" }).click();
  await expect(page.getByText(/Assessment updated\. Policy outcome:/)).toBeVisible();
  await expect(page.locator(".evidence-result")).toHaveCount(2);

  const digest = page.locator(".digest-card code");
  await expect(digest).toBeVisible();
  const originalDigest = await digest.textContent();

  await page
    .getByRole("textbox", { name: /Or UTF-8 artifact content/ })
    .fill("SupplyLens changed artifact bytes");
  await expect(digest).not.toHaveText(originalDigest ?? "");
  const changedDigest = await digest.textContent();
  expect(changedDigest).not.toBe(originalDigest);

  await page
    .getByRole("combobox", { name: "Example scenario" })
    .selectOption("digest-mismatch");
  const failedBindings = page.locator(".relationship-edge").filter({
    hasText: /subject binding: failed/i,
  });
  await expect(failedBindings).toHaveCount(2);
  const mismatchScenarioDigest = await digest.textContent();
  expect(mismatchScenarioDigest).not.toBeNull();

  const policy = page.getByRole("textbox", { name: "Policy definition" });
  await policy.fill("{ invalid json");
  await expect(page.getByRole("alert")).toContainText(/invalid JSON syntax/i);

  await policy.fill(
    JSON.stringify(
      {
        id: "browser-e2e-policy",
        version: "1",
        rules: [
          {
            id: "sbom-required",
            requirement: "evidence.required",
            parameters: { kind: "sbom" },
          },
        ],
      },
      null,
      2,
    ),
  );
  await expect(page.getByText(/Assessment updated\. Policy outcome:/)).toBeVisible();

  const downloadPromise = page.waitForEvent("download");
  await page
    .getByRole("button", {
      name: "Download current assessment report as JSON",
    })
    .click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("supplylens-assessment-report-v1.json");
  const downloadPath = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(downloadPath);
  const report = JSON.parse(
    await (await import("node:fs/promises")).readFile(downloadPath, "utf8"),
  ) as {
    execution_mode: string;
    cryptographic_verification: string;
    assessment: { subject: { digests: Array<{ value: string }> } };
  };
  expect(report.execution_mode).toBe("browser_demo");
  expect(report.cryptographic_verification).toBe("not_performed");
  expect(report.assessment.subject.digests[0]?.value).toBe(mismatchScenarioDigest);

  expect(externalRequests).toEqual([]);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({
    path: testInfo.outputPath("playground-desktop.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.screenshot({
    path: testInfo.outputPath("playground-mobile.png"),
    fullPage: true,
  });
});

test("scenario sharing stays file-based and warns about sensitive content", async ({
  page,
}, testInfo) => {
  const externalRequests: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (!["http://127.0.0.1:4173", "http://localhost:4173"].includes(url.origin)) {
      externalRequests.push(url.origin);
    }
  });

  await page.goto("./");
  await expect(
    page.getByText(/never uploaded or placed in a share URL/i),
  ).toBeVisible();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export scenario JSON" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("supplylens-scenario-v1.json");

  const downloadPath = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(downloadPath);
  const scenario = JSON.parse(
    await (await import("node:fs/promises")).readFile(downloadPath, "utf8"),
  ) as Record<string, unknown>;
  expect(Object.keys(scenario).sort()).toEqual([
    "configuration",
    "format",
    "schema_version",
  ]);
  expect(scenario).not.toHaveProperty("shareUrl");
  expect(scenario).not.toHaveProperty("signatureDemo");
  expect(scenario).not.toHaveProperty("report");
  expect(scenario).not.toHaveProperty("trace");
  expect(externalRequests).toEqual([]);
});

test("scenario import is keyboard operable and invalid files preserve the workspace", async ({
  page,
}) => {
  await page.goto("./");
  const artifactName = page.getByRole("textbox", { name: "Artifact name" });
  await artifactName.fill("keep-current-workspace.bin");

  const chooserPromise = page.waitForEvent("filechooser");
  const importButton = page.getByRole("button", { name: "Import scenario JSON" });
  await importButton.focus();
  await page.keyboard.press("Enter");
  const chooser = await chooserPromise;
  await chooser.setFiles({
    name: "malformed-scenario.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"format":"supplylens-scenario","schema_version":"99"}'),
  });

  await expect(page.getByRole("alert")).toContainText(
    "Scenario file must contain only",
  );
  await expect(artifactName).toHaveValue("keep-current-workspace.bin");
  await expect(importButton).toBeVisible();
});

test("loaded application remains interactive after the browser goes offline", async ({
  page,
}) => {
  await page.goto("./");
  await expectVisibleWithDiagnostics(
    page,
    page.getByRole("heading", { name: /Inspect an artifact/ }),
    "playground heading should render before the offline journey",
  );

  await page.context().setOffline(true);
  await page.getByRole("button", { name: "Load example" }).click();
  await expect(page.getByText(/Assessment updated\. Policy outcome:/)).toBeVisible();
  await expect(page.locator(".digest-card code")).toBeVisible();
  const offlineDownload = page.waitForEvent("download");
  await page
    .getByRole("button", {
      name: "Download current assessment report as JSON",
    })
    .click();
  expect((await offlineDownload).suggestedFilename()).toBe(
    "supplylens-assessment-report-v1.json",
  );
});

test("missing and malformed evidence stay explicit and signature controls stay simulated", async ({
  page,
}) => {
  await page.goto("./");
  await expectVisibleWithDiagnostics(
    page,
    page.getByRole("heading", { name: /Inspect an artifact/ }),
    "playground heading should render before the missing-evidence scenario",
  );
  await page
    .getByRole("combobox", { name: "Example scenario" })
    .selectOption("missing-provenance");
  await expect(page.getByText(/Assessment updated\. Policy outcome:/)).toBeVisible();
  await expect(page.locator(".evidence-result")).toHaveCount(1);
  await expect(page.getByText(/No evidence documents were supplied/)).toHaveCount(0);

  await page.getByRole("textbox", { name: "SBOM document" }).fill("{ broken");
  await expect(page.getByRole("alert")).toContainText(/invalid JSON syntax/i);

  await page.getByRole("button", { name: "Reset to defaults" }).click();
  await expect(page.getByText(/Assessment updated\. Policy outcome:/)).toBeVisible();
  await page.getByText("Signature demonstration parameters").click();
  await page.getByLabel("Simulated bundle state").selectOption("invalid");
  await expect(page.locator(".simulation-status")).toContainText("invalid");
  await expect(page.locator(".simulation-status")).toContainText(
    "Simulated · not verified",
  );
});

test("production build serves every application asset beneath the configured Pages path", async ({
  page,
}) => {
  const appRequests: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.origin === "http://127.0.0.1:4173") {
      appRequests.push(url.pathname);
    }
  });

  await page.goto("./");
  await expectVisibleWithDiagnostics(
    page,
    page.getByRole("heading", { name: /Inspect an artifact/ }),
    "playground heading should render before the evidence scenario journey",
  );
  await expect(page).toHaveURL(/\/supplylens-preview\/$/);

  const assetPaths = await page
    .locator('script[src], link[rel="stylesheet"][href]')
    .evaluateAll((elements) =>
      elements.map((element) =>
        element instanceof HTMLScriptElement
          ? element.src
          : (element as HTMLLinkElement).href,
      ),
    );
  expect(assetPaths.length).toBeGreaterThan(0);
  for (const asset of assetPaths) {
    expect(new URL(asset).pathname).toMatch(/^\/supplylens-preview\//);
  }
  expect(appRequests.length).toBeGreaterThan(0);
  expect(appRequests.every((path) => path.startsWith("/supplylens-preview/"))).toBe(
    true,
  );
});

test("visitor journey exposes ordered transitions, all showcase outcomes and deterministic replay", async ({
  page,
}) => {
  await page.goto("./");
  await expectVisibleWithDiagnostics(
    page,
    page.getByRole("heading", { name: /Inspect an artifact/ }),
    "playground should render before the complete assessment journey",
  );

  const scenario = page.getByRole("combobox", { name: "Example scenario" });
  const status = page.getByRole("status");
  const traceSteps = page.locator(".trace-step");
  const reportJson = page.locator(".raw-report pre");

  await page.getByRole("button", { name: "Load example" }).click();
  await expect(status).toContainText("Assessment updated. Policy outcome:");
  await expect(traceSteps).toHaveCount(12);
  await expect(traceSteps.first()).toHaveAttribute("aria-current", "step");

  await page.getByRole("button", { name: "Next stage" }).click();
  await expect(traceSteps.nth(1)).toHaveAttribute("aria-current", "step");
  await expect(page.locator(".trace-inspector h4")).toBeVisible();

  await page.getByRole("button", { name: "Reset inspection" }).click();
  await expect(traceSteps.first()).toHaveAttribute("aria-current", "step");
  await traceSteps.last().click();
  await expect(traceSteps.last()).toHaveAttribute("aria-current", "step");
  await expect(page.locator(".trace-inspector")).toContainText("report");

  const firstReport = await reportJson.textContent();
  expect(firstReport).not.toBeNull();
  await page.getByRole("button", { name: "Replay assessment" }).click();
  await expect(page.locator(".workbench-grid")).toHaveAttribute("aria-busy", "false");
  await expect(status).toContainText("Assessment updated. Policy outcome:");
  await expect(reportJson).toHaveText(firstReport ?? "");
  await expect(traceSteps.first()).toHaveAttribute("aria-current", "step");

  await scenario.selectOption("digest-mismatch");
  await expect(status).toContainText("Policy outcome: failed");
  const mismatchReport = JSON.parse((await reportJson.textContent()) ?? "{}") as {
    assessment: {
      evidence: Array<{ subject_binding: string }>;
      policy: { status: string };
    };
  };
  expect(mismatchReport.assessment.evidence).toHaveLength(2);
  expect(
    mismatchReport.assessment.evidence.every(
      (evidence) => evidence.subject_binding === "failed",
    ),
  ).toBe(true);
  expect(mismatchReport.assessment.policy.status).toBe("failed");
  await expect(page.locator(".trace-step").filter({ hasText: "failed" })).toHaveCount(
    4,
  );

  await scenario.selectOption("missing-provenance");
  await expect(status).toContainText("Policy outcome: missing");
  const missingReport = JSON.parse((await reportJson.textContent()) ?? "{}") as {
    assessment: {
      evidence: Array<{ kind: string }>;
      policy: { status: string; rules: Array<{ id: string; status: string }> };
    };
  };
  expect(missingReport.assessment.evidence).toHaveLength(1);
  expect(missingReport.assessment.evidence[0]?.kind).toBe("sbom");
  expect(missingReport.assessment.policy.status).toBe("missing");
  expect(
    missingReport.assessment.policy.rules.find(
      (rule) => rule.id === "provenance-required",
    )?.status,
  ).toBe("missing");

  await scenario.selectOption("starter");
  await expect(status).toContainText("Policy outcome: missing");
  const starterReport = JSON.parse((await reportJson.textContent()) ?? "{}") as {
    assessment: { evidence: unknown[]; policy: { status: string } };
  };
  expect(starterReport.assessment.evidence).toEqual([]);
  expect(starterReport.assessment.policy.status).toBe("missing");

  await scenario.selectOption("release-ready");
  await expect(status).toContainText("Assessment updated. Policy outcome:");
  const digest = page.locator(".digest-card code");
  const originalDigest = await digest.textContent();
  await page
    .getByRole("textbox", { name: /Or UTF-8 artifact content/ })
    .fill("Visitor changed the artifact after loading evidence.");
  await expect(digest).not.toHaveText(originalDigest ?? "");
  await expect(status).toContainText("Policy outcome: failed");
  const editedReport = JSON.parse((await reportJson.textContent()) ?? "{}") as {
    assessment: {
      evidence: Array<{ subject_binding: string }>;
      policy: { status: string };
    };
  };
  expect(
    editedReport.assessment.evidence.every(
      (evidence) => evidence.subject_binding === "failed",
    ),
  ).toBe(true);
  expect(editedReport.assessment.policy.status).toBe("failed");
});
