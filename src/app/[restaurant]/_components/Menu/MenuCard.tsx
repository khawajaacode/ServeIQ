import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import { Icon } from "xtreme-ui";

import QuantityButton from "#components/base/QuantityButton";
import { VEG_ICON_CODE } from "#utils/constants/common";
import type { TMenuCustom } from "#utils/database/models/menu";
import { useInView } from "#utils/hooks/useInView";

import "./menuCard.scss";

const MenuCard = (props: TMenuCardProps) => {
	const { className, restrictOrder, showInfo, setShowInfo, item, quantity } = props;
	const [cardRef, inView] = useInView({ threshold: 0 });
	const [isFlashing, setFlashing] = useState(false);
	const flashTimeoutRef = useRef<NodeJS.Timeout | undefined>(undefined);

	useEffect(() => {
		const handleHighlight = ((e: CustomEvent<{ id: string }>) => {
			if (e.detail.id === String(item._id)) {
				if (flashTimeoutRef.current) clearTimeout(flashTimeoutRef.current);

				setFlashing(false);
				flashTimeoutRef.current = setTimeout(() => {
					setFlashing(true);
					flashTimeoutRef.current = setTimeout(() => setFlashing(false), 1500);
				}, 10);
			}
		}) as EventListener;

		window.addEventListener("highlight-item", handleHighlight);
		return () => {
			window.removeEventListener("highlight-item", handleHighlight);
			if (flashTimeoutRef.current) clearTimeout(flashTimeoutRef.current);
		};
	}, [item._id]);

	const classList = clsx(
		"menuCard",
		className,
		isFlashing && "flash",
		restrictOrder && "restrictOrder",
		showInfo && "showInfo",
		!item.image && "withoutImage",
		window.matchMedia("(hover: hover)").matches && "hoverSupported"
	);

	return (
		<div className={classList + (inView ? "" : "blank")} id={`menu-item-${item._id}`} ref={cardRef}>
			{inView && (
				<>
					{item.image && (
						<div className="picture">
							<span style={{ background: `url(${item.image})` }} />
							<div className="description">{item.description}</div>
						</div>
					)}
					{item.veg && (
						<div className={`vegIcon ${item.veg}`}>
							<Icon className="icon" code={VEG_ICON_CODE[item.veg]} style={{ "--iconSize": "16px" }} type="solid" />
							<span className="label">{item.veg.replace(/-/g, " ")}</span>
						</div>
					)}
					<div className="options">
						<div className="title">
							<span>{item.name}</span>
							{item.image && (
								<div className="info" onClick={() => setShowInfo(showInfo ? false : !!item._id)}>
									<Icon code={showInfo ? "f00d" : "f05a"} set="duotone" type="solid" />
								</div>
							)}
						</div>
						{!item.image && <div className="description">{item.description}</div>}
						<div className="footer">
							{!item.image && <div className="priceNoImage rupee">{item.price}</div>}
							<QuantityButton
								className="addToCart"
								decreaseQuantity={() => props.decreaseQuantity(item)}
								filled
								increaseQuantity={() => props.increaseQuantity(item)}
								label={item.name}
								quantity={quantity}
							/>
						</div>
					</div>
					{item.image && (
						<div className="price rupee">
							<div className="ribbonTop" />
							<div className="ribbonBottom" />
							<span>{item.price}</span>
						</div>
					)}
				</>
			)}
		</div>
	);
};

export default MenuCard;

interface TMenuCardProps {
	className?: string;
	decreaseQuantity: (item: TMenuCustom) => void;
	increaseQuantity: (item: TMenuCustom) => void;
	item: TMenuCustom;
	quantity: number;
	restrictOrder?: boolean;
	setShowInfo: (showInfo: boolean) => void;
	showInfo?: boolean;
}

