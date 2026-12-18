import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.PAGES_BASE_URL;
if (!baseURL) {
  throw new Error("PAGES_BASE_URL must point to the published GitHub Pages site.");
}

const publishedUrl = new URL(baseURL);
if (
  publishedUrl.protocol !== "https:" ||
  publishedUrl.hostname !== "sebastiangolian.github.io"
) {
  throw new Error("PAGES_BASE_URL must use the official HTTPS GitHub Pages origin.");
}

export default defineConfig({
  testDir: "./e2e",
  testMatch: "published-pages.spec.ts",
  fullyParallel: false,
  forbidOnly: true,
  retries: process.env.CI ? 1 : 0,
  outputDir: "test-results",
  reporter: [
    process.env.CI ? ["github"] : ["list"],
    ["html", { outputFolder: "playwright-report", open: "never" }],
    ["json", { outputFile: "playwright-results.json" }],
  ],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    colorScheme: "light",
    reducedMotion: "reduce",
    ...devices["Desktop Chrome"],
    viewport: { width: 1440, height: 1000 },
    deviceScaleFactor: 1,
  },
  projects: [
    {
      name: "published-chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 1000 },
        deviceScaleFactor: 1,
        colorScheme: "light",
        reducedMotion: "reduce",
      },
    },
    {
      name: "published-mobile",
      use: {
        ...devices["Pixel 7"],
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 1,
        colorScheme: "light",
        reducedMotion: "reduce",
      },
    },
  ],
});
