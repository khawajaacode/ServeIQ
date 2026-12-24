import type { Schema } from "mongoose";
import { describe, expect, it } from "vitest";

import { Accounts } from "../models/account";
import { Customers } from "../models/customer";
import { Ingredients } from "../models/ingredient";
import { Kitchens } from "../models/kitchen";
import { Menus } from "../models/menu";
import { Orders } from "../models/order";
import { Profiles } from "../models/profile";
import { Recipes } from "../models/recipe";
import { Reviews } from "../models/review";
import { Tables } from "../models/table";

const indexKeys = (schema: Schema) => schema.indexes().map(([keys]) => Object.keys(keys).sort().join("+"));
const expectIndex = (schema: Schema, fields: string[]) => expect(indexKeys(schema)).toContain([...fields].sort().join("+"));

describe("database indexes", () => {
	it("declares the unique and tenant-scoped indexes enforced at startup", () => {
		expectIndex(Accounts.schema, ["username"]);
		expectIndex(Accounts.schema, ["email"]);
		expectIndex(Accounts.schema, ["profile"]);
		expectIndex(Customers.schema, ["email"]);
		expectIndex(Profiles.schema, ["restaurantID"]);
		expectIndex(Menus.schema, ["restaurantID", "name"]);
		expectIndex(Kitchens.schema, ["restaurantID", "username"]);
		expectIndex(Ingredients.schema, ["restaurantID", "name"]);
		expectIndex(Recipes.schema, ["ingredientID", "menuItemID"]);
		expectIndex(Recipes.schema, ["restaurantID", "menuItemID"]);
		expectIndex(Reviews.schema, ["restaurantID", "customer"]);
		expectIndex(Tables.schema, ["username", "restaurantID"]);
		expectIndex(Tables.schema, ["restaurantID"]);
		expectIndex(Orders.schema, ["restaurantID", "state", "createdAt"]);
	});

	it("does not keep global menu name or kitchen username uniqueness", () => {
		expect(indexKeys(Menus.schema)).not.toContain("name");
		expect(indexKeys(Kitchens.schema)).not.toContain("username");
	});

	it("does not keep a customer phone index", () => {
		expect(indexKeys(Customers.schema)).not.toContain("phone");
	});
});
