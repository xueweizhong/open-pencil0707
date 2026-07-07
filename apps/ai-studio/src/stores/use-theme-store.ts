import { create } from "zustand";
import { persist } from "zustand/middleware";

export type ThemeName = "light" | "dark";

export const hostThemeStorageKey = "gaotuya-template-designer-v2-theme-mode";
export const hostThemeChangedEvent = "gaotuya-theme-mode-changed";
export const hostThemeRequestMessageType = "gaotuya:request-theme-mode";
export const themeStoreStorageKey = "infinite-canvas:theme_store";

type ThemeStore = {
    theme: ThemeName;
    setTheme: (theme: ThemeName, options?: { syncHost?: boolean }) => void;
};

function resolveSystemTheme(): ThemeName {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function resolveClientTheme(): ThemeName {
    const query = new URLSearchParams(window.location.search);
    const hostTheme = window.localStorage.getItem(hostThemeStorageKey);
    if (hostTheme === "light" || hostTheme === "dark") return hostTheme;
    if (hostTheme === "auto") return resolveSystemTheme();

    const resolvedTheme = query.get("gtwResolvedTheme");
    if (resolvedTheme === "light" || resolvedTheme === "dark") return resolvedTheme;

    const themeMode = query.get("gtwThemeMode");
    if (themeMode === "light" || themeMode === "dark") return themeMode;
    if (themeMode === "auto") return resolveSystemTheme();

    try {
        const storedTheme = JSON.parse(window.localStorage.getItem(themeStoreStorageKey) || "{}")?.state?.theme;
        if (storedTheme === "light" || storedTheme === "dark") return storedTheme;
    } catch {
        // Ignore malformed persisted theme data and fall back to DOM state.
    }

    return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

const initialTheme: ThemeName = typeof window === "undefined" ? "light" : resolveClientTheme();

export function emitHostThemeChanged(theme: ThemeName) {
    window.dispatchEvent(new CustomEvent(hostThemeChangedEvent, { detail: { theme } }));
    try {
        if (window.top && window.top !== window) {
            window.top.dispatchEvent(new CustomEvent(hostThemeChangedEvent, { detail: { theme } }));
        }
    } catch {
        // Standalone mode or cross-origin embedding can block top-window access.
    }
}

export function syncThemeToHost(theme: ThemeName) {
    window.localStorage.setItem(hostThemeStorageKey, theme);
    if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: hostThemeRequestMessageType, themeMode: theme }, "*");
    }
    emitHostThemeChanged(theme);
}

export const useThemeStore = create<ThemeStore>()(
    persist(
        (set) => ({
            theme: initialTheme,
            setTheme: (theme, options) => {
                if (options?.syncHost !== false && typeof window !== "undefined") {
                    syncThemeToHost(theme);
                }
                set({ theme });
            },
        }),
        {
            name: themeStoreStorageKey,
            skipHydration: true,
        },
    ),
);
