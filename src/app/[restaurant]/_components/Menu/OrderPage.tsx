import { signOut, useSession } from "next-auth/react";
import { type SyntheticEvent, type UIEvent, useEffect, useMemo, useRef, useState } from "react";
import { ActionCard, Button, Icon, Spinner } from "xtreme-ui";

import SearchButton from "#components/base/SearchButton";
import SideSheet from "#components/base/SideSheet";
import { useOrder, useRestaurant } from "#components/context/useContext";
import NoContent from "#components/layout/NoContent";
import type { TMenuCustom } from "#utils/database/models/menu";
import { useQueryParams } from "#utils/hooks/useQueryParams";

import CartPage from "./CartPage";
import MenuCard from "./MenuCard";
import "./orderPage.scss";

const OrderPage = () => {
	const session = useSession();
	const { loading, setLoginOpen } = useOrder();
	const { restaurant, error } = useRestaurant();

	const menus = restaurant?.menus as TMenuCustom[] | undefined;
	const params = useQueryParams();
	const table = params.get("table");
	const searchParam = params.get("search")?.trim() ?? "";
	const categoryParam = params.get("category")?.trim();
	const category = useMemo(() => (categoryParam ? categoryParam.split(",") : []), [categoryParam]);

	const order = useRef<HTMLDivElement>(null);
	const categories = useRef<HTMLDivElement>(null);
	const searchInitialized = useRef(0);
	const [sideSheetOpen, setSideSheetOpen] = useState(false);
	const [topHeading, setTopHeading] = useState(["Menu", "Category"]);
	const orderHeading = session.data?.role === "customer" ? ["Choose", "Order"] : ["Explore", "Menu"];
	const sideSheetHeading = ["Your", "Order"];

	const [searchActive, setSearchActive] = useState(false);
	const [searchValue, setSearchValue] = useState(searchParam);
	const [floatHeader, setFloatHeader] = useState(false);
	const [leftCategoryScroll, setLeftCategoryScroll] = useState(false);
	const [rightCategoryScroll, setRightCategoryScroll] = useState(true);
	const [showInfoCard, setShowInfoCard] = useState(false);

	const filteredProducts = useMemo(() => {
		const search = searchParam.toLowerCase();
		return menus?.filter(
			({ name, description, category: cat, hidden }) =>
				!hidden &&
				(search ? name?.toLowerCase().includes(search) || description?.toLowerCase().includes(search) || cat?.toLowerCase().includes(search) : true) &&
				(category.length ? category.includes(cat) : true)
		);
	}, [category, menus, searchParam]);
	const [selectedProducts, setSelectedProducts] = useState<TMenuCustom[]>([]);
	const hasImageItems = filteredProducts?.some((product) => !!product.image) ?? false;
	const hasNonImageItems = filteredProducts?.some((product) => !product.image) ?? false;

	const showOrderButton = restaurant?.tables?.some(({ username }) => username === table);
	const eligibleToOrder = session.data?.role === "customer" && showOrderButton;

	const onMenuScroll = (event: UIEvent<HTMLDivElement>) => {
		const scrollTop = (event.target as HTMLDivElement).scrollTop;
		if (scrollTop > 30) {
			setFloatHeader(true);
			setTopHeading(["Menu", "Category"]);
			if (order?.current && scrollTop >= order?.current?.offsetTop - 15) setTopHeading(orderHeading);
			return;
		}
		return setFloatHeader(false);
	};
	const onCategoryScroll = (event: SyntheticEvent) => {
		const target = event.target as HTMLElement;

		if (target.scrollLeft > 50) setLeftCategoryScroll(true);
		else setLeftCategoryScroll(false);

		if (Math.round(target.scrollWidth - target.scrollLeft) - 50 > target.clientWidth) setRightCategoryScroll(true);
		else setRightCategoryScroll(false);
	};
	const categoryScrollLeft = () => {
		if (categories.current) categories.current.scrollLeft -= 400;
	};
	const categoryScrollRight = () => {
		if (categories.current) categories.current.scrollLeft += 400;
	};
	const onCategoryClick = (categoryName: string) => {
		const newCategory = category.includes(categoryName) ? category.filter((item) => item !== categoryName) : [...category, categoryName];
		params.set({ category: newCategory.join(",") });
	};
	const onLoginClick = () => {
		if (table) return setLoginOpen(true);
		return params.router.push("/scan");
	};
	const increaseProductQuantity = (product: TMenuCustom) => {
		const selection = [...selectedProducts];
		if (selectedProducts.some((item) => item._id === product._id)) {
			selection.forEach((item) => {
				if (product._id === item._id) item.quantity++;
			});
		} else {
			product.quantity = 1;
			selection.push(product);
		}
		setSelectedProducts(selection);
	};
	const decreaseProductQuantity = (product: TMenuCustom) => {
		let selection = [...selectedProducts];
		selection.forEach((item) => {
			if (product._id === item._id) {
				item.quantity--;
				if (item.quantity === 0) {
					const filter = selection.filter((tempItem) => tempItem._id !== product._id);
					selection = [...filter];
				}
			}
		});
		setSelectedProducts(selection);
	};

	const renderCards = (withImage: boolean) =>
		filteredProducts
			?.filter((item) => !item.hidden && Boolean(item.image) === withImage)
			.map((item, key) => (
				<MenuCard
					decreaseQuantity={decreaseProductQuantity}
					increaseQuantity={increaseProductQuantity}
					item={item}
					key={key}
					quantity={
						(selectedProducts.some((obj) => obj._id === item._id) && selectedProducts?.find((obj) => obj._id === item._id)?.quantity) || 0
					}
					restrictOrder={!eligibleToOrder}
					setShowInfo={(v) => setShowInfoCard(v)}
					showInfo={item._id.toString() === showInfoCard.toString()}
				/>
			));

	useEffect(() => {
		if (!Array.isArray(restaurant?.profile?.categories)) return;
		const normalized = category.filter((e) => restaurant.profile.categories.includes(e)).join(",");
		if (normalized === (categoryParam ?? "")) return;
		params.set({ category: normalized });
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [category, categoryParam, restaurant, params.set]);
	useEffect(() => {
		if (searchInitialized.current === 0) {
			searchInitialized.current = 1;
			return;
		}
		params.set({ search: searchValue });
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [searchValue, params.set]);

	useEffect(() => {
		if (session.status === "authenticated" && session.data?.role === "customer" && session.data.restaurant?.username !== restaurant?.username) signOut();
	}, [restaurant?.username, session.data?.restaurant?.username, session.status]);

	const menuFallback = error ? <NoContent animationName="GhostNoContent" label="Unable to load menu" /> : <Spinner fullpage label="Loading Menu..." />;

	return (
		<div className="orderPage">
			<div className="mainContainer" onScroll={onMenuScroll}>
				<div className={`mainHeader ${searchActive ? "searchActive" : ""} ${floatHeader ? "floatHeader" : ""}`}>
					<h1>
						{topHeading[0]} <span>{topHeading[1]}</span>
					</h1>
					<div className="options">
						<SearchButton placeholder="Search menu" setSearchActive={setSearchActive} setValue={setSearchValue} value={searchValue} />
						{!(session.data?.role && showOrderButton) && <Button className="loginButton" label={showOrderButton ? "Order" : "Scan"} onClick={onLoginClick} />}
						{eligibleToOrder && (
							<Button
								icon="e43b"
								iconType="solid"
								label={`${selectedProducts?.length > 0 ? selectedProducts?.length : ""}`}
								onClick={() => setSideSheetOpen(true)}
							/>
						)}
						{session.data?.role === "admin" && (
							<Button className="dashboardButton" icon="e09f" iconType="solid" label="Dashboard" onClick={() => params.router.push("/dashboard")} />
						)}
						{session.data?.role === "kitchen" && (
							<Button className="kitchenButton" icon="e09f" iconType="solid" label="Kitchen" onClick={() => params.router.push("/kitchen")} />
						)}
					</div>
				</div>
				{restaurant && (
					<div className="category">
						<div className="itemCategories" onScroll={onCategoryScroll} ref={categories}>
							{restaurant?.profile?.categories?.map((item, i) => (
								<ActionCard className={`menuCategory ${category.includes(item) ? "active" : ""}`} key={i} onClick={() => onCategoryClick(item)}>
									<span className="title">{item}</span>
								</ActionCard>
							))}
							<div className="space" />
							<div className={`scrollLeft ${leftCategoryScroll ? "show" : ""}`} onClick={categoryScrollLeft}>
								<Icon code="f053" type="solid" />
							</div>
							<div className={`scrollRight ${rightCategoryScroll ? "show" : ""}`} onClick={categoryScrollRight}>
								<Icon code="f054" type="solid" />
							</div>
						</div>
					</div>
				)}
				{restaurant ? (
					<div className="order" ref={order}>
						<div className="header">
							<h1>
								{orderHeading[0]} <span>{orderHeading[1]}</span>
							</h1>
						</div>
						{!filteredProducts?.length && (
							<div className="noItems">
								<NoContent animationName="GhostNoContent" label={menus?.length ? "No items match your search" : "Menu is empty"} />
							</div>
						)}
						{hasImageItems && (
							<div className={`itemContainer ${eligibleToOrder ? "" : "restrictOrder"}`}>
								<div>{renderCards(true)}</div>
							</div>
						)}
						{hasImageItems && hasNonImageItems && <hr />}
						{hasNonImageItems && (
							<div className={`itemContainer withoutImage ${eligibleToOrder ? "" : "restrictOrder"}`}>
								<div>{renderCards(false)}</div>
							</div>
						)}
					</div>
				) : (
					menuFallback
				)}
			</div>
			<SideSheet open={sideSheetOpen} setOpen={setSideSheetOpen} title={sideSheetHeading}>
				{loading ? (
					<Spinner fullpage label="Loading Order..." />
				) : (
					<CartPage
						decreaseProductQuantity={decreaseProductQuantity}
						increaseProductQuantity={increaseProductQuantity}
						resetSelectedProducts={() => setSelectedProducts([])}
						selectedProducts={selectedProducts}
					/>
				)}
			</SideSheet>
		</div>
	);
};

export default OrderPage;

