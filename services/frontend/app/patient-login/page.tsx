"use client";

import React from "react";
import Link from "next/link";
import { DotPattern } from "@/components/ui/dot-pattern";
import { cn } from "@/lib/utils";
import PatientPortal from "@/components/PatientPortal";

export default function StandalonePatientLogin() {
  return (
    <div className="min-h-screen bg-white text-neutral-900 flex flex-col justify-between relative overflow-hidden">
      {/* Background Dot Pattern */}
      <DotPattern
        className={cn(
          "[mask-image:radial-gradient(ellipse_at_center,white_40%,transparent_80%)]",
          "text-neutral-200/60"
        )}
        width={22}
        height={22}
        cr={0.9}
      />

      {/* Navigation Header */}
      <header className="sticky top-0 z-50 flex items-center justify-between px-6 md:px-10 py-5 border-b border-neutral-100 bg-white/80 backdrop-blur-md">
        <Link
          href="/"
          className="flex items-center gap-2 font-['Space_Grotesk'] text-[17px] font-bold tracking-tight"
        >
          <img
            src="/images/logo/logo.jpeg"
            alt="TrueVoice Logo"
            className="h-6 w-6 rounded object-cover shrink-0"
          />
          <span className="text-orange-500 ml-1">TRUE</span>
          <span className="text-neutral-900 -ml-1">VOICE</span>
        </Link>
        <div className="flex items-center gap-4 text-xs font-bold uppercase tracking-wider">
          <Link href="/" className="text-neutral-500 hover:text-neutral-900 transition-colors">
            Home
          </Link>
          <Link href="/login" className="text-neutral-500 hover:text-neutral-900 transition-colors">
            Doctor Login
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex flex-col items-center justify-center p-4 sm:p-6 relative z-10">
        <div className="w-full max-w-xl">
          <PatientPortal standalone id="patient-portal-standalone" />
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-neutral-100 px-6 py-4 relative z-10 bg-white/80 backdrop-blur-xs text-center">
        <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-neutral-400">
          TrueVoice Patient Portal · Powered by ABHA / UIDAI Simulation
        </p>
      </footer>
    </div>
  );
}
