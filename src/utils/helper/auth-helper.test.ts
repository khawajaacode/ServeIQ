import { beforeEach, describe, expect, it, vi } from "vitest";

const connectDB = vi.fn();
const accountFindOne = vi.fn();
const customerFindOne = vi.fn();
const customerSave = vi.fn();
const tableFindOne = vi.fn();
const verifyPassword = vi.fn();
const Customers = Object.assign(vi.fn(), { findOne: customerFindOne });

vi.mock("#utils/database/connect", () => ({ default: connectDB }));
vi.mock("#utils/database/models/account", () => ({ Accounts: { findOne: accountFindOne } }));
vi.mock("#utils/database/models/customer", () => ({ Customers }));
vi.mock("#utils/database/models/table", () => ({ Tables: { findOne: tableFindOne } }));
vi.mock("#utils/helper/passwordHelper", () => ({ verifyPassword }));

const { authOptions } = await import("./authHelper");
const authorizeCustomer = (
	authOptions.providers[1] as unknown as {
		options: { authorize: (cred: Record<string, unknown>) => Promise<{ id: string; role: string; _doc: { restaurant: { table: string } } }> };
	}
).options.authorize;

const account = {
	_id: "account-1",
	profile: { avatar: "avatar.png", name: "Empire", restaurantID: "empire", themeColor: { h: 200, l: 50, s: 50 } },
	tables: [] as string[],
	username: "empire",
};
const customer = { _id: { toString: () => "customer-1" }, fname: "Ali", lname: "Khan", phone: "03001234567" };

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

	it("trims customer names before saving a new customer", async () => {
		customerFindOne.mockResolvedValue(null);

		await authorizeCustomer({
			fname: " Ali ",
			lname: " Khan ",
			phone: "03001234567",
			restaurant: "empire",
			table: "t1",
		});

		expect(Customers).toHaveBeenCalledWith({ fname: "Ali", lname: "Khan", phone: "03001234567" });
	});
});
