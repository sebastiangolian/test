import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:4173/supplylens-preview/",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command:
      "cd ../.. && export VITE_BASE_PATH=/supplylens-preview/ && npm run build:web && npm run preview --workspace @supplylens/web -- --host 127.0.0.1 --port 4173 --strictPort",
    url: "http://127.0.0.1:4173/supplylens-preview/",
    stdout: "pipe",
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
