import { describe, expect, it } from "vitest";

import { flattenOrderProducts } from "../helper/order";

describe("flattenOrderProducts", () => {
	it("keeps the stored order price over the current menu price", () => {
		const menu = { _id: "menu-2", name: "Chicken Biryani", price: 850 };
		const order = { products: [{ _id: "line-1", price: 550, product: menu, quantity: 2 }] };

		const item = flattenOrderProducts(order as never)?.products?.[0];

		expect(item?.name).toBe("Chicken Biryani");
		expect(item?.price).toBe(550);
		expect(item?.product).toBe("menu-2");
	});
});
