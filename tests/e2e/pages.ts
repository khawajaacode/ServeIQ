import { expect, type Locator, type Page } from "@playwright/test";

export const ADMIN = { email: "admin@e2e-demo.demo", password: "Demo@1234" };
export const KITCHEN = { ...ADMIN, password: "Kitchen@123", username: "e2e-demo-kitchen" };
export const RESTAURANT = "e2e-demo";
export const TABLE = "t1";
export const MENU_PATH = `/${RESTAURANT}?table=${TABLE}&tab=menu`;

let customerSequence = 0;

// Phone matches the sign-in regex `^(\+92|0)?3\d{9}$` and the `39` prefix is
// reserved for E2E customers so global-teardown can remove them again.
export const uniqueCustomer = () => {
	customerSequence += 1;
	const suffix = `${Date.now()}`.slice(-8);
	return {
		fname: "E2E",
		lname: `Tester${suffix.slice(-3)}${customerSequence}`,
		phone: `39${suffix}`,
	};
};

export class HomePage {
	constructor(private readonly page: Page) {}

	async goto() {
		await this.page.goto("/");
	}

	private async submitEmail(email: string) {
		await this.page.locator('input[aria-label="Enter your email or username"]').fill(email);
		await this.page.getByRole("button", { exact: true, name: "Next" }).click();
	}

	async loginAdmin() {
		await this.goto();
		await this.submitEmail(ADMIN.email);
		await this.page.locator('input[aria-label="Enter admin password"]').fill(ADMIN.password);
		await this.page.getByRole("button", { exact: true, name: "Sign In" }).click();
		await expect(this.page).toHaveURL(/\/dashboard/);
	}

	async loginKitchen() {
		await this.goto();
		await this.submitEmail(KITCHEN.email);
		await this.page.getByRole("button", { name: /login to kitchen/i }).click();
		await this.page.locator('input[aria-label="Enter kitchen username"]').fill(KITCHEN.username);
		await this.page.locator('input[aria-label="Enter kitchen password"]').fill(KITCHEN.password);
		await this.page.getByRole("button", { exact: true, name: "Sign In" }).click();
		await expect(this.page).toHaveURL(/\/kitchen/);
	}
}

export class MenuPage {
	constructor(private readonly page: Page) {}

	async goto() {
		await this.page.goto(MENU_PATH);
		await expect(this.page.locator(".menuCard").first()).toBeVisible();
	}

	async loginCustomer(customer: ReturnType<typeof uniqueCustomer>) {
		await this.page.locator("button.loginButton").click();
		await this.page.locator("#user-login-phone").fill(customer.phone);
		await this.page.locator(".userLogin").getByRole("button", { exact: true, name: "Next" }).click();
		await this.page.locator("#user-login-fname").fill(customer.fname);
		await this.page.locator("#user-login-lname").fill(customer.lname);
		await this.page.locator(".userLogin").getByRole("button", { exact: true, name: "Order" }).click();
		await expect(this.page.locator(".userLogin")).toBeHidden();
	}

	async search(query: string) {
		await this.page.getByPlaceholder("Search menu").fill(query);
	}

	async addItem(name: string) {
		await this.page.getByRole("button", { name: `Add ${name} to cart` }).click();
	}

	async openCart() {
		await this.page.locator(".mainHeader .options button").last().click();
		await expect(this.page.locator(".cartPage")).toBeVisible();
	}

	async placeOrder() {
		await Promise.all([
			this.page.waitForResponse((response) => response.url().includes("/api/order/place")),
			this.page.getByRole("button", { name: /Place order/i }).click(),
		]);
		await expect(this.page.getByText(/will be accepted soon/i)).toBeVisible();
	}
}

export class DashboardPage {
	constructor(private readonly page: Page) {}

	async openRequests() {
		await this.page.goto("/dashboard?tab=orders&subTab=requests");
		await expect(this.page.locator(".ordersCard").first()).toBeVisible();
	}

	orderCard(customerName: string) {
		return this.page.locator(".ordersCard", { hasText: customerName });
	}

	async acceptOrder(customerName: string) {
		const card = this.orderCard(customerName);
		await expect(card).toBeVisible();
		// Card action buttons are display:none on desktop; activate the card and
		// use the visible Accept button in the order detail pane instead.
		await card.click();
		const detail = this.page.locator(".orderDetail", { hasText: customerName });
		await expect(detail).toBeVisible();
		await Promise.all([
			this.page.waitForResponse((response) => response.url().includes("/api/admin/order/action")),
			detail.getByRole("button", { exact: true, name: "Accept" }).click(),
		]);
		await expect(card).toHaveCount(0);
	}
}

export class KitchenPage {
	constructor(private readonly page: Page) {}

	async goto() {
		await this.page.goto("/kitchen");
		await expect(this.page.getByRole("heading", { name: "Kitchen" })).toBeVisible();
	}

	ticket(customerName: string): Locator {
		return this.page.locator(".ticket", { hasText: customerName });
	}

	private async action(ticket: Locator, label: string) {
		await Promise.all([
			this.page.waitForResponse((response) => response.url().includes("/api/admin/order/action")),
			ticket.getByRole("button", { exact: true, name: label }).click(),
		]);
	}

	async completeOrder(customerName: string) {
		const ticket = this.ticket(customerName);
		await expect(ticket).toBeVisible();
		await this.action(ticket, "Preparing");
		await expect(ticket.getByRole("button", { exact: true, name: "Ready" })).toBeVisible();
		await this.action(ticket, "Ready");
		await expect(ticket.getByRole("button", { exact: true, name: "Complete" })).toBeVisible();
		await this.action(ticket, "Complete");
		await expect(ticket).toHaveCount(0);
	}
}
