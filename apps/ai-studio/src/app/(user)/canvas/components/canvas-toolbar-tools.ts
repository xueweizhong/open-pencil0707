import { useEffect, useState } from "react";
import { resolveModelChannel, type AiConfig } from "@/stores/use-config-store";
import { CanvasNodeType, type CanvasGenerationMode } from "../types";

export type CanvasToolbarOptionalToolId =
    | "tool-hand"
    | "tool-undo"
    | "tool-redo"
    | "tool-text"
    | "tool-image"
    | "tool-video"
    | "tool-audio"
    | "tool-config"
    | "tool-upload"
    | "tool-assets"
    | "tool-style";

export type CanvasToolbarConfig = {
    ids: CanvasToolbarOptionalToolId[];
};

export const CANVAS_TOOLBAR_CONFIG_STORAGE_KEY = "canvas-sidebar-toolbar-v1";
export const CANVAS_TOOLBAR_CONFIG_EVENT = "canvas-sidebar-toolbar-changed";

const allCanvasToolbarOptionalToolIds: CanvasToolbarOptionalToolId[] = ["tool-hand", "tool-undo", "tool-redo", "tool-text", "tool-image", "tool-video", "tool-audio", "tool-config", "tool-upload", "tool-assets", "tool-style"];

export function defaultCanvasToolbarToolIds(config: AiConfig) {
    const ids = new Set<CanvasToolbarOptionalToolId>(["tool-hand", "tool-undo", "tool-redo", "tool-text", "tool-image", "tool-config", "tool-upload", "tool-assets", "tool-style"]);
    if (modelReady(config, config.videoModel)) ids.add("tool-video");
    if (modelReady(config, config.audioModel)) ids.add("tool-audio");
    return allCanvasToolbarOptionalToolIds.filter((id) => ids.has(id));
}

export function normalizeCanvasToolbarToolIds(value: unknown, fallback: CanvasToolbarOptionalToolId[]) {
    if (!Array.isArray(value)) return fallback;
    const valid = new Set(allCanvasToolbarOptionalToolIds);
    const ids = value.filter((item): item is CanvasToolbarOptionalToolId => typeof item === "string" && valid.has(item as CanvasToolbarOptionalToolId));
    return allCanvasToolbarOptionalToolIds.filter((id) => ids.includes(id));
}

export function readCanvasToolbarConfig(value: unknown, config: AiConfig): CanvasToolbarConfig {
    const fallback = defaultCanvasToolbarToolIds(config);
    if (!value || typeof value !== "object") return { ids: fallback };
    const data = value as Partial<CanvasToolbarConfig>;
    return { ids: normalizeCanvasToolbarToolIds(data.ids, fallback) };
}

export function readStoredCanvasToolbarToolIds(config: AiConfig) {
    if (typeof window === "undefined") return readCanvasToolbarConfig(null, config).ids;
    try {
        const raw = window.localStorage.getItem(CANVAS_TOOLBAR_CONFIG_STORAGE_KEY);
        return readCanvasToolbarConfig(raw ? JSON.parse(raw) : null, config).ids;
    } catch {
        window.localStorage.removeItem(CANVAS_TOOLBAR_CONFIG_STORAGE_KEY);
        return readCanvasToolbarConfig(null, config).ids;
    }
}

export function useCanvasToolbarToolIds(config: AiConfig) {
    const [ids, setIds] = useState<CanvasToolbarOptionalToolId[]>(() => readStoredCanvasToolbarToolIds(config));

    useEffect(() => {
        const syncToolbarConfig = () => setIds(readStoredCanvasToolbarToolIds(config));
        syncToolbarConfig();
        window.addEventListener(CANVAS_TOOLBAR_CONFIG_EVENT, syncToolbarConfig);
        window.addEventListener("storage", syncToolbarConfig);
        return () => {
            window.removeEventListener(CANVAS_TOOLBAR_CONFIG_EVENT, syncToolbarConfig);
            window.removeEventListener("storage", syncToolbarConfig);
        };
    }, [config]);

    return ids;
}

export function canvasToolIdForNodeType(type: CanvasNodeType): CanvasToolbarOptionalToolId | null {
    if (type === CanvasNodeType.Text) return "tool-text";
    if (type === CanvasNodeType.Image) return "tool-image";
    if (type === CanvasNodeType.Video) return "tool-video";
    if (type === CanvasNodeType.Audio) return "tool-audio";
    if (type === CanvasNodeType.Config) return "tool-config";
    return null;
}

export function canvasToolIdForGenerationMode(mode: CanvasGenerationMode): CanvasToolbarOptionalToolId {
    if (mode === "text") return "tool-text";
    if (mode === "video") return "tool-video";
    if (mode === "audio") return "tool-audio";
    return "tool-image";
}

export function visibleCanvasGenerationModes(ids: CanvasToolbarOptionalToolId[]) {
    const visible = new Set(ids);
    return (["image", "text", "video", "audio"] as CanvasGenerationMode[]).filter((mode) => visible.has(canvasToolIdForGenerationMode(mode)));
}

function modelReady(config: AiConfig, model: string) {
    if (!model.trim()) return false;
    const channel = resolveModelChannel(config, model);
    return Boolean(channel.baseUrl.trim() && channel.apiKey.trim());
}
