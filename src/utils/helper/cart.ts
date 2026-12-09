import type { TMenuCustom } from "#utils/database/models/menu";

export const increaseCartItem = (items: TMenuCustom[], product: TMenuCustom): TMenuCustom[] => {
	if (items.some((item) => item._id === product._id))
		return items.map((item) => (item._id === product._id ? ({ ...item, quantity: item.quantity + 1 } as TMenuCustom) : item));
	return [...items, { ...product, quantity: 1 } as TMenuCustom];
};

export const decreaseCartItem = (items: TMenuCustom[], product: TMenuCustom): TMenuCustom[] =>
	items.flatMap((item) => {
		if (item._id !== product._id) return [item];
		return item.quantity > 1 ? [{ ...item, quantity: item.quantity - 1 } as TMenuCustom] : [];
	});
