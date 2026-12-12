import { NextResponse } from "next/server";

import connectDB from "#utils/database/connect";
import { getStockRequirements, releaseStock } from "#utils/database/helper/inventory";
import { Orders, type TOrder } from "#utils/database/models/order";
import { withTransaction } from "#utils/database/transaction";
import { requireCustomerSession } from "#utils/helper/authHelper";
import { CatchNextResponse } from "#utils/helper/common";
import { publish } from "#utils/realtime/bus";

export async function POST() {
	try {
		const session = await requireCustomerSession();

		await connectDB();

		const restaurantID = session.restaurant.username;
		const customer = session.customer._id;
		const orderID = await withTransaction(async (dbSession) => {
			const order = await Orders.findOne<TOrder>({ customer, restaurantID, state: "active" }).session(dbSession);

			if (!order) throw { message: "No active orders found", status: 400 };

			order.state = "cancel";
			if (order.stockReserved) {
				const requirements = await getStockRequirements(restaurantID, order.products, dbSession);
				await releaseStock(restaurantID, requirements, dbSession);
				order.stockReserved = false;
			}

			await order.save({ session: dbSession });
			return order._id.toString();
		});

		publish(restaurantID, "order.updated", { orderID });

		return NextResponse.json({ message: "Order canceled.", status: 200 });
	} catch (err) {
		console.log(err);
		return CatchNextResponse(err);
	}
}

export const dynamic = "force-dynamic";
