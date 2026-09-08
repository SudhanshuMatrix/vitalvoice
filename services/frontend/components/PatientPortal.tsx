"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { BACKEND_HTTP } from "@/lib/types";
import { cn } from "@/lib/utils";

import MedicineDeliveryModal from "./MedicineDeliveryModal";

interface HistoryRecord {
  id: string;
  condition_category: string;
  patient_name: string;
  patient_token: string;
  last_update: string;
  active_call_room_id?: string;
  triage_level?: string;
}

interface DeliveryOrder {
  id: string;
  patient_name: string;
  delivery_address: string;
  supply_days: number;
  status: string;
  bid_closes_at: string;
  bid_count: number;
  lowest_bid?: number;
  winner_shop_name?: string;
}

interface PatientPortalProps {
  id?: string;
  standalone?: boolean;
}

export default function PatientPortal({ id = "patient-portal", standalone = false }: PatientPortalProps) {
  const [rawAadhaar, setRawAadhaar] = useState("");
  const [step, setStep] = useState<"input" | "otp" | "verified">("input");
  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [histories, setHistories] = useState<HistoryRecord[]>([]);
  const [patientName, setPatientName] = useState<string>("");
  const [deliveryModalHist, setDeliveryModalHist] = useState<HistoryRecord | null>(null);
  const [patientOrders, setPatientOrders] = useState<DeliveryOrder[]>([]);

  // Check saved session on mount
  useEffect(() => {
    const savedAadhaar = localStorage.getItem("truevoice_patient_aadhaar");
    const savedHistories = localStorage.getItem("truevoice_patient_histories");
    if (savedAadhaar && savedHistories) {
      try {
        const parsed = JSON.parse(savedHistories);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setRawAadhaar(savedAadhaar);
          setHistories(parsed);
          setPatientName(parsed[0]?.patient_name || "Patient");
          setStep("verified");
          fetchPatientOrders(parsed[0]?.patient_token);
        }
      } catch (e) {
        localStorage.removeItem("truevoice_patient_aadhaar");
        localStorage.removeItem("truevoice_patient_histories");
      }
    }
  }, []);

  const fetchPatientOrders = async (pToken?: string) => {
    const tokenToUse = pToken || histories[0]?.patient_token;
    if (!tokenToUse) return;
    try {
      const res = await fetch(`${BACKEND_HTTP}/api/medicine-orders?patient_token=${tokenToUse}`);
      if (res.ok) {
        const data = await res.json();
        setPatientOrders(data || []);
      }
    } catch (e) {
      // ignore
    }
  };

  const formatAadhaar = (val: string) => {
    const digits = val.replace(/\D/g, "").slice(0, 12);
    const parts = [];
    for (let i = 0; i < digits.length; i += 4) {
      parts.push(digits.slice(i, i + 4));
    }
    return parts.join(" ");
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const clean = e.target.value.replace(/\D/g, "").slice(0, 12);
    setRawAadhaar(clean);
    setError(null);
  };

  const handleDemoSelect = (num: string) => {
    setRawAadhaar(num);
    setError(null);
  };

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rawAadhaar.length !== 12) {
      setError("Please enter a valid 12-digit Aadhaar number");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`${BACKEND_HTTP}/api/auth/aadhaar-login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aadhaar_id: rawAadhaar }),
      });

      if (!res.ok) {
        throw new Error("Unable to connect to patient registry server");
      }
      const data: HistoryRecord[] = await res.json();
      if (!data || data.length === 0) {
        throw new Error("No medical records or pre-screening profiles found for this Aadhaar ID.");
      }

      setHistories(data);
      setPatientName(data[0]?.patient_name || "Patient");
      setStep("otp");
      setOtp("123456");
    } catch (err: any) {
      setError(err.message || "Failed to process Aadhaar authentication");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = (e: React.FormEvent) => {
    e.preventDefault();
    if (otp.length < 4) {
      setError("Please enter the 6-digit OTP code");
      return;
    }

    localStorage.setItem("truevoice_patient_aadhaar", rawAadhaar);
    localStorage.setItem("truevoice_patient_histories", JSON.stringify(histories));
    setStep("verified");
  };

  const handleLogout = () => {
    localStorage.removeItem("truevoice_patient_aadhaar");
    localStorage.removeItem("truevoice_patient_histories");
    setRawAadhaar("");
    setHistories([]);
    setStep("input");
    setOtp("");
    setError(null);
  };

  const getTriageBadge = (level?: string) => {
    switch (level?.toUpperCase()) {
      case "RED":
        return <span className="px-2 py-0.5 text-[9px] font-bold rounded-full bg-red-100 text-red-700 border border-red-200">RED - Urgent</span>;
      case "YELLOW":
        return <span className="px-2 py-0.5 text-[9px] font-bold rounded-full bg-amber-100 text-amber-700 border border-amber-200">YELLOW - Priority</span>;
      default:
        return <span className="px-2 py-0.5 text-[9px] font-bold rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200">GREEN - Stable</span>;
    }
  };

  return (
    <section id={id} className={`w-full ${standalone ? "py-2 sm:py-6" : "py-12 border-t border-neutral-100 bg-neutral-50/50"}`}>
      <div className="max-w-xl mx-auto px-2 sm:px-4">
        <div className="bg-white border border-neutral-200/90 rounded-2xl p-5 sm:p-7 shadow-sm relative overflow-hidden">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 sm:pb-5 border-b border-neutral-100 mb-5 gap-3">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl bg-orange-50 border border-orange-200 flex items-center justify-center shrink-0">
                <svg className="w-5 h-5 text-orange-600" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V8a2 2 0 00-2-2h-5m-4 0V5a2 2 0 114 0v1m-4 0a2 2 0 104 0m-5 8a2 2 0 100-4 2 2 0 000 4zm0 0c1.306 0 2.417.835 2.83 2M9 14a3.001 3.001 0 00-2.83 2M15 11h3m-3 4h2" />
                </svg>
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base sm:text-lg font-bold font-['Space_Grotesk'] text-neutral-900">
                    Patient Aadhaar Portal
                  </h3>
                  <span className="px-2 py-0.5 text-[9px] font-mono uppercase tracking-wider font-bold rounded bg-orange-100 text-orange-700 whitespace-nowrap">
                    ABHA / UIDAI
                  </span>
                </div>
                <p className="text-[11px] sm:text-xs text-neutral-500 mt-0.5">
                  Secure health access & digital pre-screening records
                </p>
              </div>
            </div>
            {step === "verified" && (
              <button
                onClick={handleLogout}
                className="text-xs font-semibold text-neutral-400 hover:text-red-600 transition-colors px-2 py-1 rounded hover:bg-neutral-100 cursor-pointer self-start sm:self-center"
              >
                Sign Out
              </button>
            )}
          </div>

          {/* STEP 1: Enter Aadhaar */}
          {step === "input" && (
            <form onSubmit={handleRequestOtp} className="space-y-4">
              <div>
                <label className="block text-[10px] sm:text-xs font-bold text-neutral-700 uppercase tracking-wider mb-1.5">
                  Enter 12-Digit Aadhaar / Unique ID
                </label>
                <div className="relative flex items-center">
                  <input
                    type="text"
                    required
                    value={formatAadhaar(rawAadhaar)}
                    onChange={handleInputChange}
                    placeholder="XXXX XXXX XXXX"
                    className="w-full rounded-xl border border-neutral-300 pl-3.5 pr-16 py-3 text-sm sm:text-base font-mono tracking-wider bg-neutral-50/50 focus:bg-white focus:border-neutral-900 focus:outline-none transition-all"
                  />
                  <div className="absolute right-3 text-xs font-mono font-bold text-neutral-400 pointer-events-none select-none">
                    {rawAadhaar.length} / 12
                  </div>
                </div>
              </div>

              {/* Demo Aadhaar Chips */}
              <div className="bg-neutral-50 p-3 rounded-xl border border-neutral-100 space-y-1.5">
                <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block">
                  Demo Test Aadhaar IDs:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {["123456789012", "987654321098", "555566667777"].map((demoId) => (
                    <button
                      key={demoId}
                      type="button"
                      onClick={() => handleDemoSelect(demoId)}
                      className="px-2.5 py-1 text-[11px] font-mono rounded-lg bg-white border border-neutral-200 text-neutral-800 hover:border-orange-500 hover:text-orange-600 transition-all shadow-2xs cursor-pointer"
                    >
                      {formatAadhaar(demoId)}
                    </button>
                  ))}
                </div>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-600 flex items-center gap-2">
                  <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading || rawAadhaar.length !== 12}
                className={cn(
                  "w-full rounded-xl py-3 text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-2",
                  rawAadhaar.length === 12
                    ? "bg-orange-500 hover:bg-orange-400 text-black shadow-md cursor-pointer"
                    : "bg-neutral-200 text-neutral-500 cursor-not-allowed border border-neutral-300"
                )}
              >
                {loading ? (
                  <>
                    <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                    <span>Authenticating with UIDAI...</span>
                  </>
                ) : (
                  <>
                    <span>Proceed to Verify & Retrieve Records</span>
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3" />
                    </svg>
                  </>
                )}
              </button>
            </form>
          )}

          {/* STEP 2: Enter OTP */}
          {step === "otp" && (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="bg-amber-50/60 border border-amber-200/80 rounded-xl p-3 text-xs text-amber-900 flex items-start gap-2">
                <svg className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 18h.01M12 6v6m-7.071 9h14.142a2 2 0 001.732-3L13.732 4a2 2 0 00-3.464 0L3.34 18a2 2 0 001.732 3z" />
                </svg>
                <div>
                  <span className="font-bold">Aadhaar OTP sent!</span> Simulated OTP sent to mobile linked with Aadhaar <span className="font-mono font-bold">XXXX-XXXX-{rawAadhaar.slice(-4)}</span>.
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-700 uppercase tracking-wider mb-1.5">
                  Enter 6-Digit OTP Code
                </label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                  placeholder="123456"
                  className="w-full rounded-xl border border-neutral-300 px-4 py-3 text-center text-xl font-mono tracking-[0.4em] bg-neutral-50/50 focus:bg-white focus:border-neutral-900 focus:outline-none transition-all"
                />
                <p className="text-[10px] text-neutral-400 text-center mt-1">
                  Demo code <span className="font-mono font-bold text-neutral-600">123456</span> pre-filled for convenience
                </p>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-600">
                  {error}
                </div>
              )}

              <div className="flex gap-2 sm:gap-3">
                <button
                  type="button"
                  onClick={() => setStep("input")}
                  className="flex-1 rounded-xl border border-neutral-300 py-3 text-xs font-bold uppercase tracking-wider hover:bg-neutral-50 transition-all text-neutral-700 cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="submit"
                  className="flex-1 rounded-xl bg-neutral-950 text-white py-3 text-xs font-bold uppercase tracking-wider hover:bg-neutral-800 transition-all cursor-pointer shadow-sm"
                >
                  Verify & Access
                </button>
              </div>
            </form>
          )}

          {/* STEP 3: Logged In Dashboard */}
          {step === "verified" && (
            <div className="space-y-5">
              <div className="flex items-center justify-between p-3.5 rounded-xl bg-emerald-50/50 border border-emerald-200">
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-full bg-emerald-100 border border-emerald-300 flex items-center justify-center text-emerald-700 font-bold text-sm">
                    {patientName.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-neutral-900">{patientName}</h4>
                    <p className="text-[11px] font-mono text-neutral-500">
                      Aadhaar: XXXX-XXXX-{rawAadhaar.slice(-4)}
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 text-[9px] font-bold rounded-full bg-emerald-600 text-white uppercase tracking-wider">
                  Verified Patient
                </span>
              </div>

              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-500 mb-3">
                  Your Pre-Screening & Health Records ({histories.length})
                </h4>
                <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                  {histories.map((hist) => (
                    <div
                      key={hist.id}
                      className="p-3.5 rounded-xl border border-neutral-200/90 bg-white hover:border-orange-500/60 hover:shadow-xs transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-neutral-900">
                            {hist.patient_name}
                          </span>
                          {getTriageBadge(hist.triage_level)}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-neutral-500">
                          <span className="font-mono uppercase font-semibold text-neutral-700 bg-neutral-100 px-2 py-0.5 rounded">
                            {hist.condition_category}
                          </span>
                          <span>•</span>
                          <span>
                            Updated: {new Date(hist.last_update).toLocaleDateString("en-IN", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            })}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        {hist.active_call_room_id && (
                          <Link
                            href={`/online/patient/${hist.active_call_room_id}`}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
                          >
                            <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
                            <span>Join Live Room</span>
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeliveryModalHist(hist)}
                          className="px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold transition-colors flex items-center gap-1 cursor-pointer shadow-2xs"
                        >
                          <span>🚚 Order Delivery</span>
                        </button>
                        <Link
                          href={`/pre-screening/${hist.patient_token}`}
                          className="px-3 py-1.5 rounded-lg bg-neutral-950 hover:bg-neutral-800 text-white text-xs font-bold transition-colors flex items-center gap-1"
                        >
                          <span>View History</span>
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                          </svg>
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Medicine Home Delivery Track Orders Section */}
              {patientOrders.length > 0 && (
                <div className="pt-4 border-t border-neutral-200">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-500 mb-3 flex items-center gap-2">
                    <span>🚚 Your Medicine Home Delivery Orders ({patientOrders.length})</span>
                  </h4>
                  <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
                    {patientOrders.map((ord) => (
                      <div
                        key={ord.id}
                        className="p-3.5 rounded-xl border border-neutral-200 bg-neutral-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-neutral-900">{ord.supply_days} Days Supply</span>
                            <span className="text-neutral-400">·</span>
                            <span className="text-neutral-600">{ord.delivery_address}</span>
                          </div>
                          <div className="text-[11px] text-neutral-500 mt-0.5">
                            {ord.bid_count} shop bid(s) received
                            {ord.lowest_bid != null && (
                              <span className="ml-2 font-bold text-emerald-600">
                                Lowest Bid: ₹{ord.lowest_bid.toFixed(2)}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="shrink-0">
                          {ord.status === "open" ? (
                            <span className="px-2.5 py-1 text-[10px] font-bold rounded-lg bg-amber-100 text-amber-800 border border-amber-300">
                              ⏱️ Bidding Active (2h window)
                            </span>
                          ) : ord.status === "awarded" ? (
                            <span className="px-2.5 py-1 text-[10px] font-bold rounded-lg bg-emerald-100 text-emerald-800 border border-emerald-300">
                              ✓ Won by: {ord.winner_shop_name || "Lowest Bid Shop"}
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 text-[10px] font-bold rounded-lg bg-neutral-200 text-neutral-700">
                              {ord.status}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Delivery Request Modal */}
          {deliveryModalHist && (
            <MedicineDeliveryModal
              historyId={deliveryModalHist.id}
              patientToken={deliveryModalHist.patient_token}
              patientName={deliveryModalHist.patient_name}
              onClose={() => setDeliveryModalHist(null)}
              onSuccess={() => {
                fetchPatientOrders(deliveryModalHist.patient_token);
              }}
            />
          )}
        </div>
      </div>
    </section>
  );
}
