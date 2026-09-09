"use client";

import React, { useState, useEffect } from "react";
import { usePwaInstall } from "@/hooks/usePwaInstall";
import { usePathname } from "next/navigation";

export default function PwaInstallPrompt() {
  const { isInstallable, isIos, isStandalone, install } = usePwaInstall();
  const [showPrompt, setShowPrompt] = useState(false);
  const [showIosInstructions, setShowIosInstructions] = useState(false);
  const [isDismissed, setIsDismissed] = useState(true);
  const pathname = usePathname();

  useEffect(() => {
    if (typeof window === "undefined" || isStandalone) return;
    if (pathname !== "/") return;

    const dismissed = localStorage.getItem("pwa_install_dismissed") === "true";
    setIsDismissed(dismissed);

    if (!dismissed) {
      const timer = setTimeout(() => {
        if (isInstallable || isIos) {
          setShowPrompt(true);
        }
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [isInstallable, isIos, isStandalone, pathname]);

  // Listen to global custom event to trigger showing the prompt/instructions on demand
  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleShowPrompt = () => {
      if (isIos) {
        setShowIosInstructions(true);
      } else if (isInstallable) {
        handleInstall();
      } else {
        alert("To install, use your browser's menu (e.g. three dots or share icon) and select 'Install' or 'Add to Home Screen'.");
      }
    };

    window.addEventListener("show-pwa-install-prompt", handleShowPrompt);
    return () => {
      window.removeEventListener("show-pwa-install-prompt", handleShowPrompt);
    };
  }, [isInstallable, isIos]);

  const handleInstall = async () => {
    setShowPrompt(false);
    const success = await install();
    if (success) {
      localStorage.setItem("pwa_install_dismissed", "true");
      setIsDismissed(true);
    }
  };

  const handleDismiss = () => {
    setShowPrompt(false);
    localStorage.setItem("pwa_install_dismissed", "true");
    setIsDismissed(true);
  };

  if (isStandalone) return null;

  return (
    <>
      {/* General Prompt Banner (for Android / Chrome desktop / etc.) */}
      {showPrompt && !isIos && isInstallable && (
        <div className="fixed bottom-4 left-4 right-4 md:left-auto md:right-5 md:bottom-5 md:w-[360px] z-[9999] bg-white border border-neutral-200 rounded-xl shadow-2xl p-4 md:p-5 flex flex-col gap-4 animate-in fade-in slide-in-from-bottom-5 duration-300">
          <div className="flex items-start gap-3">
            <img
              src="/images/logo/logo.jpeg"
              alt="VITALVOICE Logo"
              className="h-10 w-10 rounded-lg object-cover border border-neutral-100 shadow-sm shrink-0"
            />
            <div className="min-w-0 flex-1">
              <h4 className="font-['Space_Grotesk'] font-bold text-sm text-neutral-900">
                Install VITALVOICE App
              </h4>
              <p className="text-xs text-neutral-500 mt-1 leading-relaxed">
                Add to your home screen for a seamless clinical voice intelligence experience.
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-2.5 text-xs font-bold font-['Space_Grotesk'] tracking-wider uppercase">
            <button
              onClick={handleDismiss}
              className="px-4 py-2 border border-neutral-200 hover:bg-neutral-50 text-neutral-600 rounded-lg transition-colors cursor-pointer"
            >
              Later
            </button>
            <button
              onClick={handleInstall}
              className="px-4 py-2 bg-orange-500 hover:bg-orange-600 active:bg-orange-700 text-white rounded-lg transition-colors cursor-pointer"
            >
              Install
            </button>
          </div>
        </div>
      )}

      {/* iOS Prompt Banner (shown automatically to iOS users if not dismissed) */}
      {showPrompt && isIos && (
        <div className="fixed bottom-4 left-4 right-4 md:left-auto md:right-5 md:bottom-5 md:w-[360px] z-[9999] bg-white border border-neutral-200 rounded-xl shadow-2xl p-4 md:p-5 flex flex-col gap-3 animate-in fade-in slide-in-from-bottom-5 duration-300">
          <div className="flex items-start gap-3">
            <img
              src="/images/logo/logo.jpeg"
              alt="VITALVOICE Logo"
              className="h-10 w-10 rounded-lg object-cover border border-neutral-100 shadow-sm shrink-0"
            />
            <div className="min-w-0 flex-1">
              <h4 className="font-['Space_Grotesk'] font-bold text-sm text-neutral-900">
                Add VITALVOICE to Home Screen
              </h4>
              <p className="text-xs text-neutral-500 mt-1 leading-relaxed">
                Install the app on iOS for faster access and fullscreen capability.
              </p>
            </div>
          </div>
          <div className="border-t border-neutral-100 pt-2.5 mt-1">
            <p className="text-xs text-neutral-600 flex items-center gap-1.5 leading-relaxed flex-wrap">
              Tap the share button{" "}
              <span className="inline-block p-1 bg-neutral-100 rounded">
                <svg className="w-3.5 h-3.5 text-orange-500" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                  <polyline points="16 6 12 2 8 6" />
                  <line x1="12" y1="2" x2="12" y2="15" />
                </svg>
              </span>{" "}
              and select <span className="font-semibold text-neutral-900">"Add to Home Screen"</span>.
            </p>
          </div>
          <div className="flex justify-end mt-1">
            <button
              onClick={handleDismiss}
              className="px-4 py-1.5 border border-neutral-200 hover:bg-neutral-50 text-neutral-600 rounded-lg text-xs font-bold font-['Space_Grotesk'] tracking-wider uppercase transition-colors cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {/* iOS Instructions Modal (Triggered on-demand from Navbar) */}
      {showIosInstructions && (
        <div className="fixed inset-0 bg-black/50 z-[10000] flex items-center justify-center p-6 backdrop-blur-sm animate-in fade-in duration-250">
          <div 
            className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-neutral-100 flex flex-col gap-4 animate-in zoom-in-95 duration-250"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-start">
              <div className="flex items-center gap-2.5">
                <img
                  src="/images/logo/logo.jpeg"
                  alt="VITALVOICE Logo"
                  className="h-9 w-9 rounded-lg object-cover"
                />
                <h3 className="font-['Space_Grotesk'] font-bold text-base text-neutral-900">
                  Install VITALVOICE on iOS
                </h3>
              </div>
              <button 
                onClick={() => setShowIosInstructions(false)}
                className="text-neutral-400 hover:text-neutral-600 transition-colors p-1"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            
            <p className="text-xs text-neutral-500 leading-relaxed">
              Safari on iOS does not support one-click installations. Please follow these simple steps to add VITALVOICE to your device:
            </p>

            <div className="flex flex-col gap-3.5 text-xs text-neutral-700 bg-neutral-50 p-4 rounded-xl border border-neutral-100">
              <div className="flex items-center gap-3">
                <div className="h-6 w-6 rounded-full bg-orange-100 text-orange-600 font-bold flex items-center justify-center shrink-0 text-xs">
                  1
                </div>
                <div className="leading-relaxed">
                  Open <strong>Safari</strong> and navigate to this site.
                </div>
              </div>
              
              <div className="flex items-center gap-3">
                <div className="h-6 w-6 rounded-full bg-orange-100 text-orange-600 font-bold flex items-center justify-center shrink-0 text-xs">
                  2
                </div>
                <div className="leading-relaxed flex items-center gap-1.5 flex-wrap">
                  Tap the <strong>Share</strong> button
                  <span className="inline-block p-1 bg-white border border-neutral-200 rounded shadow-sm">
                    <svg className="w-3.5 h-3.5 text-neutral-700" fill="none" strokeWidth="2" viewBox="0 0 24 24">
                      <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                      <polyline points="16 6 12 2 8 6" />
                      <line x1="12" y1="2" x2="12" y2="15" />
                    </svg>
                  </span>
                  at the bottom.
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="h-6 w-6 rounded-full bg-orange-100 text-orange-600 font-bold flex items-center justify-center shrink-0 text-xs">
                  3
                </div>
                <div className="leading-relaxed flex items-center gap-1.5 flex-wrap">
                  Scroll down and choose <strong>Add to Home Screen</strong>
                  <span className="inline-block p-1 bg-white border border-neutral-200 rounded shadow-sm">
                    <svg className="w-3.5 h-3.5 text-neutral-700" fill="none" strokeWidth="2" viewBox="0 0 24 24">
                      <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                      <line x1="12" y1="8" x2="12" y2="16" />
                      <line x1="8" y1="12" x2="16" y2="12" />
                    </svg>
                  </span>.
                </div>
              </div>
            </div>

            <button
              onClick={() => setShowIosInstructions(false)}
              className="w-full py-2.5 bg-orange-500 hover:bg-orange-600 active:bg-orange-700 text-white rounded-xl text-xs font-bold font-['Space_Grotesk'] tracking-wider uppercase transition-colors cursor-pointer"
            >
              Awesome, Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
}
