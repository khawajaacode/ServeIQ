import { beforeEach, describe, expect, it, vi } from "vitest";

const signIn = vi.fn();

vi.mock("next/navigation", () => ({ usePathname: vi.fn(), useRouter: vi.fn(), useSearchParams: vi.fn() }));
vi.mock("next-auth/react", () => ({ signIn }));
vi.mock("react-toastify", () => ({ toast: { error: vi.fn() } }));
vi.mock("xtreme-ui", () => ({ Button: vi.fn(), Textfield: vi.fn() }));

const { signInCustomer } = await import("./UserLogin");

const credentials = {
	callbackUrl: "http://localhost:3000",
	fname: " Ali ",
	lname: " Khan ",
	phone: "+923001234567",
	restaurant: "empire",
	table: "t1",
};

describe("customer sign in", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		signIn.mockResolvedValue({ error: null });
	});

	it("rejects blank names before calling signIn", async () => {
		await expect(signInCustomer({ ...credentials, fname: "   " })).resolves.toEqual({ error: "Please enter your first and last name" });
		await expect(signInCustomer({ ...credentials, lname: "   " })).resolves.toEqual({ error: "Please enter your first and last name" });
		expect(signIn).not.toHaveBeenCalled();
	});

	it("trims names before signing in", async () => {
		await signInCustomer(credentials);

		expect(signIn).toHaveBeenCalledWith("customer", {
			callbackUrl: "http://localhost:3000",
			fname: "Ali",
			lname: "Khan",
			phone: "+923001234567",
			redirect: false,
			restaurant: "empire",
			table: "t1",
		});
	});
});
