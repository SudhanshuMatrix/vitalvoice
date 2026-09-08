"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { DotPattern } from "@/components/ui/dot-pattern";
import { cn } from "@/lib/utils";
import { BACKEND_HTTP } from "@/lib/types";

export default function PharmacyLogin() {
	const router = useRouter();
	const [mode, setMode] = useState<"login" | "signup">("login");

	// Login State
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");

	// Signup Extra State
	const [shopName, setShopName] = useState("");
	const [licenseNo, setLicenseNo] = useState("");
	const [address, setAddress] = useState("");
	const [city, setCity] = useState("");
	const [phone, setPhone] = useState("");

	const [error, setError] = useState<string | null>(null);
	const [loading, setLoading] = useState(false);

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		setError(null);
		setLoading(true);

		try {
			const endpoint = mode === "login" ? "/auth/pharmacy/login" : "/auth/pharmacy/signup";
			const body = mode === "login" 
				? { email, password } 
				: { email, password, shop_name: shopName, license_no: licenseNo, address, city, phone };

			const res = await fetch(`${BACKEND_HTTP}${endpoint}`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
			});

			if (!res.ok) {
				const msg = await res.text();
				throw new Error(msg || "Authentication failed");
			}

			const data = await res.json();
			localStorage.setItem("pharmacy_token", data.token);
			localStorage.setItem("pharmacy_id", data.user_id);
			if (data.shop_name) {
				localStorage.setItem("pharmacy_shop_name", data.shop_name);
			} else if (shopName) {
				localStorage.setItem("pharmacy_shop_name", shopName);
			}
			router.push("/pharmacy-dashboard");
		} catch (err: any) {
			setError(err.message || "Something went wrong. Please try again.");
		} finally {
			setLoading(false);
		}
	};

	return (
		<div className="min-h-screen bg-white text-neutral-900 flex flex-col items-center justify-center p-4 sm:p-6 relative overflow-hidden">
			<DotPattern
				className={cn(
					"[mask-image:radial-gradient(ellipse_at_center,white_30%,transparent_70%)]",
					"text-neutral-200/60"
				)}
				width={22}
				height={22}
				cr={0.9}
			/>

			<div className="w-full max-w-md bg-white border border-neutral-200/90 rounded-2xl p-5 sm:p-8 shadow-sm relative z-10 my-auto">
				{/* Portal Switcher Tabs */}
				<div className="flex items-center rounded-xl bg-neutral-100 p-1 mb-6 text-[11px] sm:text-xs font-bold gap-1">
					<Link
						href="/login"
						className="flex-1 py-2 px-1 text-center rounded-lg text-neutral-500 hover:text-neutral-900 transition-colors whitespace-nowrap overflow-hidden text-ellipsis"
					>
						Clinician Sign In
					</Link>
					<Link
						href="/patient-login"
						className="flex-1 py-2 px-1 text-center rounded-lg text-neutral-500 hover:text-neutral-900 transition-colors whitespace-nowrap overflow-hidden text-ellipsis"
					>
						Patient Login
					</Link>
					<span className="flex-1 py-2 px-1 text-center rounded-lg bg-white text-neutral-900 shadow-xs whitespace-nowrap overflow-hidden text-ellipsis">
						Pharmacy Portal
					</span>
				</div>

				<div className="flex flex-col items-center text-center mb-6">
					<div className="flex items-center gap-2 font-['Space_Grotesk'] text-lg font-bold tracking-tight mb-1">
						<span className="relative inline-block h-2.5 w-2.5 rounded-full bg-emerald-500">
							<span className="absolute inset-0 rounded-full bg-emerald-500 tv-pulse-dot" />
						</span>
						<span className="text-emerald-600">TRUE</span>
						<span className="text-neutral-900 -ml-2">VOICE</span>
					</div>
					<h2 className="text-xl sm:text-2xl font-bold font-['Space_Grotesk']">
						{mode === "login" ? "Medical Shop Sign In" : "Register Pharmacy Shop"}
					</h2>
					<p className="text-xs text-neutral-500 mt-1">
						{mode === "login" ? "Bid on patient medicine home delivery orders" : "Partner with TrueVoice for medicine home delivery"}
					</p>
				</div>

				{error && (
					<div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-600 rounded-xl text-xs font-semibold">
						{error}
					</div>
				)}

				<form onSubmit={handleSubmit} className="space-y-4">
					{mode === "signup" && (
						<>
							<div>
								<label className="block text-[10px] font-bold tracking-wider uppercase text-neutral-500 mb-1">
									Medical Shop Name *
								</label>
								<input
									type="text"
									required
									value={shopName}
									onChange={(e) => setShopName(e.target.value)}
									className="w-full rounded-xl border border-neutral-300 bg-neutral-50/50 px-3.5 py-2.5 text-sm text-neutral-900 focus:bg-white focus:border-neutral-900 focus:outline-none transition-all placeholder:text-neutral-400"
									placeholder="Apollo Pharmacy / MedPlus / Jan Aushadhi"
								/>
							</div>
							<div className="grid grid-cols-2 gap-3">
								<div>
									<label className="block text-[10px] font-bold tracking-wider uppercase text-neutral-500 mb-1">
										Drug License No *
									</label>
									<input
										type="text"
										required
										value={licenseNo}
										onChange={(e) => setLicenseNo(e.target.value)}
										className="w-full rounded-xl border border-neutral-300 bg-neutral-50/50 px-3.5 py-2.5 text-sm text-neutral-900 focus:bg-white focus:border-neutral-900 focus:outline-none transition-all"
										placeholder="DL-123456"
									/>
								</div>
								<div>
									<label className="block text-[10px] font-bold tracking-wider uppercase text-neutral-500 mb-1">
										Phone Number *
									</label>
									<input
										type="tel"
										required
										value={phone}
										onChange={(e) => setPhone(e.target.value)}
										className="w-full rounded-xl border border-neutral-300 bg-neutral-50/50 px-3.5 py-2.5 text-sm text-neutral-900 focus:bg-white focus:border-neutral-900 focus:outline-none transition-all"
										placeholder="+91 9876543210"
									/>
								</div>
							</div>
							<div>
								<label className="block text-[10px] font-bold tracking-wider uppercase text-neutral-500 mb-1">
									Shop Address & City *
								</label>
								<input
									type="text"
									required
									value={address}
									onChange={(e) => setAddress(e.target.value)}
									className="w-full rounded-xl border border-neutral-300 bg-neutral-50/50 px-3.5 py-2.5 text-sm text-neutral-900 focus:bg-white focus:border-neutral-900 focus:outline-none transition-all mb-2"
									placeholder="123 Main Road, Sector 15"
								/>
								<input
									type="text"
									required
									value={city}
									onChange={(e) => setCity(e.target.value)}
									className="w-full rounded-xl border border-neutral-300 bg-neutral-50/50 px-3.5 py-2.5 text-sm text-neutral-900 focus:bg-white focus:border-neutral-900 focus:outline-none transition-all"
									placeholder="New Delhi / Bengaluru"
								/>
							</div>
						</>
					)}

					<div>
						<label className="block text-[10px] font-bold tracking-wider uppercase text-neutral-500 mb-1">
							Email Address *
						</label>
						<input
							type="email"
							required
							value={email}
							onChange={(e) => setEmail(e.target.value)}
							className="w-full rounded-xl border border-neutral-300 bg-neutral-50/50 px-3.5 py-2.5 text-sm text-neutral-900 focus:bg-white focus:border-neutral-900 focus:outline-none transition-all placeholder:text-neutral-400"
							placeholder="pharmacy@store.com"
						/>
					</div>

					<div>
						<label className="block text-[10px] font-bold tracking-wider uppercase text-neutral-500 mb-1">
							Password *
						</label>
						<input
							type="password"
							required
							value={password}
							onChange={(e) => setPassword(e.target.value)}
							className="w-full rounded-xl border border-neutral-300 bg-neutral-50/50 px-3.5 py-2.5 text-sm text-neutral-900 focus:bg-white focus:border-neutral-900 focus:outline-none transition-all"
						/>
					</div>

					<button
						type="submit"
						disabled={loading}
						className="w-full rounded-xl bg-emerald-600 text-white py-3 text-xs font-bold uppercase tracking-wider hover:bg-emerald-700 disabled:bg-neutral-300 transition-colors shadow-sm cursor-pointer"
					>
						{loading ? "Processing..." : mode === "login" ? "Sign In to Pharmacy Portal" : "Register Pharmacy"}
					</button>
				</form>

				<div className="mt-6 text-center text-xs text-neutral-500">
					{mode === "login" ? (
						<>
							New medical shop?{" "}
							<button
								onClick={() => { setMode("signup"); setError(null); }}
								className="text-emerald-600 hover:underline font-bold cursor-pointer"
							>
								Register Pharmacy
							</button>
						</>
					) : (
						<>
							Already registered?{" "}
							<button
								onClick={() => { setMode("login"); setError(null); }}
								className="text-emerald-600 hover:underline font-bold cursor-pointer"
							>
								Sign In
							</button>
						</>
					)}
				</div>
			</div>
		</div>
	);
}
