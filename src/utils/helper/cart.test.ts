import { describe, expect, it } from "vitest";

import type { TMenuCustom } from "#utils/database/models/menu";

import { decreaseCartItem, increaseCartItem } from "./cart";

const product = (id: string, quantity = 0) => ({ _id: id, name: `Item ${id}`, price: 100, quantity }) as unknown as TMenuCustom;

describe("increaseCartItem", () => {
	it("adds a copy of a new product without mutating the SWR product", () => {
		const swrProduct = product("1");
		const cart = increaseCartItem([], swrProduct);

		expect(cart).toEqual([{ ...swrProduct, quantity: 1 }]);
		expect(cart[0]).not.toBe(swrProduct);
		expect(swrProduct.quantity).toBe(0);
	});

	it("increments an existing item without mutating the previous cart or product", () => {
		const original = product("1", 1);
		const cart = [original];
		const next = increaseCartItem(cart, original);

		expect(next[0].quantity).toBe(2);
		expect(next[0]).not.toBe(original);
		expect(original.quantity).toBe(1);
		expect(cart).toHaveLength(1);
	});
});

describe("decreaseCartItem", () => {
	it("decrements without mutating and removes the item at one", () => {
		const one = product("1", 1);
		const two = product("2", 2);
		const cart = [one, two];

		const decremented = decreaseCartItem(cart, two);
		expect(decremented.map((item) => [item._id, item.quantity])).toEqual([
			["1", 1],
			["2", 1],
		]);
		expect(two.quantity).toBe(2);

		const removed = decreaseCartItem(decremented, one);
		expect(removed).toEqual([decremented[1]]);
		expect(removed).not.toBe(decremented);
	});

	it("leaves the cart unchanged for an unknown product", () => {
		const cart = [product("1", 2)];
		expect(decreaseCartItem(cart, product("404"))).toEqual(cart);
	});
});
