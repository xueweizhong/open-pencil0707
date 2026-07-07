"use client";

import { useSyncExternalStore } from "react";

const hostAppContextMessageType = "gaotuya:app-context";

type HostAppContext = {
    appKey: "ai-studio";
    active: boolean;
};

type HostAppContextMessage = {
    type?: unknown;
    appKey?: unknown;
    active?: unknown;
};

let context: HostAppContext = { appKey: "ai-studio", active: true };
const listeners = new Set<() => void>();
let listening = false;

function emitChange() {
    listeners.forEach((listener) => listener());
}

function ensureHostAppContextListener() {
    if (listening || typeof window === "undefined") return;
    listening = true;
    window.addEventListener("message", (event: MessageEvent<HostAppContextMessage>) => {
        if (event.source !== window.parent) return;
        const message = event.data;
        if (message?.type !== hostAppContextMessageType || message.appKey !== "ai-studio") return;
        const next = { appKey: "ai-studio" as const, active: message.active !== false };
        if (context.active === next.active) return;
        context = next;
        emitChange();
    });
}

function subscribe(listener: () => void) {
    ensureHostAppContextListener();
    listeners.add(listener);
    return () => listeners.delete(listener);
}

function getSnapshot() {
    ensureHostAppContextListener();
    return context;
}

export function isHostAppActive() {
    return getSnapshot().active;
}

export function useHostAppContext() {
    return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
