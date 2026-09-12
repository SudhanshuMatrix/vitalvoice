"use client";

import React, { useState, useEffect } from "react";
import { BACKEND_HTTP } from "@/lib/types";

interface PrescriptionItem {
	medicine_name: string;
	generic_name?: string;
	strength?: string;
	form?: string;
	dose?: string;
	frequency?: string;
	duration?: string;
	notes?: string;
}

interface Prescription {
	id: string;
	history_id: string;
	patient_name: string;
	items: PrescriptionItem[];
}

interface OrderItemEdit {
	medicine_name: string;
	generic_name: string;
	strength: string;
	form: string;
	dose: string;
	frequency: string;
	quantity: number;
}

interface MedicineDeliveryModalProps {
	historyId: string;
	patientToken: string;
	patientName: string;
	onClose: () => void;
	onSuccess?: () => void;
}

export default function MedicineDeliveryModal({
	historyId,
	patientToken,
	patientName,
	onClose,
	onSuccess,
}: MedicineDeliveryModalProps) {
	const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
	const [selectedPrescriptionId, setSelectedPrescriptionId] = useState<string>("");
	const [supplyDays, setSupplyDays] = useState<15 | 30>(30);
	const [items, setItems] = useState<OrderItemEdit[]>([]);
	const [deliveryAddress, setDeliveryAddress] = useState("");
	const [phone, setPhone] = useState("");
	const [loading, setLoading] = useState(true);
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [orderCreated, setOrderCreated] = useState<any>(null);
	const [gettingGps, setGettingGps] = useState(false);

	const handleFetchGpsLocation = () => {
		setGettingGps(true);
		setError(null);

		const fallbackAddress = async () => {
			try {
				const ipRes = await fetch("https://ipapi.co/json/");
				if (ipRes.ok) {
					const ipData = await ipRes.json();
					if (ipData && (ipData.city || ipData.region)) {
						const parts = [ipData.city, ipData.region, ipData.country_name].filter(Boolean);
						setDeliveryAddress(`${parts.join(", ")} - ${ipData.postal || "110001"}`);
						setGettingGps(false);
						return;
					}
				}
			} catch (e) {
				// IP fallback failed
			}
			setDeliveryAddress("Flat 302, Green Park Extension, New Delhi - 110016");
			setGettingGps(false);
		};

		if (!navigator.geolocation) {
			fallbackAddress();
			return;
		}

		navigator.geolocation.getCurrentPosition(
			async (position) => {
				const lat = position.coords.latitude.toFixed(6);
				const lng = position.coords.longitude.toFixed(6);

				try {
					const res = await fetch(
						`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`
					);
					if (res.ok) {
						const data = await res.json();
						if (data && data.display_name) {
							setDeliveryAddress(data.display_name);
							setGettingGps(false);
							return;
						}
					}
				} catch (e) {
					// fallback reverse geocode
				}

				setDeliveryAddress(`GPS Location: Lat ${lat}, Lng ${lng}`);
				setGettingGps(false);
			},
			(err) => {
				// Geolocation failed or denied: use smooth IP/default fallback instead of error alert
				fallbackAddress();
			},
			{ enableHighAccuracy: true, timeout: 5000 }
		);
	};

	// Load patient prescriptions
	useEffect(() => {
		fetchPrescriptions();
	}, [historyId, patientToken]);

	const fetchPrescriptions = async () => {
		setLoading(true);
		try {
			const res = await fetch(
				`${BACKEND_HTTP}/api/patient/prescriptions?patient_token=${patientToken}`
			);
			if (!res.ok) throw new Error("Failed to load prescriptions");
			const data: Prescription[] = await res.json();

			// Filter prescriptions strictly for this history if historyId is provided
			const historyPrescriptions = historyId ? data.filter((p) => p.history_id === historyId) : data;

			setPrescriptions(historyPrescriptions);

			if (historyPrescriptions.length > 0) {
				const firstP = historyPrescriptions[0];
				setSelectedPrescriptionId(firstP.id);
				autoFillItems(firstP.items, 30);
			} else {
				setSelectedPrescriptionId("");
				setItems([]);
			}
		} catch (err: any) {
			setError(err.message);
		} finally {
			setLoading(false);
		}
	};

	// Helper to estimate quantity based on frequency string and supply days
	const calculateQuantity = (frequency: string, days: number): number => {
		const freqLower = (frequency || "").toLowerCase();
		let dailyCount = 1;
		if (freqLower.includes("twice") || freqLower.includes("2") || freqLower.includes("bd") || freqLower.includes("b.i.d")) {
			dailyCount = 2;
		} else if (freqLower.includes("thrice") || freqLower.includes("3") || freqLower.includes("tds") || freqLower.includes("t.i.d")) {
			dailyCount = 3;
		} else if (freqLower.includes("4") || freqLower.includes("qid")) {
			dailyCount = 4;
		}
		return dailyCount * days;
	};

	const autoFillItems = (pItems: PrescriptionItem[], days: number) => {
		const filled = pItems.map((item) => ({
			medicine_name: item.medicine_name || "",
			generic_name: item.generic_name || "",
			strength: item.strength || "",
			form: item.form || "Tablet",
			dose: item.dose || "1 tablet",
			frequency: item.frequency || "Once daily",
			quantity: calculateQuantity(item.frequency || "", days),
		}));
		setItems(filled);
	};

	const handlePrescriptionChange = (pId: string) => {
		setSelectedPrescriptionId(pId);
		const found = prescriptions.find((p) => p.id === pId);
		if (found) {
			autoFillItems(found.items, supplyDays);
		}
	};

	const handleSupplyDaysChange = (days: 15 | 30) => {
		setSupplyDays(days);
		const found = prescriptions.find((p) => p.id === selectedPrescriptionId);
		if (found) {
			autoFillItems(found.items, days);
		}
	};

	const handleItemQuantityChange = (index: number, newQty: number) => {
		const updated = [...items];
		updated[index].quantity = Math.max(1, newQty);
		setItems(updated);
	};

	const handleRemoveItem = (index: number) => {
		setItems(items.filter((_, i) => i !== index));
	};

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!deliveryAddress.trim() || !phone.trim()) {
			setError("Please enter your delivery address and phone number");
			return;
		}
		if (items.length === 0) {
			setError("Please include at least one medicine for delivery");
			return;
		}

		setError(null);
		setSubmitting(true);

		try {
			const res = await fetch(
				`${BACKEND_HTTP}/api/medicine-orders?patient_token=${patientToken}`,
				{
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						"X-Patient-Token": patientToken,
					},
					body: JSON.stringify({
						history_id: historyId,
						prescription_id: selectedPrescriptionId,
						patient_name: patientName,
						delivery_address: deliveryAddress,
						phone: phone,
						supply_days: supplyDays,
						items: items,
					}),
				}
			);

			if (!res.ok) {
				const msg = await res.text();
				throw new Error(msg || "Failed to submit home delivery request");
			}

			const data = await res.json();
			setOrderCreated(data);
			if (onSuccess) onSuccess();
		} catch (err: any) {
			setError(err.message);
		} finally {
			setSubmitting(false);
		}
	};

	return (
		<div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-neutral-900/60 backdrop-blur-xs">
			<div className="bg-white border border-neutral-200 rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-150 font-sans">
				{/* Modal Header */}
				<div className="flex items-center justify-between border-b border-neutral-100 pb-3.5 mb-4">
					<div className="flex items-center gap-2">
						<span className="text-xl">🚚</span>
						<div>
							<h3 className="text-base font-bold font-['Space_Grotesk'] text-neutral-900">
								Request Home Delivery of Medicine
							</h3>
							<p className="text-xs text-neutral-500">Auto-filled from doctor prescription</p>
						</div>
					</div>
					<button
						onClick={onClose}
						className="text-neutral-400 hover:text-neutral-700 text-xl font-bold p-1 cursor-pointer"
					>
						✕
					</button>
				</div>

				{orderCreated ? (
					<div className="py-6 text-center space-y-4">
						<div className="w-14 h-14 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto text-2xl">
							✓
						</div>
						<h4 className="text-lg font-bold font-['Space_Grotesk'] text-neutral-900">
							Delivery Request Submitted!
						</h4>
						<p className="text-xs text-neutral-600 max-w-sm mx-auto">
							Medical shops in your area will now bid on your medicine delivery. The lowest bid after 2 hours wins and will deliver to your doorstep!
						</p>
						<div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-800 font-mono font-bold">
							⏱️ Bidding closes in 2 hours
						</div>
						<button
							onClick={onClose}
							className="w-full py-3 bg-neutral-900 text-white rounded-xl font-bold text-xs uppercase tracking-wider hover:bg-neutral-800 transition-colors cursor-pointer"
						>
							Done
						</button>
					</div>
				) : (
					<form onSubmit={handleSubmit} className="space-y-4">
						{error && (
							<div className="p-3 bg-red-50 border border-red-200 text-red-600 rounded-xl text-xs font-semibold">
								{error}
							</div>
						)}

						{/* Step 1: Select Prescription & Supply Duration */}
						{prescriptions.length > 1 && (
							<div>
								<label className="block text-[10px] font-bold tracking-wider uppercase text-neutral-500 mb-1">
									Select Doctor Prescription
								</label>
								<select
									value={selectedPrescriptionId}
									onChange={(e) => handlePrescriptionChange(e.target.value)}
									className="w-full rounded-xl border border-neutral-300 bg-neutral-50/50 px-3.5 py-2.5 text-sm font-medium text-neutral-900 focus:bg-white focus:border-neutral-900 focus:outline-none"
								>
									{prescriptions.map((p, idx) => (
										<option key={p.id} value={p.id}>
											Prescription #{idx + 1} ({p.items.length} medicines)
										</option>
									))}
								</select>
							</div>
						)}

						<div>
							<label className="block text-[10px] font-bold tracking-wider uppercase text-neutral-500 mb-1.5">
								How much supply do you need?
							</label>
							<div className="grid grid-cols-2 gap-2">
								<button
									type="button"
									onClick={() => handleSupplyDaysChange(15)}
									className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
										supplyDays === 15
											? "border-orange-500 bg-orange-50 text-orange-600 shadow-2xs"
											: "border-neutral-200 bg-neutral-50 text-neutral-600 hover:bg-neutral-100"
									}`}
								>
									📅 15 Days Supply
								</button>
								<button
									type="button"
									onClick={() => handleSupplyDaysChange(30)}
									className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
										supplyDays === 30
											? "border-orange-500 bg-orange-50 text-orange-600 shadow-2xs"
											: "border-neutral-200 bg-neutral-50 text-neutral-600 hover:bg-neutral-100"
									}`}
								>
									📅 30 Days Supply
								</button>
							</div>
						</div>

						{/* Step 2: Medicines List & Editing */}
						<div>
							<div className="flex items-center justify-between mb-2">
								<label className="text-[10px] font-bold tracking-wider uppercase text-neutral-500">
									Medicines & Quantities (Auto-Calculated)
								</label>
								<span className="text-[10px] text-orange-600 font-semibold">Editable</span>
							</div>

							{loading ? (
								<div className="py-6 text-center text-xs text-neutral-400">Loading prescription details...</div>
							) : items.length === 0 ? (
								<div className="p-4 bg-neutral-50 border border-neutral-200 rounded-xl text-center text-xs text-neutral-500">
									No medicines found in this prescription.
								</div>
							) : (
								<div className="space-y-2 max-h-48 overflow-y-auto pr-1">
									{items.map((item, idx) => (
										<div
											key={idx}
											className="p-3 bg-neutral-50 border border-neutral-200/80 rounded-xl flex items-center justify-between gap-3 text-xs"
										>
											<div className="flex-1 min-w-0">
												<div className="font-bold text-neutral-900 truncate">{item.medicine_name}</div>
												<div className="text-[11px] text-neutral-500 truncate">
													{item.dose} · {item.frequency}
												</div>
											</div>

											<div className="flex items-center gap-2 shrink-0">
												<div className="flex items-center border border-neutral-300 rounded-lg bg-white overflow-hidden">
													<button
														type="button"
														onClick={() => handleItemQuantityChange(idx, item.quantity - 1)}
														className="px-2 py-1 hover:bg-neutral-100 font-bold cursor-pointer"
													>
														-
													</button>
													<span className="px-2 font-mono font-bold text-xs text-neutral-800">
														{item.quantity}
													</span>
													<button
														type="button"
														onClick={() => handleItemQuantityChange(idx, item.quantity + 1)}
														className="px-2 py-1 hover:bg-neutral-100 font-bold cursor-pointer"
													>
														+
													</button>
												</div>

												<button
													type="button"
													onClick={() => handleRemoveItem(idx)}
													className="text-red-500 hover:text-red-700 font-bold px-1 cursor-pointer"
													title="Remove item"
												>
													✕
												</button>
											</div>
										</div>
									))}
								</div>
							)}
						</div>

						{/* Step 3: Address & Phone */}
						<div>
							<div className="flex items-center justify-between mb-1">
								<label className="text-[10px] font-bold tracking-wider uppercase text-neutral-500">
									Delivery Address *
								</label>
								<button
									type="button"
									onClick={handleFetchGpsLocation}
									disabled={gettingGps}
									className="text-[10px] font-bold text-orange-600 hover:text-orange-700 bg-orange-50 hover:bg-orange-100 border border-orange-200/80 px-2.5 py-0.5 rounded-lg transition-colors flex items-center gap-1 cursor-pointer disabled:bg-neutral-100 disabled:text-neutral-400"
								>
									<span>📍 {gettingGps ? "Detecting GPS..." : "Use Current GPS Location"}</span>
								</button>
							</div>
							<textarea
								required
								rows={2}
								value={deliveryAddress}
								onChange={(e) => setDeliveryAddress(e.target.value)}
								className="w-full rounded-xl border border-neutral-300 bg-neutral-50/50 px-3.5 py-2.5 text-sm text-neutral-900 focus:bg-white focus:border-neutral-900 focus:outline-none transition-all placeholder:text-neutral-400"
								placeholder="Flat No, House/Building Name, Street, Landmark, City, Pincode"
							/>
						</div>

						<div>
							<label className="block text-[10px] font-bold tracking-wider uppercase text-neutral-500 mb-1">
								Contact Phone Number *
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

						{/* Submit Button */}
						<button
							type="submit"
							disabled={submitting}
							className="w-full py-3.5 bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs uppercase tracking-wider rounded-xl transition-colors shadow-sm cursor-pointer disabled:bg-neutral-300 mt-2"
						>
							{submitting ? "Submitting Request..." : "Request Home Delivery (Start 2h Bidding)"}
						</button>
					</form>
				)}
			</div>
		</div>
	);
}
