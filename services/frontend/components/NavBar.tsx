"use client";

import React from "react";
import Link from "next/link";
import { usePwaInstall } from "@/hooks/usePwaInstall";

export default function NavBar() {
  const { isInstallable, isIos, isStandalone } = usePwaInstall();

  const handleInstallClick = () => {
    window.dispatchEvent(new CustomEvent("show-pwa-install-prompt"));
  };

  const showInstallBtn = !isStandalone && (isInstallable || isIos);

  return (
    <nav className="w-full h-20 border-b border-gray-100 flex items-center justify-between px-12 bg-white sticky top-0 z-50">
      <Link href="/" className="flex items-center gap-1.5 font-['Space_Grotesk'] text-lg font-bold tracking-tight shrink-0">
        <img
          src="/images/logo/logo.jpeg"
          alt="TrueVoice Logo"
          className="h-5 w-5 rounded object-cover shrink-0"
        />
        <span className="text-orange-500 ml-1">TRUE</span>
        <span className="text-neutral-900 -ml-1">VOICE</span>
      </Link>
      <div className="flex items-center gap-8 text-[11px] uppercase tracking-widest font-bold text-gray-500">
        <Link href="/" className="hover:text-orange-500 transition-colors">Home</Link>
        <Link href="/online" className="hover:text-orange-500 transition-colors">Online</Link>
        <Link href="/in-person" className="hover:text-orange-500 transition-colors">In-Person</Link>
        {showInstallBtn && (
          <button
            onClick={handleInstallClick}
            className="text-orange-500 hover:text-orange-600 transition-colors cursor-pointer font-bold uppercase tracking-widest text-[11px]"
          >
            Install App
          </button>
        )}
      </div>
    </nav>
  );
}