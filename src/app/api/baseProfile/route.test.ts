import { beforeEach, describe, expect, it, vi } from "vitest";

const connectDB = vi.fn();
const findOne = vi.fn();

vi.mock("#utils/database/connect", () => ({ default: connectDB }));
vi.mock("#utils/database/models/account", () => ({ Accounts: { findOne } }));

const profile = {
	address: "Lahore",
	avatar: "avatar.png",
	name: "Empire",
	themeColor: { h: 200, l: 50, s: 50 },
};

const get = async (query = "") => {
	const { GET } = await import("./route");
	return GET(new Request(`http://localhost/api/baseProfile${query}`));
};

describe("base profile lookup", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		findOne.mockReturnValue({ populate: async () => ({ profile }) });
	});

	it("looks up a username identifier", async () => {
		const response = await get("?identifier=%20empire%20");
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual(profile);
		expect(findOne).toHaveBeenCalledWith({ username: "empire" });
	});

	it("keeps email lookup compatible and normalizes case and whitespace", async () => {
		await get("?email=%20Admin%40Example.com%20");
		expect(findOne).toHaveBeenCalledWith({ email: "admin@example.com" });
	});

	it("rejects a blank identifier before querying", async () => {
		const response = await get("?identifier=%20%20");
		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({ message: "Email or username is required", status: 400 });
		expect(findOne).not.toHaveBeenCalled();
	});

	it("returns 404 when the account does not exist", async () => {
		findOne.mockReturnValue({ populate: async () => null });
		const response = await get("?identifier=missing");
		expect(response.status).toBe(404);
		expect(await response.json()).toEqual({ message: "Account not found", status: 404 });
	});
});
