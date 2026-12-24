import { getServerSession } from "next-auth";
import type { AuthOptions, Session } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";

import connectDB from "#utils/database/connect";
import { Accounts, type TAccount } from "#utils/database/models/account";
import { Customers } from "#utils/database/models/customer";
import { Tables } from "#utils/database/models/table";

import { isEmailValid } from "./common";
import { verifyPassword } from "./passwordHelper";

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const normalizePhone = (phone: string) => {
	const match = /^(?:\+92|92|0)?(3\d{9})$/.exec(phone);
	return match ? `+92${match[1]}` : "";
};

export const authOptions: AuthOptions = {
	secret: process.env.NEXTAUTH_SECRET,
	providers: [
		CredentialsProvider({
			id: "restaurant",
			name: "restaurant",
			credentials: {
				username: { label: "Username", type: "text", placeholder: "Enter your username or email" },
				kitchen: { label: "Kitchen Username", type: "text", placeholder: "Enter your kitchen username" },
				password: { label: "Password", type: "password", placeholder: "Enter your password" },
			},
			async authorize(cred) {
				const username = str(cred?.username);
				if (!username) throw new Error("Restaurant username is required");
				const rawPassword = cred?.password;
				if (typeof rawPassword !== "string" || !rawPassword) throw new Error("Password is required");
				const kitchenInput = cred?.kitchen;
				if (kitchenInput !== undefined && typeof kitchenInput !== "string") throw new Error("Invalid kitchen credentials");
				const kitchen = str(kitchenInput);

				await connectDB();
				const credential = isEmailValid(username) ? { email: username } : { username };
				const account = await Accounts.findOne<TAccount>(credential)
					.populate("profile")
					.populate({ path: "kitchens", match: { username: kitchen } });

				if (!account) throw new Error("Account not found.");

				if (kitchen) {
					if (!(await verifyPassword(rawPassword, account?.kitchens?.[0]?.password))) throw new Error("Invalid kitchen credentials");

					return {
						id: account._id.toString(),
						role: "kitchen",
						themeColor: account?.profile?.themeColor,
						_doc: account as unknown as TAccount, // using account as the doc
					};
				}
				if (!(await verifyPassword(rawPassword, account?.password))) throw new Error("Invalid admin credentials");

				return {
					id: account._id.toString(),
					role: "admin",
					themeColor: account?.profile?.themeColor,
					_doc: account as unknown as TAccount,
				};
			},
		}),
		CredentialsProvider({
			id: "customer",
			name: "customer",
			credentials: {
				restaurant: { label: "Restaurant Username", type: "text", placeholder: "Enter restaurant username" },
				table: { label: "Table ID", type: "string", placeholder: "Enter the table id" },
				phone: { label: "Phone Number", type: "number", placeholder: "Enter your phone number" },
				fname: { label: "Name", type: "text", placeholder: "Enter your first name" },
				lname: { label: "Name", type: "text", placeholder: "Enter your last name" },
			},
			async authorize(cred) {
				const restaurant = str(cred?.restaurant);
				if (!restaurant) throw new Error("Restaurant id is required");
				const tableUsername = str(cred?.table).toLowerCase();
				if (!tableUsername) throw new Error("Table id is required");
				const fname = str(cred?.fname).slice(0, 50);
				const lname = str(cred?.lname).slice(0, 50);
				if (!fname) throw new Error("First name is required");
				if (!lname) throw new Error("Last name is required");
				const rawPhone = str(cred?.phone);
				if (!rawPhone) throw new Error("Phone number is required");
				const phone = normalizePhone(rawPhone);
				if (!phone) throw new Error("Invalid phone number");

				await connectDB();
				const customerCred = {
					fname,
					lname,
					phone,
				};

				let customer = await Customers.findOne({ phone });

				if (!customer) customer = await new Customers(customerCred).save();

				const account = await Accounts.findOne<TAccount>({ username: restaurant }).populate("profile").populate("tables");

				if (!account) throw new Error("Restaurant not found.");
				const table = await Tables.findOne({ restaurantID: account.username, username: tableUsername });
				if (!table) throw new Error("Invalid table id");

				return {
					id: customer._id.toString(), // Use customer ID or empty string if suitable
					role: "customer",
					themeColor: account?.profile?.themeColor,
					_doc: {
						role: "customer",
						customer,
						restaurant: {
							username: account?.profile?.restaurantID,
							table: tableUsername,
							name: account?.profile?.name,
							avatar: account?.profile?.avatar,
						},
						// biome-ignore lint/suspicious/noExplicitAny: Complex type matching
					} as any,
				};
			},
		}),
	],
	session: { strategy: "jwt" },
	callbacks: {
		async session({ session, token }) {
			session = {
				...session,
				...token?.user,
			};
			session.user = undefined;
			return session;
		},
		async jwt({ token, user, account }) {
			if (account?.provider === "restaurant" && user) {
				const { email, username } = user._doc;
				token.user = {
					role: user?.role,
					themeColor: user?.themeColor,
					email,
					username,
				};
			}

			if (account?.provider === "customer" && user) {
				const { customer, restaurant } = user._doc;
				token.user = {
					customer: { _id: customer?._id, fname: customer?.fname, lname: customer?.lname, phone: customer?.phone },
					restaurant: { name: restaurant?.name, table: restaurant?.table, username: restaurant?.username },
					role: "customer",
				};
			}
			return token;
		},
	},
};

type TAuthSession = Session;
type TAdminSession = TAuthSession & { role: "admin"; username: string };
export type TStaffSession = TAuthSession & { role: "admin" | "kitchen"; username: string };
type TCustomerSession = TAuthSession & {
	role: "customer";
	restaurant: NonNullable<TAuthSession["restaurant"]> & { username: string; table: string };
	customer: NonNullable<TAuthSession["customer"]> & { _id: NonNullable<NonNullable<TAuthSession["customer"]>["_id"]> };
};

const isAdminSession = (session: TAuthSession | null): session is TAdminSession => Boolean(session && session.role === "admin" && session.username);
const isCustomerSession = (session: TAuthSession | null): session is TCustomerSession =>
	Boolean(session && session.role === "customer" && session.restaurant?.username && session.restaurant.table && session.customer?._id);

export const requireAdminSession = async (): Promise<TAdminSession> => {
	const session = await getServerSession(authOptions);
	if (!session) throw { status: 401, message: "Authentication Required" };
	if (!isAdminSession(session)) throw { status: 403, message: "Administrator access required" };
	return session;
};

export const requireStaffSession = async (): Promise<TStaffSession> => {
	const session = await getServerSession(authOptions);
	if (!session) throw { status: 401, message: "Authentication Required" };
	if (!session.username || (session.role !== "admin" && session.role !== "kitchen")) throw { status: 403, message: "Staff access required" };
	return session as TStaffSession;
};

export const requireCustomerSession = async (): Promise<TCustomerSession> => {
	const session = await getServerSession(authOptions);
	if (!session) throw { status: 401, message: "Authentication Required" };
	if (!isCustomerSession(session)) throw { status: 403, message: "Customer access required" };
	return session;
};
