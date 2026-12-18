import { createHash } from "node:crypto";
import { expect, test } from "@playwright/test";

const artifactContent = "SupplyLens published Pages smoke artifact v1";

type BrowserDiagnostics = {
  consoleErrors: string[];
  pageErrors: string[];
  failedRequests: string[];
  badResponses: string[];
};

const diagnosticsByTest = new WeakMap<object, BrowserDiagnostics>();

function captureBrowserDiagnostics(
  page: import("@playwright/test").Page,
  testInfo: import("@playwright/test").TestInfo,
) {
  const diagnostics: BrowserDiagnostics = {
    consoleErrors: [],
    pageErrors: [],
    failedRequests: [],
    badResponses: [],
  };
  diagnosticsByTest.set(testInfo, diagnostics);

  page.on("console", (message) => {
    if (message.type() === "error")
      diagnostics.consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => diagnostics.pageErrors.push(error.message));
  page.on("requestfailed", (failed) => {
    diagnostics.failedRequests.push(
      `${failed.method()} ${failed.url()}: ${
        failed.failure()?.errorText ?? "request failed"
      }`,
    );
  });
  page.on("response", (received) => {
    if (received.status() >= 400) {
      diagnostics.badResponses.push(
        `${received.status()} ${received.request().method()} ${received.url()}`,
      );
    }
  });

  return diagnostics;
}

test.afterEach(async ({}, testInfo) => {
  const diagnostics = diagnosticsByTest.get(testInfo);
  if (diagnostics) {
    await testInfo.attach("browser-diagnostics.json", {
      body: Buffer.from(JSON.stringify(diagnostics, null, 2)),
      contentType: "application/json",
    });
  }
});

async function prepareDeterministicScreenshot(
  page: import("@playwright/test").Page,
) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      Array.from(document.images, (image) => {
        image.loading = "eager";
        return image.decode();
      }),
    );
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
  });
}

test(
  "published GitHub Pages serves the product and completes a user-input assessment",
  async ({ page, request, baseURL }, testInfo) => {
    test.skip(
      testInfo.project.name !== "published-chromium",
      "full assessment journey runs on desktop Chromium",
    );
    const diagnostics = captureBrowserDiagnostics(page, testInfo);

    expect(baseURL).toBe("https://sebastiangolian.github.io/test/");

    const response = await page.goto("./");
    expect(
      response,
      "homepage navigation should return a document response",
    ).not.toBeNull();
    expect(response!.status()).toBe(200);
    await expect(page).toHaveTitle(
      "SupplyLens — Software Supply Chain Evidence Analyzer",
    );

    await expect(page.getByRole("banner")).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Main navigation" }),
    ).toBeVisible();
    await expect(page.getByRole("main")).toBeVisible();
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: /Know what your software evidence actually proves/,
      }),
    ).toBeVisible();

    await prepareDeterministicScreenshot(page);
    await page.screenshot({
      path: testInfo.outputPath("published-desktop-homepage.png"),
      fullPage: true,
      animations: "disabled",
      caret: "hide",
      scale: "css",
    });

    const localAssets = await page
      .locator("link[href], script[src], img[src]")
      .evaluateAll((elements) =>
        elements
          .map((element) => {
            if (element instanceof HTMLLinkElement) {
              return element.href;
            }
            if (
              element instanceof HTMLScriptElement ||
              element instanceof HTMLImageElement
            ) {
              return element.src;
            }
            return "";
          })
          .filter((url) => url.startsWith(window.location.origin)),
      );
    expect(
      localAssets.length,
      "the page should reference local static assets",
    ).toBeGreaterThan(0);
    for (const assetUrl of [...new Set(localAssets)]) {
      const assetResponse = await request.get(assetUrl);
      expect(
        assetResponse.status(),
        `static asset should load: ${assetUrl}`,
      ).toBe(200);
    }

    const loadedResources = await page.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .filter(
          (entry): entry is PerformanceResourceTiming =>
            entry instanceof PerformanceResourceTiming,
        )
        .filter((entry) =>
          ["script", "css", "img", "font"].includes(entry.initiatorType),
        )
        .map((entry) => ({ url: entry.name, initiator: entry.initiatorType })),
    );
    expect(
      loadedResources.length,
      "the browser should load static resources",
    ).toBeGreaterThan(0);
    for (const resource of loadedResources) {
      const resourceResponse = await request.get(resource.url);
      expect(
        resourceResponse.status(),
        `${resource.initiator} resource should load: ${resource.url}`,
      ).toBe(200);
    }

    const missingImages = await page.locator("img").evaluateAll((images) =>
      images
        .filter((image) => !image.complete || image.naturalWidth === 0)
        .map((image) => image.currentSrc || image.src),
    );
    expect(missingImages, "all rendered images should be loaded").toEqual([]);

    const faviconHref = await page
      .locator('link[rel="icon"]')
      .getAttribute("href");
    expect(faviconHref).toBeTruthy();
    const faviconResponse = await request.get(
      new URL(faviconHref!, page.url()).toString(),
    );
    expect(faviconResponse.status()).toBe(200);

    const internalLinks = await page
      .locator("a[href]")
      .evaluateAll((anchors) =>
        anchors
          .map((anchor) => (anchor as HTMLAnchorElement).href)
          .filter((href) => {
            const url = new URL(href);
            return url.origin === window.location.origin;
          }),
      );
    expect(
      internalLinks.length,
      "the homepage should expose internal navigation",
    ).toBeGreaterThan(0);
    for (const href of [...new Set(internalLinks)]) {
      const url = new URL(href);
      if (
        url.pathname === window.location.pathname &&
        url.search === window.location.search
      ) {
        if (url.hash) {
          const targetId = decodeURIComponent(url.hash.slice(1));
          expect(
            await page.locator(`#${CSS.escape(targetId)}`).count(),
            `internal fragment should resolve: ${href}`,
          ).toBeGreaterThan(0);
        }
        continue;
      }
      const internalResponse = await request.get(url.toString());
      expect(
        internalResponse.status(),
        `internal link should resolve: ${href}`,
      ).toBe(200);
    }

    const navigation = page.getByRole("navigation", {
      name: "Main navigation",
    });
    const playgroundLink = navigation.getByRole("link", {
      name: /Open playground/,
    });
    await expect(playgroundLink).toHaveAttribute("href", "#playground");
    await playgroundLink.click();
    await expect(page).toHaveURL(/#playground$/);
    await expect(
      page.getByRole("heading", { name: /Explore evidence, not assumptions/ }),
    ).toBeVisible();

    const digest = createHash("sha256")
      .update(artifactContent, "utf8")
      .digest("hex");
    const evidence = {
      bomFormat: "CycloneDX",
      specVersion: "1.5",
      version: 1,
      metadata: {
        component: {
          name: "supplylens-smoke-artifact",
          hashes: [{ alg: "SHA-256", content: digest }],
        },
      },
    };
    const policy = {
      id: "published-pages-smoke",
      version: "1",
      rules: [
        { id: "artifact-digest-matches-sbom", requirement: "digest.match" },
      ],
    };

    await page
      .getByRole("textbox", { name: "Artifact name" })
      .fill("pages-smoke.bin");
    await page
      .getByRole("textbox", { name: "Artifact content" })
      .fill(artifactContent);
    await page
      .getByRole("textbox", { name: /Evidence JSON/ })
      .fill(JSON.stringify(evidence));
    await page
      .getByRole("textbox", { name: "Policy JSON" })
      .fill(JSON.stringify(policy));
    await page.getByRole("button", { name: "Run local assessment" }).click();

    const result = page.locator(".playground-results");
    await expect(result).toBeVisible();
    await expect(
      result.getByRole("heading", { name: "Policy outcome: passed" }),
    ).toBeVisible();
    await expect(result).toContainText(digest);
    await expect(result).toContainText("artifact-digest-matches-sbom");
    await expect(result).toContainText(
      "Cryptographic verification: not performed",
    );

    const report = result.locator("details");
    await report.locator("summary").click();
    await expect(report.locator("pre")).toContainText(
      '"execution_mode": "browser_demo"',
    );
    await expect(report.locator("pre")).toContainText('"status": "passed"');

    await prepareDeterministicScreenshot(page);
    await page.screenshot({
      path: testInfo.outputPath("published-desktop-assessment.png"),
      fullPage: true,
      animations: "disabled",
      caret: "hide",
      scale: "css",
    });

    expect(
      diagnostics.consoleErrors,
      "browser console must not contain errors",
    ).toEqual([]);
    expect(
      diagnostics.pageErrors,
      "uncaught page errors must not occur",
    ).toEqual([]);
    expect(
      diagnostics.failedRequests,
      "browser requests must not fail",
    ).toEqual([]);
    expect(
      diagnostics.badResponses,
      "browser responses must not return HTTP errors",
    ).toEqual([]);
  },
);

test(
  "published homepage has no horizontal overflow at narrow mobile widths",
  async ({ page }, testInfo) => {
    const diagnostics = captureBrowserDiagnostics(page, testInfo);
    test.skip(
      testInfo.project.name !== "published-mobile",
      "mobile-only layout assertion",
    );

    await page.setViewportSize({ width: 390, height: 844 });
    const initialResponse = await page.goto("./");
    expect(initialResponse?.status()).toBe(200);
    await prepareDeterministicScreenshot(page);
    await page.screenshot({
      path: testInfo.outputPath("published-mobile-homepage.png"),
      fullPage: true,
      animations: "disabled",
      caret: "hide",
      scale: "css",
    });

    for (const width of [320, 360, 375, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      const response = await page.goto("./");
      expect(
        response?.status(),
        `homepage should load at ${width}px`,
      ).toBe(200);
      await page.evaluate(async () => {
        await document.fonts.ready;
      });

      const dimensions = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        document: document.documentElement.scrollWidth,
        body: document.body.scrollWidth,
      }));
      expect(
        dimensions.document,
        `document overflows horizontally at ${width}px: ${JSON.stringify(dimensions)}`,
      ).toBeLessThanOrEqual(dimensions.viewport);
      expect(
        dimensions.body,
        `body overflows horizontally at ${width}px: ${JSON.stringify(dimensions)}`,
      ).toBeLessThanOrEqual(dimensions.viewport);
    }

    expect(
      diagnostics.consoleErrors,
      "mobile browser console must not contain errors",
    ).toEqual([]);
    expect(
      diagnostics.pageErrors,
      "mobile uncaught page errors must not occur",
    ).toEqual([]);
    expect(
      diagnostics.failedRequests,
      "mobile browser requests must not fail",
    ).toEqual([]);
    expect(
      diagnostics.badResponses,
      "mobile browser responses must not return HTTP errors",
    ).toEqual([]);
  },
);
