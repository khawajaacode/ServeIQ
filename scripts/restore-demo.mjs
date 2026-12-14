// Restores the ORIGINAL Starbucks and Empire demo restaurants (menus, photos, tables, kitchen, profile, admin login)
// from the data saved in your Git history (demo-data.json).
//
// Run:  node --env-file=.env.local scripts/restore-demo.mjs          (restores "empire" only)
//       RESTORE=empire,starbucks node --env-file=.env.local scripts/restore-demo.mjs   (both)
//
// What it touches: ONLY the restaurants listed above. Other restaurants are never changed.
import { readFileSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import bcrypt from "bcrypt";
import mongoose from "mongoose";

const oid = (s) => new mongoose.Types.ObjectId(s);

/**
 * Parse and validate the list of demo restaurant IDs to restore.
 * @param {Record<string, any>} data
 * @param {string | undefined} [restoreEnv]
 * @returns {string[]}
 */
export function getRestoreIds(data, restoreEnv = process.env.RESTORE) {
	// default: only "empire" (the one the old seed script wiped). To also reset starbucks: RESTORE=empire,starbucks
	const ids = [
		...new Set(
			(restoreEnv || "empire")
				.split(",")
				.map((x) => x.trim().toLowerCase())
				.filter((x) => data[x])
		),
	];
	if (!ids.length) throw new Error("Nothing to restore. Use RESTORE=empire or RESTORE=empire,starbucks");
	return ids;
}

/**
 * Restore the selected demo restaurants in MongoDB without affecting other restaurants.
 * @param {{ col: (name: string) => any, data: Record<string, any>, ids: string[], hash?: (password: string) => Promise<string>, now?: Date }} params
 */
export async function restoreDemo({ col, data, ids, hash = (pw) => bcrypt.hash(pw, 10), now = new Date() }) {
	const stamp = { createdAt: now, updatedAt: now, __v: 0 };

	// shortcut: only deletes the 5 collections it restores; operational data (orders, ingredients, recipes, reviews, expenses, staffmembers) is preserved.
	// upgrade: add explicit confirmation + backup step before deletion.
	for (const c of ["menus", "tables", "kitchens", "profiles"]) {
		await col(c).deleteMany({ restaurantID: { $in: ids } });
	}
	await col("accounts").deleteMany({ username: { $in: ids } });

	for (const id of ids) {
		const { account, profile, kitchens, tables, menus } = data[id];

		await col("profiles").insertOne({
			_id: oid(profile._id),
			restaurantID: id,
			name: profile.name,
			description: profile.description,
			address: profile.address,
			themeColor: profile.themeColor,
			categories: [...new Set(profile.categories.map((c) => c.trim().toLowerCase()))],
			avatar: profile.avatar,
			cover: profile.cover,
			photos: profile.photos,
			...stamp,
		});

		for (const k of kitchens) {
			await col("kitchens").insertOne({ _id: oid(k._id), username: k.username, restaurantID: id, password: await hash(k.password), ...stamp });
		}
		await col("tables").insertMany(tables.map((t) => ({ _id: oid(t._id), name: t.name, username: t.username, restaurantID: id, ...stamp })));

		const savedMenus = [];
		const usedNames = new Set((await col("menus").find({ restaurantID: id }, { projection: { name: 1 } }).toArray()).map((m) => m.name));
		let skipped = 0;
		for (const m of menus) {
			if (usedNames.has(m.name)) {
				skipped += 1; // duplicate name in the data: keep the first item only
				continue;
			}
			usedNames.add(m.name);
			const doc = {
				_id: oid(m._id),
				name: m.name,
				restaurantID: id,
				description: m.description ?? "",
				category: m.category.trim().toLowerCase(),
				price: m.price,
				taxPercent: m.taxPercent ?? 15,
				veg: m.veg,
				image: m.image ?? "",
				hidden: Boolean(m.hidden),
				...stamp,
			};
			await col("menus").insertOne(doc);
			savedMenus.push(doc._id);
		}

		await col("accounts").insertOne({
			_id: oid(account._id),
			username: id,
			email: account.email,
			password: await hash(account.password),
			profile: oid(profile._id),
			kitchens: kitchens.map((k) => oid(k._id)),
			tables: tables.map((t) => oid(t._id)),
			menus: savedMenus,
			...stamp,
		});
		console.log(`Restored '${id}': ${savedMenus.length} menu items${skipped ? ` (${skipped} duplicate name(s) skipped)` : ""}, ${tables.length} tables, ${kitchens.length} kitchen login.`);
	}
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
if (isMain) {
	if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI missing. Run with --env-file=.env.local");
	const data = JSON.parse(readFileSync(new URL("./demo-data.json", import.meta.url), "utf8"));
	const ids = getRestoreIds(data);

	await mongoose.connect(process.env.MONGODB_URI);
	try {
		const col = (n) => mongoose.connection.collection(n);
		await restoreDemo({ col, data, ids });
		console.log(`
Logins
  Starbucks admin : starbucks / starbucks@123      kitchen: starbucksKitchen1 / 123456
  Empire admin    : empire    / empire@123         kitchen: empireKitchen1    / 123456
Customer links    : /starbucks?table=0   and   /empire?table=0
`);
	} finally {
		await mongoose.disconnect();
	}
}
