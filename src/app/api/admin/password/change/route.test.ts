import { beforeEach, describe, expect, it, vi } from "vitest";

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
const post = (body: Record<string, unknown>) =>
	new Request("http://localhost/api/admin/password/change", { body: JSON.stringify(body), method: "POST" });

let account: { password: string; save: ReturnType<typeof vi.fn>; tokenVersion: number };

describe("admin password change", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.requireAdminSession.mockResolvedValue({ role: "admin", username: "empire" });
		account = { password: "hashed", save: vi.fn().mockResolvedValue(undefined), tokenVersion: 2 };
		mocks.findAccountByUsername.mockResolvedValue(account);
	});

	it("rejects new passwords shorter than 8 characters", async () => {
		const { POST } = await route();
		const response = await POST(post({ newPassword: "1234567", password: "current" }));

		expect(response.status).toBe(400);
		expect(account.save).not.toHaveBeenCalled();
		expect(mocks.verifyPassword).not.toHaveBeenCalled();
	});

	it("changes the password and increments the token version", async () => {
		mocks.verifyPassword.mockResolvedValue(true);
		const { POST } = await route();
		const response = await POST(post({ newPassword: "newsecret", password: "current" }));

		expect(response.status).toBe(200);
		expect(account.password).toBe("newsecret");
		expect(account.tokenVersion).toBe(3);
		expect(account.save).toHaveBeenCalled();
	});

	it("does not increment the version when the current password is wrong", async () => {
		mocks.verifyPassword.mockResolvedValue(false);
		const { POST } = await route();
		const response = await POST(post({ newPassword: "newsecret", password: "wrong" }));

		expect(response.status).toBe(403);
		expect(account.tokenVersion).toBe(2);
		expect(account.save).not.toHaveBeenCalled();
	});
});
