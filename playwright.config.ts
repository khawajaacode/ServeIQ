import { defineConfig, devices } from "@playwright/test";

// E2E runs against the isolated `e2e-demo` restaurant seeded in global-setup.
// Override PLAYWRIGHT_BASE_URL to test a deployed environment (fixture must exist there).
export default defineConfig({
	expect: { timeout: 10_000 },
	forbidOnly: !!process.env.CI,
	fullyParallel: false,
	globalSetup: "./tests/e2e/global-setup.ts",
	globalTeardown: "./tests/e2e/global-teardown.ts",
	projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
	reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
	retries: process.env.CI ? 2 : 0,
	testDir: "./tests/e2e",
	timeout: 60_000,
	use: {
		actionTimeout: 15_000,
		baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000",
		channel: "chromium",
		screenshot: "only-on-failure",
		trace: "retain-on-failure",
		video: "retain-on-failure",
	},
	webServer: {
		command: "pnpm dev",
		reuseExistingServer: !process.env.CI,
		timeout: 120_000,
		url: "http://localhost:3000",
	},
	// Shared MongoDB fixture: one worker keeps order/kitchen state deterministic.
	workers: 1,
});
