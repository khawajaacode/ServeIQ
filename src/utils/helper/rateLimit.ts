const buckets = new Map<string, { count: number; resetAt: number }>();
// shortcut: in-memory buckets are per-instance and reset on restart; use a shared store keyed by the same keys for multi-instance deploys.
export const clearRateLimits = () => buckets.clear();

const prune = (now: number) => {
	if (buckets.size > 1000) {
		for (const [key, entry] of buckets) if (entry.resetAt <= now) buckets.delete(key);
	}
};

export const isRateLimited = (key: string, max: number, windowMs: number, now = Date.now()) => {
	prune(now);
	const entry = buckets.get(key);
	if (!entry || entry.resetAt <= now) {
		buckets.set(key, { count: 1, resetAt: now + windowMs });
		return max <= 0;
	}
	if (entry.count >= max) return true;
	entry.count += 1;
	return false;
};

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_IDENTIFIER_LIMIT = 5;
const LOGIN_IP_LIMIT = 30;
const identifierKey = (identifier: string) => `login:id:${identifier.trim().toLowerCase()}`;
const ipKey = (ip: string) => `login:ip:${ip}`;

const exceeded = (key: string, max: number, now: number) => {
	const entry = buckets.get(key);
	return Boolean(entry && entry.resetAt > now && entry.count >= max);
};

const recordFailure = (key: string, now: number) => {
	const entry = buckets.get(key);
	if (!entry || entry.resetAt <= now) buckets.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
	else entry.count += 1;
};

export const checkLoginRateLimit = (identifier: string, ip: string, now = Date.now()) =>
	exceeded(identifierKey(identifier), LOGIN_IDENTIFIER_LIMIT, now) || exceeded(ipKey(ip), LOGIN_IP_LIMIT, now);

export const recordLoginFailure = (identifier: string, ip: string, now = Date.now()) => {
	recordFailure(identifierKey(identifier), now);
	recordFailure(ipKey(ip), now);
};

const headerIp = (value: unknown) => {
	const raw = Array.isArray(value) ? value[0] : value;
	return typeof raw === "string" ? (raw.split(",")[0]?.trim() ?? "") : "";
};

export const getClientIp = (forwarded: unknown, realIp?: unknown) => headerIp(forwarded) || headerIp(realIp) || "unknown";
