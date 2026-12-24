import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	cancelOrder: vi.fn(),
	fetch: vi.fn(),
	searchParams: { table: null as string | null },
	signOut: vi.fn(),
}));

const order = {
	orderTotal: 0,
	products: [] as unknown[],
	table: "t1",
	taxTotal: 0,
};

vi.mock("react", async (importOriginal) => {
	const actual = await importOriginal<typeof import("react")>();
	return {
		...actual,
		useEffect: (effect: () => unknown) => {
			effect();
		},
		useState: (initial: unknown) => [initial, vi.fn()],
	};
});
vi.mock("next/navigation", () => ({
	useSearchParams: () => ({
		get: (key: string) => (key === "table" ? mocks.searchParams.table : null),
	}),
}));
vi.mock("next-auth/react", () => ({ signOut: mocks.signOut }));
vi.mock("xtreme-ui", () => ({ Button: () => null, Lottie: () => null }));
vi.mock("#components/context/useContext", () => ({
	useOrder: () => ({
		cancelingOrder: false,
		cancelOrder: mocks.cancelOrder,
		order,
		placeOrder: vi.fn(async () => true),
		placingOrder: false,
	}),
}));
vi.mock("#components/layout/Collapsible", () => ({ default: () => null }));
vi.mock("#components/layout/NoContent", () => ({ default: () => null }));
vi.mock("#utils/constants/common", () => ({ getAnimSrc: () => "anim" }));
vi.mock("../../../../components/layout/ItemCard", () => ({ default: () => null }));
vi.mock("./CartTaxItem", () => ({ default: () => null }));

const CartPage = (await import("./CartPage")).default;

const props = {
	decreaseProductQuantity: vi.fn(),
	increaseProductQuantity: vi.fn(),
	resetSelectedProducts: vi.fn(),
	selectedProducts: [{ _id: "p1", name: "Bun", price: 100, quantity: 1 }],
};

const collectText = (node: unknown): string[] => {
	if (typeof node === "string" || typeof node === "number") return [String(node)];
	if (Array.isArray(node)) return node.flatMap(collectText);
	if (node && typeof node === "object" && "props" in node) {
		return collectText((node as { props?: { children?: unknown } }).props?.children);
	}
	return [];
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("CartPage table mismatch", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.cancelOrder.mockImplementation(async () => {
			await fetch("/api/order/cancel", { method: "POST" });
			return true;
		});
		vi.stubGlobal("fetch", mocks.fetch);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it.each([null, "T1", "t2"])("does not cancel or sign out when ?table is %s", async (table) => {
		mocks.searchParams.table = table;

		CartPage(props as never);
		await flush();

		expect(mocks.fetch).not.toHaveBeenCalledWith("/api/order/cancel", { method: "POST" });
		expect(mocks.signOut).not.toHaveBeenCalled();
	});

	it("shows a notice when the order belongs to another table", () => {
		mocks.searchParams.table = "t2";

		const text = collectText(CartPage(props as never)).join("");

		expect(text).toContain("Your open order is at table t1");
	});

	it("does not show the notice when ?table is missing or matches ignoring case", () => {
		mocks.searchParams.table = null;
		expect(collectText(CartPage(props as never)).join("")).not.toContain("Your open order is at table");

		mocks.searchParams.table = "T1";
		expect(collectText(CartPage(props as never)).join("")).not.toContain("Your open order is at table");
	});
});
