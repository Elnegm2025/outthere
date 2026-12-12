import { defineConfig, devices } from "@playwright/test";

const externalUrl = process.env.BASE_URL;
const baseURL = externalUrl || "http://127.0.0.1:3100";

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: !!process.env.CI,
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", testMatch: "**/*.browser.pw.ts", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", testMatch: "**/*.browser.pw.ts", use: { ...devices["Pixel 7"] } },
    { name: "api-contract", testMatch: "**/*.api.pw.ts" },
  ],
  webServer: externalUrl
    ? undefined
    : {
        command: "npm run start -- --hostname 127.0.0.1 --port 3100",
        url: baseURL,
      },
});
