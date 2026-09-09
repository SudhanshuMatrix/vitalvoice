"use client";

export function showErrorPopup(message: string) {
  if (typeof window === "undefined") return;

  // Remove any existing popup first
  const existing = document.getElementById("vitalvoice-error-popup");
  if (existing) {
    existing.remove();
  }

  // Create overlay container
  const overlay = document.createElement("div");
  overlay.id = "vitalvoice-error-popup";
  overlay.style.position = "fixed";
  overlay.style.top = "0";
  overlay.style.left = "0";
  overlay.style.width = "100%";
  overlay.style.height = "100%";
  overlay.style.backgroundColor = "rgba(0, 0, 0, 0.5)";
  overlay.style.backdropFilter = "blur(4px)";
  overlay.style.display = "flex";
  overlay.style.alignItems = "center";
  overlay.style.justifyContent = "center";
  overlay.style.zIndex = "99999";
  overlay.style.fontFamily = "system-ui, -apple-system, sans-serif";

  // Modal box
  const modal = document.createElement("div");
  modal.style.backgroundColor = "white";
  modal.style.borderRadius = "16px";
  modal.style.padding = "24px";
  modal.style.maxWidth = "400px";
  modal.style.width = "90%";
  modal.style.boxShadow = "0 25px 50px -12px rgba(0, 0, 0, 0.25)";
  modal.style.border = "1px solid #fecaca";
  modal.style.textAlign = "center";

  // Content
  modal.innerHTML = `
    <div style="width: 48px; height: 48px; border-radius: 50%; background-color: #fee2e2; display: flex; align-items: center; justify-content: center; margin: 0 auto 16px;">
      <svg style="width: 24px; height: 24px; color: #ef4444;" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
        <path stroke-linecap="round" stroke-linejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
      </svg>
    </div>
    <h3 style="margin: 0 0 8px; font-size: 18px; font-weight: 700; color: #111827;">500 Internal Server Error</h3>
    <p style="margin: 0 0 20px; font-size: 14px; color: #4b5563; line-height: 1.5;">${message}</p>
    <button id="vitalvoice-error-close" style="width: 100%; background-color: #ef4444; color: white; border: none; padding: 10px 16px; border-radius: 8px; font-size: 14px; font-weight: 600; cursor: pointer; transition: background-color 0.2s;">
      Dismiss
    </button>
  `;

  overlay.appendChild(modal);
  document.body.appendChild(overlay);

  // Close handler
  const closeButton = modal.querySelector("#vitalvoice-error-close");
  if (closeButton) {
    closeButton.addEventListener("click", () => {
      overlay.remove();
    });
  }
}
