import { describe, expect, it } from "vitest";

import demoData from "../../../../scripts/demo-data.json";

interface DemoRestaurant {
	menus?: { name: string }[];
}

describe("demo data", () => {
	it("has no duplicate menu names within a restaurant", () => {
		for (const [restaurantID, data] of Object.entries(demoData as Record<string, DemoRestaurant>)) {
			const names = (data.menus ?? []).map(({ name }) => name);
			expect(new Set(names).size, `duplicate menu name in '${restaurantID}'`).toBe(names.length);
		}
	});
});
