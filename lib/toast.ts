// Toast helper: a tiny event-based toast so any component can notify
// the user without prop drilling. The <ToastHost /> in the layout listens.
export function showToast(message: string, kind: "info" | "success" | "warn" = "info") {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("chyrx-toast", { detail: { message, kind } }));
}
