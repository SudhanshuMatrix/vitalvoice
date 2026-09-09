"use client";

import React, { useEffect, useState } from "react";

export type VideoParamDetail = {
  value: string;
  observation?: string;
};

export type AnalysisResult = {
  id: string;
  consultation_id: string;
  overall_status: "Healthy / Stable" | "Attention Recommended" | string;
  summary: string;
  recommendation: string;
  video_analysis: {
    facial_expression?: VideoParamDetail | string;
    visible_discomfort?: VideoParamDetail | string;
    engagement?: VideoParamDetail | string;
    posture?: VideoParamDetail | string;
    movement?: VideoParamDetail | string;
    face_visibility?: VideoParamDetail | string;
    temporal_changes?: VideoParamDetail | string;
    overall_assessment?: string;
  };
  voice_analysis: {
    description?: string;
    arousal?: number;
    valence?: number;
    dominance?: number;
    energy?: number;
    speaking_rate?: number;
    pitch?: number;
    pause_ratio?: number;
  };
  created_at?: string;
};

interface ConsultationAnalysisModalProps {
  isOpen: boolean;
  roomId: string;
  onClose: () => void;
}

const STEPS = [
  "Reviewing consultation context",
  "Assessing voice patterns",
  "Assessing visual presentation",
  "Checking health timeline",
  "Generating health summary",
];

export default function ConsultationAnalysisModal({
  isOpen,
  roomId,
  onClose,
}: ConsultationAnalysisModalProps) {
  const [currentStep, setCurrentStep] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<AnalysisResult | null>(null);

  const runAnalysis = async () => {
    setLoading(true);
    setError(null);
    setCurrentStep(0);

    const interval = setInterval(() => {
      setCurrentStep((prev) => {
        if (prev < STEPS.length - 1) return prev + 1;
        clearInterval(interval);
        return prev;
      });
    }, 450);

    try {
      const res = await fetch(`/consultations/${encodeURIComponent(roomId)}/demo-analysis`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      if (!res.ok) {
        throw new Error(`Analysis generation failed (${res.status})`);
      }

      const json = (await res.json()) as AnalysisResult;

      setTimeout(() => {
        clearInterval(interval);
        setCurrentStep(STEPS.length);
        setData(json);
        setLoading(false);
      }, 2000);
    } catch (e: any) {
      clearInterval(interval);
      console.error("[Demo Analysis Error]", e);
      setError(e.message || "Consultation analysis could not be completed.");
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && roomId) {
      runAnalysis();
    }
  }, [isOpen, roomId]);

  if (!isOpen) return null;

  const isHealthy = data?.overall_status?.includes("Healthy");

  const getValue = (val: VideoParamDetail | string | undefined): string => {
    if (!val) return "N/A";
    if (typeof val === "string") return val;
    return val.value || "N/A";
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
      <div className="w-full max-w-2xl bg-neutral-900 border border-white/10 rounded-2xl shadow-2xl overflow-hidden text-white flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-black/40">
          <div className="flex items-center gap-2.5">
            <span className="h-2.5 w-2.5 rounded-full bg-orange-500 tv-pulse-dot" />
            <span className="font-['Space_Grotesk'] text-sm font-bold tracking-wider uppercase text-neutral-200">
              VITALVOICE AI
            </span>
          </div>
          <span className="text-xs font-mono text-neutral-400">
            Room: <span className="text-orange-400">{roomId}</span>
          </span>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {/* PROCESSING STATE */}
          {loading && (
            <div className="py-8 space-y-6 text-center">
              <div>
                <h3 className="text-xl font-bold font-['Space_Grotesk'] text-white">
                  Analyzing Consultation
                </h3>
                <p className="text-xs text-neutral-400 mt-1">
                  VITALVOICE AI is generating multi-modal consultation insights...
                </p>
              </div>

              <div className="max-w-md mx-auto space-y-3 text-left bg-black/30 p-5 rounded-xl border border-white/5">
                {STEPS.map((stepText, idx) => {
                  const isDone = idx < currentStep;
                  const isCurrent = idx === currentStep;

                  return (
                    <div key={idx} className="flex items-center gap-3 text-xs font-mono">
                      <span className="w-5 h-5 rounded-full flex items-center justify-center shrink-0">
                        {isDone ? (
                          <span className="text-emerald-400 font-bold">✓</span>
                        ) : isCurrent ? (
                          <span className="w-3 h-3 rounded-full border-2 border-orange-400 border-t-transparent animate-spin" />
                        ) : (
                          <span className="w-1.5 h-1.5 rounded-full bg-neutral-700" />
                        )}
                      </span>
                      <span
                        className={
                          isDone
                            ? "text-emerald-300 font-medium"
                            : isCurrent
                            ? "text-orange-400 font-semibold animate-pulse"
                            : "text-neutral-600"
                        }
                      >
                        {stepText}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ERROR STATE */}
          {!loading && error && (
            <div className="py-8 text-center space-y-4">
              <div className="inline-flex p-3 rounded-full bg-red-500/10 border border-red-500/30 text-red-400">
                <svg className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <div>
                <h3 className="text-base font-bold text-red-400">
                  Consultation analysis could not be completed.
                </h3>
                <p className="text-xs font-mono text-neutral-400 mt-1 max-w-sm mx-auto">{error}</p>
              </div>
              <button
                type="button"
                onClick={runAnalysis}
                className="px-5 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-400 text-black text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
              >
                Retry Analysis
              </button>
            </div>
          )}

          {/* RESULT READY STATE */}
          {!loading && !error && data && (
            <div className="space-y-6 animate-fadeIn">
              {/* Ready Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-white/10 gap-3">
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-widest text-emerald-400 font-bold block mb-1">
                    ✓ Consultation Analysis Ready
                  </span>
                  <h2 className="text-xl font-bold font-['Space_Grotesk'] text-white">
                    VITALVOICE AI Consultation Analysis
                  </h2>
                </div>
                <div
                  className={`px-3 py-1.5 rounded-full border text-xs font-bold uppercase tracking-wider self-start sm:self-center ${
                    isHealthy
                      ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                      : "bg-amber-500/10 border-amber-500/30 text-amber-400"
                  }`}
                >
                  {data.overall_status}
                </div>
              </div>

              {/* AI Summary */}
              <div className="bg-white/5 border border-white/10 rounded-xl p-4 space-y-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-orange-400 font-mono">
                  AI Consultation Summary
                </span>
                <p className="text-sm text-neutral-200 leading-relaxed font-sans">
                  {data.summary}
                </p>
              </div>

              {/* 8 Primary Video Parameters Table */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-400 font-mono mb-3">
                  Video Analysis Parameters (8 Primary)
                </h4>
                <div className="border border-white/10 rounded-xl overflow-hidden bg-black/40 text-xs">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-white/10 bg-white/5 text-[10px] font-mono uppercase text-neutral-400">
                        <th className="py-2.5 px-4">Parameter</th>
                        <th className="py-2.5 px-4 text-right">Result</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5 font-sans">
                      <tr>
                        <td className="py-2 px-4 text-neutral-300">Facial Expression</td>
                        <td className="py-2 px-4 text-right font-medium text-white">{getValue(data.video_analysis?.facial_expression)}</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-4 text-neutral-300">Visible Discomfort</td>
                        <td className="py-2 px-4 text-right font-medium text-white">{getValue(data.video_analysis?.visible_discomfort)}</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-4 text-neutral-300">Engagement</td>
                        <td className="py-2 px-4 text-right font-medium text-white">{getValue(data.video_analysis?.engagement)}</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-4 text-neutral-300">Posture</td>
                        <td className="py-2 px-4 text-right font-medium text-white">{getValue(data.video_analysis?.posture)}</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-4 text-neutral-300">Movement</td>
                        <td className="py-2 px-4 text-right font-medium text-white">{getValue(data.video_analysis?.movement)}</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-4 text-neutral-300">Face Visibility</td>
                        <td className="py-2 px-4 text-right font-medium text-white">{getValue(data.video_analysis?.face_visibility)}</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-4 text-neutral-300">Temporal Changes</td>
                        <td className="py-2 px-4 text-right font-medium text-white">{getValue(data.video_analysis?.temporal_changes)}</td>
                      </tr>
                      <tr className="bg-white/5 font-semibold">
                        <td className="py-2.5 px-4 text-orange-400">Overall Video Assessment</td>
                        <td className="py-2.5 px-4 text-right text-orange-400">
                          {data.video_analysis?.overall_assessment || data.overall_status}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Voice Biomarkers Summary */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-400 font-mono mb-2">
                  Voice Biomarker Analysis
                </h4>
                <p className="text-xs text-neutral-300 mb-3 italic">
                  "{data.voice_analysis?.description || "Voice characteristics remained generally stable."}"
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs font-mono">
                  <div className="bg-white/5 border border-white/10 p-2 rounded-lg">
                    <span className="text-[9px] text-neutral-500 uppercase block">Energy</span>
                    <span className="font-bold text-orange-400">{data.voice_analysis?.energy ?? 0.78}</span>
                  </div>
                  <div className="bg-white/5 border border-white/10 p-2 rounded-lg">
                    <span className="text-[9px] text-neutral-500 uppercase block">Pitch</span>
                    <span className="font-bold text-orange-400">{data.voice_analysis?.pitch ?? 182.5} Hz</span>
                  </div>
                  <div className="bg-white/5 border border-white/10 p-2 rounded-lg">
                    <span className="text-[9px] text-neutral-500 uppercase block">Rate</span>
                    <span className="font-bold text-orange-400">{data.voice_analysis?.speaking_rate ?? 3.6} w/s</span>
                  </div>
                  <div className="bg-white/5 border border-white/10 p-2 rounded-lg">
                    <span className="text-[9px] text-neutral-500 uppercase block">Arousal</span>
                    <span className="font-bold text-orange-400">{data.voice_analysis?.arousal ?? 0.42}</span>
                  </div>
                </div>
              </div>

              {/* Recommendation */}
              <div className="bg-orange-500/10 border border-orange-500/20 rounded-xl p-3.5 text-xs text-orange-300 font-medium">
                <span className="font-bold uppercase tracking-wider block mb-0.5 font-mono text-[10px]">
                  Recommendation
                </span>
                {data.recommendation}
              </div>

              {/* Clinical Review Disclaimer */}
              <div className="p-3 bg-neutral-950 border border-white/5 rounded-xl text-[10px] text-neutral-400 leading-relaxed font-mono">
                ℹ️ <span className="font-bold">Clinical Disclaimer:</span> AI-generated information is intended to support clinical review and is not a substitute for professional medical judgment.
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-white/10 bg-black/40 flex justify-between items-center">
          <span className="text-[10px] font-mono text-neutral-500">
            Analysis saved to Patient Timeline
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-white text-black font-bold text-xs hover:bg-neutral-200 transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
