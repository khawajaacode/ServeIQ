import bcrypt from "bcrypt";
import { describe, expect, it } from "vitest";

import { ADMIN_LOGIN, KITCHEN_LOGIN, RESET_RESTAURANT, resetDemo } from "../../../../scripts/reset-demo.mjs";

type Doc = Record<string, any>;
const bcryptHashRegex = /^\$2[aby]\$10\$/;

const createMemoryCollections = (initial: Record<string, Doc[]>) => {
	const store = new Map<string, Doc[]>(Object.entries(initial).map(([name, docs]) => [name, docs.map((d) => ({ ...d }))]));
	const getDocs = (name: string) => {
		const existing = store.get(name);
		if (existing) return existing;
		const created: Doc[] = [];
		store.set(name, created);
		return created;
	};
	const writes: Record<string, unknown[]> = { deleteMany: [], insertMany: [], insertOne: [] };

	const matches = (doc: Doc, filter: Doc) => Object.entries(filter).every(([key, value]) => doc[key] === value);

	const col = (name: string) => ({
		countDocuments: (filter: Doc) => Promise.resolve(getDocs(name).filter((doc) => matches(doc, filter)).length),
		deleteMany: (filter: Doc) => {
			writes.deleteMany.push({ collection: name, filter });
			const before = getDocs(name);
			const remaining = before.filter((doc) => !matches(doc, filter));
			store.set(name, remaining);
			return Promise.resolve({ deletedCount: before.length - remaining.length });
		},
		insertMany: (docs: Doc[]) => {
			writes.insertMany.push({ collection: name, docs });
			getDocs(name).push(...docs.map((doc) => ({ ...doc })));
			return Promise.resolve({ acknowledged: true });
		},
		insertOne: (doc: Doc) => {
			writes.insertOne.push({ collection: name, doc });
			getDocs(name).push({ ...doc });
			return Promise.resolve({ acknowledged: true });
		},
	});

	return { col, getDocs, writes };
};

const seedCollections = () => ({
	accounts: [
		{ _id: "acc-empire-old", username: RESET_RESTAURANT },
		{ _id: "acc-bistro", username: "bistro" },
	],
	expenses: [
		{ _id: "e-empire", restaurantID: "empire" },
		{ _id: "e-bistro", restaurantID: "bistro" },
	],
	ingredients: [
		{ _id: "i-empire", restaurantID: "empire" },
		{ _id: "i-bistro", restaurantID: "bistro" },
	],
	kitchens: [
		{ _id: "k-empire-old", restaurantID: "empire", username: KITCHEN_LOGIN.username },
		{ _id: "k-empire-extra", restaurantID: "empire", username: "empire-kitchen-2" },
		{ _id: "k-bistro", restaurantID: "bistro", username: KITCHEN_LOGIN.username },
	],
	menus: [
		{ _id: "m-empire-old", name: "Old Item", restaurantID: "empire" },
		{ _id: "m-bistro", name: "Bistro Burger", restaurantID: "bistro" },
	],
	orders: [
		{ _id: "o-empire", restaurantID: "empire" },
		{ _id: "o-bistro", restaurantID: "bistro" },
	],
	profiles: [
		{ _id: "p-empire-old", restaurantID: "empire" },
		{ _id: "p-bistro", restaurantID: "bistro" },
	],
	recipes: [
		{ _id: "r-empire", restaurantID: "empire" },
		{ _id: "r-bistro", restaurantID: "bistro" },
	],
	reviews: [
		{ _id: "rev-empire", restaurantID: "empire" },
		{ _id: "rev-bistro", restaurantID: "bistro" },
	],
	staffmembers: [
		{ _id: "s-empire", restaurantID: "empire" },
		{ _id: "s-bistro", restaurantID: "bistro" },
	],
	tables: [
		{ _id: "t-empire-old", restaurantID: "empire", username: "t1" },
		{ _id: "t-bistro", restaurantID: "bistro", username: "t1" },
	],
});

describe("reset-demo script", () => {
	it("supports --dry-run without writing", async () => {
		const initial = seedCollections();
		const { col, getDocs, writes } = createMemoryCollections(initial);

		const result = await resetDemo({ col, dryRun: true });

		expect(result).toEqual({
			created: {
				accounts: [ADMIN_LOGIN.username, KITCHEN_LOGIN.username],
				menus: 14,
				tables: ["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8"],
			},
			deleted: {
				accounts: 1,
				expenses: 1,
				ingredients: 1,
				kitchens: 2,
				menus: 1,
				orders: 1,
				profiles: 1,
				recipes: 1,
				reviews: 1,
				staffmembers: 1,
				tables: 1,
			},
			dryRun: true,
		});
		expect(writes.deleteMany).toEqual([]);
		expect(writes.insertOne).toEqual([]);
		expect(writes.insertMany).toEqual([]);
		for (const [name, docs] of Object.entries(initial)) {
			expect(getDocs(name)).toEqual(docs);
		}
	});

	it("resets only the empire restaurant and recreates tables, menu, admin and kitchen accounts", async () => {
		const { col, getDocs, writes } = createMemoryCollections(seedCollections());

		await resetDemo({
			col,
			hash: async (password: string) => `hashed:${password}`,
			now: new Date("2026-12-21T00:00:00.000Z"),
		});

		// Only empire-scoped deletes ran; bistro data (including a kitchen with the same username) is untouched
		for (const name of ["orders", "expenses", "staffmembers", "ingredients", "recipes", "reviews", "menus", "tables", "kitchens", "profiles"]) {
			expect(writes.deleteMany).toContainEqual({ collection: name, filter: { restaurantID: RESET_RESTAURANT } });
		}
		expect(writes.deleteMany).toContainEqual({ collection: "accounts", filter: { username: RESET_RESTAURANT } });
		expect(writes.deleteMany).toHaveLength(11);
		for (const name of ["orders", "expenses", "staffmembers", "ingredients", "recipes", "reviews", "menus", "tables", "kitchens", "profiles", "accounts"]) {
			expect(getDocs(name).some((doc) => doc.restaurantID === "bistro" || doc.username === "bistro")).toBe(true);
		}
		expect(getDocs("kitchens").some((doc) => doc._id === "k-bistro" && doc.username === KITCHEN_LOGIN.username)).toBe(true);

		// Empire has the clean baseline only
		const empireTables = getDocs("tables").filter((doc) => doc.restaurantID === RESET_RESTAURANT);
		expect(empireTables).toHaveLength(8);
		expect(empireTables.map((doc) => doc.username)).toEqual(["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8"]);
		expect(empireTables.map((doc) => doc.name)).toEqual(["Table 1", "Table 2", "Table 3", "Table 4", "Table 5", "Table 6", "Table 7", "Table 8"]);

		const empireMenus = getDocs("menus").filter((doc) => doc.restaurantID === RESET_RESTAURANT);
		expect(empireMenus).toHaveLength(14);
		expect(empireMenus.every((doc) => doc.name.startsWith("Empire "))).toBe(true);
		expect(empireMenus.find((doc) => doc.name === "Empire Mutton Karahi (Half)")?.price).toBe(2900);
		expect(empireMenus.every((doc) => doc.taxPercent === 16 && doc.hidden === false)).toBe(true);

		const empireKitchens = getDocs("kitchens").filter((doc) => doc.restaurantID === RESET_RESTAURANT);
		expect(empireKitchens).toHaveLength(1);
		expect(empireKitchens[0]).toMatchObject({
			password: `hashed:${KITCHEN_LOGIN.password}`,
			restaurantID: RESET_RESTAURANT,
			username: KITCHEN_LOGIN.username,
		});

		const empireProfiles = getDocs("profiles").filter((doc) => doc.restaurantID === RESET_RESTAURANT);
		expect(empireProfiles).toHaveLength(1);
		expect(empireProfiles[0]).toMatchObject({ name: "Empire Kitchen", restaurantID: RESET_RESTAURANT });

		const empireAccount = getDocs("accounts").find((doc) => doc.username === RESET_RESTAURANT);
		expect(empireAccount).toMatchObject({
			email: ADMIN_LOGIN.email,
			kitchens: [empireKitchens[0]._id],
			password: `hashed:${ADMIN_LOGIN.password}`,
			profile: empireProfiles[0]._id,
		});
		expect(empireAccount?.tables.map(String)).toEqual(empireTables.map((doc) => String(doc._id)));
		expect(empireAccount?.menus.map(String)).toEqual(empireMenus.map((doc) => String(doc._id)));
		expect(empireProfiles[0].createdAt).toEqual(new Date("2026-12-21T00:00:00.000Z"));
	});

	it("hashes the demo passwords with bcrypt cost 10 like passwordHelper", async () => {
		const { col, getDocs } = createMemoryCollections(seedCollections());
		await resetDemo({ col });

		const admin = getDocs("accounts").find((doc) => doc.username === RESET_RESTAURANT);
		const kitchen = getDocs("kitchens").find((doc) => doc.restaurantID === RESET_RESTAURANT);
		expect(admin?.password).toMatch(bcryptHashRegex);
		expect(kitchen?.password).toMatch(bcryptHashRegex);
		await expect(bcrypt.compare(ADMIN_LOGIN.password, admin?.password)).resolves.toBe(true);
		await expect(bcrypt.compare(KITCHEN_LOGIN.password, kitchen?.password)).resolves.toBe(true);
	});
});
