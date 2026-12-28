import { beforeEach, describe, expect, it, vi } from "vitest";

import { clearRateLimits } from "#utils/helper/rateLimit";

const mocks = vi.hoisted(() => ({
	findAccountByUsername: vi.fn(),
	requireAdminSession: vi.fn(),
	verifyPassword: vi.fn(),
}));

vi.mock("#utils/helper/authHelper", () => ({ requireAdminSession: mocks.requireAdminSession }));
vi.mock("#utils/database/helper/account", () => ({ findAccountByUsername: mocks.findAccountByUsername }));
vi.mock("#utils/helper/passwordHelper", () => ({ verifyPassword: mocks.verifyPassword }));
vi.mock("#utils/helper/common", () => ({
	CatchNextResponse: (error: { message?: string; status?: number }) => Response.json({ message: error.message }, { status: error.status ?? 500 }),
}));

const route = () => import("./route");
const post = (password: string, ip = "1.1.1.1") =>
	new Request("http://localhost/api/admin/password/check", {
		body: JSON.stringify({ password }),
		headers: { "x-forwarded-for": ip },
		method: "POST",
	});

describe("admin password check", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		clearRateLimits();
		mocks.requireAdminSession.mockResolvedValue({ role: "admin", username: "empire" });
		mocks.findAccountByUsername.mockResolvedValue({ password: "hashed" });
	});

	it("rate limits an identifier after five failed password checks", async () => {
		mocks.verifyPassword.mockResolvedValue(false);
		const { POST } = await route();

		for (let i = 0; i < 5; i += 1) expect((await POST(post("wrong"))).status).toBe(403);

		mocks.verifyPassword.mockClear();
		const blocked = await POST(post("wrong", "2.2.2.2"));
		expect(blocked.status).toBe(429);
		expect(mocks.verifyPassword).not.toHaveBeenCalled();
	});

	it("does not count successful password checks toward the limit", async () => {
		mocks.verifyPassword.mockResolvedValue(true);
		const { POST } = await route();

		for (let i = 0; i < 6; i += 1) expect((await POST(post("correct"))).status).toBe(200);
	});
});
