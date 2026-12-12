import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	dbSession: { id: "db-session" },
	getStockRequirements: vi.fn(),
	order: { _id: "order-1", products: [{ product: "menu-1", quantity: 2 }], save: vi.fn(), state: "active", stockReserved: false },
	orderFindOneSession: vi.fn(),
	publish: vi.fn(),
	releaseStock: vi.fn(),
	requireCustomerSession: vi.fn(),
	withTransaction: vi.fn(),
}));

vi.mock("#utils/helper/authHelper", () => ({ requireCustomerSession: mocks.requireCustomerSession }));
vi.mock("#utils/database/connect", () => ({ default: vi.fn() }));
vi.mock("#utils/helper/common", () => ({
	CatchNextResponse: (error: { message?: string; status?: number }) => Response.json({ message: error.message }, { status: error.status ?? 500 }),
}));
vi.mock("#utils/database/helper/inventory", () => ({ getStockRequirements: mocks.getStockRequirements, releaseStock: mocks.releaseStock }));
vi.mock("#utils/database/models/order", () => ({ Orders: { findOne: vi.fn(() => ({ session: mocks.orderFindOneSession })) } }));
vi.mock("#utils/database/transaction", () => ({ withTransaction: mocks.withTransaction }));
vi.mock("#utils/realtime/bus", () => ({ publish: mocks.publish }));

describe("customer order cancellation", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.order.state = "active";
		mocks.order.stockReserved = false;
		mocks.order.save.mockResolvedValue(undefined);
		mocks.orderFindOneSession.mockResolvedValue(mocks.order);
		mocks.getStockRequirements.mockResolvedValue([{ ingredientID: "ing-1", quantity: 2 }]);
		mocks.releaseStock.mockResolvedValue(undefined);
		mocks.withTransaction.mockImplementation((op: (session: unknown) => Promise<unknown>) => op(mocks.dbSession));
		mocks.requireCustomerSession.mockResolvedValue({ customer: { _id: "customer-1" }, restaurant: { username: "restaurant-a" } });
	});

	it("releases reserved stock in a transaction and publishes after commit", async () => {
		mocks.order.stockReserved = true;
		const { POST } = await import("./route");
		const response = await POST();
		expect(response.status).toBe(200);
		expect(mocks.order.state).toBe("cancel");
		expect(mocks.order.stockReserved).toBe(false);
		expect(mocks.orderFindOneSession).toHaveBeenCalledWith(mocks.dbSession);
		expect(mocks.getStockRequirements).toHaveBeenCalledWith("restaurant-a", mocks.order.products, mocks.dbSession);
		expect(mocks.releaseStock).toHaveBeenCalledWith("restaurant-a", [{ ingredientID: "ing-1", quantity: 2 }], mocks.dbSession);
		expect(mocks.order.save).toHaveBeenCalledWith({ session: mocks.dbSession });
		expect(mocks.publish).toHaveBeenCalledWith("restaurant-a", "order.updated", { orderID: "order-1" });
	});

	it("does not publish when the transaction fails", async () => {
		mocks.order.stockReserved = true;
		mocks.releaseStock.mockRejectedValueOnce(new Error("tx aborted"));
		const { POST } = await import("./route");
		const response = await POST();
		expect(response.status).toBe(500);
		expect(mocks.order.save).not.toHaveBeenCalled();
		expect(mocks.publish).not.toHaveBeenCalled();
	});
});
