import clsx from "clsx";
import { Icon } from "xtreme-ui";

import "./quantityButton.scss";

const QuantityButton = (props: TQuantityButtonProps) => {
	const { className, disabled, filled, label, quantity, increaseQuantity, decreaseQuantity } = props;

	const classList = clsx("quantityButton", className, disabled && "disabled", filled && "filled", quantity && "quantityValue");
	const itemLabel = label ?? "item";
	const increaseLabel = quantity ? `Increase ${itemLabel} quantity` : `Add ${itemLabel} to cart`;
	const decreaseLabel = `Decrease ${itemLabel} quantity`;

	return (
		<div className={classList}>
			<div className="hiddenContainer">
				{!disabled && (
					<button aria-label={decreaseLabel} className="quantity decrease" disabled={quantity === 0} onClick={decreaseQuantity} type="button">
						<Icon code="2d" type="solid" />
					</button>
				)}
				<div className="value">
					{disabled && <Icon code="f00d" />}
					<p aria-live="polite">{quantity || "0"}</p>
				</div>
			</div>
			{!disabled && (
				<button aria-label={increaseLabel} className="quantity increase" onClick={increaseQuantity} type="button">
					{quantity ? <Icon code="2b" style={{ "--iconSize": "16px" }} type="solid" /> : "Add"}
				</button>
			)}
		</div>
	);
};

export default QuantityButton;

interface TQuantityButtonProps {
	className?: string;
	decreaseQuantity: () => void;
	disabled?: boolean;
	filled?: boolean;
	increaseQuantity: () => void;
	label?: string;
	quantity: number;
}
