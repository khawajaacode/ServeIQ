import type { Metadata } from "next";
import Link from "next/link";

import { SITE_NAME } from "#utils/seo/constants";

import "./not-found.scss";

export const metadata: Metadata = {
	description: "The page you requested could not be found.",
	title: "Page not found",
};

export default function NotFound() {
	return (
		<main className="notFoundPage">
			<section className="notFoundCard">
				<span className="brand">{SITE_NAME}</span>
				<p className="code">404</p>
				<h1>This table isn&apos;t set.</h1>
				<p className="message">We couldn&apos;t find the page you were looking for. It may have moved or never existed.</p>
				<nav aria-label="Not found navigation" className="actions">
					<Link className="primary" href="/">
						Back to home
					</Link>
					<Link href="/scan">Scan a table</Link>
				</nav>
			</section>
		</main>
	);
}
