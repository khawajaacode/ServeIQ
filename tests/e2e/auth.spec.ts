import { expect, test } from "@playwright/test";

import { ADMIN, HomePage } from "./pages";
import { attachScreenshot } from "./reporting";

test.describe("Feature: restaurant authentication", () => {
	test("admin signs in and reaches the dashboard", async ({ page }, testInfo) => {
		const home = new HomePage(page);

		await home.loginAdmin();

		await expect(page).toHaveURL(/\/dashboard/);
		await expect(page.getByRole("heading", { exact: true, name: "orders" })).toBeVisible();
		await expect(page.locator(".navSideBar .navItem")).toHaveCount(6);
		await attachScreenshot(testInfo, page, "admin-dashboard");
	});

	test("invalid admin password shows an error and keeps the user signed out", async ({ page }) => {
		await page.goto("/");
		await page.locator('input[aria-label="Enter your email or username"]').fill(ADMIN.email);
		await page.getByRole("button", { exact: true, name: "Next" }).click();
		await page.locator('input[aria-label="Enter admin password"]').fill("WrongPassword!1");
		await page.getByRole("button", { exact: true, name: "Sign In" }).click();

		await expect(page.getByText(/invalid admin credentials/i)).toBeVisible();
		await expect(page).toHaveURL(/\/$/);
		await expect(page.getByRole("heading", { exact: true, name: "orders" })).toBeHidden();
	});

	test("kitchen login opens the live kitchen display", async ({ page }, testInfo) => {
		const home = new HomePage(page);

		await home.loginKitchen();

		await expect(page).toHaveURL(/\/kitchen/);
		await expect(page.getByRole("heading", { name: "Kitchen" })).toBeVisible();
		await expect(page.locator(".ticket").first()).toBeVisible();
		await attachScreenshot(testInfo, page, "kitchen-display");
	});

	test("sign out clears the session", async ({ page }) => {
		const home = new HomePage(page);
		await home.loginAdmin();

		await page.goto("/logout");
		await expect(page).toHaveURL(/\/$/);
		await expect(page.getByRole("button", { exact: true, name: "Next" })).toBeVisible();

		const session = await (await page.request.get("/api/auth/session")).json();
		expect(session?.role).toBeUndefined();
	});
});
