import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAdminSession = vi.fn();
const requireStaffSession = vi.fn();
const tableSave = vi.fn();
const Tables = vi.fn(function Tables() {
	return { save: tableSave };
});
const accountUpdateOne = vi.fn();
const dbSession = { id: "db-session" };
const orderFind = vi.fn();
const orderFindById = vi.fn();
const orderFindByIdSession = vi.fn();
const orderUpdateOne = vi.fn();
const orderSave = vi.fn();
const getStockRequirements = vi.fn();
const releaseStock = vi.fn();
const withTransaction = vi.fn();
const publish = vi.fn();
let kitchenOrder: {
	_id: string;
	held: boolean;
	notes?: string;
	priority: string;
	products: Array<{ _id: string; adminApproved: boolean; prepared: boolean }>;
	restaurantID: string;
	save: ReturnType<typeof vi.fn>;
	state: string;
	stockReserved: boolean;
};

vi.mock("#utils/helper/authHelper", () => ({ requireAdminSession, requireStaffSession }));
vi.mock("#utils/database/connect", () => ({ default: vi.fn() }));
vi.mock("#utils/helper/common", () => ({
	CatchNextResponse: (error: { message?: string; status?: number }) => Response.json({ message: error.message }, { status: error.status ?? 500 }),
}));
vi.mock("#utils/database/models/table", () => ({ Tables }));
vi.mock("#utils/database/models/account", () => ({ Accounts: { updateOne: accountUpdateOne } }));
vi.mock("#utils/database/models/order", () => ({
	KITCHEN_ACTIONS: ["preparing", "ready", "complete", "itemToggle", "hold", "unhold", "rush", "normal", "note", "rejectOnActive"],
	ORDER_ACTIONS: ["accept", "preparing", "ready", "complete", "reject", "rejectOnActive", "itemToggle", "hold", "unhold", "rush", "normal", "note"],
	Orders: { find: orderFind, findById: orderFindById, updateOne: orderUpdateOne },
}));
vi.mock("#utils/database/helper/order", () => ({ flattenOrderProducts: (order: unknown) => order }));
vi.mock("#utils/database/helper/inventory", () => ({ getStockRequirements, releaseStock }));
vi.mock("#utils/database/transaction", () => ({ withTransaction }));
vi.mock("#utils/realtime/bus", () => ({ publish }));

describe("admin table and kitchen route scoping", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		requireAdminSession.mockResolvedValue({ role: "admin", username: "restaurant-a" });
		requireStaffSession.mockResolvedValue({ role: "kitchen", username: "restaurant-a" });
		tableSave.mockResolvedValue({ _id: "table-1", name: "Table 1", username: "one", restaurantID: "restaurant-a" });
		accountUpdateOne.mockResolvedValue({ matchedCount: 1 });
		orderFind.mockReturnValue({ populate: () => ({ populate: () => ({ lean: async () => [] }) }) });
		kitchenOrder = {
			_id: "order-1",
			held: false,
			notes: "",
			priority: "normal",
			products: [
				{ _id: "product-1", adminApproved: true, prepared: false },
				{ _id: "product-2", adminApproved: false, prepared: false },
			],
			restaurantID: "restaurant-a",
			save: orderSave,
			state: "preparing",
			stockReserved: false,
		};
		orderFindById.mockReturnValue({ session: orderFindByIdSession });
		orderFindByIdSession.mockResolvedValue(kitchenOrder);
		orderSave.mockResolvedValue(undefined);
		orderUpdateOne.mockResolvedValue({ matchedCount: 1 });
		getStockRequirements.mockResolvedValue([{ ingredientID: "ing-1", quantity: 1 }]);
		releaseStock.mockResolvedValue(undefined);
		withTransaction.mockImplementation((op: (session: unknown) => Promise<unknown>) => op(dbSession));
	});

	it("scopes table creation to the authenticated restaurant", async () => {
		const { POST } = await import("./table/route");
		const response = await POST(new Request("http://localhost/api/admin/table", { method: "POST", body: JSON.stringify({ name: "Table 1", username: "ONE" }) }));
		expect(await response.clone().json()).toMatchObject({ _id: "table-1" });
		expect(response.status).toBe(201);
		expect(Tables).toHaveBeenCalledWith({ name: "Table 1", username: "one", restaurantID: "restaurant-a" });
		expect(accountUpdateOne).toHaveBeenCalledWith({ username: "restaurant-a" }, { $addToSet: { tables: "table-1" } });
	});

	it("scopes kitchen order reads and only permits preparation actions", async () => {
		const { GET } = await import("./order/route");
		await GET();
		expect(orderFind).toHaveBeenCalledWith({ restaurantID: "restaurant-a", state: { $in: ["active", "preparing", "ready"] } });

		const { POST } = await import("./order/action/route");
		const post = (action: string) =>
			POST(
				new Request("http://localhost/api/admin/order/action", {
					method: "POST",
					body: JSON.stringify({ action, orderID: "order-1" }),
				})
			);
		expect((await post("accept")).status).toBe(403);
		expect((await post("reject")).status).toBe(403);
	});

	it("lets kitchen toggle items, hold, rush and note tickets", async () => {
		const { POST } = await import("./order/action/route");
		const post = (body: Record<string, unknown>) => POST(new Request("http://localhost/api/admin/order/action", { body: JSON.stringify(body), method: "POST" }));

		expect((await post({ action: "itemToggle", orderID: "order-1", productIndex: 0 })).status).toBe(200);
		expect(orderFindByIdSession).toHaveBeenCalledWith(dbSession);
		expect(orderUpdateOne).toHaveBeenCalledWith(
			{ _id: "order-1", state: { $in: ["active", "preparing", "ready"] }, "products._id": "product-1" },
			{ $set: { "products.$.prepared": true } },
			{ session: dbSession }
		);
		expect(publish).toHaveBeenCalledWith("restaurant-a", "order.updated", { orderID: "order-1" });
		expect((await post({ action: "hold", orderID: "order-1" })).status).toBe(200);
		expect(kitchenOrder.held).toBe(true);
		expect((await post({ action: "rush", orderID: "order-1" })).status).toBe(200);
		expect(kitchenOrder.priority).toBe("rush");
		expect((await post({ action: "note", orderID: "order-1", note: "  no onions  " })).status).toBe(200);
		expect(kitchenOrder.notes).toBe("no onions");
		expect((await post({ action: "note", orderID: "order-1", note: "x".repeat(250) })).status).toBe(200);
		expect(kitchenOrder.notes).toHaveLength(200);
	});

	it("rejects invalid product indexes and lets kitchen cancel tickets", async () => {
		const { POST } = await import("./order/action/route");
		const post = (body: Record<string, unknown>) => POST(new Request("http://localhost/api/admin/order/action", { body: JSON.stringify(body), method: "POST" }));

		expect((await post({ action: "itemToggle", orderID: "order-1", productIndex: 5 })).status).toBe(400);
		expect((await post({ action: "itemToggle", orderID: "order-1", productIndex: "__proto__" })).status).toBe(400);
		expect((await post({ action: "itemToggle", orderID: "order-1", productIndex: null })).status).toBe(400);
		expect((await post({ action: "itemToggle", orderID: "order-1", productIndex: 1 })).status).toBe(400);
		expect((await post({ action: "rejectOnActive", orderID: "order-1" })).status).toBe(200);
		expect(kitchenOrder.state).toBe("reject");
	});

	it("releases stock inside a transaction on full and partial admin reject", async () => {
		requireStaffSession.mockResolvedValue({ role: "admin", username: "restaurant-a" });
		const { POST } = await import("./order/action/route");
		const post = (action: string) => POST(new Request("http://localhost/api/admin/order/action", { body: JSON.stringify({ action, orderID: "order-1" }), method: "POST" }));

		kitchenOrder.stockReserved = true;
		expect((await post("reject")).status).toBe(200);
		expect(kitchenOrder.products).toEqual([{ _id: "product-1", adminApproved: true, prepared: false }]);
		expect(kitchenOrder.state).toBe("preparing");
		expect(kitchenOrder.stockReserved).toBe(true);
		expect(getStockRequirements).toHaveBeenCalledWith("restaurant-a", [{ _id: "product-2", adminApproved: false, prepared: false }], dbSession);
		expect(releaseStock).toHaveBeenCalledWith("restaurant-a", [{ ingredientID: "ing-1", quantity: 1 }], dbSession);
		expect(orderSave).toHaveBeenCalledWith({ session: dbSession });

		vi.clearAllMocks();
		kitchenOrder.products = [{ _id: "product-2", adminApproved: false, prepared: false }];
		kitchenOrder.stockReserved = true;
		kitchenOrder.state = "active";
		expect((await post("reject")).status).toBe(200);
		expect(kitchenOrder.state).toBe("reject");
		expect(kitchenOrder.stockReserved).toBe(false);
		expect(getStockRequirements).toHaveBeenCalledWith("restaurant-a", [{ _id: "product-2", adminApproved: false, prepared: false }], dbSession);
		expect(releaseStock).toHaveBeenCalledWith("restaurant-a", [{ ingredientID: "ing-1", quantity: 1 }], dbSession);
		expect(orderSave).toHaveBeenCalledWith({ session: dbSession });
		expect(publish).toHaveBeenCalledWith("restaurant-a", "order.updated", { orderID: "order-1" });
	});

	it("does not publish when transaction fails on reject or itemToggle", async () => {
		requireStaffSession.mockResolvedValue({ role: "admin", username: "restaurant-a" });
		const { POST } = await import("./order/action/route");
		const post = (body: Record<string, unknown>) => POST(new Request("http://localhost/api/admin/order/action", { body: JSON.stringify(body), method: "POST" }));

		kitchenOrder.stockReserved = true;
		releaseStock.mockRejectedValueOnce(new Error("tx failed"));
		expect((await post({ action: "rejectOnActive", orderID: "order-1" })).status).toBe(500);
		expect(orderSave).not.toHaveBeenCalled();
		expect(publish).not.toHaveBeenCalled();

		orderUpdateOne.mockRejectedValueOnce(new Error("tx failed"));
		kitchenOrder.state = "preparing";
		expect((await post({ action: "itemToggle", orderID: "order-1", productIndex: 0 })).status).toBe(500);
		expect(publish).not.toHaveBeenCalled();
	});

	it("rejects every action on terminal orders", async () => {
		requireStaffSession.mockResolvedValue({ role: "admin", username: "restaurant-a" });
		const { POST } = await import("./order/action/route");
		const post = (body: Record<string, unknown>) => POST(new Request("http://localhost/api/admin/order/action", { body: JSON.stringify(body), method: "POST" }));

		for (const state of ["complete", "reject", "cancel"]) {
			kitchenOrder.state = state;
			for (const action of ["accept", "preparing", "ready", "complete", "reject", "rejectOnActive", "hold", "unhold", "rush", "normal", "note"]) {
				expect((await post({ action, orderID: "order-1" })).status).toBe(409);
			}
			expect((await post({ action: "itemToggle", orderID: "order-1", productIndex: 0 })).status).toBe(409);
		}

		expect(orderSave).not.toHaveBeenCalled();
		expect(orderUpdateOne).not.toHaveBeenCalled();
		expect(releaseStock).not.toHaveBeenCalled();
		expect(publish).not.toHaveBeenCalled();
	});

	it("enforces the order lifecycle and rejects repeated or backwards transitions", async () => {
		requireStaffSession.mockResolvedValue({ role: "admin", username: "restaurant-a" });
		const { POST } = await import("./order/action/route");
		const post = (action: string) => POST(new Request("http://localhost/api/admin/order/action", { body: JSON.stringify({ action, orderID: "order-1" }), method: "POST" }));

		kitchenOrder.state = "active";
		expect((await post("preparing")).status).toBe(200);
		expect(kitchenOrder.state).toBe("preparing");
		expect((await post("preparing")).status).toBe(409);
		expect((await post("ready")).status).toBe(200);
		expect(kitchenOrder.state).toBe("ready");
		expect((await post("preparing")).status).toBe(409);
		expect((await post("complete")).status).toBe(200);
		expect(kitchenOrder.state).toBe("complete");
		expect((await post("complete")).status).toBe(409);
	});

	it("only accepts orders that are still active", async () => {
		requireStaffSession.mockResolvedValue({ role: "admin", username: "restaurant-a" });
		const { POST } = await import("./order/action/route");
		const post = (action: string) => POST(new Request("http://localhost/api/admin/order/action", { body: JSON.stringify({ action, orderID: "order-1" }), method: "POST" }));

		kitchenOrder.state = "active";
		expect((await post("accept")).status).toBe(200);
		expect(kitchenOrder.products.every(({ adminApproved }) => adminApproved)).toBe(true);

		kitchenOrder.state = "preparing";
		expect((await post("accept")).status).toBe(409);
	});
});
