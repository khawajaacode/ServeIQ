// Resets ONLY the "empire" demo restaurant: profile, tables t1-t8, menu, admin and kitchen accounts.
// Removes existing data for "empire" from restaurant-scoped collections; other restaurants are untouched.
// Dry run: node --env-file=.env.local scripts/reset-demo.mjs --dry-run
// Apply:   node --env-file=.env.local scripts/reset-demo.mjs
// biome-ignore-all lint/performance/noAwaitInLoops: reset is intentionally sequential per collection
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import bcrypt from "bcrypt";
import mongoose from "mongoose";

export const RESET_RESTAURANT = "empire";
export const ADMIN_LOGIN = { email: "admin@empire.demo", password: "Empire#Demo2026!", username: "empire" };
export const KITCHEN_LOGIN = { password: "Kitchen#Demo2026!", username: "empire-kitchen" };

const TAX = 16;
const SALT_ROUNDS = 10;
const CATEGORIES = ["burgers", "pizza", "karahi", "sides", "drinks", "desserts"];
const RESTAURANT_COLLECTIONS = ["orders", "expenses", "staffmembers", "ingredients", "recipes", "reviews", "menus", "tables", "kitchens", "profiles"];
const TABLES = Array.from({ length: 8 }, (_, i) => ({ name: `Table ${i + 1}`, username: `t${i + 1}` }));
const MENU = [
	["Zinger Burger", "burgers", 650, "non-veg", "Crispy chicken fillet, mayo, lettuce"],
	["Beef Smash Burger", "burgers", 890, "non-veg", "Double beef patty, cheddar, house sauce"],
	["Veggie Burger", "burgers", 550, "veg", "Crispy vegetable patty, cheese"],
	["Chicken Tikka Pizza", "pizza", 1250, "non-veg", "Tikka chicken, onion, capsicum, mozzarella"],
	["Margherita Pizza", "pizza", 1050, "veg", "Tomato sauce and mozzarella"],
	["Chicken Karahi (Half)", "karahi", 1800, "non-veg", "Wok-cooked chicken with tomato and ginger"],
	["Mutton Karahi (Half)", "karahi", 2900, "non-veg", "Slow cooked mutton karahi"],
	["Masala Fries", "sides", 320, "veg", "Fries with chaat masala"],
	["Garlic Bread", "sides", 380, "contains-egg", "Toasted garlic butter bread"],
	["Mint Margarita", "drinks", 280, "veg", "Fresh mint and lemon cooler"],
	["Cold Coffee", "drinks", 420, "contains-egg", "Iced coffee with ice cream"],
	["Soft Drink", "drinks", 150, "veg", "330ml can"],
	["Chocolate Brownie", "desserts", 450, "contains-egg", "Warm brownie with chocolate sauce"],
	["Kheer", "desserts", 300, "veg", "Traditional rice pudding"],
];

/**
 * Reset the empire demo restaurant to the seeded baseline.
 * @param {{ col: (name: string) => any, dryRun?: boolean, hash?: (password: string) => Promise<string>, now?: Date }} params
 */
export async function resetDemo({ col, dryRun = false, hash = (pw) => bcrypt.hash(pw, SALT_ROUNDS), now = new Date() }) {
	const scope = { restaurantID: RESET_RESTAURANT };
	const deleted = {};
	for (const name of RESTAURANT_COLLECTIONS) {
		deleted[name] = dryRun ? await col(name).countDocuments(scope) : (await col(name).deleteMany(scope)).deletedCount;
	}
	deleted.accounts = dryRun
		? await col("accounts").countDocuments({ username: RESET_RESTAURANT })
		: (await col("accounts").deleteMany({ username: RESET_RESTAURANT })).deletedCount;

	const created = {
		accounts: [ADMIN_LOGIN.username, KITCHEN_LOGIN.username],
		menus: MENU.length,
		tables: TABLES.map((table) => table.username),
	};
	if (dryRun) return { created, deleted, dryRun: true };

	const stamp = { __v: 0, createdAt: now, updatedAt: now };
	const oid = () => new mongoose.Types.ObjectId();
	const profileId = oid();
	const kitchenId = oid();
	const tableDocs = TABLES.map((table) => ({ _id: oid(), ...table, restaurantID: RESET_RESTAURANT, ...stamp }));
	const menuDocs = MENU.map(([name, category, price, veg, description]) => ({
		_id: oid(),
		category,
		description,
		hidden: false,
		image: "",
		name: `Empire ${name}`,
		price,
		restaurantID: RESET_RESTAURANT,
		taxPercent: TAX,
		veg,
		...stamp,
	}));

	await col("profiles").insertOne({
		_id: profileId,
		address: "Saddar, Rawalpindi, Pakistan",
		avatar: "",
		categories: CATEGORIES,
		cover: "",
		description: "Modern Pakistani grill and fast food. Order from your table, no app needed.",
		name: "Empire Kitchen",
		photos: [],
		restaurantID: RESET_RESTAURANT,
		themeColor: { h: 24, l: 50, s: 92 },
		...stamp,
	});
	await col("kitchens").insertOne({
		_id: kitchenId,
		password: await hash(KITCHEN_LOGIN.password),
		restaurantID: RESET_RESTAURANT,
		username: KITCHEN_LOGIN.username,
		...stamp,
	});
	await col("tables").insertMany(tableDocs);
	await col("menus").insertMany(menuDocs);
	await col("accounts").insertOne({
		_id: oid(),
		email: ADMIN_LOGIN.email,
		kitchens: [kitchenId],
		menus: menuDocs.map((menu) => menu._id),
		password: await hash(ADMIN_LOGIN.password),
		profile: profileId,
		tables: tableDocs.map((table) => table._id),
		username: ADMIN_LOGIN.username,
		...stamp,
	});

	return { created, deleted, dryRun: false };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
if (isMain) {
	if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI missing. Run with --env-file=.env.local");
	const dryRun = process.argv.includes("--dry-run");
	await mongoose.connect(process.env.MONGODB_URI);
	try {
		const result = await resetDemo({ col: (name) => mongoose.connection.collection(name), dryRun });
		const totalDeleted = Object.values(result.deleted).reduce((sum, count) => sum + count, 0);
		console.log(`${dryRun ? "Would delete" : "Deleted"} ${totalDeleted} existing '${RESET_RESTAURANT}' document(s).`);
		console.log(
			`${dryRun ? "Would create" : "Created"} ${result.created.tables.length} tables (${result.created.tables.join(", ")}), ` +
				`${result.created.menus} menu items, admin '${ADMIN_LOGIN.username}' and kitchen '${KITCHEN_LOGIN.username}' accounts.`
		);
		if (dryRun) console.log("Dry run: no changes written. Re-run without --dry-run to apply.");
	} finally {
		await mongoose.disconnect();
	}
}
