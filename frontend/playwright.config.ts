import { defineConfig, devices } from "@playwright/test";

const site = "http://localhost:3300";
const ci = !!process.env.CI;

/** Runs the built site against the real API, with stand-ins for PayPal, Razorpay, Supabase and Gemini. Needs a test PostgreSQL. */
export default defineConfig({
  testDir: "e2e",
  // GitHub's machines have two cores, which the site, the API and the browser already share.
  timeout: ci ? 120_000 : 60_000,
  expect: { timeout: ci ? 30_000 : 15_000 },
  workers: ci ? 1 : 2,
  forbidOnly: ci,
  reporter: ci ? [["list"], ["html", { open: "never" }]] : "list",
  // Uses the Chrome that is already installed, here and on GitHub's machines.
  use: { baseURL: site, channel: "chrome", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { viewport: { width: 1280, height: 860 } } },
    { name: "phone", use: { ...devices["Pixel 7"], channel: "chrome" }, testMatch: /(demo|screens)\.spec/ },
  ],
  webServer: [
    { command: "uv run python -m tests.stand_in", cwd: "../backend", url: "http://127.0.0.1:8000/health", timeout: 60_000 },
    { command: "npm run start -- -p 3300", url: site, timeout: 60_000 },
  ],
});
