"use client";

import { SessionProvider, signOut, useSession } from "next-auth/react";
import { type ReactNode, useEffect } from "react";
import { XProvider } from "xtreme-ui";

import { ToastManager } from "#components/base/ToastManager";

import { AdminProvider } from "./Admin";
import { OrderProvider } from "./Order";
import { RestaurantProvider } from "./Restaurant";

const SessionGuard = () => {
	const { data, status } = useSession();
	useEffect(() => {
		if (status === "authenticated" && !data?.role) void signOut({ redirect: false });
	}, [data?.role, status]);
	return null;
};

export const GlobalProvider = ({ children }: ProviderProps) => (
	<XProvider>
		<SessionProvider>
			<SessionGuard />
			{children}
		</SessionProvider>
	</XProvider>
);

export const CustomerProvider = ({ children }: ProviderProps) => (
	<RestaurantProvider>
		<ToastManager />
		<OrderProvider>{children}</OrderProvider>
	</RestaurantProvider>
);

export const DashboardProvider = ({ children }: ProviderProps) => (
	<AdminProvider>
		<ToastManager />
		{children}
	</AdminProvider>
);
interface ProviderProps {
	children?: ReactNode;
}
