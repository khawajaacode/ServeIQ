import { connect } from "mongoose";
import "./models/profile";
import "./models/account";
import "./models/customer";
import "./models/expense";
import "./models/ingredient";
import "./models/kitchen";
import "./models/menu";
import "./models/order";
import "./models/recipe";
import "./models/review";
import "./models/staff";
import "./models/table";

if (!process.env.MONGODB_URI) {
	throw new Error("Please add your MongoDB URI to Environment Variables.");
}

const options = {
	autoIndex: false,
};
const legacyIndexesToDrop: Record<string, string[]> = {
	accounts: ["profile_1"],
	customers: ["phone_1"],
};
let cached = global.mongoose;

if (!cached) {
	cached = global.mongoose = { conn: null, promise: null };
}

async function connectDB() {
	if (cached.conn) return cached.conn;
	if (!cached.promise) {
		console.log("🌿 Connecting to Mongo Server");
		cached.promise = connect(process.env.MONGODB_URI as string, options)
			.then(async (mongoose) => {
				// shortcut: createIndexes is additive; legacy indexes must be dropped manually after replacement, upgrade to a versioned migration runner if index lifecycle grows.
				const database = mongoose.connection.db;
				if (!database) throw new Error("MongoDB database connection is unavailable.");
				const collections = new Set((await database.listCollections({}, { nameOnly: true }).toArray()).map(({ name }) => name));
				await Promise.all(
					Object.values(mongoose.models).map(async (model) => {
						try {
							const legacyIndexes = legacyIndexesToDrop[model.collection.name] ?? [];
							if (legacyIndexes.length && collections.has(model.collection.name)) {
								const indexes = await model.collection.indexes();
								await Promise.all(
									legacyIndexes
										.filter((indexName) => indexes.some(({ name }) => name === indexName))
										.map((indexName) => model.collection.dropIndex(indexName))
								);
							}
							await model.createIndexes();
						} catch (error) {
							console.error(`🍂 Index Creation Failed For ${model.modelName}: `, error);
							throw error;
						}
					})
				);
				console.log("🍃 Mongo Connection Established");
				return mongoose;
			})
			.catch((error) => {
				console.error("🍂 MongoDB Connection Failed: ", error);
				cached.promise = null;
				throw error;
			});
	}

	try {
		cached.conn = await cached.promise;
	} catch (e) {
		cached.promise = null;
		throw e;
	}

	return cached.conn;
}

export default connectDB;
