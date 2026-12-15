import { readFileSync } from "node:fs";

import mongoose from "mongoose";

const RESTAURANT = "e2e-demo";

const readMongoUri = () => {
	if (process.env.MONGODB_URI) return process.env.MONGODB_URI;
	const env = readFileSync(".env.local", "utf8");
	const match = env.match(/^MONGODB_URI=(.+)$/m);
	if (!match) throw new Error("MONGODB_URI missing; cannot clean up E2E fixture");
	return match[1].trim().replace(/^["']|["']$/g, "");
};

// Removes the seeded fixture and the throwaway customers created by tests so
// repeated runs do not pollute a shared MongoDB instance.
export default async function globalTeardown() {
	await mongoose.connect(readMongoUri(), { serverSelectionTimeoutMS: 10_000 });
	const { db } = mongoose.connection;
	if (!db) throw new Error("MongoDB connection failed; cannot clean up E2E fixture");

	const testCustomers = await db
		.collection("customers")
		.find({ phone: { $in: [/^39\d{8}$/, /^\+9239\d{8}$/] } }, { projection: { _id: 1 } })
		.toArray();
	const customerIDs = testCustomers.map(({ _id }) => _id);
	await db.collection("orders").deleteMany({ $or: [{ restaurantID: RESTAURANT }, ...(customerIDs.length ? [{ customer: { $in: customerIDs } }] : [])] });

	for (const name of ["expenses", "staffmembers", "ingredients", "recipes", "reviews", "menus", "tables", "kitchens", "profiles"]) {
		await db.collection(name).deleteMany({ restaurantID: RESTAURANT });
	}
	await db.collection("accounts").deleteMany({ username: RESTAURANT });
	if (customerIDs.length) await db.collection("customers").deleteMany({ _id: { $in: customerIDs } });

	await mongoose.disconnect();
	console.log(`E2E fixture '${RESTAURANT}' cleaned up (${customerIDs.length} test customers removed).`);
}
