"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { BACKEND_HTTP } from "@/lib/types";
import { DotPattern } from "@/components/ui/dot-pattern";
import { cn } from "@/lib/utils";

interface OrderItem {
	medicine_name: string;
	generic_name?: string;
	strength?: string;
	form?: string;
	dose?: string;
	frequency?: string;
	quantity: number;
	notes?: string;
}

interface MedicineOrder {
	id: string;
	health_history_id: string;
	prescription_id: string;
	patient_name: string;
	delivery_address: string;
	phone: string;
	supply_days: number;
	items: OrderItem[];
	status: "open" | "awarded" | "delivered" | "cancelled";
	awarded_bid_id?: string;
	bid_closes_at: string;
	created_at: string;
	lowest_bid?: number;
	bid_count: number;
	winner_shop_name?: string;
}

interface Bid {
	id: string;
	pharmacy_id: string;
	shop_name: string;
	medicine_cost: number;
	delivery_cost: number;
	total_cost: number;
	notes: string;
	created_at: string;
	is_winner: boolean;
	is_my_bid: boolean;
}

export default function PharmacyDashboard() {
	const router = useRouter();
	const [shopName, setShopName] = useState("");
	const [token, setToken] = useState("");
	const [orders, setOrders] = useState<MedicineOrder[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [activeTab, setActiveTab] = useState<"open" | "my_bids" | "won">("open");
	const [locationQuery, setLocationQuery] = useState("");
	const [bidFilter, setBidFilter] = useState<"all" | "no_bids" | "lowest_bid" | "highest_bid" | "closing_soon">("all");

	// Bidding modal state
	const [selectedOrder, setSelectedOrder] = useState<MedicineOrder | null>(null);
	const [bidsForOrder, setBidsForOrder] = useState<Bid[]>([]);
	const [medicineCost, setMedicineCost] = useState("");
	const [deliveryCost, setDeliveryCost] = useState("");
	const [bidNotes, setBidNotes] = useState("");
	const [submittingBid, setSubmittingBid] = useState(false);
	const [bidError, setBidError] = useState<string | null>(null);
	const [bidSuccess, setBidSuccess] = useState(false);

	useEffect(() => {
		const savedToken = localStorage.getItem("pharmacy_token");
		const savedShopName = localStorage.getItem("pharmacy_shop_name") || "Medical Shop";
		if (!savedToken) {
			router.push("/pharmacy-login");
			return;
		}
		setToken(savedToken);
		setShopName(savedShopName);
		fetchOrders(savedToken);

		const interval = setInterval(() => {
			fetchOrders(savedToken);
		}, 15000); // refresh every 15s

		return () => clearInterval(interval);
	}, [router]);

	const fetchOrders = async (t: string) => {
		try {
			const res = await fetch(`${BACKEND_HTTP}/api/medicine-orders`, {
				headers: {
					Authorization: `Bearer ${t}`,
				},
			});
			if (!res.ok) {
				if (res.status === 401) {
					localStorage.removeItem("pharmacy_token");
					router.push("/pharmacy-login");
					return;
				}
				throw new Error("Failed to fetch medicine orders");
			}
			const data = await res.json();
			setOrders(data || []);
		} catch (err: any) {
			setError(err.message);
		} finally {
			setLoading(false);
		}
	};

	const openBiddingModal = async (order: MedicineOrder) => {
		setSelectedOrder(order);
		setMedicineCost("");
		setDeliveryCost("50"); // default delivery cost suggestion Rs 50
		setBidNotes("");
		setBidError(null);
		setBidSuccess(false);

		// Fetch existing bids for this order
		try {
			const res = await fetch(`${BACKEND_HTTP}/api/medicine-orders/${order.id}/bids`, {
				headers: { Authorization: `Bearer ${token}` },
			});
			if (res.ok) {
				const data = await res.json();
				setBidsForOrder(data || []);

				// If pharmacy already bid on this order, pre-fill form
				const myBid = (data || []).find((b: Bid) => b.is_my_bid);
				if (myBid) {
					setMedicineCost(myBid.medicine_cost.toString());
					setDeliveryCost(myBid.delivery_cost.toString());
					setBidNotes(myBid.notes);
				}
			}
		} catch (e) {
			setBidsForOrder([]);
		}
	};

	const handlePlaceBid = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!selectedOrder) return;
		setBidError(null);
		setSubmittingBid(true);

		try {
			const mCost = parseFloat(medicineCost);
			const dCost = parseFloat(deliveryCost || "0");
			if (isNaN(mCost) || mCost < 0) {
				throw new Error("Please enter a valid medicine cost");
			}
			if (isNaN(dCost) || dCost < 0) {
				throw new Error("Please enter a valid delivery cost");
			}

			const res = await fetch(`${BACKEND_HTTP}/api/medicine-orders/${selectedOrder.id}/bid`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${token}`,
				},
				body: JSON.stringify({
					medicine_cost: mCost,
					delivery_cost: dCost,
					notes: bidNotes,
				}),
			});

			if (!res.ok) {
				const msg = await res.text();
				throw new Error(msg || "Failed to place bid");
			}

			setBidSuccess(true);
			setTimeout(() => {
				setSelectedOrder(null);
				fetchOrders(token);
			}, 1200);
		} catch (err: any) {
			setBidError(err.message);
		} finally {
			setSubmittingBid(false);
		}
	};

	const handleLogout = () => {
		localStorage.removeItem("pharmacy_token");
		localStorage.removeItem("pharmacy_id");
		localStorage.removeItem("pharmacy_shop_name");
		router.push("/pharmacy-login");
	};

	// Format countdown timer until 2 hours expire
	const renderCountdown = (closesAtStr: string) => {
		const closesAt = new Date(closesAtStr).getTime();
		const now = new Date().getTime();
		const diffMs = closesAt - now;

		if (diffMs <= 0) {
			return <span className="text-red-500 font-bold text-xs uppercase">Bidding Closed (Evaluating)</span>;
		}

		const mins = Math.floor(diffMs / (1000 * 60));
		const secs = Math.floor((diffMs % (1000 * 60)) / 1000);

		return (
			<span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-amber-600 bg-amber-50 border border-amber-200/80 px-2.5 py-1 rounded-lg">
				<span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-ping" />
				{mins}m {secs < 10 ? `0${secs}` : secs}s left to bid
			</span>
		);
	};

	// Categorize orders
	const openOrders = orders.filter((o) => o.status === "open");
	const myBidOrders = orders.filter((o) => o.bid_count > 0);
	const wonOrders = orders.filter((o) => o.status === "awarded" && o.winner_shop_name === shopName);

	let displayedOrders = activeTab === "open" ? openOrders : activeTab === "my_bids" ? myBidOrders : wonOrders;

	// Location filter
	if (locationQuery.trim()) {
		const q = locationQuery.toLowerCase().trim();
		displayedOrders = displayedOrders.filter(
			(o) =>
				(o.delivery_address || "").toLowerCase().includes(q) ||
				(o.patient_name || "").toLowerCase().includes(q)
		);
	}

	// Bid filter & sorting
	if (bidFilter === "no_bids") {
		displayedOrders = displayedOrders.filter((o) => o.bid_count === 0);
	} else if (bidFilter === "lowest_bid") {
		displayedOrders = [...displayedOrders].sort((a, b) => (a.lowest_bid ?? 999999) - (b.lowest_bid ?? 999999));
	} else if (bidFilter === "highest_bid") {
		displayedOrders = [...displayedOrders].sort((a, b) => (b.lowest_bid ?? 0) - (a.lowest_bid ?? 0));
	} else if (bidFilter === "closing_soon") {
		displayedOrders = [...displayedOrders].sort((a, b) => new Date(a.bid_closes_at).getTime() - new Date(b.bid_closes_at).getTime());
	}

	return (
		<div className="min-h-screen bg-neutral-50 text-neutral-900 flex flex-col font-sans">
			{/* Navbar */}
			<header className="bg-white border-b border-neutral-200 sticky top-0 z-40 px-3 sm:px-8 py-3 sm:py-4 shadow-2xs">
				<div className="flex items-center justify-between gap-2 max-w-6xl mx-auto">
					<Link href="/" className="flex items-center gap-1.5 font-['Space_Grotesk'] text-base sm:text-lg font-bold tracking-tight shrink-0">
						<span className="relative inline-block h-2 w-2 sm:h-2.5 sm:w-2.5 rounded-full bg-emerald-500">
							<span className="absolute inset-0 rounded-full bg-emerald-500 tv-pulse-dot" />
						</span>
						<span className="text-emerald-600">TRUE</span>
						<span className="text-neutral-900 -ml-1">VOICE</span>
					</Link>

					<div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
						<button
							onClick={() => fetchOrders(token)}
							className="px-2.5 py-1.5 sm:px-3.5 text-[11px] sm:text-xs font-bold text-neutral-600 bg-neutral-100 hover:bg-neutral-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
						>
							Refresh
						</button>
						<button
							onClick={handleLogout}
							className="px-2.5 py-1.5 sm:px-3.5 text-[11px] sm:text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
						>
							Sign Out
						</button>
					</div>
				</div>
			</header>

			{/* Main Container */}
			<main className="flex-1 max-w-6xl w-full mx-auto p-3 sm:p-6 md:p-8">
				{/* Top Stats Banner */}
				<div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 mb-5">
					<div className="bg-white border border-neutral-200 rounded-2xl p-4 sm:p-5 shadow-2xs">
						<span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-neutral-400">Open Delivery Requests</span>
						<div className="text-xl sm:text-3xl font-bold font-['Space_Grotesk'] text-neutral-900 mt-1">
							{openOrders.length}
						</div>
						<p className="text-[11px] sm:text-xs text-neutral-500 mt-0.5">Patients waiting for bids</p>
					</div>

					<div className="bg-white border border-neutral-200 rounded-2xl p-4 sm:p-5 shadow-2xs">
						<span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-neutral-400">My Placed Bids</span>
						<div className="text-xl sm:text-3xl font-bold font-['Space_Grotesk'] text-emerald-600 mt-1">
							{myBidOrders.length}
						</div>
						<p className="text-[11px] sm:text-xs text-neutral-500 mt-0.5">Orders bid by {shopName}</p>
					</div>

					<div className="bg-white border border-neutral-200 rounded-2xl p-4 sm:p-5 shadow-2xs">
						<span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-neutral-400">Orders Won</span>
						<div className="text-xl sm:text-3xl font-bold font-['Space_Grotesk'] text-emerald-700 mt-1">
							{wonOrders.length}
						</div>
						<p className="text-[11px] sm:text-xs text-neutral-500 mt-0.5">Lowest bid winner after 2h</p>
					</div>
				</div>

				{/* Filter Tabs (Segmented Control Pill Bar - Non-Scrollable) */}
				<div className="grid grid-cols-3 gap-1 p-1 bg-neutral-200/70 rounded-2xl mb-6 w-full max-w-xl">
					<button
						onClick={() => setActiveTab("open")}
						className={cn(
							"py-2 px-1 text-[11px] sm:text-xs font-bold uppercase tracking-wider rounded-xl transition-all cursor-pointer text-center truncate",
							activeTab === "open"
								? "bg-neutral-900 text-white shadow-xs"
								: "text-neutral-600 hover:text-neutral-900"
						)}
					>
						<span className="hidden sm:inline">Open Orders ({openOrders.length})</span>
						<span className="sm:hidden">Open ({openOrders.length})</span>
					</button>

					<button
						onClick={() => setActiveTab("my_bids")}
						className={cn(
							"py-2 px-1 text-[11px] sm:text-xs font-bold uppercase tracking-wider rounded-xl transition-all cursor-pointer text-center truncate",
							activeTab === "my_bids"
								? "bg-neutral-900 text-white shadow-xs"
								: "text-neutral-600 hover:text-neutral-900"
						)}
					>
						<span>My Bids ({myBidOrders.length})</span>
					</button>

					<button
						onClick={() => setActiveTab("won")}
						className={cn(
							"py-2 px-1 text-[11px] sm:text-xs font-bold uppercase tracking-wider rounded-xl transition-all cursor-pointer text-center truncate",
							activeTab === "won"
								? "bg-emerald-600 text-white shadow-xs"
								: "text-neutral-600 hover:text-neutral-900"
						)}
					>
						<span className="hidden sm:inline">🏆 Won Orders ({wonOrders.length})</span>
						<span className="sm:hidden">🏆 Won ({wonOrders.length})</span>
					</button>
				</div>

				{/* Filter & Search Bar */}
				<div className="bg-white border border-neutral-200/90 rounded-2xl p-3.5 sm:p-4 mb-6 shadow-2xs space-y-3">
					<div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
						{/* Location Search Input */}
						<div className="relative flex-1">
							<div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-neutral-400 text-xs">
								📍
							</div>
							<input
								type="text"
								value={locationQuery}
								onChange={(e) => setLocationQuery(e.target.value)}
								placeholder="Filter by location or address (e.g. Sector 15, Delhi)..."
								className="w-full rounded-xl border border-neutral-300 bg-neutral-50/50 pl-9 pr-9 py-2 text-xs text-neutral-900 focus:bg-white focus:border-neutral-900 focus:outline-none transition-all placeholder:text-neutral-400"
							/>
							{locationQuery && (
								<button
									type="button"
									onClick={() => setLocationQuery("")}
									className="absolute inset-y-0 right-0 pr-3 flex items-center text-xs font-bold text-neutral-400 hover:text-neutral-700 cursor-pointer"
								>
									✕
								</button>
							)}
						</div>

						{/* Bid Filter Dropdown */}
						<div className="flex items-center gap-2 shrink-0">
							<span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 hidden sm:inline">
								Filter Bids:
							</span>
							<select
								value={bidFilter}
								onChange={(e) => setBidFilter(e.target.value as any)}
								className="w-full sm:w-auto rounded-xl border border-neutral-300 bg-neutral-50 px-3 py-2 text-xs font-bold text-neutral-800 focus:bg-white focus:border-neutral-900 focus:outline-none cursor-pointer"
							>
								<option value="all">🔍 All Bids &amp; Orders</option>
								<option value="lowest_bid">🏷️ Lowest Bid First</option>
								<option value="highest_bid">💰 Highest Bid First</option>
								<option value="closing_soon">⏱️ Closing Soonest</option>
								<option value="no_bids">⚡ No Bids Yet (0 Bids)</option>
							</select>
						</div>
					</div>

					{/* Active Filter Badges */}
					{(locationQuery || bidFilter !== "all") && (
						<div className="flex items-center gap-2 pt-2 border-t border-neutral-100 text-xs flex-wrap">
							<span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">Active Filters:</span>
							{locationQuery && (
								<span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold">
									📍 "{locationQuery}"
									<button onClick={() => setLocationQuery("")} className="hover:text-emerald-950 font-bold ml-1">✕</button>
								</span>
							)}
							{bidFilter !== "all" && (
								<span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-orange-50 border border-orange-200 text-orange-800 text-[10px] font-bold">
									🏷️ {bidFilter.replace("_", " ").toUpperCase()}
									<button onClick={() => setBidFilter("all")} className="hover:text-orange-950 font-bold ml-1">✕</button>
								</span>
							)}
							<button
								onClick={() => { setLocationQuery(""); setBidFilter("all"); }}
								className="text-[10px] font-bold text-neutral-500 hover:text-neutral-900 underline ml-auto cursor-pointer"
							>
								Reset Filters
							</button>
						</div>
					)}
				</div>

				{/* Order List */}
				{loading ? (
					<div className="py-20 text-center text-sm font-semibold text-neutral-400">Loading delivery requests...</div>
				) : displayedOrders.length === 0 ? (
					<div className="bg-white border border-neutral-200/90 rounded-2xl py-16 sm:py-24 px-6 sm:px-12 text-center shadow-2xs">
						<div className="w-16 h-16 rounded-full bg-neutral-100 border border-neutral-200/60 text-neutral-500 flex items-center justify-center mx-auto mb-4 text-2xl shadow-2xs">
							📦
						</div>
						<h3 className="text-lg font-bold text-neutral-900 font-['Space_Grotesk']">No orders found</h3>
						<p className="text-sm text-neutral-500 mt-2 max-w-md mx-auto leading-relaxed">
							{activeTab === "open"
								? "There are currently no open patient medicine delivery requests in the network."
								: activeTab === "my_bids"
								? "You haven't placed a bid on any active delivery orders yet."
								: "No orders won yet. Bids are evaluated 2 hours after patient order creation."}
						</p>
					</div>
				) : (
					<div className="grid grid-cols-1 gap-4">
						{displayedOrders.map((order) => (
							<div
								key={order.id}
								className="bg-white border border-neutral-200 rounded-2xl p-5 sm:p-6 shadow-2xs hover:shadow-xs transition-shadow"
							>
								<div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-100 pb-4 mb-4">
									<div>
										<div className="flex items-center gap-2">
											<span className="text-xs font-bold uppercase tracking-wider text-emerald-600 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200/60">
												{order.supply_days} Days Supply
											</span>
											<span className="text-xs text-neutral-400">·</span>
											<span className="text-xs font-medium text-neutral-600">Patient: <strong className="text-neutral-900">{order.patient_name}</strong></span>
										</div>
										<h4 className="text-sm font-semibold text-neutral-700 mt-1">
											Delivery Address: <span className="text-neutral-900">{order.delivery_address}</span> (Ph: {order.phone})
										</h4>
									</div>

									<div className="flex flex-col items-start sm:items-end gap-1 shrink-0">
										{order.status === "open" && renderCountdown(order.bid_closes_at)}
										{order.status === "awarded" && (
											<span className="text-xs font-bold uppercase tracking-wider text-emerald-700 bg-emerald-100 px-3 py-1 rounded-lg">
												Awarded to: {order.winner_shop_name || "Lowest Bidder"}
											</span>
										)}
									</div>
								</div>

								{/* Medicines Requested */}
								<div className="mb-4">
									<h5 className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 mb-2">
										Medicines Requested ({order.items.length})
									</h5>
									<div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
										{order.items.map((item, idx) => (
											<div key={idx} className="bg-neutral-50 border border-neutral-200/80 rounded-xl p-3 text-xs">
												<div className="font-bold text-neutral-900">{item.medicine_name}</div>
												{item.generic_name && (
													<div className="text-[11px] text-neutral-500 italic">Gen: {item.generic_name}</div>
												)}
												<div className="mt-1 flex items-center justify-between text-[11px] text-neutral-600">
													<span>{item.dose} {item.frequency}</span>
													<span className="font-bold text-emerald-600 bg-white px-2 py-0.5 rounded border border-neutral-200">
														Qty: {item.quantity}
													</span>
												</div>
											</div>
										))}
									</div>
								</div>

								{/* Bidding Summary & Actions */}
								<div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-neutral-100">
									<div className="flex items-center gap-4 text-xs text-neutral-600">
										<div>
											<span className="text-neutral-400">Total Bids:</span>{" "}
											<strong className="text-neutral-900">{order.bid_count}</strong>
										</div>
										{order.lowest_bid != null && (
											<div>
												<span className="text-neutral-400">Current Lowest Bid:</span>{" "}
												<strong className="text-emerald-600">₹{order.lowest_bid.toFixed(2)}</strong>
											</div>
										)}
									</div>

									{order.status === "open" && (
										<button
											onClick={() => openBiddingModal(order)}
											className="rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white px-5 py-2.5 text-xs font-bold uppercase tracking-wider transition-colors shadow-xs cursor-pointer shrink-0"
										>
											{order.bid_count > 0 ? "Submit / Edit Bid" : "Place Lowest Bid"}
										</button>
									)}
								</div>
							</div>
						))}
					</div>
				)}
			</main>

			{/* Bidding Modal */}
			{selectedOrder && (
				<div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/50 backdrop-blur-xs">
					<div className="bg-white border border-neutral-200 rounded-2xl max-w-lg w-full p-6 shadow-xl relative animate-in fade-in zoom-in-95 duration-150">
						<div className="flex items-center justify-between border-b border-neutral-100 pb-3 mb-4">
							<div>
								<h3 className="text-base font-bold font-['Space_Grotesk'] text-neutral-900">
									Place Delivery Bid
								</h3>
								<p className="text-xs text-neutral-500">
									Patient: {selectedOrder.patient_name} ({selectedOrder.supply_days} days supply)
								</p>
							</div>
							<button
								onClick={() => setSelectedOrder(null)}
								className="text-neutral-400 hover:text-neutral-700 text-xl font-bold p-1 cursor-pointer"
							>
								✕
							</button>
						</div>

						{bidError && (
							<div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-600 rounded-xl text-xs font-semibold">
								{bidError}
							</div>
						)}

						{bidSuccess && (
							<div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl text-xs font-semibold text-center">
								✓ Bid placed successfully! Winner will be declared after 2 hours.
							</div>
						)}

						<form onSubmit={handlePlaceBid} className="space-y-4">
							<div className="grid grid-cols-2 gap-3">
								<div>
									<label className="block text-[10px] font-bold tracking-wider uppercase text-neutral-500 mb-1">
										Total Medicine Cost (₹) *
									</label>
									<input
										type="number"
										step="0.01"
										required
										value={medicineCost}
										onChange={(e) => setMedicineCost(e.target.value)}
										className="w-full rounded-xl border border-neutral-300 bg-neutral-50/50 px-3.5 py-2.5 text-sm text-neutral-900 focus:bg-white focus:border-neutral-900 focus:outline-none transition-all"
										placeholder="e.g. 450.00"
									/>
								</div>
								<div>
									<label className="block text-[10px] font-bold tracking-wider uppercase text-neutral-500 mb-1">
										Delivery Fee (₹) *
									</label>
									<input
										type="number"
										step="0.01"
										required
										value={deliveryCost}
										onChange={(e) => setDeliveryCost(e.target.value)}
										className="w-full rounded-xl border border-neutral-300 bg-neutral-50/50 px-3.5 py-2.5 text-sm text-neutral-900 focus:bg-white focus:border-neutral-900 focus:outline-none transition-all"
										placeholder="e.g. 50.00"
									/>
								</div>
							</div>

							<div className="bg-emerald-50/70 border border-emerald-200/80 rounded-xl p-3 flex items-center justify-between text-xs">
								<span className="font-bold text-neutral-700 uppercase tracking-wider text-[11px]">Total Bid Amount:</span>
								<span className="text-lg font-bold font-['Space_Grotesk'] text-emerald-700">
									₹{((parseFloat(medicineCost) || 0) + (parseFloat(deliveryCost) || 0)).toFixed(2)}
								</span>
							</div>

							<div>
								<label className="block text-[10px] font-bold tracking-wider uppercase text-neutral-500 mb-1">
									Optional Notes / Delivery Details
								</label>
								<textarea
									value={bidNotes}
									onChange={(e) => setBidNotes(e.target.value)}
									rows={2}
									className="w-full rounded-xl border border-neutral-300 bg-neutral-50/50 px-3.5 py-2.5 text-sm text-neutral-900 focus:bg-white focus:border-neutral-900 focus:outline-none transition-all"
									placeholder="e.g. Authentic Jan Aushadhi generic medicines included. Same day delivery."
								/>
							</div>

							{bidsForOrder.length > 0 && (
								<div className="pt-2 border-t border-neutral-100">
									<h4 className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 mb-2">
										Existing Bids on Order ({bidsForOrder.length})
									</h4>
									<div className="max-h-28 overflow-y-auto space-y-1.5 pr-1">
										{bidsForOrder.map((b) => (
											<div
												key={b.id}
												className={cn(
													"p-2 rounded-lg text-xs flex items-center justify-between",
													b.is_my_bid ? "bg-emerald-100/60 font-bold border border-emerald-300" : "bg-neutral-100"
												)}
											>
												<span>{b.shop_name} {b.is_my_bid && "(Your Bid)"}</span>
												<span className="font-mono font-bold text-neutral-800">₹{b.total_cost.toFixed(2)}</span>
											</div>
										))}
									</div>
								</div>
							)}

							<div className="flex items-center justify-end gap-2 pt-2">
								<button
									type="button"
									onClick={() => setSelectedOrder(null)}
									className="px-4 py-2.5 text-xs font-bold text-neutral-600 hover:bg-neutral-100 rounded-xl transition-colors cursor-pointer"
								>
									Cancel
								</button>
								<button
									type="submit"
									disabled={submittingBid}
									className="px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors shadow-xs cursor-pointer disabled:bg-neutral-300"
								>
									{submittingBid ? "Submitting..." : "Confirm & Submit Bid"}
								</button>
							</div>
						</form>
					</div>
				</div>
			)}
		</div>
	);
}
