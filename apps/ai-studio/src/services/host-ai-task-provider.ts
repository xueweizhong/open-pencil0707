"use client";

import { requestAudioGeneration } from "@/services/api/audio";
import { requestEdit, requestGeneration } from "@/services/api/image";
import { requestVideoGeneration } from "@/services/api/video";
import { removeImageBackgroundFromDesktop, type RemoveBackgroundDesktopRequest } from "@/services/desktop-runtime";
import { useConfigStore, type AiConfig } from "@/stores/use-config-store";
import type { ReferenceImage } from "@/types/image";
import type { ReferenceAudio, ReferenceVideo } from "@/types/media";

type HostAiTaskKind = "image.generate" | "image.edit" | "video.generate" | "audio.generate" | "image.removeBackground";

type HostAiTaskRequest = {
    type?: unknown;
    id?: unknown;
    kind?: unknown;
    payload?: unknown;
};

type ImageGeneratePayload = {
    prompt?: string;
    config?: Partial<AiConfig>;
};

type ImageEditPayload = ImageGeneratePayload & {
    references?: ReferenceImage[];
    mask?: ReferenceImage;
};

type VideoGeneratePayload = ImageGeneratePayload & {
    references?: ReferenceImage[];
    videoReferences?: ReferenceVideo[];
    audioReferences?: ReferenceAudio[];
};

const providerReadyMessageType = "gtw-ai-task-provider-ready";
const providerRequestMessageType = "gtw-ai-task-provider-request";
const providerResponseMessageType = "gtw-ai-task-provider-response";

let registered = false;

export function registerHostAiTaskProvider() {
    if (registered || typeof window === "undefined" || window.parent === window) return;
    registered = true;

    window.parent.postMessage(
        {
            type: providerReadyMessageType,
            provider: "ai-studio",
            capabilities: ["image.generate", "image.edit", "video.generate", "audio.generate", "image.removeBackground"],
        },
        "*",
    );

    window.addEventListener("message", (event: MessageEvent<HostAiTaskRequest>) => {
        if (event.source !== window.parent || event.data?.type !== providerRequestMessageType || typeof event.data.id !== "string" || !isHostAiTaskKind(event.data.kind)) return;
        void handleTask(event.data.id, event.data.kind, event.data.payload);
    });
}

async function handleTask(id: string, kind: HostAiTaskKind, payload: unknown) {
    try {
        const result = await runTask(kind, payload);
        window.parent.postMessage({ type: providerResponseMessageType, id, ok: true, result }, "*", transferablesFromResult(result));
    } catch (error) {
        window.parent.postMessage({ type: providerResponseMessageType, id, ok: false, error: error instanceof Error ? error.message : String(error) }, "*");
    }
}

async function runTask(kind: HostAiTaskKind, payload: unknown) {
    if (kind === "image.removeBackground") {
        return removeImageBackgroundFromDesktop(payload as RemoveBackgroundDesktopRequest);
    }

    const config = taskConfig(payload);
    const prompt = taskPrompt(payload);
    if (kind === "image.generate") return requestGeneration(config, prompt);
    if (kind === "image.edit") {
        const imagePayload = (payload || {}) as ImageEditPayload;
        return requestEdit(config, prompt, imagePayload.references || [], imagePayload.mask);
    }
    if (kind === "video.generate") {
        const videoPayload = (payload || {}) as VideoGeneratePayload;
        return requestVideoGeneration(config, prompt, videoPayload.references || [], videoPayload.videoReferences || [], videoPayload.audioReferences || []);
    }
    if (kind === "audio.generate") return requestAudioGeneration(config, prompt);
    throw new Error(`未知 AI 任务：${kind}`);
}

function taskConfig(payload: unknown): AiConfig {
    const base = useConfigStore.getState().config;
    const patch = payload && typeof payload === "object" && "config" in payload ? (payload as ImageGeneratePayload).config || {} : {};
    return { ...base, ...patch };
}

function taskPrompt(payload: unknown) {
    const prompt = payload && typeof payload === "object" && "prompt" in payload ? (payload as ImageGeneratePayload).prompt : "";
    if (!prompt?.trim()) throw new Error("AI 任务缺少提示词。");
    return prompt;
}

function isHostAiTaskKind(value: unknown): value is HostAiTaskKind {
    return value === "image.generate" || value === "image.edit" || value === "video.generate" || value === "audio.generate" || value === "image.removeBackground";
}

function transferablesFromResult(result: unknown): Transferable[] {
    if (result && typeof result === "object" && "bytes" in result) {
        const bytes = (result as { bytes?: unknown }).bytes;
        return bytes instanceof ArrayBuffer ? [bytes] : [];
    }
    return [];
}
