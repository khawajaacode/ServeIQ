import { NextResponse } from "next/server";

import connectDB from "#utils/database/connect";
import { Accounts, type TAccount } from "#utils/database/models/account";
import { CatchNextResponse, isEmailValid } from "#utils/helper/common";

export async function GET(req: Request) {
	try {
		const searchParams = new URL(req.url).searchParams;
		const identifier = searchParams.get("identifier")?.trim() || searchParams.get("email")?.trim() || "";
		if (!identifier) throw { status: 400, message: "Email or username is required" };
		await connectDB();
		const lookup = isEmailValid(identifier) ? { email: identifier.toLowerCase() } : { username: identifier.toLowerCase() };
		const account = await Accounts.findOne<TAccount>(lookup).populate("profile");
		if (!account) throw { status: 404, message: "Account not found" };

		const { name, address, themeColor, avatar } = account?.profile ?? {};
		return NextResponse.json({ name, address, themeColor, avatar });
	} catch (err) {
		console.log(err);
		return CatchNextResponse(err);
	}
}

export const dynamic = "force-dynamic";
