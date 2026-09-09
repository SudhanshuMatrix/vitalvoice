"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { DotPattern } from "@/components/ui/dot-pattern";
import { cn } from "@/lib/utils";
import { BACKEND_HTTP } from "@/lib/types";

export default function DoctorSignup() {
	const router = useRouter();
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [name, setName] = useState("");
	const [specialty, setSpecialty] = useState("");
	const [conditions, setConditions] = useState("");
	const [bio, setBio] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [loading, setLoading] = useState(false);

	const handleSignup = async (e: React.FormEvent) => {
		e.preventDefault();
		setError(null);
		setLoading(true);

		const conditionsArray = conditions
			.split(",")
			.map((c) => c.trim())
			.filter((c) => c.length > 0);

		try {
			const res = await fetch(`${BACKEND_HTTP}/auth/signup`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					email,
					password,
					name,
					specialty,
					conditions: conditionsArray,
					bio,
				}),
			});

			if (!res.ok) {
				const msg = await res.text();
				throw new Error(msg || "Signup failed. Email might already be registered.");
			}

			const data = await res.json();
			localStorage.setItem("doctor_token", data.token);
			localStorage.setItem("doctor_id", data.user_id);
			router.push("/dashboard");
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

			<div className="w-full max-w-lg bg-white border border-neutral-200/90 rounded-2xl p-5 sm:p-8 shadow-sm relative z-10 my-6">
				<div className="flex flex-col items-center text-center mb-6">
					<div className="flex items-center gap-2 font-['Space_Grotesk'] text-lg font-bold tracking-tight mb-1">
						<span className="relative inline-block h-2.5 w-2.5 rounded-full bg-orange-500">
							<span className="absolute inset-0 rounded-full bg-orange-500 tv-pulse-dot" />
						</span>
						<span className="text-orange-500">VITAL</span>
						<span className="text-neutral-900 -ml-2">VOICE</span>
					</div>
					<h2 className="text-xl sm:text-2xl font-bold font-['Space_Grotesk']">Create Clinician Profile</h2>
					<p className="text-xs text-neutral-500 mt-1">Register as a healthcare provider</p>
				</div>

				{error && (
					<div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-600 rounded-xl text-xs font-semibold">
						{error}
					</div>
				)}

				<form onSubmit={handleSignup} className="space-y-3.5">
					<div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
						<div>
							<label className="block text-[10px] font-bold tracking-wider uppercase text-neutral-500 mb-1">
								Email Address
							</label>
							<input
								type="email"
								required
								value={email}
								onChange={(e) => setEmail(e.target.value)}
								className="w-full rounded-xl border border-neutral-300 bg-neutral-50/50 px-3.5 py-2.5 text-sm text-neutral-900 focus:bg-white focus:border-neutral-900 focus:outline-none transition-all placeholder:text-neutral-400"
								placeholder="doctor@vitalvoice.ai"
							/>
						</div>

						<div>
							<label className="block text-[10px] font-bold tracking-wider uppercase text-neutral-500 mb-1">
								Password
							</label>
							<input
								type="password"
								required
								value={password}
								onChange={(e) => setPassword(e.target.value)}
								className="w-full rounded-xl border border-neutral-300 bg-neutral-50/50 px-3.5 py-2.5 text-sm text-neutral-900 focus:bg-white focus:border-neutral-900 focus:outline-none transition-all"
							/>
						</div>
					</div>

					<div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
						<div>
							<label className="block text-[10px] font-bold tracking-wider uppercase text-neutral-500 mb-1">
								Doctor Full Name
							</label>
							<input
								type="text"
								required
								value={name}
								onChange={(e) => setName(e.target.value)}
								className="w-full rounded-xl border border-neutral-300 bg-neutral-50/50 px-3.5 py-2.5 text-sm text-neutral-900 focus:bg-white focus:border-neutral-900 focus:outline-none transition-all"
								placeholder="Dr. Sharma"
							/>
						</div>

						<div>
							<label className="block text-[10px] font-bold tracking-wider uppercase text-neutral-500 mb-1">
								Specialty Focus
							</label>
							<input
								type="text"
								required
								value={specialty}
								onChange={(e) => setSpecialty(e.target.value)}
								className="w-full rounded-xl border border-neutral-300 bg-neutral-50/50 px-3.5 py-2.5 text-sm text-neutral-900 focus:bg-white focus:border-neutral-900 focus:outline-none transition-all"
								placeholder="Cardiology, Respiratory, GP"
							/>
						</div>
					</div>

					<div>
						<label className="block text-[10px] font-bold tracking-wider uppercase text-neutral-500 mb-1">
							Condition focus areas (comma separated)
						</label>
						<input
							type="text"
							required
							value={conditions}
							onChange={(e) => setConditions(e.target.value)}
							className="w-full rounded-xl border border-neutral-300 bg-neutral-50/50 px-3.5 py-2.5 text-sm text-neutral-900 focus:bg-white focus:border-neutral-900 focus:outline-none transition-all"
							placeholder="Fever, Thyroid, Knee, Cough"
						/>
					</div>

					<div>
						<label className="block text-[10px] font-bold tracking-wider uppercase text-neutral-500 mb-1">
							Short Bio / Experience summary
						</label>
						<textarea
							required
							rows={3}
							value={bio}
							onChange={(e) => setBio(e.target.value)}
							className="w-full rounded-xl border border-neutral-300 bg-neutral-50/50 px-3.5 py-2.5 text-sm text-neutral-900 focus:bg-white focus:border-neutral-900 focus:outline-none resize-none transition-all"
							placeholder="Describe your credentials, years of experience, and clinical focus..."
						/>
					</div>

					<button
						type="submit"
						disabled={loading}
						className="w-full rounded-xl bg-neutral-950 text-white py-3 text-xs font-bold uppercase tracking-wider hover:bg-neutral-800 disabled:bg-neutral-300 transition-colors shadow-sm cursor-pointer mt-2"
					>
						{loading ? "Creating Profile..." : "Register & Start"}
					</button>
				</form>

				<div className="mt-6 text-center text-xs text-neutral-500">
					Already have an account?{" "}
					<Link href="/login" className="text-orange-500 hover:underline font-bold whitespace-nowrap">
						Sign In
					</Link>
				</div>
			</div>
		</div>
	);
}
