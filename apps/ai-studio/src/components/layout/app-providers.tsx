"use client";

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { ProConfigProvider } from "@ant-design/pro-components";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { App, ConfigProvider } from "antd";
import zhCN from "antd/locale/zh_CN";

import { ClientRootInit } from "@/components/layout/client-root-init";
import { getAntThemeConfig } from "@/lib/app-theme";
import { hostThemeChangedEvent, hostThemeStorageKey, resolveClientTheme, type ThemeName, useThemeStore } from "@/stores/use-theme-store";

const hostThemeMessageType = "gaotuya:set-theme";
type HostThemeMode = ThemeName | "auto";

function isHostThemeMode(value: unknown): value is HostThemeMode {
    return value === "light" || value === "dark" || value === "auto";
}

function isThemeName(value: unknown): value is ThemeName {
    return value === "light" || value === "dark";
}

const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            staleTime: 30_000,
            retry: false,
            refetchOnWindowFocus: false,
        },
    },
});

export function AppProviders({ children }: { children: ReactNode }) {
    const [mounted, setMounted] = useState(false);
    const theme = useThemeStore((state) => state.theme);
    const setTheme = useThemeStore((state) => state.setTheme);
    const dark = theme === "dark";

    useEffect(() => {
        setMounted(true);
    }, []);

    useEffect(() => {
        const media = window.matchMedia("(prefers-color-scheme: dark)");
        const syncThemeFromHost = () => {
            setTheme(resolveClientTheme(), { syncHost: false });
        };

        syncThemeFromHost();
        const handleStorage = (event: StorageEvent) => {
            if (event.key === hostThemeStorageKey) {
                syncThemeFromHost();
            }
        };
        const handleThemeChanged = () => {
            syncThemeFromHost();
        };
        const handleThemeMessage = (event: MessageEvent) => {
            const data = event.data as { type?: unknown; themeMode?: unknown; resolvedTheme?: unknown } | null;
            if (!data || data.type !== hostThemeMessageType || !isHostThemeMode(data.themeMode) || !isThemeName(data.resolvedTheme)) return;
            window.localStorage.setItem(hostThemeStorageKey, data.themeMode);
            setTheme(data.resolvedTheme, { syncHost: false });
        };
        const handleMediaChange = () => {
            if (window.localStorage.getItem(hostThemeStorageKey) === "auto") {
                syncThemeFromHost();
            }
        };

        window.addEventListener("storage", handleStorage);
        window.addEventListener(hostThemeChangedEvent, handleThemeChanged);
        window.addEventListener("message", handleThemeMessage);
        media.addEventListener("change", handleMediaChange);
        return () => {
            window.removeEventListener("storage", handleStorage);
            window.removeEventListener(hostThemeChangedEvent, handleThemeChanged);
            window.removeEventListener("message", handleThemeMessage);
            media.removeEventListener("change", handleMediaChange);
        };
    }, [setTheme]);

    useEffect(() => {
        document.documentElement.classList.toggle("dark", dark);
        document.documentElement.style.colorScheme = theme;
    }, [dark, theme]);

    if (!mounted) {
        return <div className="flex h-dvh items-center justify-center bg-background text-sm text-muted-foreground">正在加载画布...</div>;
    }

    return (
        <ConfigProvider locale={zhCN} theme={getAntThemeConfig(dark)}>
            <ProConfigProvider dark={dark}>
                <App>
                    <QueryClientProvider client={queryClient}>
                        <ClientRootInit>{children}</ClientRootInit>
                    </QueryClientProvider>
                </App>
            </ProConfigProvider>
        </ConfigProvider>
    );
}
