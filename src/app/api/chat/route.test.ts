import { beforeEach, describe, expect, it, vi } from "vitest";

const getServerSession = vi.fn();
const getRestaurantData = vi.fn();
const smartGenerateText = vi.fn();

vi.mock("next-auth", () => ({ getServerSession }));
vi.mock("#utils/helper/authHelper", () => ({ authOptions: {} }));
vi.mock("#utils/database/helper/account", () => ({ getRestaurantData }));
vi.mock("#utils/ai/switcher", () => ({ smartGenerateText }));

let clearRateLimits: (() => void) | undefined;

const post = (body: unknown) =>
	import("./route").then(({ POST, clearRateLimits: crl }) => {
		clearRateLimits = crl;
		return POST(new Request("http://localhost/api/chat", { body: typeof body === "string" ? body : JSON.stringify(body), method: "POST" }));
	});

const validMessages = [{ content: "What is on the menu?", role: "user" }];

describe("chat route", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		clearRateLimits?.();
		getServerSession.mockResolvedValue({
			customer: { _id: "cust-1", fname: "Ali" },
			restaurant: { table: "1", username: "empire" },
			role: "customer",
		});
		getRestaurantData.mockResolvedValue({
			menus: [
				{ category: "Rice", description: "Spicy rice", hidden: false, name: "Biryani", price: 500, veg: "non-veg" },
				{ category: "Special", description: "Staff only", hidden: true, name: "Secret Item", price: 999, veg: "veg" },
			],
		});
		smartGenerateText.mockResolvedValue({
			text: 'Try Biryani! <<<REC:["Biryani", "Secret Item"]>>>',
		});
	});

	it("rejects unauthenticated requests", async () => {
		getServerSession.mockResolvedValue(null);
		const res = await post({ messages: validMessages, restaurantId: "empire" });
		expect(res.status).toBe(401);
		expect(getRestaurantData).not.toHaveBeenCalled();
	});

	it("rejects cross-tenant requests for customers and staff", async () => {
		const customerRes = await post({ messages: validMessages, restaurantId: "starbucks" });
		expect(customerRes.status).toBe(403);

		getServerSession.mockResolvedValue({ role: "admin", username: "starbucks" });
		const staffRes = await post({ messages: validMessages, restaurantId: "empire" });
		expect(staffRes.status).toBe(403);
		expect(getRestaurantData).not.toHaveBeenCalled();
	});

	it("excludes hidden menu items from prompt and toolResults", async () => {
		const res = await post({ messages: validMessages, restaurantId: "empire" });
		const data = await res.json();

		expect(res.status).toBe(200);
		expect(getRestaurantData).toHaveBeenCalledWith("empire");
		const systemPrompt = smartGenerateText.mock.calls[0][0].system as string;
		expect(systemPrompt).toContain("Biryani");
		expect(systemPrompt).not.toContain("Secret Item");
		expect(data.toolResults).toHaveLength(1);
		expect(data.toolResults[0].map((m: { name: string }) => m.name)).toEqual(["Biryani"]);
	});

	it("rejects out-of-bounds message payloads", async () => {
		expect((await post({ messages: [], restaurantId: "empire" })).status).toBe(400);
		expect((await post({ messages: Array.from({ length: 21 }, () => validMessages[0]), restaurantId: "empire" })).status).toBe(400);
		expect((await post({ messages: [{ content: "   ", role: "user" }], restaurantId: "empire" })).status).toBe(400);
		expect((await post({ messages: [{ content: "a".repeat(2001), role: "user" }], restaurantId: "empire" })).status).toBe(400);
		expect(smartGenerateText).not.toHaveBeenCalled();
	});

	it("rate-limits excessive requests per session actor", async () => {
		getServerSession.mockResolvedValue({
			customer: { _id: "rate-limited-user", fname: "Ali" },
			restaurant: { table: "1", username: "empire" },
			role: "customer",
		});

		const responses = await Promise.all(Array.from({ length: 20 }, () => post({ messages: validMessages, restaurantId: "empire" })));
		expect(responses.every((res) => res.status === 200)).toBe(true);
		const blocked = await post({ messages: validMessages, restaurantId: "empire" });
		expect(blocked.status).toBe(429);
	});
});
