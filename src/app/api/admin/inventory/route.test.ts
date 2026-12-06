import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	connectDB: vi.fn(),
	Ingredients: { findOne: vi.fn(), findOneAndUpdate: vi.fn() },
	Menus: { findOne: vi.fn() },
	Recipes: { findOneAndUpdate: vi.fn() },
	requireAdminSession: vi.fn(),
}));

vi.mock("#utils/helper/authHelper", () => ({ requireAdminSession: mocks.requireAdminSession }));
vi.mock("#utils/database/connect", () => ({ default: mocks.connectDB }));
vi.mock("#utils/database/models/ingredient", () => ({ Ingredients: mocks.Ingredients }));
vi.mock("#utils/database/models/menu", () => ({ Menus: mocks.Menus }));
vi.mock("#utils/database/models/recipe", () => ({ Recipes: mocks.Recipes }));
vi.mock("#utils/helper/common", () => ({
	CatchNextResponse: (error: { message?: string; status?: number }) => Response.json({ message: error.message }, { status: error.status ?? 500 }),
}));

describe("admin inventory menu validation", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.requireAdminSession.mockResolvedValue({ username: "restaurant-a" });
		mocks.Menus.findOne.mockReturnValue({ lean: async () => null });
	});

	it("rejects a missing menu before writing the ingredient", async () => {
		const { POST } = await import("./route");
		const request = new Request("http://localhost/api/admin/inventory", {
			body: JSON.stringify({
				lowStockThreshold: 2,
				menuItemID: "507f1f77bcf86cd799439011",
				name: "flour",
				quantityRequired: 1,
				stock: 10,
				unit: "kg",
			}),
			method: "POST",
		});

		const response = await POST(request);

		expect(response.status).toBe(403);
		expect(mocks.Ingredients.findOneAndUpdate).not.toHaveBeenCalled();
	});
});
