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
      <header className="sticky top-0 z-50 flex items-center justify-between px-4 sm:px-8 py-3.5 border-b border-neutral-100 bg-white/90 backdrop-blur-md">
        <Link
          href="/"
          className="flex items-center gap-1.5 font-['Space_Grotesk'] text-[15px] sm:text-[17px] font-bold tracking-tight shrink-0"
        >
          <img
            src="/images/logo/logo.jpeg"
            alt="VITALVOICE Logo"
            className="h-5 sm:h-6 w-5 sm:w-6 rounded object-cover shrink-0"
          />
          <span className="text-orange-500 ml-0.5">VITAL</span>
          <span className="text-neutral-900 -ml-1">VOICE</span>
        </Link>
        <div className="flex items-center gap-2 sm:gap-4 text-[10px] sm:text-xs font-bold uppercase tracking-wider whitespace-nowrap">
          <Link href="/" className="text-neutral-500 hover:text-neutral-900 transition-colors">
            Home
          </Link>
          <span className="text-neutral-300">·</span>
          <Link href="/login" className="text-neutral-500 hover:text-neutral-900 transition-colors">
            Doctor Login
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex flex-col items-center justify-center p-3 sm:p-6 relative z-10 my-auto">
        <div className="w-full max-w-xl">
          <PatientPortal standalone id="patient-portal-standalone" />
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-neutral-100 px-4 py-3 relative z-10 bg-white/80 backdrop-blur-xs text-center shrink-0">
        <p className="text-[9px] sm:text-[10px] font-mono uppercase tracking-[0.2em] text-neutral-400">
          VITALVOICE Patient Portal · Powered by ABHA / UIDAI Simulation
        </p>
      </footer>
    </div>
  );
}
