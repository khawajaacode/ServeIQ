import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	connectDB: vi.fn(),
	Expenses: { find: vi.fn() },
	Orders: { aggregate: vi.fn() },
	requireAdminSession: vi.fn(),
	StaffMembers: { aggregate: vi.fn() },
}));

vi.mock("#utils/helper/authHelper", () => ({ requireAdminSession: mocks.requireAdminSession }));
vi.mock("#utils/database/connect", () => ({ default: mocks.connectDB }));
vi.mock("#utils/database/models/expense", () => ({ Expenses: mocks.Expenses }));
vi.mock("#utils/database/models/order", () => ({ Orders: mocks.Orders }));
vi.mock("#utils/database/models/staff", () => ({ StaffMembers: mocks.StaffMembers }));
vi.mock("#utils/helper/common", () => ({
	CatchNextResponse: (error: { message?: string; status?: number }) => Response.json({ message: error.message }, { status: error.status ?? 500 }),
}));

describe("admin finance date range", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date("2026-12-06T10:00:00+05:00"));
		mocks.requireAdminSession.mockResolvedValue({ username: "restaurant-a" });
		mocks.Orders.aggregate.mockResolvedValue([]);
		mocks.Expenses.find.mockReturnValue({ sort: () => ({ lean: async () => [] }) });
		mocks.StaffMembers.aggregate.mockResolvedValue([]);
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.clearAllMocks();
	});

	it("includes today and excludes midnight tomorrow", async () => {
		const { GET } = await import("./route");
		await GET(new Request("http://localhost/api/admin/finance?range=today"));

		const start = new Date("2026-12-05T19:00:00.000Z");
		const end = new Date("2026-12-06T19:00:00.000Z");
		const [[totalsPipeline]] = mocks.Orders.aggregate.mock.calls;
		const [firstStage] = totalsPipeline;
		const [[expenseMatch]] = mocks.Expenses.find.mock.calls;

		expect(firstStage.$match.createdAt).toEqual({ $gte: start, $lt: end });
		expect(expenseMatch.date).toEqual({ $gte: start, $lt: end });
	});

	it.each(["today", "week", "month", "all"])("counts recorded salary expenses once for %s", async (range) => {
		const expenseRows = [
			{ amount: 200, category: "ingredients", date: new Date("2026-12-06T10:00:00+05:00") },
			{ amount: 300, category: "salary", date: new Date("2026-12-06T10:00:00+05:00") },
		];
		mocks.Orders.aggregate
			.mockResolvedValueOnce([{ _id: null, orders: 2, sales: 1000, tax: 100 }])
			.mockResolvedValueOnce([])
			.mockResolvedValueOnce([]);
		mocks.Expenses.find.mockReturnValue({ sort: () => ({ lean: async () => expenseRows }) });
		mocks.StaffMembers.aggregate.mockResolvedValue([{ _id: null, headcount: 2, total: 5000 }]);

		const { GET } = await import("./route");
		const data = await (await GET(new Request(`http://localhost/api/admin/finance?range=${range}`))).json();

		expect(data.expenseTotal).toBe(500);
		expect(data.netProfit).toBe(600);
		expect(data.payroll).toEqual({ headcount: 2, monthly: 5000 });
	});

	it("keeps unpaid monthly payroll out of recorded-expense profit", async () => {
		mocks.Orders.aggregate
			.mockResolvedValueOnce([{ _id: null, orders: 2, sales: 1000, tax: 100 }])
			.mockResolvedValueOnce([])
			.mockResolvedValueOnce([]);
		mocks.Expenses.find.mockReturnValue({ sort: () => ({ lean: async () => [{ amount: 200, category: "ingredients" }] }) });
		mocks.StaffMembers.aggregate.mockResolvedValue([{ _id: null, headcount: 1, total: 5000 }]);

		const { GET } = await import("./route");
		const data = await (await GET(new Request("http://localhost/api/admin/finance?range=today"))).json();

		expect(data.netProfit).toBe(900);
		expect(data.payroll).toEqual({ headcount: 1, monthly: 5000 });
	});
});
