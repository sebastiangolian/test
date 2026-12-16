import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

const viewports = [
  { width: 320, height: 800, name: "small mobile" },
  { width: 375, height: 812, name: "mobile" },
  { width: 430, height: 932, name: "large mobile" },
  { width: 768, height: 1024, name: "tablet" },
  { width: 1024, height: 768, name: "small desktop" },
  { width: 1440, height: 900, name: "desktop" },
];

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

test("all form controls have accessible names and navigation is keyboard reachable", async ({
  page,
}) => {
  await page.goto("./");
  await expectVisibleWithDiagnostics(
    page,
    page.getByRole("main"),
    "main landmark should render",
  );
  await page.keyboard.press("Tab");
  const skipLink = page.getByRole("link", { name: "Skip to main content" });
  await expect(skipLink).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main-content$/);

  await expect(page.getByRole("combobox", { name: /Example scenario/ })).toBeVisible();
  await expect(page.getByRole("textbox", { name: /Artifact name/ })).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: /Or UTF-8 artifact content/ }),
  ).toBeVisible();
  await expect(page.getByRole("textbox", { name: /SBOM document/ })).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: /Provenance document/ }),
  ).toBeVisible();
  await expect(page.getByRole("textbox", { name: /Policy definition/ })).toBeVisible();
  await expect(page.getByLabel("Select local artifact file")).toBeAttached();
});

for (const viewport of viewports) {
  test(
    "has no horizontal overflow and passes axe at " + viewport.name,
    async ({ page }, testInfo) => {
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });
      await page.goto("./");
      await expectVisibleWithDiagnostics(
        page,
        page.getByRole("heading", { name: /Inspect an artifact/ }),
        `playground heading should render at ${viewport.width}px`,
      );

      const dimensions = await page.evaluate(() => ({
        documentWidth: document.documentElement.scrollWidth,
        viewportWidth: document.documentElement.clientWidth,
        bodyWidth: document.body.scrollWidth,
      }));
      expect(
        dimensions.documentWidth,
        `document must not overflow horizontally; measured dimensions: ${JSON.stringify(dimensions)}`,
      ).toBeLessThanOrEqual(dimensions.viewportWidth);
      expect(
        dimensions.bodyWidth,
        `body must not overflow horizontally; measured dimensions: ${JSON.stringify(dimensions)}`,
      ).toBeLessThanOrEqual(dimensions.viewportWidth);

      await page.getByRole("button", { name: "Load example" }).click();
      await expect(page.getByRole("status")).toContainText(
        "Assessment updated. Policy outcome:",
      );

      const accessibility = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(
        accessibility.violations,
        JSON.stringify(accessibility.violations, null, 2),
      ).toEqual([]);

      await page.screenshot({
        path: testInfo.outputPath(
          `playground-${viewport.name.replaceAll(" ", "-")}.png`,
        ),
        fullPage: true,
      });
    },
  );
}

test("scenario and execution trace controls support keyboard activation", async ({
  page,
}) => {
  await page.goto("./");
  const scenario = page.getByRole("combobox", { name: "Example scenario" });
  await scenario.focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText(
    "Assessment updated. Policy outcome:",
  );
  await expect(page.locator(".trace-step")).toHaveCount(12);

  const nextStage = page.getByRole("button", { name: "Next stage" });
  await nextStage.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".trace-step").nth(1)).toHaveAttribute(
    "aria-current",
    "step",
  );

  const reset = page.getByRole("button", { name: "Reset inspection" });
  await reset.focus();
  await page.keyboard.press("Space");
  await expect(page.locator(".trace-step").first()).toHaveAttribute(
    "aria-current",
    "step",
  );
});
