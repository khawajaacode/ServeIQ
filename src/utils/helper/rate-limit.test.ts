import { beforeEach, describe, expect, it } from "vitest";

import { checkLoginRateLimit, clearRateLimits, getClientIp, isRateLimited, recordLoginFailure } from "./rateLimit";

describe("rateLimit", () => {
	beforeEach(() => {
		clearRateLimits();
	});

	it("consumes attempts up to the limit and resets after the window", () => {
		const now = 10_000;
		expect(isRateLimited("chat", 2, 1_000, now)).toBe(false);
		expect(isRateLimited("chat", 2, 1_000, now)).toBe(false);
		expect(isRateLimited("chat", 2, 1_000, now)).toBe(true);
		expect(isRateLimited("other", 2, 1_000, now)).toBe(false);
		expect(isRateLimited("chat", 2, 1_000, now + 1_000)).toBe(false);
	});

	it("blocks an identifier after five failures even from another IP", () => {
		for (let i = 0; i < 5; i += 1) recordLoginFailure("Empire", "1.1.1.1");

		expect(checkLoginRateLimit("empire", "2.2.2.2")).toBe(true);
		expect(checkLoginRateLimit("other", "2.2.2.2")).toBe(false);
	});

	it("blocks an IP after thirty failures across different identifiers", () => {
		for (let i = 0; i < 30; i += 1) recordLoginFailure(`user-${i}`, "1.1.1.1");

		expect(checkLoginRateLimit("fresh-user", "1.1.1.1")).toBe(true);
		expect(checkLoginRateLimit("fresh-user", "2.2.2.2")).toBe(false);
	});

	it("extracts the first forwarded IP and falls back to the real IP", () => {
		expect(getClientIp(" 203.0.113.7, 10.0.0.1", "198.51.100.2")).toBe("203.0.113.7");
		expect(getClientIp(undefined, "198.51.100.2")).toBe("198.51.100.2");
		expect(getClientIp(undefined, undefined)).toBe("unknown");
	});
});
