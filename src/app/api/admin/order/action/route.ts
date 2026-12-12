import { NextResponse } from "next/server";

import connectDB from "#utils/database/connect";
import { getStockRequirements, releaseStock } from "#utils/database/helper/inventory";
import { KITCHEN_ACTIONS, ORDER_ACTIONS, Orders, type TOrder, type TOrderAction } from "#utils/database/models/order";
import { withTransaction } from "#utils/database/transaction";
import { requireStaffSession } from "#utils/helper/authHelper";
import { CatchNextResponse } from "#utils/helper/common";
import { publish } from "#utils/realtime/bus";

const NON_TERMINAL_STATES = ["active", "preparing", "ready"];
const TRANSITIONS: Partial<Record<TOrderAction, string[]>> = {
	accept: ["active"],
	complete: NON_TERMINAL_STATES,
	preparing: ["active"],
	ready: ["preparing"],
	reject: NON_TERMINAL_STATES,
	rejectOnActive: NON_TERMINAL_STATES,
};

export async function POST(req: Request) {
	try {
		const session = await requireStaffSession();
		const body = await req.json();

		if (!body?.orderID) throw { message: "Order id is required to perform an action", status: 400 };
		if (!ORDER_ACTIONS.includes(body?.action)) throw { message: "Invalid action provided", status: 400 };
		if (session.role === "kitchen" && !KITCHEN_ACTIONS.includes(body.action)) throw { message: "Kitchen staff can only update preparation state", status: 403 };

		await connectDB();

		const { orderID, restaurantID } = await withTransaction(async (dbSession) => {
			const order = await Orders.findById<TOrder>(body?.orderID).session(dbSession);

			if (!order) throw { message: `Order with id: ${body?.orderID} not found`, status: 400 };
			if (order.restaurantID !== session.username) throw { message: "Access denied: order belongs to another restaurant", status: 403 };
			if (session.role === "kitchen" && !NON_TERMINAL_STATES.includes(order.state)) throw { message: "Only active kitchen orders can be updated", status: 403 };
			const allowedFrom = TRANSITIONS[body.action as TOrderAction] ?? NON_TERMINAL_STATES;
			if (!allowedFrom.includes(order.state)) throw { message: `Cannot ${body.action} an order in "${order.state}" state`, status: 409 };
			const originalProducts = [...order.products];

			if (body.action === "accept")
				order.products.forEach((product) => {
					product.adminApproved = true;
				});

			if (body.action === "reject") {
				if (order.products.some(({ adminApproved }) => adminApproved)) order.products = order.products.filter(({ adminApproved }) => adminApproved);
				else order.state = "reject";
			}

			if (body.action === "rejectOnActive") order.state = "reject";

			if (body.action === "complete") order.state = "complete";
			if (body.action === "preparing") order.state = "preparing";
			if (body.action === "ready") order.state = "ready";

			if (body.action === "itemToggle") {
				const { productIndex } = body;
				if (!Number.isInteger(productIndex) || productIndex < 0) throw { message: "Invalid product index", status: 400 };
				const product = order.products[productIndex];
				if (!product?.adminApproved) throw { message: "Invalid product index", status: 400 };
				const result = await Orders.updateOne(
					{ _id: order._id, state: { $in: NON_TERMINAL_STATES }, "products._id": product._id },
					{ $set: { "products.$.prepared": !product.prepared } },
					{ session: dbSession }
				);
				if (!result.matchedCount) throw { message: "Order changed, please retry", status: 409 };
				return { orderID: order._id.toString(), restaurantID: order.restaurantID };
			}
			if (body.action === "hold") order.held = true;
			if (body.action === "unhold") order.held = false;
			if (body.action === "rush") order.priority = "rush";
			if (body.action === "normal") order.priority = "normal";
			if (body.action === "note") order.notes = typeof body.note === "string" ? body.note.trim().slice(0, 200) : "";

			if (["reject", "rejectOnActive"].includes(body.action) && order.stockReserved) {
				const releasedProducts =
					body.action === "reject" && originalProducts.some(({ adminApproved }) => adminApproved)
						? originalProducts.filter(({ adminApproved }) => !adminApproved)
						: originalProducts;
				const requirements = await getStockRequirements(order.restaurantID, releasedProducts, dbSession);
				await releaseStock(order.restaurantID, requirements, dbSession);
				order.stockReserved = body.action === "reject" && originalProducts.some(({ adminApproved }) => adminApproved);
			}

			await order.save({ session: dbSession });
			return { orderID: order._id.toString(), restaurantID: order.restaurantID };
		});

		publish(restaurantID, "order.updated", { orderID });

		return NextResponse.json({ message: "Order placed successfully", status: 200 });
	} catch (err) {
		console.log(err);
		return CatchNextResponse(err);
	}
}

export const dynamic = "force-dynamic";
