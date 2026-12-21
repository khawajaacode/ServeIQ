import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import type { ChangeEvent } from "react";
import { useState } from "react";
import { toast } from "react-toastify";
import { Button, Textfield } from "xtreme-ui";

import "./userLogin.scss";

export const signInCustomer = async ({
	restaurant,
	phone,
	fname,
	lname,
	table,
	callbackUrl,
}: {
	restaurant: string;
	phone: string;
	fname: string;
	lname: string;
	table: string;
	callbackUrl: string;
}) => {
	if (!fname.trim() || !lname.trim()) return { error: "Please enter your first and last name" };
	return signIn("customer", {
		redirect: false,
		restaurant,
		phone,
		fname: fname.trim(),
		lname: lname.trim(),
		table,
		callbackUrl,
	});
};

const mobileNumberPattern = /^(\+92|0)?3\d{9}$/;
const UserLogin = ({ setOpen }: UserLoginProps) => {
	const pathname = usePathname();
	const router = useRouter();
	const params = useSearchParams();
	const [page, setPage] = useState<"phone" | "signOTP">("phone");
	const [busy, setBusy] = useState(false);

	const dialCode = "92";
	const [phone, setPhone] = useState("");

	const [fname, setFName] = useState("");
	const [lname, setLName] = useState("");
	const heading = page === "phone" ? ["Let's", " start ordering"] : ["Glad to", " see you here"];
	const buttonLabel = page === "phone" ? "Next" : "Order";

	const phoneNumber = phone.startsWith("+") || phone.startsWith("0") ? phone : `+${dialCode}${phone}`;
	const onNext = async () => {
		if (page === "phone") {
			if (!mobileNumberPattern.test(phoneNumber)) {
				return toast.error("Please enter a valid phone number");
			}

			setPage("signOTP");
		} else {
			const table = params.get("table");
			if (!table) return router.push("/scan");

			setBusy(true);
			try {
				const res = await signInCustomer({
					restaurant: pathname.replaceAll("/", ""),
					phone: phoneNumber,
					fname,
					lname,
					table,
					callbackUrl: `${window.location.origin}`,
				});

				if (res?.error) {
					toast.error(res.error);
					return;
				}
				setOpen(false);
			} catch (error) {
				toast.error(error instanceof Error ? error.message : "Unable to sign in");
			} finally {
				setBusy(false);
			}
		}
	};

	return (
		<div className={`userLogin ${page}`}>
			<div className="header">
				<span className="heading">
					<span>{heading[0]}</span>
					{heading[1]}
				</span>
			</div>
			<div className="content">
				<div className="phoneInput">
					<span className="dialCode">+92</span>
					<Textfield
						autoComplete="tel-local"
						className="phone"
						id="user-login-phone"
						onChange={(e: ChangeEvent<HTMLInputElement>) => setPhone(e.target.value)}
						onEnterKey={onNext}
						type="text"
						value={phone}
					/>
				</div>
				<div className="otpContainer">
					<Textfield
						autoComplete="given-name"
						className="fName"
						id="user-login-fname"
						onChange={(e: ChangeEvent<HTMLInputElement>) => setFName(e.target.value)}
						placeholder="First Name"
						value={fname}
					/>
					<Textfield
						autoComplete="family-name"
						className="lName"
						id="user-login-lname"
						onChange={(e: ChangeEvent<HTMLInputElement>) => setLName(e.target.value)}
						onEnterKey={onNext}
						placeholder="Last Name"
						value={lname}
					/>
				</div>
			</div>
			<div className="footer">
				<Button label={buttonLabel} loading={busy} onClick={onNext} />
			</div>
		</div>
	);
};

export default UserLogin;

interface UserLoginProps {
	setOpen: (open: boolean) => void;
}
