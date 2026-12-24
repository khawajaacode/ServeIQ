import clsx from "clsx";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button, Lottie } from "xtreme-ui";

import { useOrder } from "#components/context/useContext";
import Collapsible from "#components/layout/Collapsible";
import NoContent from "#components/layout/NoContent";
import { getAnimSrc } from "#utils/constants/common";
import type { TMenuCustom } from "#utils/database/models/menu";

import ItemCard from "../../../../components/layout/ItemCard";

import CartTaxItem from "./CartTaxItem";
import "./cartPage.scss";

const CartPage = (props: TCartPageProps) => {
	const { selectedProducts, increaseProductQuantity, decreaseProductQuantity, resetSelectedProducts } = props;
	const params = useSearchParams();
	const table = params.get("table");
	const { order, placeOrder, placingOrder, cancelOrder, cancelingOrder } = useOrder();
	const selectionTotal = selectedProducts.reduce((total, product) => total + product.quantity * product.price, 0);
	const showOrderHistory = selectedProducts.length === 0;
	const [bottomBarActive, setBottomBarActive] = useState(false);
	const [showTaxSummary, setShowTaxSummary] = useState(false);

	const approvedProducts = order?.products?.reduce((acc, product) => (product.adminApproved ? acc + 1 : acc), 0);
	const tableMismatch = Boolean(order?.table && table && order.table.toLowerCase() !== table.toLowerCase());
	const tableNotice = tableMismatch ? (
		<p className="tableNotice" role="status">
			Your open order is at table {order?.table}
		</p>
	) : null;

	const onOrderAction = async () => {
		if (bottomBarActive) {
			setShowTaxSummary(false);
			return setBottomBarActive(false);
		}

		if (await placeOrder(selectedProducts)) resetSelectedProducts();
	};
	const onCancelOrder = async () => {
		if (await cancelOrder()) resetSelectedProducts();
	};

	if (!(props.selectedProducts.length || order?.products?.length)) {
		return (
			<div className="cartPage">
				{tableNotice}
				<NoContent animationName="FoodBurgerHappy" label={"Aren't you hungry?"} />
			</div>
		);
	}

	if (order?.products?.length && approvedProducts === 0) {
		return (
			<div className="cartPage">
				{tableNotice}
				<div className="cartApproval">
					<Lottie className="burgerLoader" size={250} src={getAnimSrc("FoodCook")} />
					<div className="approvalHeading">
						<p>Your order</p>
						<p>will be accepted soon</p>
					</div>
					<Button className="endOrder" label="Cancel Order" loading={cancelingOrder} onClick={onCancelOrder} size="mini" type="secondaryDanger" />
				</div>
			</div>
		);
	}

	return (
		<div className="cartPage">
			{tableNotice}
			<div className="cartItems">
				{order?.products?.length && approvedProducts && (
					<Collapsible
						alert={order?.products?.length}
						className="orderedProducts"
						expand={showOrderHistory}
						label="Order History"
						round
						setExpand={() => {}}
					>
						{order?.products.map((product, key) => (
							<ItemCard item={product as unknown as TMenuCustom} key={key} staticCard />
						))}
					</Collapsible>
				)}
				<div className="selectedProducts">
					{selectedProducts.map((product, key) => (
						<ItemCard decreaseQuantity={decreaseProductQuantity} increaseQuantity={increaseProductQuantity} item={product} key={key} />
					))}
				</div>
			</div>
			<div className={`cartCheckout ${bottomBarActive ? "active" : ""}`}>
				<div className="checkoutHeader">
					{approvedProducts && (
						<button
							aria-expanded={bottomBarActive}
							className="orderTotal"
							onClick={() => {
								setShowTaxSummary(false);
								setBottomBarActive((v) => !v);
							}}
							type="button"
						>
							{bottomBarActive ? (
								<h5>
									Bill <span>Summary</span>
								</h5>
							) : (
								<>
									<p>Sub Total</p>
									<span className="totalValue rupee">{order?.orderTotal} </span>
									{order?.orderTotal && <span className="plusTaxes"> + PKR {order?.taxTotal} Tax</span>}
								</>
							)}
						</button>
					)}
					<div className="cartAction">
						<Button
							icon={bottomBarActive || props.selectedProducts.length === 0 ? (bottomBarActive ? "f078" : "f09d") : undefined}
							iconType="solid"
							label={
								bottomBarActive
									? "close"
									: props.selectedProducts.length > 0
										? `PKR ${selectionTotal} | ${order?.products?.length ? "Add to order" : "Place order"}`
										: "Proceed to Pay"
							}
							loading={placingOrder}
							onClick={onOrderAction}
							size="mini"
						/>
					</div>
				</div>
				{order && (
					<div className={clsx("taxDetails", showTaxSummary && "show")}>
						<CartTaxItem amount={order?.orderTotal} name="Item Total" />
						<hr className="itemHr" />
						<CartTaxItem
							amount={order?.taxTotal}
							className="taxSummaryTitle"
							name={showTaxSummary ? "Tax Summary" : "Tax Total"}
							onClick={() => setShowTaxSummary((v) => !v)}
							subtitle={showTaxSummary ? "collapse" : "show details"}
						/>
						<div className="taxSummary">
							{order?.products?.map((product, i) => (
								<CartTaxItem amount={product?.quantity * product?.tax} key={i} name={product?.name ?? ""} size="mini" taxPercent={product?.taxPercent} />
							))}
						</div>
						<hr />
						<CartTaxItem amount={order?.orderTotal + order?.taxTotal} name="Grand Total" />
					</div>
				)}
			</div>
		</div>
	);
};

export default CartPage;

interface TCartPageProps {
	decreaseProductQuantity: (product: TMenuCustom) => void;
	increaseProductQuantity: (product: TMenuCustom) => void;
	resetSelectedProducts: () => void;
	selectedProducts: TMenuCustom[];
}

