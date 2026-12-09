// biome-ignore-all lint/performance/noAwaitInLoops: cleanups must be applied one group at a time
// biome-ignore-all assist/source/useSortedKeys: Mongo index and aggregation key order is significant
// Deletes duplicate menu items that block the unique restaurantID_1_name_1 index.
// Keeps the oldest document per duplicate name and repoints existing references.
// Dry run:  node --env-file=.env.local scripts/dedupe-menu-names.mjs
// Apply:    node --env-file=.env.local scripts/dedupe-menu-names.mjs --apply
import mongoose from "mongoose";

const APPLY = process.argv.includes("--apply");

if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI missing. Run with --env-file=.env.local");

await mongoose.connect(process.env.MONGODB_URI);
const db = mongoose.connection;
const menus = db.collection("menus");
const accounts = db.collection("accounts");
const orders = db.collection("orders");
const recipes = db.collection("recipes");

const duplicates = await menus
	.aggregate([
		{ $group: { _id: { restaurantID: "$restaurantID", name: "$name" }, ids: { $push: "$_id" }, count: { $sum: 1 } } },
		{ $match: { count: { $gt: 1 } } },
		{ $sort: { "_id.restaurantID": 1, "_id.name": 1 } },
	])
	.toArray();

if (duplicates.length) console.log(`${duplicates.length} duplicate menu name group(s):`);
else console.log("No duplicate menu names found.");

let deleted = 0;
for (const group of duplicates) {
	const { restaurantID, name } = group._id;
	const docs = await menus.find({ restaurantID, name }).sort({ _id: 1 }).toArray();
	const [keep, ...extras] = docs;
	const extraIDs = extras.map(({ _id }) => _id);
	const orderCount = await orders.countDocuments({ "products.product": { $in: extraIDs } });
	const recipeCount = await recipes.countDocuments({ menuItemID: { $in: extraIDs } });
	console.log(`- ${restaurantID} / "${name}": keeping ${keep._id}, deleting ${extraIDs.map(String).join(", ")} (orders: ${orderCount}, recipes: ${recipeCount})`);

	if (!APPLY) {
		deleted += extraIDs.length;
		continue;
	}

	if (orderCount)
		await orders.updateMany(
			{ "products.product": { $in: extraIDs } },
			{ $set: { "products.$[product].product": keep._id } },
			{ arrayFilters: [{ "product.product": { $in: extraIDs } }] }
		);
	if (recipeCount) await recipes.deleteMany({ menuItemID: { $in: extraIDs } });
	await accounts.updateMany({ username: restaurantID }, { $pull: { menus: { $in: extraIDs } } });
	await accounts.updateMany({ username: restaurantID }, { $addToSet: { menus: keep._id } });
	await menus.deleteMany({ _id: { $in: extraIDs } });
	deleted += extraIDs.length;
}

if (APPLY) {
	await menus.createIndex({ restaurantID: 1, name: 1 }, { unique: true });
	console.log(`Deleted ${deleted} duplicate(s). Unique index restaurantID_1_name_1 verified.`);
} else {
	console.log(`Dry run: ${deleted} duplicate(s) pending deletion. Re-run with --apply to delete and verify the index.`);
}

await mongoose.disconnect();
