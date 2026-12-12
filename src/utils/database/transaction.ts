import mongoose from "mongoose";

export async function withTransaction<T>(op: (session: mongoose.ClientSession) => Promise<T>): Promise<T> {
	const dbSession = await mongoose.startSession();
	try {
		// shortcut: requires a replica set; failing hard avoids silent non-atomic fallback. upgrade = capability check if single-node support is needed.
		return await dbSession.withTransaction(() => op(dbSession));
	} finally {
		await dbSession.endSession();
	}
}
