import { expect, test } from "@playwright/test";

import { MenuPage, uniqueCustomer } from "./pages";
import { attachScreenshot } from "./reporting";

test.describe("Feature: customer ordering", () => {
	test("guest searches the menu and places an order after customer sign-in", async ({ page }, testInfo) => {
		const menu = new MenuPage(page);
		await menu.goto();

		await expect(page.getByRole("heading", { name: /Explore Menu/i })).toBeVisible();
		const cardsBefore = await page.locator(".menuCard").count();
		expect(cardsBefore).toBeGreaterThan(0);

		await menu.search("Zinger");
		await expect(page).toHaveURL(/search=Zinger/);
		await expect(page.locator(".menuCard").first()).toContainText(/Zinger/i);
		await expect(page.locator(".menuCard")).not.toHaveCount(cardsBefore);

		await page.getByPlaceholder("Search menu").fill("");
		await page.getByPlaceholder("Search menu").blur();
		await expect(page.locator(".menuCard")).toHaveCount(cardsBefore);

		await menu.loginCustomer(uniqueCustomer());
		await menu.addItem("Empire Zinger Burger");
		await menu.openCart();
		await expect(page.locator(".cartPage")).toContainText("Empire Zinger Burger");
		await expect(page.locator(".cartPage")).toContainText("650");
		await attachScreenshot(testInfo, page, "customer-cart");

		await menu.placeOrder();
		await attachScreenshot(testInfo, page, "order-pending-approval");
	});

	test("customer sign-in rejects an invalid phone number", async ({ page }) => {
		const menu = new MenuPage(page);
		await menu.goto();

		await page.locator("button.loginButton").click();
		await page.locator("#user-login-phone").fill("12345");
		await page.locator(".userLogin").getByRole("button", { exact: true, name: "Next" }).click();

		await expect(page.getByText(/valid phone number/i)).toBeVisible();
		await expect(page.locator(".userLogin")).toBeVisible();
	});

	test("customer session survives a menu reload", async ({ page }) => {
		const menu = new MenuPage(page);
		await menu.goto();
		await menu.loginCustomer(uniqueCustomer());

		await page.reload();
		await expect(page.locator(".menuCard").first()).toBeVisible();
		await expect(page.locator("button.loginButton")).toHaveCount(0);
	});
});
