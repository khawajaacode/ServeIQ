import { execSync } from "node:child_process";

// Seeds an isolated `e2e-demo` restaurant with known credentials and live
// orders. The seed script only touches documents whose restaurantID matches
// SEED_RESTAURANT, so existing demo data is never modified.
export default function globalSetup() {
	execSync("node --env-file=.env.local scripts/seed.mjs", {
		env: { ...process.env, SEED_RESTAURANT: "e2e-demo" },
		stdio: "inherit",
	});
}
