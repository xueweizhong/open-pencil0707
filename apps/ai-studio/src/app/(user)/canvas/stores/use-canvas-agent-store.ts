import { create } from "zustand";

import type { CanvasAgentOp } from "../utils/canvas-agent-ops";

export type AgentChatRole = "user" | "assistant" | "system" | "tool" | "error";
export type AgentAttachment = { id: string; name: string; type: string; size: number; url: string; dataUrl: string };
export type AgentChatItem = { id: string; role: AgentChatRole; title?: string; text: string; meta?: string; detail?: unknown; attachments?: AgentAttachment[]; streamId?: string };
export type AgentEventLog = { id: string; time: string; title: string; text: string; raw?: unknown };
export type AgentPendingToolCall = { requestId: string; name: string; input?: { ops?: CanvasAgentOp[] } };
export type AgentThreadSummary = { id: string; preview: string; name?: string | null; cwd?: string; status?: string; source?: unknown; createdAt?: number; updatedAt?: number };
export type AgentPanelTab = "chat" | "history" | "log";
export type CanvasAgentModeState = "online" | "local";

const AGENT_MODE_STORAGE_KEY = "canvas-agent-mode";
const AGENT_CONFIRM_TOOLS_STORAGE_KEY = "canvas-agent-confirm-tools";

type CanvasAgentStore = {
    width: number;
    url: string;
    token: string;
    agentMode: CanvasAgentModeState;
    connected: boolean;
    enabled: boolean;
    prompt: string;
    attachments: AgentAttachment[];
    sending: boolean;
    waiting: boolean;
    messages: AgentChatItem[];
    eventLogs: AgentEventLog[];
    threads: AgentThreadSummary[];
    activeThreadId: string;
    workspacePath: string;
    loadingThreads: boolean;
    activeTab: AgentPanelTab;
    confirmTools: boolean;
    activity: string;
    connectError: string;
    pendingTool: AgentPendingToolCall | null;
    setAgentState: (patch: Partial<Omit<CanvasAgentStore, "setAgentState" | "addMessage" | "addEventLog" | "clearEventLogs">>) => void;
    setAgentMode: (agentMode: CanvasAgentModeState) => void;
    setConfirmTools: (confirmTools: boolean) => void;
    setAgentEndpointConfig: (patch: { url?: string; token?: string }) => void;
    setPanelWidth: (width: number) => void;
    addMessage: (item: AgentChatItem) => void;
    addEventLog: (item: AgentEventLog) => void;
    clearEventLogs: () => void;
};

export const useCanvasAgentStore = create<CanvasAgentStore>((set) => ({
    width: typeof window === "undefined" ? 440 : Number(localStorage.getItem("canvas-agent-panel-width")) || 440,
    url: typeof window === "undefined" ? "http://127.0.0.1:17371" : localStorage.getItem("canvas-agent-url") || "http://127.0.0.1:17371",
    token: typeof window === "undefined" ? "" : localStorage.getItem("canvas-agent-token") || "",
    agentMode: typeof window === "undefined" ? "online" : localStorage.getItem(AGENT_MODE_STORAGE_KEY) === "local" ? "local" : "online",
    connected: false,
    enabled: false,
    prompt: "",
    attachments: [],
    sending: false,
    waiting: false,
    messages: [],
    eventLogs: [],
    threads: [],
    activeThreadId: "",
    workspacePath: "",
    loadingThreads: false,
    activeTab: "chat",
    confirmTools: typeof window === "undefined" ? true : localStorage.getItem(AGENT_CONFIRM_TOOLS_STORAGE_KEY) !== "false",
    activity: "就绪",
    connectError: "",
    pendingTool: null,
    setAgentState: (patch) => set(patch),
    setAgentMode: (agentMode) => {
        if (typeof window !== "undefined") localStorage.setItem(AGENT_MODE_STORAGE_KEY, agentMode);
        set({ agentMode });
    },
    setConfirmTools: (confirmTools) => {
        if (typeof window !== "undefined") localStorage.setItem(AGENT_CONFIRM_TOOLS_STORAGE_KEY, String(confirmTools));
        set({ confirmTools });
    },
    setAgentEndpointConfig: ({ url, token }) => {
        if (typeof window !== "undefined") {
            if (typeof url === "string") localStorage.setItem("canvas-agent-url", url);
            if (typeof token === "string") localStorage.setItem("canvas-agent-token", token);
        }
        set((state) => ({
            url: typeof url === "string" ? url : state.url,
            token: typeof token === "string" ? token : state.token,
        }));
    },
    setPanelWidth: (width) => {
        if (typeof window !== "undefined") localStorage.setItem("canvas-agent-panel-width", String(width));
        set({ width });
    },
    addMessage: (item) => set((state) => ({ messages: [...state.messages.slice(-120), item] })),
    addEventLog: (item) => set((state) => ({ eventLogs: [...state.eventLogs.slice(-160), item] })),
    clearEventLogs: () => set({ eventLogs: [] }),
}));
