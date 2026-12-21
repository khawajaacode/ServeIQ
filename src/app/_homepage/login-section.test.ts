import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: vi.fn() }));
vi.mock("next-auth/react", () => ({ signIn: vi.fn(), useSession: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { error: vi.fn() } }));
vi.mock("xtreme-ui", () => ({
	Avatar: vi.fn(),
	Button: vi.fn(),
	Lottie: vi.fn(),
	Textfield: vi.fn(),
	ThemeColorsPreset: { plum: {} },
	useXTheme: vi.fn(),
}));
vi.mock("#components/context/useContext", () => ({ useAdmin: vi.fn() }));

const { lookupBaseProfile, parseLoginIdentifier } = await import("./LoginSection");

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
});
