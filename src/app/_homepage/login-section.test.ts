import { describe, expect, it, vi } from "vitest";

interface TSessionMock {
	data: { restaurant?: { table: string; username: string }; role?: string } | null;
	status: string;
}

const mocks = vi.hoisted(() => ({
	push: vi.fn(),
	useSession: vi.fn((): TSessionMock => ({ data: null, status: "unauthenticated" })),
}));

vi.mock("react", async (importOriginal) => {
	const actual = await importOriginal<typeof import("react")>();
	return {
		...actual,
		useEffect: () => undefined,
		useState: (initial: unknown) => [initial, vi.fn()],
	};
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("next-auth/react", () => ({ signIn: vi.fn(), useSession: mocks.useSession }));
vi.mock("react-toastify", () => ({ toast: { error: vi.fn() } }));
vi.mock("xtreme-ui", () => ({
	Avatar: vi.fn(),
	Button: vi.fn(),
	Lottie: vi.fn(),
	Textfield: vi.fn(),
	ThemeColorsPreset: { plum: {} },
	useXTheme: () => ({ setThemeColor: vi.fn() }),
}));
vi.mock("#components/context/useContext", () => ({
	useAdmin: () => ({ profile: undefined, profileLoading: false }),
}));

const { lookupBaseProfile, parseLoginIdentifier } = await import("./LoginSection");
const LoginSection = (await import("./LoginSection")).default;

const findProps = (node: unknown, predicate: (props: Record<string, unknown>) => boolean): Record<string, unknown> | undefined => {
	if (!node || typeof node !== "object") return undefined;
	if (Array.isArray(node)) {
		for (const child of node) {
			const found = findProps(child, predicate);
			if (found) return found;
		}
		return undefined;
	}
	const { props } = node as { props?: Record<string, unknown> };
	if (props && predicate(props)) return props;
	return props ? findProps(props.children, predicate) : undefined;
};

describe("login identifier lookup", () => {
	it("rejects a blank identifier before fetching", async () => {
		const fetcher = vi.fn();
		expect(parseLoginIdentifier("   ")).toEqual({ error: "Please enter your email or username" });
		await expect(lookupBaseProfile("   ", fetcher as unknown as typeof fetch)).resolves.toEqual({
			error: "Please enter your email or username",
		});
		expect(fetcher).not.toHaveBeenCalled();
	});

	it("trims the identifier and sends it as the identifier query", async () => {
		const fetcher = vi.fn(async () => new Response(JSON.stringify({ name: "Empire" }), { status: 200 }));
		const result = await lookupBaseProfile("  empire  ", fetcher as unknown as typeof fetch);

		expect(fetcher).toHaveBeenCalledWith("/api/baseProfile?identifier=empire");
		expect(result).toMatchObject({ accountProfile: { name: "Empire" }, ok: true, status: 200 });
	});

	it("opens the restaurant menu with its table query value", () => {
		mocks.useSession.mockReturnValue({
			data: { restaurant: { table: "t5", username: "empire" }, role: "customer" },
			status: "authenticated",
		});

		const props = findProps(LoginSection(), (value) => typeof value.label === "string" && value.label.includes("restaurant menu"));
		expect(props).toBeDefined();
		const onOpenMenu = props?.onClick;
		expect(typeof onOpenMenu).toBe("function");
		(onOpenMenu as () => void)();

		expect(mocks.push).toHaveBeenCalledWith("/empire?table=t5");
	});

	it("treats an authenticated session without a role as signed out", () => {
		mocks.useSession.mockReturnValue({ data: {}, status: "authenticated" });

		const signIn = findProps(LoginSection(), (value) => value.label === "Sign In");
		expect(signIn).toBeDefined();
		expect(findProps(LoginSection(), (value) => value.label === "open dashboard")).toBeUndefined();
	});
});
