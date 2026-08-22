import { useState, useEffect } from "react";

let deferredPrompt: any = null;
const listeners = new Set<() => void>();

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;
    listeners.forEach((listener) => listener());
  });
}

export function usePwaInstall() {
  const [isInstallable, setIsInstallable] = useState(!!deferredPrompt);
  const [isIos, setIsIos] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    // Check if running as standalone PWA
    const checkStandalone = () => {
      const isStandaloneMode = 
        window.matchMedia("(display-mode: standalone)").matches ||
        (window.navigator as any).standalone === true;
      setIsStandalone(isStandaloneMode);
    };

    checkStandalone();

    // Check if iOS
    const checkIos = () => {
      const userAgent = window.navigator.userAgent.toLowerCase();
      const isIphoneOrIpad = /iphone|ipad|ipod/.test(userAgent);
      setIsIos(isIphoneOrIpad);
    };

    checkIos();

    // Listener for when deferredPrompt is set
    const handlePromptChange = () => {
      setIsInstallable(!!deferredPrompt);
    };

    listeners.add(handlePromptChange);

    // Also watch for matching media change (standalone mode)
    const mediaQuery = window.matchMedia("(display-mode: standalone)");
    const mediaListener = (e: MediaQueryListEvent) => {
      setIsStandalone(e.matches);
    };
    
    mediaQuery.addEventListener("change", mediaListener);

    return () => {
      listeners.delete(handlePromptChange);
      mediaQuery.removeEventListener("change", mediaListener);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    
    // Show the install prompt
    deferredPrompt.prompt();
    
    // Wait for the user to respond to the prompt
    const { outcome } = await deferredPrompt.userChoice;
    
    if (outcome === "accepted") {
      deferredPrompt = null;
      listeners.forEach((listener) => listener());
      return true;
    }
    return false;
  };

  return { isInstallable, isIos, isStandalone, install };
}
