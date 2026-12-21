// Backfills Accounts.tables from existing Tables by restaurantID. Idempotent ($addToSet).
// Check first with --dry-run.
// Run: node --env-file=.env.local scripts/backfill-table-links.mjs [--dry-run]
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import mongoose from "mongoose";

/**
 * Link each existing table to its restaurant account without duplicating entries.
 * @param {(name: string) => any} col
 * @param {{ dryRun?: boolean }} [options]
 */
export async function backfillTableLinks(col, { dryRun = false } = {}) {
	const tables = await col("tables")
		.find({}, { projection: { _id: 1, restaurantID: 1 } })
		.toArray();
	const byRestaurant = new Map();
	for (const table of tables) {
		const restaurantID = String(table.restaurantID ?? "")
			.trim()
			.toLowerCase();
		if (!(restaurantID && table._id)) continue;
		const ids = byRestaurant.get(restaurantID) ?? [];
		ids.push(table._id);
		byRestaurant.set(restaurantID, ids);
	}

	let updatedAccounts = 0;
	const missingAccounts = [];
	if (dryRun) {
		const existingAccounts = await col("accounts")
			.find({ username: { $in: [...byRestaurant.keys()] } }, { projection: { username: 1 } })
			.toArray();
		const existingUsernames = new Set(existingAccounts.map((account) => account.username));
		for (const restaurantID of byRestaurant.keys()) {
			if (existingUsernames.has(restaurantID)) updatedAccounts += 1;
			else missingAccounts.push(restaurantID);
		}
		return { missingAccounts, restaurants: byRestaurant.size, updatedAccounts };
	}

	const results = await Promise.all(
		[...byRestaurant].map(([restaurantID, tableIDs]) =>
			col("accounts")
				.updateOne({ username: restaurantID }, { $addToSet: { tables: { $each: tableIDs } } })
				.then((result) => ({ restaurantID, result }))
		)
	);
	for (const { restaurantID, result } of results) {
		if (!result.matchedCount) missingAccounts.push(restaurantID);
		else if (result.modifiedCount) updatedAccounts += 1;
	}

	return { missingAccounts, restaurants: byRestaurant.size, updatedAccounts };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
if (isMain) {
	if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI missing. Run with --env-file=.env.local");
	const dryRun = process.argv.includes("--dry-run");
	await mongoose.connect(process.env.MONGODB_URI);
	try {
		const col = (name) => mongoose.connection.collection(name);
		const result = await backfillTableLinks(col, { dryRun });
		console.log(
			`${dryRun ? "Would backfill" : "Backfilled"} ${result.restaurants} restaurant(s); ${result.updatedAccounts} account(s) ${dryRun ? "found" : "updated"}.`
		);
		if (result.missingAccounts.length) console.warn(`Missing accounts: ${result.missingAccounts.join(", ")}`);
	} finally {
		await mongoose.disconnect();
	}
}
