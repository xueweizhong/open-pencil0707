export type HostAppMessageKind = "success" | "error" | "warning" | "info";
export type HostAppOverlayKind = "ai-studio-image-preview";

export function emitHostAppMessage(kind: HostAppMessageKind, title: string, description?: string) {
    if (typeof window === "undefined") return false;
    try {
        const target = window.top && window.top !== window ? window.top : null;
        if (!target) return false;
        target.dispatchEvent(new CustomEvent("gtw-host-app-message", { detail: { kind, title, description } }));
        return true;
    } catch {
        return false;
    }
}

export function emitHostAppOverlayState(kind: HostAppOverlayKind, open: boolean) {
    if (typeof window === "undefined") return false;
    try {
        const target = window.top && window.top !== window ? window.top : null;
        if (!target) return false;
        target.dispatchEvent(new CustomEvent("gtw-host-app-overlay-state", { detail: { kind, open } }));
        return true;
    } catch {
        return false;
    }
}
