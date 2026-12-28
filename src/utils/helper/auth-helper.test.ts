import { beforeEach, describe, expect, it, vi } from "vitest";

const connectDB = vi.fn();
const accountFindOne = vi.fn();
const accountFindById = vi.fn();
const kitchenFindById = vi.fn();
const customerFindOne = vi.fn();
const customerSave = vi.fn();
const tableFindOne = vi.fn();
const verifyPassword = vi.fn();
const Customers = Object.assign(vi.fn(), { findOne: customerFindOne });
const Kitchens = { findById: kitchenFindById };

vi.mock("#utils/database/connect", () => ({ default: connectDB }));
vi.mock("#utils/database/models/account", () => ({ Accounts: { findById: accountFindById, findOne: accountFindOne } }));
vi.mock("#utils/database/models/kitchen", () => ({ Kitchens }));
vi.mock("#utils/database/models/customer", () => ({ Customers }));
vi.mock("#utils/database/models/table", () => ({ Tables: { findOne: tableFindOne } }));
vi.mock("#utils/helper/passwordHelper", () => ({ verifyPassword }));

const { authOptions } = await import("./authHelper");
const { clearRateLimits } = await import("./rateLimit");
const authorizeRestaurant = (
	authOptions.providers[0] as unknown as {
		options: {
			authorize: (cred: Record<string, unknown>, req?: { headers?: Record<string, string> }) => Promise<{ _doc?: Record<string, unknown>; id?: string; role?: string }>;
		};
	}
).options.authorize;
const authorizeCustomer = (
	authOptions.providers[1] as unknown as {
		options: { authorize: (cred: Record<string, unknown>) => Promise<{ id: string; role: string; _doc: { restaurant: { table: string } } }> };
	}
).options.authorize;

const account = {
	_id: "account-1",
	email: "admin@empire.test",
	kitchens: [{ _id: "kitchen-1", password: "kitchen-hash", tokenVersion: 4 }],
	password: "admin-hash",
	profile: { avatar: "avatar.png", name: "Empire", restaurantID: "empire", themeColor: { h: 200, l: 50, s: 50 } },
	tables: [] as string[],
	tokenVersion: 3,
	username: "empire",
};
const customer = { _id: { toString: () => "customer-1" }, fname: "Ali", lname: "Khan", phone: "03001234567" };
const jwtCallback = authOptions.callbacks?.jwt as unknown as (params: Record<string, unknown>) => Promise<Record<string, unknown>>;
const signInStaff = async (credentials: Record<string, unknown>) => {
	verifyPassword.mockResolvedValue(true);
	const user = await authorizeRestaurant(credentials);
	return jwtCallback({ account: { provider: "restaurant" }, token: {}, user });
};

describe("customer authorization", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		connectDB.mockResolvedValue(undefined);
		accountFindOne.mockReturnValue({ populate: () => ({ populate: async () => account }) });
		customerFindOne.mockResolvedValue(customer);
		customerSave.mockResolvedValue(customer);
		Customers.mockImplementation(function CustomersMock(data: Record<string, unknown>) {
			return { ...data, _id: customer._id, save: customerSave };
		});
		tableFindOne.mockResolvedValue({ _id: "table-doc", restaurantID: "empire", username: "t1" });
	});

	it("accepts a table from the Tables collection even when account.tables is empty", async () => {
		const result = await authorizeCustomer({
			fname: " Ali ",
			lname: " Khan ",
			phone: "03001234567",
			restaurant: "empire",
			table: " T1 ",
		});

		expect(result).toMatchObject({ _doc: { restaurant: { table: "t1" } }, id: "customer-1", role: "customer" });
		expect(tableFindOne).toHaveBeenCalledWith({ restaurantID: "empire", username: "t1" });
		expect(verifyPassword).not.toHaveBeenCalled();
	});

	it("rejects a table that does not belong to the restaurant", async () => {
		account.tables = ["table-1"];
		tableFindOne.mockResolvedValue(null);

		await expect(authorizeCustomer({ fname: "Ali", lname: "Khan", phone: "03001234567", restaurant: "empire", table: "t1" })).rejects.toThrow("Invalid table id");
	});

	it("rejects blank customer names before touching the database", async () => {
		await expect(authorizeCustomer({ fname: "   ", lname: "Khan", phone: "03001234567", restaurant: "empire", table: "t1" })).rejects.toThrow(
			"First name is required"
		);
		await expect(authorizeCustomer({ fname: "Ali", lname: "   ", phone: "03001234567", restaurant: "empire", table: "t1" })).rejects.toThrow("Last name is required");
		expect(connectDB).not.toHaveBeenCalled();
		expect(customerFindOne).not.toHaveBeenCalled();
	});

	it("creates a new customer for each sign-in with the same phone", async () => {
		let count = 0;
		Customers.mockImplementation(function CustomersMock(data: Record<string, unknown>) {
			count += 1;
			const id = `customer-${count}`;
			const doc = { ...data, _id: { toString: () => id } };
			return { ...doc, save: vi.fn(async () => doc) };
		});

		const first = await authorizeCustomer({ fname: "Ali", lname: "Khan", phone: "03001234567", restaurant: "empire", table: "t1" });
		const second = await authorizeCustomer({ fname: "Ali", lname: "Khan", phone: "03001234567", restaurant: "empire", table: "t1" });

		expect(first.id).not.toBe(second.id);
		expect(Customers).toHaveBeenCalledTimes(2);
		expect(customerFindOne).not.toHaveBeenCalled();
	});

	it("trims customer names before saving a new customer", async () => {
		customerFindOne.mockResolvedValue(null);

		await authorizeCustomer({
			fname: " Ali ",
			lname: " Khan ",
			phone: "03001234567",
			restaurant: "empire",
			table: "t1",
		});

		expect(Customers).toHaveBeenCalledWith({ fname: "Ali", lname: "Khan", phone: "+923001234567" });
	});

	it("caps customer names at 50 characters", async () => {
		customerFindOne.mockResolvedValue(null);

		await authorizeCustomer({
			fname: "A".repeat(60),
			lname: "B".repeat(60),
			phone: "03001234567",
			restaurant: "empire",
			table: "t1",
		});

		expect(Customers).toHaveBeenCalledWith({ fname: "A".repeat(50), lname: "B".repeat(50), phone: "+923001234567" });
	});

	it.each(["+923001234567", "923001234567", "03001234567", "3001234567"])("normalizes phone %s", async (phone) => {
		customerFindOne.mockResolvedValue(null);

		await authorizeCustomer({ fname: "Ali", lname: "Khan", phone, restaurant: "empire", table: "t1" });

		expect(Customers).toHaveBeenCalledWith(expect.objectContaining({ phone: "+923001234567" }));
	});

	it.each(["+14155550123", "0300123456", "+9230012345678", "not-a-phone"])("rejects invalid phone %s before querying", async (phone) => {
		await expect(authorizeCustomer({ fname: "Ali", lname: "Khan", phone, restaurant: "empire", table: "t1" })).rejects.toBeTruthy();
		expect(connectDB).not.toHaveBeenCalled();
	});

	it.each(["restaurant", "table", "phone", "fname", "lname"])("rejects an operator object in customer %s", async (field) => {
		const credentials = { fname: "Ali", lname: "Khan", phone: "+923001234567", restaurant: "empire", table: "t1", [field]: { $ne: null } };

		await expect(authorizeCustomer(credentials)).rejects.toBeTruthy();
		expect(connectDB).not.toHaveBeenCalled();
	});
});

describe("restaurant authorization", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		clearRateLimits();
		verifyPassword.mockReset();
		connectDB.mockResolvedValue(undefined);
		accountFindOne.mockReturnValue({ populate: () => ({ populate: async () => account }) });
		accountFindById.mockReset();
		kitchenFindById.mockReset();
		accountFindById.mockResolvedValue({ tokenVersion: account.tokenVersion });
		kitchenFindById.mockResolvedValue({ tokenVersion: account.kitchens[0].tokenVersion });
	});

	it.each(["username", "password", "kitchen"])("rejects an operator object in restaurant %s", async (field) => {
		const credentials = { kitchen: field === "kitchen" ? { $ne: null } : undefined, password: "secret", username: "empire", [field]: { $ne: null } };

		await expect(authorizeRestaurant(credentials)).rejects.toBeTruthy();
		expect(connectDB).not.toHaveBeenCalled();
	});

	it("passes the password to verification without trimming", async () => {
		verifyPassword.mockResolvedValue(true);

		await authorizeRestaurant({ password: " secret ", username: "empire" });

		expect(verifyPassword).toHaveBeenCalledWith(" secret ", "admin-hash");
	});

	it("trims the username before querying", async () => {
		verifyPassword.mockResolvedValue(true);

		await authorizeRestaurant({ password: "secret", username: " empire " });

		expect(accountFindOne).toHaveBeenCalledWith({ username: "empire" });
	});

	it("trims the kitchen username before querying", async () => {
		verifyPassword.mockResolvedValue(true);

		await authorizeRestaurant({ kitchen: " chef ", password: "secret", username: "empire" });

		expect(verifyPassword).toHaveBeenCalledWith("secret", "kitchen-hash");
		expect(accountFindOne).toHaveBeenCalledWith({ username: "empire" });
	});

	it("blocks an identifier after five failed admin logins before verifying another password", async () => {
		verifyPassword.mockResolvedValue(false);
		const req = { headers: { "x-forwarded-for": "1.2.3.4" } };

		for (let i = 0; i < 5; i += 1) await expect(authorizeRestaurant({ password: "wrong", username: "empire" }, req)).rejects.toThrow("Invalid admin credentials");

		verifyPassword.mockClear();
		connectDB.mockClear();
		verifyPassword.mockResolvedValue(true);
		await expect(authorizeRestaurant({ password: "secret", username: "empire" }, req)).rejects.toThrow("Too many login attempts");
		expect(verifyPassword).not.toHaveBeenCalled();
		expect(connectDB).not.toHaveBeenCalled();
	});

	it("blocks an IP after thirty failed logins across identifiers", async () => {
		verifyPassword.mockResolvedValue(false);
		const req = { headers: { "x-forwarded-for": "1.2.3.4" } };

		for (let i = 0; i < 30; i += 1) await expect(authorizeRestaurant({ password: "wrong", username: `user-${i}` }, req)).rejects.toThrow("Invalid admin credentials");

		verifyPassword.mockClear();
		await expect(authorizeRestaurant({ password: "secret", username: "fresh-user" }, req)).rejects.toThrow("Too many login attempts");
		expect(verifyPassword).not.toHaveBeenCalled();
	});

	it("does not count successful logins toward the limit", async () => {
		verifyPassword.mockResolvedValue(true);
		const req = { headers: { "x-forwarded-for": "1.2.3.4" } };

		for (let i = 0; i < 6; i += 1) {
			const result = await authorizeRestaurant({ password: "secret", username: "empire" }, req);
			expect(result.role).toBe("admin");
		}
	});

	it("stores account and version fields for admin sessions", async () => {
		const token = await signInStaff({ password: "secret", username: "empire" });

		expect(token).toMatchObject({ accountID: "account-1", tokenVersion: 3, user: { email: "admin@empire.test", role: "admin", username: "empire" } });
		expect(token.kitchenID).toBeUndefined();
	});

	it("stores kitchen and kitchen version fields for kitchen sessions", async () => {
		const token = await signInStaff({ kitchen: "chef", password: "secret", username: "empire" });

		expect(token).toMatchObject({ accountID: "account-1", kitchenID: "kitchen-1", tokenVersion: 4, user: { role: "kitchen", username: "empire" } });
	});

	it("keeps a staff token when the stored version matches", async () => {
		const token = { accountID: "account-1", tokenVersion: 3, user: { role: "admin", username: "empire" } };
		const result = await jwtCallback({ token });

		expect(result.user).toEqual(token.user);
		expect(accountFindById).toHaveBeenCalledWith("account-1", "tokenVersion");
	});

	it("clears a staff token when the stored version changed or the account was deleted", async () => {
		const token = { accountID: "account-1", tokenVersion: 3, user: { role: "admin", username: "empire" } };

		accountFindById.mockResolvedValueOnce({ tokenVersion: 4 });
		expect((await jwtCallback({ token })).user).toEqual({});

		accountFindById.mockResolvedValueOnce(null);
		expect((await jwtCallback({ token })).user).toEqual({});
	});

	it("clears a staff token that is missing required fields", async () => {
		expect((await jwtCallback({ token: { user: { role: "admin", username: "empire" } } })).user).toEqual({});
		expect((await jwtCallback({ token: { accountID: "account-1", tokenVersion: "3", user: { role: "admin", username: "empire" } } })).user).toEqual({});
		expect(accountFindById).not.toHaveBeenCalled();
	});

	it("validates kitchen tokens against the kitchen record", async () => {
		const token = { accountID: "account-1", kitchenID: "kitchen-1", tokenVersion: 4, user: { role: "kitchen", username: "empire" } };

		expect((await jwtCallback({ token: { ...token, user: { ...token.user } } })).user).toEqual(token.user);
		expect(kitchenFindById).toHaveBeenCalledWith("kitchen-1", "tokenVersion");

		kitchenFindById.mockResolvedValueOnce({ tokenVersion: 5 });
		expect((await jwtCallback({ token: { ...token, user: { ...token.user } } })).user).toEqual({});

		expect((await jwtCallback({ token: { ...token, kitchenID: undefined, user: { ...token.user } } })).user).toEqual({});
	});

	it("does not revoke customer tokens", async () => {
		const token = { user: { role: "customer", username: "table-1" } };

		expect((await jwtCallback({ token })).user).toEqual(token.user);
		expect(accountFindById).not.toHaveBeenCalled();
		expect(kitchenFindById).not.toHaveBeenCalled();
	});
});
