import type { ThemeConfig } from "antd";
import { theme as antdTheme } from "antd";

const neutral = {
    light: {
        primary: "#171717",
        primaryHover: "#000000",
        primaryText: "#ffffff",
        menuBg: "#f6f6f6",
        menuText: "#171717",
        selectActiveBg: "#f6f6f6",
        selectSelectedBg: "#f6f6f6",
        selectText: "#171717",
        tableSelectedBg: "rgba(17, 17, 17, 0.05)",
        tableSelectedHoverBg: "rgba(17, 17, 17, 0.08)",
    },
    dark: {
        primary: "#fafafa",
        primaryHover: "#ffffff",
        primaryText: "#171717",
        menuBg: "#262626",
        menuText: "#fafafa",
        selectActiveBg: "#262626",
        selectSelectedBg: "#333333",
        selectText: "#fafafa",
        tableSelectedBg: "rgba(255, 255, 255, 0.08)",
        tableSelectedHoverBg: "rgba(255, 255, 255, 0.12)",
    },
};

export function getAntThemeConfig(dark: boolean): ThemeConfig {
    const color = dark ? neutral.dark : neutral.light;

    return {
        algorithm: dark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
        cssVar: { key: dark ? "infinite-canvas-dark" : "infinite-canvas-light" },
        token: {
            colorPrimary: color.primary,
            colorInfo: color.primary,
            colorLink: color.primary,
            colorLinkHover: color.primaryHover,
            colorLinkActive: color.primary,
            colorTextLightSolid: color.primaryText,
            ...(dark
                ? {
                      colorBgBase: "#171717",
                      colorBgContainer: "#2c2c2c",
                      colorBgElevated: "#2c2c2c",
                      colorBorder: "#444444",
                      colorText: "#ffffff",
                      colorTextSecondary: "rgba(255,255,255,.72)",
                      colorFillTertiary: "#383838",
                  }
                : {
                      colorBgBase: "#f6f6f6",
                      colorBgLayout: "#f6f6f6",
                      colorBorder: "#e1e1e1",
                      colorFillTertiary: "#f6f6f6",
                  }),
        },
        components: {
            Button: {
                primaryShadow: "none",
            },
            Input: {
                activeBg: dark ? undefined : "#f6f6f6",
                hoverBg: dark ? undefined : "#f6f6f6",
            },
            Menu: {
                itemActiveBg: color.menuBg,
                itemHoverBg: color.menuBg,
                itemSelectedBg: color.menuBg,
                itemSelectedColor: color.menuText,
                popupBg: color.menuBg,
                darkItemHoverBg: neutral.dark.menuBg,
                darkItemSelectedBg: neutral.dark.menuBg,
                darkItemSelectedColor: neutral.dark.menuText,
                darkPopupBg: neutral.dark.menuBg,
            },
            Select: {
                optionActiveBg: color.selectActiveBg,
                optionSelectedBg: color.selectSelectedBg,
                optionSelectedColor: color.selectText,
            },
            Table: {
                rowSelectedBg: color.tableSelectedBg,
                rowSelectedHoverBg: color.tableSelectedHoverBg,
            },
        },
    };
}
