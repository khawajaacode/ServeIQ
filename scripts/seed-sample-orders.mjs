// biome-ignore-all assist/source/useSortedKeys: order docs mirror the Mongo schema shape
// Adds realistic customer-style sample orders to an existing restaurant, built from its live menu.
// Additive only: never deletes existing orders.
// Dry run:  node --env-file=.env.local scripts/seed-sample-orders.mjs
// Apply:    RESTAURANT=empire COUNT=6 node --env-file=.env.local scripts/seed-sample-orders.mjs --apply
import mongoose from "mongoose";

const APPLY = process.argv.includes("--apply");
const RESTAURANT = (process.env.RESTAURANT || "empire").toLowerCase();
const COUNT = Number(process.env.COUNT || 6);

if (!Number.isInteger(COUNT) || COUNT < 1) throw new Error("COUNT must be a positive whole number");
if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI missing. Run with --env-file=.env.local");

await mongoose.connect(process.env.MONGODB_URI);
const db = mongoose.connection;
const col = (name) => db.collection(name);
const oid = () => new mongoose.Types.ObjectId();
const pick = (items) => items[Math.floor(Math.random() * items.length)];

const menus = await col("menus")
	.find({ restaurantID: RESTAURANT, hidden: { $ne: true } })
	.toArray();
if (!menus.length) throw new Error(`No visible menu items for '${RESTAURANT}'`);
const tables = await col("tables").find({ restaurantID: RESTAURANT }).toArray();
if (!tables.length) throw new Error(`No tables for '${RESTAURANT}'`);

let customers = await col("customers")
	.find({}, { projection: { _id: 1 } })
	.toArray();
if (!customers.length) {
	const now = new Date();
	const customer = { _id: oid(), fname: "Demo", lname: "Customer", phone: "03000009999", createdAt: now, updatedAt: now, __v: 0 };
	if (APPLY) await col("customers").insertOne(customer);
	customers = [customer];
}

const statePool = ["active", "active", "active", "active", "preparing", "preparing", "ready", "ready", "complete"];
const now = Date.now();
const orders = Array.from({ length: COUNT }, () => {
	const state = pick(statePool);
	const chosen = new Set();
	const itemCount = 1 + Math.floor(Math.random() * Math.min(3, menus.length));
	while (chosen.size < itemCount) chosen.add(pick(menus));
	const products = [...chosen].map((menu) => {
		const quantity = 1 + Math.floor(Math.random() * 3);
		return {
			_id: oid(),
			adminApproved: state !== "active",
			prepared: ["ready", "complete"].includes(state),
			price: menu.price,
			product: menu._id,
			quantity,
			tax: +((menu.price * (menu.taxPercent ?? 0)) / 100).toFixed(2),
		};
	});
	const created = new Date(now - Math.floor(Math.random() * 45) * 60_000);
	return {
		_id: oid(),
		customer: pick(customers)._id,
		restaurantID: RESTAURANT,
		table: pick(tables).username,
		state,
		stockReserved: false,
		products,
		orderTotal: products.reduce((sum, { price, quantity }) => sum + price * quantity, 0),
		taxTotal: +products.reduce((sum, { tax, quantity }) => sum + tax * quantity, 0).toFixed(2),
		createdAt: created,
		updatedAt: created,
		__v: 0,
	};
});

for (const order of orders) {
	const items = order.products.map(({ product, quantity }) => `${menus.find(({ _id }) => _id.equals(product)).name} x${quantity}`);
	console.log(`${order._id} ${order.state} table ${order.table}: ${items.join(", ")}`);
}

if (APPLY) {
	await col("orders").insertMany(orders);
	console.log(`Added ${orders.length} sample order(s) to '${RESTAURANT}'.`);
} else {
	console.log(`Dry run: ${orders.length} sample order(s) pending. Re-run with --apply to insert.`);
}

await mongoose.disconnect();
