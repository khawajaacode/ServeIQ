import { describe, expect, it } from "vitest";

import demoData from "../../../../scripts/demo-data.json";
import { getRestoreIds, restoreDemo } from "../../../../scripts/restore-demo.mjs";

type Doc = Record<string, unknown>;

const matchesFilter = (doc: Doc, filter: Doc): boolean =>
	Object.entries(filter).every(([key, expected]) => {
		if (expected && typeof expected === "object" && "$in" in expected && Array.isArray((expected as { $in: unknown[] }).$in)) {
			return (expected as { $in: unknown[] }).$in.includes(doc[key]);
		}
		return doc[key] === expected;
	});

const createMemoryCollections = (initial: Record<string, Doc[]>) => {
	const store = new Map<string, Doc[]>(Object.entries(initial).map(([name, docs]) => [name, docs.map((d) => ({ ...d }))]));
	const getDocs = (name: string) => {
		const existing = store.get(name);
		if (existing) return existing;
		const created: Doc[] = [];
		store.set(name, created);
		return created;
	};
	const deleteCalls: { collection: string; filter: Doc }[] = [];

	const col = (name: string) => ({
		deleteMany: (filter: Doc) => {
			deleteCalls.push({ collection: name, filter });
			const remaining = getDocs(name).filter((doc) => !matchesFilter(doc, filter));
			store.set(name, remaining);
			return Promise.resolve({ acknowledged: true });
		},
		find: (filter: Doc) => ({
			toArray: () => Promise.resolve(getDocs(name).filter((doc) => matchesFilter(doc, filter))),
		}),
		insertMany: (docs: Doc[]) => {
			getDocs(name).push(...docs.map((d) => ({ ...d })));
			return Promise.resolve({ acknowledged: true });
		},
		insertOne: (doc: Doc) => {
			getDocs(name).push({ ...doc });
			return Promise.resolve({ acknowledged: true });
		},
	});

	return { col, deleteCalls, getDocs };
};

describe("restore-demo script", () => {
	it("parses and deduplicates target restaurant IDs", () => {
		expect(getRestoreIds(demoData, undefined)).toEqual(["empire"]);
		expect(getRestoreIds(demoData, " Empire , starbucks , empire ")).toEqual(["empire", "starbucks"]);
		expect(() => getRestoreIds(demoData, "unknown")).toThrow("Nothing to restore");
	});

	it("deletes only records belonging to the selected restaurant and preserves other restaurants' kitchen logins with matching usernames", async () => {
		const empireKitchenUsername = demoData.empire.kitchens[0].username;
		const { col, deleteCalls, getDocs } = createMemoryCollections({
			accounts: [
				{ _id: "acc-empire", username: "empire" },
				{ _id: "acc-bistro", username: "bistro" },
				{ _id: "acc-starbucks", username: "starbucks" },
			],
			kitchens: [
				{ _id: "k-empire-old", restaurantID: "empire", username: empireKitchenUsername },
				{ _id: "k-empire-extra", restaurantID: "empire", username: "empireKitchen2" },
				{ _id: "k-bistro-shared", restaurantID: "bistro", username: empireKitchenUsername },
				{ _id: "k-starbucks", restaurantID: "starbucks", username: demoData.starbucks.kitchens[0].username },
			],
			menus: [
				{ _id: "m-empire-old", name: "Old Item", restaurantID: "empire" },
				{ _id: "m-bistro", name: "Bistro Burger", restaurantID: "bistro" },
			],
			profiles: [
				{ _id: "p-empire-old", restaurantID: "empire" },
				{ _id: "p-bistro", restaurantID: "bistro" },
			],
			tables: [
				{ _id: "t-empire-old", restaurantID: "empire", username: "t1" },
				{ _id: "t-bistro", restaurantID: "bistro", username: "t1" },
			],
		});

		await restoreDemo({
			col,
			data: demoData,
			hash: async (pw: string) => `hashed:${pw}`,
			ids: ["empire"],
		});

		// Never issues an unscoped username delete on kitchens
		const kitchenDeletes = deleteCalls.filter((c) => c.collection === "kitchens");
		expect(kitchenDeletes).toEqual([{ collection: "kitchens", filter: { restaurantID: { $in: ["empire"] } } }]);

		// Other restaurant's kitchen login with the exact same username is preserved
		const kitchens = getDocs("kitchens");
		expect(kitchens.some((k) => k.restaurantID === "bistro" && k.username === empireKitchenUsername)).toBe(true);
		expect(kitchens.some((k) => k.restaurantID === "starbucks")).toBe(true);

		// Empire's stale kitchen logins were replaced by the restored ones
		const empireKitchens = kitchens.filter((k) => k.restaurantID === "empire");
		expect(empireKitchens).toHaveLength(demoData.empire.kitchens.length);
		expect(empireKitchens[0]?.username).toBe(empireKitchenUsername);
		expect(kitchens.some((k) => k._id === "k-empire-old" || k._id === "k-empire-extra")).toBe(false);

		// Other restaurants' menus, tables, profiles, and accounts remain intact
		expect(getDocs("menus").some((m) => m._id === "m-bistro")).toBe(true);
		expect(getDocs("tables").some((t) => t._id === "t-bistro")).toBe(true);
		expect(getDocs("profiles").some((p) => p._id === "p-bistro")).toBe(true);
		expect(getDocs("accounts").some((a) => a.username === "bistro")).toBe(true);
		expect(getDocs("accounts").some((a) => a.username === "starbucks")).toBe(true);
	});
});
