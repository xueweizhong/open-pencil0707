"use client";

export type DesktopCanvasAgentConfig = {
    url: string;
    token: string;
};

export type UsageEventKind = "ai.image.generated";

export type RemoveBackgroundDesktopRequest = {
    fileName?: string;
    mimeType?: string;
    bytes: ArrayBuffer;
};

export type RemoveBackgroundDesktopResult = {
    bytes: ArrayBuffer;
    width: number;
    height: number;
    mimeType: string;
    backendId: string;
};

interface DesktopRuntime {
    readCanvasAgentConfig?(): Promise<DesktopCanvasAgentConfig | undefined>;
    trackUsageEvent?(kind: UsageEventKind, detail?: Record<string, unknown>): Promise<{ ok: true }>;
    removeImageBackground?(request: RemoveBackgroundDesktopRequest): Promise<RemoveBackgroundDesktopResult>;
}

interface WindowWithDesktopRuntime extends Window {
    gaotuyaDesktop?: DesktopRuntime;
}

type DesktopRuntimeBridgeRequest =
    | { type: "gtw-desktop-runtime-request"; id: string; method: "readCanvasAgentConfig" }
    | { type: "gtw-desktop-runtime-request"; id: string; method: "trackUsageEvent"; payload: { kind: UsageEventKind; detail?: Record<string, unknown> } }
    | { type: "gtw-desktop-runtime-request"; id: string; method: "removeImageBackground"; payload: RemoveBackgroundDesktopRequest };

type DesktopRuntimeBridgeResponse =
    | { type: "gtw-desktop-runtime-response"; id: string; ok: true; result: unknown }
    | { type: "gtw-desktop-runtime-response"; id: string; ok: false; error: string };

const desktopRuntimeBridgeTimeoutMs = 10 * 60 * 1000;

function getDesktopRuntime() {
    if (typeof window === "undefined") return undefined;
    const currentWindowRuntime = (window as WindowWithDesktopRuntime).gaotuyaDesktop;
    if (currentWindowRuntime) return currentWindowRuntime;
    try {
        return (window.parent as WindowWithDesktopRuntime | undefined)?.gaotuyaDesktop;
    } catch {
        return undefined;
    }
}

export async function readCanvasAgentConfigFromDesktop() {
    const runtime = getDesktopRuntime();
    const config = runtime?.readCanvasAgentConfig
        ? await runtime.readCanvasAgentConfig()
        : await invokeHostDesktopRuntime<DesktopCanvasAgentConfig | undefined>({ type: "gtw-desktop-runtime-request", id: createBridgeRequestId(), method: "readCanvasAgentConfig" }).catch(() => undefined);
    if (!config?.url || !config?.token) return null;
    return config;
}

export async function trackUsageEventFromDesktop(kind: UsageEventKind, detail?: Record<string, unknown>) {
    const runtime = getDesktopRuntime();
    if (runtime?.trackUsageEvent) {
        await runtime.trackUsageEvent(kind, detail);
        return;
    }
    await invokeHostDesktopRuntime<{ ok: true }>({
        type: "gtw-desktop-runtime-request",
        id: createBridgeRequestId(),
        method: "trackUsageEvent",
        payload: { kind, detail },
    }).catch(() => undefined);
}

export async function removeImageBackgroundFromDesktop(request: RemoveBackgroundDesktopRequest) {
    const runtime = getDesktopRuntime();
    if (runtime?.removeImageBackground) {
        return runtime.removeImageBackground(request);
    }
    return invokeHostDesktopRuntime<RemoveBackgroundDesktopResult>({
        type: "gtw-desktop-runtime-request",
        id: createBridgeRequestId(),
        method: "removeImageBackground",
        payload: request,
    });
}

function invokeHostDesktopRuntime<T>(request: DesktopRuntimeBridgeRequest): Promise<T> {
    if (typeof window === "undefined" || !window.parent || window.parent === window) {
        return Promise.reject(new Error("当前桌面端未提供本地移除背景能力，请在搞图鸭桌面端中使用。"));
    }
    return new Promise((resolve, reject) => {
        const timeout = window.setTimeout(() => {
            cleanup();
            reject(new Error("本地桌面能力响应超时。"));
        }, desktopRuntimeBridgeTimeoutMs);
        const cleanup = () => {
            window.clearTimeout(timeout);
            window.removeEventListener("message", handleMessage);
        };
        const handleMessage = (event: MessageEvent<DesktopRuntimeBridgeResponse>) => {
            if (event.source !== window.parent || event.data?.type !== "gtw-desktop-runtime-response" || event.data.id !== request.id) {
                return;
            }
            cleanup();
            if (event.data.ok) {
                resolve(event.data.result as T);
            } else {
                reject(new Error(event.data.error || "桌面能力调用失败。"));
            }
        };
        window.addEventListener("message", handleMessage);
        const transfers = request.method === "removeImageBackground" ? [request.payload.bytes] : [];
        window.parent.postMessage(request, "*", transfers);
    });
}

function createBridgeRequestId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
    return `desktop-runtime-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}
