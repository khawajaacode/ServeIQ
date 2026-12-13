import type { ReadonlyURLSearchParams } from "next/navigation";
import { NextResponse } from "next/server";

export const fetcher = async (url: string) => {
	const response = await fetch(url);
	const data = await response.json().catch(() => undefined);
	if (!response.ok) throw new Error(data?.message ?? `Request failed (${response.status})`);
	return data;
};
export const CatchNextResponse = ({ message = "Something went wrong", status = 500 }: NextResponseError) => NextResponse.json({ message, status }, { status });

export const scrollToSection = (section?: string) => {
	document.getElementById(section ?? "homepage")?.scrollIntoView({ behavior: "smooth" });
};

export const isEmailValid = (email?: string) => {
	const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
	return emailPattern.test(email ?? "");
};

export const createQueryString = (searchParams: ReadonlyURLSearchParams, query: Record<string, string>) => {
	const params = new URLSearchParams(searchParams);
	Object.entries(query).forEach(([key, value]) => (value ? params.set(key, value) : params.delete(key)));
	return params.toString();
};

export const splitStringByFirstWord = (sentence: string) => {
	const trimmed = sentence?.trim();
	if (!trimmed) return;

	const index = trimmed.indexOf(" ");
	return index === -1 ? [trimmed] : [trimmed.slice(0, index), trimmed.slice(index + 1)];
};
