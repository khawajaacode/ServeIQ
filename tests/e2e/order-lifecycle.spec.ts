import { expect, test } from "@playwright/test";

import { DashboardPage, HomePage, KitchenPage, MenuPage, uniqueCustomer } from "./pages";
import { attachScreenshot } from "./reporting";

test.describe("Feature: order lifecycle across roles", () => {
	test("customer order is approved by admin, prepared by kitchen, and visible to customer", async ({ page, browser }, testInfo) => {
		const customer = uniqueCustomer();
		const customerName = `${customer.fname} ${customer.lname}`;

		const menu = new MenuPage(page);
		await menu.goto();
		await menu.loginCustomer(customer);
		await menu.addItem("Empire Zinger Burger");
		await menu.openCart();
		await menu.placeOrder();
		await attachScreenshot(testInfo, page, "customer-order-created");

		const adminContext = await browser.newContext();
		try {
			const adminPage = await adminContext.newPage();
			await new HomePage(adminPage).loginAdmin();
			const dashboard = new DashboardPage(adminPage);
			await dashboard.openRequests();
			await dashboard.acceptOrder(customerName);
			await attachScreenshot(testInfo, adminPage, "admin-order-accepted");
		} finally {
			await adminContext.close();
		}

		await expect(page.locator(".cartPage")).toContainText("Order History", { timeout: 20_000 });
		await expect(page.getByText(/will be accepted soon/i)).toBeHidden();
		await attachScreenshot(testInfo, page, "customer-order-approved");

		const kitchenContext = await browser.newContext();
		try {
			const kitchenPage = await kitchenContext.newPage();
			await new HomePage(kitchenPage).loginKitchen();
			const kitchen = new KitchenPage(kitchenPage);
			await kitchen.completeOrder(customerName);
			await attachScreenshot(testInfo, kitchenPage, "kitchen-order-completed");
		} finally {
			await kitchenContext.close();
		}
	});
});
