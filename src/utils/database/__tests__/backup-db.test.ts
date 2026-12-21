import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { backupDatabase } from "../../../../scripts/backup-db.mjs";

describe("backup-db script", () => {
	it("exports every collection to JSON in a timestamped folder", async () => {
		const root = await mkdtemp(path.join(tmpdir(), "serveiq-backup-"));
		try {
			const data: Record<string, Record<string, unknown>[]> = {
				accounts: [{ username: "empire" }],
				menus: [{ name: "Empire Zinger Burger" }, { name: "Empire Kheer" }],
			};
			const db = {
				collection: (name: string) => ({ find: () => ({ toArray: async () => data[name] ?? [] }) }),
				listCollections: () => ({ toArray: async () => Object.keys(data).map((name) => ({ name })) }),
			};

			const result = await backupDatabase(db, {
				now: new Date("2026-12-21T10:11:12.345Z"),
				outputDir: root,
			});

			expect(result.counts).toEqual({ accounts: 1, menus: 2 });
			expect(result.dir).toBe(path.join(root, "2026-12-21T10-11-12-345Z"));
			expect(JSON.parse(await readFile(path.join(result.dir, "accounts.json"), "utf8"))).toEqual(data.accounts);
			expect(JSON.parse(await readFile(path.join(result.dir, "menus.json"), "utf8"))).toEqual(data.menus);
		} finally {
			await rm(root, { force: true, recursive: true });
		}
	});
});
