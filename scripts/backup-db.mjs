// Exports every collection in the connected database to backups/<timestamp>/<collection>.json.
// Run: node --env-file=.env.local scripts/backup-db.mjs
// biome-ignore-all lint/performance/noAwaitInLoops: writes are intentionally sequential to keep memory low

import { realpathSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import mongoose from "mongoose";

/**
 * Write each collection's documents to a JSON file in a timestamped backup folder.
 * @param {{ listCollections: () => { toArray: () => Promise<{ name: string }[]> }, collection: (name: string) => { find: (filter: object) => { toArray: () => Promise<unknown[]> } } }} db
 * @param {{ outputDir?: string, now?: Date }} [options]
 */
export async function backupDatabase(db, { outputDir = path.join(process.cwd(), "backups"), now = new Date() } = {}) {
	const dir = path.join(outputDir, now.toISOString().replaceAll(/[:.]/g, "-"));
	await mkdir(dir, { recursive: true });
	const collections = await db.listCollections().toArray();
	const counts = {};
	for (const { name } of collections) {
		const docs = await db.collection(name).find({}).toArray();
		const filename = `${name.replaceAll(/[^\w.-]/g, "_")}.json`;
		await writeFile(path.join(dir, filename), JSON.stringify(docs, null, 2));
		counts[name] = docs.length;
	}
	return { counts, dir };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
if (isMain) {
	if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI missing. Run with --env-file=.env.local");
	await mongoose.connect(process.env.MONGODB_URI);
	try {
		const { db } = mongoose.connection;
		if (!db) throw new Error("MongoDB database connection is unavailable.");
		const { dir, counts } = await backupDatabase(db);
		for (const [name, count] of Object.entries(counts)) console.log(`${name}: ${count} document(s)`);
		console.log(`Backup written to ${dir}`);
	} finally {
		await mongoose.disconnect();
	}
}
