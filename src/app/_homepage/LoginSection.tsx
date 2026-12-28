import { useRouter } from "next/navigation";
import { signIn, useSession } from "next-auth/react";
import type { ChangeEvent } from "react";
import { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { Avatar, Button, Lottie, Textfield, useXTheme } from "xtreme-ui";

import { useAdmin } from "#components/context/useContext";
import { DEFAULT_THEME_COLOR, getAnimSrc } from "#utils/constants/common";
import type { TProfile } from "#utils/database/models/profile";

import "./loginSection.scss";

export const parseLoginIdentifier = (value: string) => {
	const identifier = value.trim();
	if (!identifier) return { error: "Please enter your email or username" };
	return { identifier };
};

export const lookupBaseProfile = async (rawIdentifier: string, fetcher: typeof fetch = fetch) => {
	const parsed = parseLoginIdentifier(rawIdentifier);
	if ("error" in parsed) return { error: parsed.error };
	const res = await fetcher(`/api/baseProfile?identifier=${encodeURIComponent(parsed.identifier)}`);
	const accountProfile = await res.json().catch(() => null);
	return { accountProfile, ok: res.ok, status: res.status };
};

const LoginSection = () => {
	const { setThemeColor } = useXTheme();
	const router = useRouter();
	const session = useSession();
	const { profile: dashboard, profileLoading } = useAdmin();
	const loggedIn = session.status === "authenticated" && Boolean(session.data?.role);

	const [logoutLoading, setLogoutLoading] = useState(false);

	const [profile, setProfile] = useState<TProfile>();
	const [nextLoading, setNextLoading] = useState(false);

	const [email, setEmail] = useState("");
	const [emailShake, setEmailShake] = useState(false);

	const [kitchenUsername, setKitchenUsername] = useState("");
	const [showKitchen, setShowKitchen] = useState(false);

	const [password, setPassword] = useState("");
	const [passwordShake, setPasswordShake] = useState(false);
	const profileName =
		profile?.name ?? dashboard?.name ?? (session.data?.customer ? `${session.data.customer.fname} ${session.data.customer.lname}` : "Restaurant account");
	const profileAddress = profile?.address ?? dashboard?.address ?? session.data?.customer?.phone;

	const onNext = async () => {
		const parsed = parseLoginIdentifier(email);
		if ("error" in parsed) {
			toast.error(parsed.error);
			setEmailShake(true);
			setTimeout(() => setEmailShake(false), 600);
			return;
		}

		setNextLoading(true);
		try {
			if (profile) {
				const res = await signIn("restaurant", {
					redirect: false,
					username: parsed.identifier,
					...(showKitchen && { kitchen: kitchenUsername }),
					password,
					callbackUrl: `${window.location.origin}`,
				});

				if (res?.error) {
					toast.error(res?.error);
					setPassword("");
					setPasswordShake(true);
					setTimeout(() => setPasswordShake(false), 600);
				} else router.push(kitchenUsername ? "/kitchen" : "/dashboard");
				return;
			}

			const result = await lookupBaseProfile(parsed.identifier);
			if ("error" in result) {
				toast.error(result.error);
				return;
			}
			const { accountProfile, ok, status } = result;

			if (status === 404) {
				toast.error("Account does not exist!");
				setEmailShake(true);
				setTimeout(() => setEmailShake(false), 600);
			} else if (!ok) {
				toast.error(accountProfile?.message || "Unable to look up this account");
			} else {
				setProfile(accountProfile);
			}
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Unable to sign in");
		} finally {
			setNextLoading(false);
		}
	};
	const logout = () => {
		setThemeColor(DEFAULT_THEME_COLOR);
		if (!loggedIn) return setProfile(undefined);
		setLogoutLoading(true);
		router.push("/logout");
	};

	useEffect(() => {
		const newColor = profile?.themeColor ?? dashboard?.themeColor;
		if (newColor) setThemeColor(profile?.themeColor ?? dashboard?.themeColor);
	}, [profile, dashboard, setThemeColor]);

	return (
		<section className="loginSection" id="homepage-login">
			<div className="loginAnim">
				<Lottie className="welcomeAnim" speed={0.6} src={getAnimSrc("Welcome")} />
			</div>
			<div className={`loginContainer ${profile || loggedIn ? "profile" : ""}`}>
				<div className="loginCard front">
					<div className="header">
						<h3>Login</h3>
						<h4>Please enter credentials</h4>
					</div>
					<div className="inputContainer">
						<Textfield
							className={`email ${emailShake ? "shake" : ""}`}
							icon="f0e0"
							onChange={(e: ChangeEvent<HTMLInputElement>) => setEmail(e.target.value)}
							onEnterKey={onNext}
							placeholder="Enter your email or username"
							value={email}
						/>
					</div>
					<div className="loginAction">
						<Button className="next" label="Next" loading={nextLoading} onClick={onNext} />
					</div>
				</div>
				<div className="loginCard back">
					<div className="header">
						{(session.data?.role === "admin" || session.data?.role === "kitchen") && profileLoading ? (
							<div className="details">
								<p className="name">ServeIQ</p>
							</div>
						) : (
							<>
								<Avatar size="mini" src={profile?.avatar ?? dashboard?.avatar ?? session.data?.restaurant?.avatar ?? ""} />
								<div className="details">
									<p className="name">{profileName}</p>
									<p className="address">{profileAddress}</p>
								</div>
								<Button className="logout" icon={loggedIn ? "f011" : "f304"} loading={logoutLoading} onClick={logout} size="mini" />
							</>
						)}
					</div>
					{loggedIn ? (
						<div className="loggedInAction">
							{session.data?.role === "admin" && <Button icon="e323" label="open dashboard" onClick={() => router.push("/dashboard")} size="mini" />}
							{(session.data?.role === "admin" || session.data?.role === "kitchen") && (
								<Button icon="f86b" label="open kitchen" onClick={() => router.push("/kitchen")} size="mini" />
							)}
							{session.data?.role === "customer" && (
								<Button
									icon="f86b"
									label="open  restaurant menu"
									onClick={() => router.push(`/${session.data?.restaurant?.username}?table=${session.data?.restaurant?.table}`)}
									size="mini"
								/>
							)}
						</div>
					) : (
						<div className="body">
							<div className="inputContainer">
								<Textfield
									className={`username ${showKitchen ? "show" : ""}`}
									icon="f86b"
									onChange={(e: ChangeEvent<HTMLInputElement>) => setKitchenUsername(e.target.value)}
									placeholder="Enter kitchen username"
									value={kitchenUsername}
								/>
								<Textfield
									className={`password ${passwordShake ? "shake" : ""}`}
									onChange={(e: ChangeEvent<HTMLInputElement>) => setPassword(e.target.value)}
									onEnterKey={onNext}
									placeholder={`Enter ${showKitchen ? "kitchen" : "admin"} password`}
									type="password"
									value={password}
								/>
							</div>
							<div className="loginAction">
								<Button
									className={`kitchenMode ${showKitchen ? "active" : ""}`}
									label="login to kitchen"
									onClick={() => setShowKitchen((v) => !v)}
									size="mini"
									type={showKitchen ? "primary" : "secondary"}
								/>
								<Button className="next" label="Sign In" loading={nextLoading} onClick={onNext} />
							</div>
						</div>
					)}
				</div>
			</div>
		</section>
	);
};

export default LoginSection;
