import { describe, expect, it, vi } from "vitest";

import { backfillTableLinks } from "../../../../scripts/backfill-table-links.mjs";

type Doc = Record<string, unknown>;

const createMemoryCollections = (initial: Record<string, Doc[]>) => {
	const store = new Map(Object.entries(initial).map(([name, entries]) => [name, entries.map((doc) => ({ ...doc }))]));
	const docsOf = (name: string) => store.get(name) ?? [];
	const updateOne = vi.fn((filter: Doc, update: { $addToSet: { tables: { $each: unknown[] } } }) => {
		const account = docsOf("accounts").find((doc) => doc.username === filter.username);
		if (!account) return Promise.resolve({ matchedCount: 0, modifiedCount: 0 });
		const tables = account.tables as unknown[];
		const before = tables.length;
		const unique = new Set(tables.map(String));
		for (const id of update.$addToSet.tables.$each) {
			if (!unique.has(String(id))) {
				tables.push(id);
				unique.add(String(id));
			}
		}
		account.tables = tables;
		return Promise.resolve({ matchedCount: 1, modifiedCount: tables.length - before });
	});
	const col = (name: string) => ({
		find: () => ({ toArray: () => Promise.resolve(docsOf(name).map((doc) => ({ ...doc }))) }),
		findOne: (filter: Doc) => Promise.resolve(docsOf(name).find((doc) => doc.username === filter.username) ?? null),
		updateOne,
	});
	return { col, docs: docsOf, updateOne };
};

describe("backfill table links script", () => {
	it("links tables without duplicates and reports accounts that are missing", async () => {
		const { col, docs, updateOne } = createMemoryCollections({
			accounts: [
				{ _id: "acc-empire", tables: ["t-1"], username: "empire" },
				{ _id: "acc-bistro", tables: [], username: "bistro" },
			],
			tables: [
				{ _id: "t-1", restaurantID: "empire" },
				{ _id: "t-2", restaurantID: " Empire " },
				{ _id: "t-3", restaurantID: "bistro" },
				{ _id: "t-4", restaurantID: "ghost" },
			],
		});

		const result = await backfillTableLinks(col);

		expect(result).toEqual({ missingAccounts: ["ghost"], restaurants: 3, updatedAccounts: 2 });
		expect(docs("accounts").find((account) => account.username === "empire")?.tables).toEqual(["t-1", "t-2"]);
		expect(docs("accounts").find((account) => account.username === "bistro")?.tables).toEqual(["t-3"]);

		const callsAfterFirstRun = updateOne.mock.calls.length;
		const rerun = await backfillTableLinks(col);
		expect(rerun).toEqual({ missingAccounts: ["ghost"], restaurants: 3, updatedAccounts: 0 });
		expect(updateOne.mock.calls.length).toBe(callsAfterFirstRun + 3);
		expect(docs("accounts").find((account) => account.username === "empire")?.tables).toEqual(["t-1", "t-2"]);
	});

	it("supports a dry run without writing", async () => {
		const { col, updateOne } = createMemoryCollections({
			accounts: [{ _id: "acc-empire", tables: [], username: "empire" }],
			tables: [{ _id: "t-1", restaurantID: "empire" }],
		});

		const result = await backfillTableLinks(col, { dryRun: true });

		expect(result).toEqual({ missingAccounts: [], restaurants: 1, updatedAccounts: 1 });
		expect(updateOne).not.toHaveBeenCalled();
	});
});
