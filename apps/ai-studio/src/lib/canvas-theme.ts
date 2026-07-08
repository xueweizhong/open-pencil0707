export type CanvasColorTheme = "light" | "dark";
export type CanvasBackgroundMode = "dots" | "lines" | "blank";

export const canvasThemes = {
    light: {
        canvas: {
            background: "#f6f6f6",
            dot: "rgba(115,115,115,.18)",
            line: "rgba(115,115,115,.08)",
            selectionStroke: "#1c1917",
            selectionFill: "rgba(28,25,23,.06)",
        },
        node: {
            label: "#57534e",
            fill: "#f6f6f6",
            panel: "#ffffff",
            stroke: "#e1e1e1",
            activeStroke: "#1c1917",
            placeholder: "#a3a3a3",
            text: "#292524",
            muted: "#737373",
            faint: "#a3a3a3",
        },
        toolbar: {
            panel: "rgba(255,255,255,.96)",
            border: "#e1e1e1",
            item: "#57534e",
            itemHover: "#f6f6f6",
            activeBg: "#f6f6f6",
            activeText: "#292524",
        },
    },
    dark: {
        canvas: {
            background: "#171717",
            dot: "rgba(255,255,255,.22)",
            line: "rgba(255,255,255,.08)",
            selectionStroke: "#ffffff",
            selectionFill: "rgba(255,255,255,.10)",
        },
        node: {
            label: "rgba(255,255,255,.72)",
            fill: "#404040",
            panel: "#343434",
            stroke: "#4c4c4c",
            activeStroke: "#ffffff",
            placeholder: "rgba(255,255,255,.48)",
            text: "#ffffff",
            muted: "rgba(255,255,255,.72)",
            faint: "rgba(255,255,255,.44)",
        },
        toolbar: {
            panel: "rgba(52,52,52,.96)",
            border: "#4c4c4c",
            item: "rgba(255,255,255,.72)",
            itemHover: "#404040",
            activeBg: "#4a4a4a",
            activeText: "#ffffff",
        },
    },
} as const;

export type CanvasTheme = (typeof canvasThemes)[CanvasColorTheme];
