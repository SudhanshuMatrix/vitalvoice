"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePwaInstall } from "@/hooks/usePwaInstall";

export default function NavBar() {
  const { isInstallable, isIos, isStandalone } = usePwaInstall();
  const showInstallBtn = !isStandalone;
  const [isOpen, setIsOpen] = useState(false);

  const handleInstallClick = () => {
    window.dispatchEvent(new CustomEvent("show-pwa-install-prompt"));
  };


  return (
    <nav className="w-full h-20 border-b border-gray-100 flex items-center justify-between px-6 md:px-12 bg-white sticky top-0 z-50">
      <Link href="/" className="flex items-center gap-1.5 font-['Space_Grotesk'] text-lg font-bold tracking-tight shrink-0">
        <img
          src="/images/logo/logo.jpeg"
          alt="VITALVOICE Logo"
          className="h-5 w-5 rounded object-cover shrink-0"
        />
        <span className="text-orange-500 ml-1">VITAL</span>
        <span className="text-neutral-900 -ml-1">VOICE</span>
      </Link>

      {/* Desktop Menu */}
      <div className="hidden md:flex items-center gap-8 text-[11px] uppercase tracking-widest font-bold text-gray-500">
        <Link href="/#patient-portal" className="hover:text-orange-500 transition-colors">Patient Portal</Link>
        <Link href="/login" className="hover:text-orange-500 transition-colors">Doctor Portal</Link>
        <Link href="/pharmacy-login" className="hover:text-orange-500 transition-colors">Pharmacy Login</Link>
        {showInstallBtn && (
          <button
            onClick={handleInstallClick}
            className="text-orange-500 hover:text-orange-600 transition-colors cursor-pointer font-bold uppercase tracking-widest text-[11px]"
          >
            Install App
          </button>
        )}
      </div>

      {/* Mobile Hamburger Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="md:hidden p-2 text-neutral-600 hover:text-neutral-900 focus:outline-none cursor-pointer"
        aria-label="Toggle menu"
      >
        {isOpen ? (
          <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        ) : (
          <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        )}
      </button>

      {/* Mobile Dropdown Menu */}
      {isOpen && (
        <div className="absolute top-20 left-0 right-0 bg-white border-b border-gray-100 shadow-lg md:hidden flex flex-col px-6 py-4 gap-2 text-[11px] uppercase tracking-widest font-bold text-gray-500 z-40 animate-in fade-in slide-in-from-top-2 duration-200">
          <Link 
            href="/#patient-portal" 
            onClick={() => setIsOpen(false)}
            className="hover:text-orange-500 transition-colors py-3 border-b border-neutral-50"
          >
            Patient Portal
          </Link>
          <Link 
            href="/login" 
            onClick={() => setIsOpen(false)}
            className="hover:text-orange-500 transition-colors py-3 border-b border-neutral-50"
          >
            Doctor Portal
          </Link>
          <Link 
            href="/pharmacy-login" 
            onClick={() => setIsOpen(false)}
            className="hover:text-orange-500 transition-colors py-3 border-b border-neutral-50"
          >
            Pharmacy Login
          </Link>
          {showInstallBtn && (
            <button
              onClick={() => {
                handleInstallClick();
                setIsOpen(false);
              }}
              className="text-orange-500 hover:text-orange-600 transition-colors cursor-pointer font-bold uppercase tracking-widest text-[11px] text-left py-3"
            >
              Install App
            </button>
          )}
        </div>
      )}
    </nav>
  );
}