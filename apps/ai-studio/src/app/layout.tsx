import type { Metadata } from "next";
import { AntdRegistry } from "@ant-design/nextjs-registry";
import { AppProviders } from "@/components/layout/app-providers";
import "antd/dist/reset.css";
import "./globals.css";
import React from "react";

export const metadata: Metadata = {
    title: "无限画布",
    description: "一个无限画布创作工具",
};

const themeBootstrapScript = `try{var q=new URLSearchParams(location.search);var resolved=q.get("gtwResolvedTheme");var mode=q.get("gtwThemeMode");var host=localStorage.getItem("gaotuya-template-designer-v2-theme-mode");var own=JSON.parse(localStorage.getItem("infinite-canvas:theme_store")||"{}");var t=resolved==="light"||resolved==="dark"?resolved:mode==="light"||mode==="dark"?mode:mode==="auto"?(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):host==="light"||host==="dark"?host:host==="auto"?(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):own.state&&own.state.theme==="light"?"light":"dark";document.documentElement.classList.toggle("dark",t==="dark");document.documentElement.style.colorScheme=t}catch(e){}`;

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <html lang="zh-CN" suppressHydrationWarning className="font-sans">
            <head>
                <script dangerouslySetInnerHTML={{ __html: themeBootstrapScript }} />
            </head>
            <body className="bg-background text-foreground antialiased">
                <AntdRegistry>
                    <AppProviders>{children}</AppProviders>
                </AntdRegistry>
            </body>
        </html>
    );
}
