import { getServerSession, type Session } from "next-auth";
import { getSystemPrompt } from "#utils/ai/prompt";
import { smartGenerateText } from "#utils/ai/switcher";
import { getRestaurantData } from "#utils/database/helper/account";
import type { TMenu } from "#utils/database/models/menu";
import { authOptions } from "#utils/helper/authHelper";

const MAX_MESSAGES = 20;
const MAX_MESSAGE_LENGTH = 2000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const REC_PATTERN = /<<<REC:?(.*?)>>>/g;
const rateLimits = new Map<string, { count: number; resetAt: number }>();
// shortcut: in-memory rate limit is per-instance; on serverless/multi-instance deploys
// back it with a shared store (Redis) keyed by the same rate key with TTL = RATE_LIMIT_WINDOW_MS.
export const clearRateLimits = () => rateLimits.clear();

const isValidMessages = (messages: unknown): messages is { role: "user" | "assistant"; content: string }[] =>
	Array.isArray(messages) &&
	messages.length > 0 &&
	messages.length <= MAX_MESSAGES &&
	messages.every((m) => {
		const mm = m as { role?: unknown; content?: unknown };
		return (
			mm &&
			typeof mm === "object" &&
			["user", "assistant"].includes(mm.role as string) &&
			typeof mm.content === "string" &&
			mm.content.trim().length > 0 &&
			mm.content.length <= MAX_MESSAGE_LENGTH
		);
	});

const isRateLimited = (key: string, now = Date.now()) => {
	if (rateLimits.size > 1000) {
		for (const [k, entry] of rateLimits) if (entry.resetAt <= now) rateLimits.delete(k);
	}
	const entry = rateLimits.get(key);
	if (!entry || entry.resetAt <= now) {
		rateLimits.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
		return false;
	}
	if (entry.count >= RATE_LIMIT_MAX_REQUESTS) return true;
	entry.count += 1;
	return false;
};

const parseRecommendations = (rawText: string, menuMap: Map<string, TMenu>) => {
	const recBlocks = Array.from(rawText.matchAll(REC_PATTERN));
	if (!recBlocks.length) return { text: rawText, toolResults: [] as TMenu[][] };

	let text = rawText;
	for (const match of recBlocks) text = text.replace(match[0], "").trim();

	const toolResults: TMenu[][] = [];
	try {
		for (const match of recBlocks) {
			const names = JSON.parse(match[1]);
			if (!Array.isArray(names)) continue;
			const found = names
				.filter((n): n is string => typeof n === "string")
				.map((n) => menuMap.get(n.toLowerCase()))
				.filter((i): i is TMenu => !!i);
			if (found.length) toolResults.push(found);
		}
	} catch (error) {
		console.error("[AI] Failed to parse menu references", error);
	}
	return { text, toolResults };
};

const getRateKey = (session: Session, restaurant: string) => {
	const actorId = session.role === "customer" ? (session.customer?._id?.toString() ?? session.restaurant?.table ?? "customer") : (session.username ?? "staff");
	return `${session.role ?? "user"}:${restaurant}:${actorId}`;
};

export async function POST(req: Request) {
	try {
		const payload = await req.json().catch(() => undefined);
		if (payload === undefined) return Response.json({ error: "Invalid JSON request.", toolResults: [] }, { status: 400 });
		if (!payload || typeof payload !== "object") return Response.json({ error: "Invalid request body.", toolResults: [] }, { status: 400 });

		const { messages, restaurantId } = payload as { messages?: unknown; restaurantId?: unknown };
		if (typeof restaurantId !== "string" || !restaurantId.trim()) return Response.json({ error: "Restaurant ID is required.", toolResults: [] }, { status: 400 });
		if (!isValidMessages(messages)) {
			return Response.json(
				{ error: `Messages must contain 1-${MAX_MESSAGES} valid entries (max ${MAX_MESSAGE_LENGTH} chars each).`, toolResults: [] },
				{ status: 400 }
			);
		}

		const session = await getServerSession(authOptions);
		if (!session) return Response.json({ error: "Please login to chat with Jarvis.", toolResults: [] }, { status: 401 });

		const sessionRestaurant = session.role === "customer" ? session.restaurant?.username : session.username;
		if (!sessionRestaurant || restaurantId.trim() !== sessionRestaurant) {
			return Response.json({ error: "You are not authorized to chat for this restaurant.", toolResults: [] }, { status: 403 });
		}

		if (isRateLimited(getRateKey(session, sessionRestaurant))) {
			return Response.json({ error: "Too many requests. Please wait a moment.", toolResults: [] }, { status: 429 });
		}

		const name = sessionRestaurant.replace(/\b\w/g, (c: string) => c.toUpperCase()).replace(/[-_]/g, " ");
		const account = await getRestaurantData(sessionRestaurant).catch(() => null);
		if (!account) return Response.json({ error: `Restaurant '${name}' not found.`, toolResults: [] }, { status: 404 });

		const items: TMenu[] = (account.menus || []).filter((item: TMenu) => !item.hidden);
		const menuMap = new Map(items.map((i) => [i.name.toLowerCase(), i]));

		const { text: rawText } = await smartGenerateText({
			messages,
			system: getSystemPrompt(name, items, session.customer?.fname),
		});

		return Response.json(parseRecommendations(rawText, menuMap));
	} catch (error) {
		const details = error as { message?: string; statusCode?: number; isProviderError?: boolean };
		const status = details.isProviderError ? 502 : 500;
		console.error(`[AI] Chat request failed (${details.statusCode ?? status}): ${details.message || "Unknown error"}`);
		return Response.json({ error: "The AI assistant is temporarily unavailable. Please try again.", toolResults: [] }, { status });
	}
}
