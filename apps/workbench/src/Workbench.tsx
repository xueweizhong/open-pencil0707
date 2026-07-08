import { CheckCircle2, CircleAlert, Info, Minus, Square, X, XCircle } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { useAppMessages, type AppMessage } from "./messages";
import { embeddedAppUrls, isTauriDesktopRuntime } from "./embedded-app-urls.mjs";
import { updateAppStorageRootSetting } from "./settings/app-settings-storage";
import { readAppSettings, writeAppSettings } from "./settings/app-settings-storage";
import { defaultProfileStatus } from "./settings/app-settings-types";
import type { AppResolvedTheme, AppThemeMode } from "./settings/app-settings-types";
import { getDesktopRuntime, type ProxyHttpRequest, type RemoveBackgroundDesktopRequest } from "./settings/file-system-provider";
import { SettingsPage } from "./settings/SettingsPage";
import { getSystemTheme } from "./settings/theme";
import { ResourceCenterPage } from "./workspace-shell/ResourceCenterPage";
import { HomePage } from "./workspace-shell/HomePage";
import { DesignProjectsPage } from "./workspace-shell/DesignProjectsPage";
import { joinLocalPath, nextBlankDesignFileName } from "./workspace-shell/design-project-files.mjs";
import {
  WorkspaceAiStudioIcon,
  WorkspaceEditorIcon,
  WorkspaceHomeIcon,
  WorkspaceMessagesIcon,
  WorkspaceResourcesIcon,
  WorkspaceSearchIcon,
  WorkspaceSettingsIcon,
} from "./workspace-shell/workspace-icons";
import type { DesignProjectSummary, RecentDesignSummary, WorkspacePageKey } from "./workspace-shell/workspace-types";
import type { UnlistenFn } from "@tauri-apps/api/event";
import type { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import "./workspace-shell/WorkspaceShell.css";

const {
  editorUrl,
  aiStudioUrl,
  trustedAiStudioOrigin,
  trustedEditorOrigin,
  editorMenuTargetOrigin,
} = embeddedAppUrls();
const embeddedThemeMessageType = "gaotuya:set-theme";
const embeddedThemeRequestMessageType = "gaotuya:request-theme-mode";
const embeddedAppContextMessageType = "gaotuya:app-context";
const embeddedAppContextRequestMessageType = "gaotuya:request-app-context";
const embeddedEditorPreferencesMessageType = "gaotuya:editor-preferences";
const embeddedFontLibraryChangedMessageType = "gaotuya:font-library-changed";
const embeddedNavigateHomeMessageType = "gaotuya:navigate-home";
const embeddedOpenDesignFileMessageType = "gaotuya:open-design-file";
const embeddedCreateBlankDesignFileMessageType = "gaotuya:create-blank-design-file";
const embeddedBlankDesignFileCreatedMessageType = "gaotuya:blank-design-file-created";
const embeddedMenuEventMessageType = "gtw-editor-menu-event";
const embeddedAppMenuEventMessageType = "gtw-app-menu-event";
const aiTaskRequestMessageType = "gtw-ai-task-request";
const aiTaskResponseMessageType = "gtw-ai-task-response";
const aiTaskProviderReadyMessageType = "gtw-ai-task-provider-ready";
const aiTaskProviderRequestMessageType = "gtw-ai-task-provider-request";
const aiTaskProviderResponseMessageType = "gtw-ai-task-provider-response";
const pluginWindowOpenRequestMessageType = "gtw-plugin-window-open-request";
const pluginWindowOpenResponseMessageType = "gtw-plugin-window-open-response";
const pluginWindowRelayMessageType = "gtw-plugin-window-relay";
const pluginWindowClosedMessageType = "gtw-plugin-window-closed";
const pluginNativeRequestEvent = "gtw-plugin-native-request";
const pluginNativeResponseEvent = "gtw-plugin-native-response";
const recentDesignHistoryStorageKey = "gaotuya.recentDesignHistory.v1";
const editorLaunchStorageKey = "gaotuya.editorLaunch.v1";

type EditorLaunch = {
  nonce: number;
  filePath?: string;
  blankFilePath?: string;
};

type EditorAISettings = {
  providerID: string;
  apiKey: string;
  modelID: string;
  customBaseURL: string;
  customModelID: string;
  customAPIType: "completions" | "responses";
  maxOutputTokens: number;
};

type BrowserPluginWindowBridge = {
  kind: "browser";
  child: Window;
  editorSource: MessageEventSource;
  editorOrigin: string;
  pluginOrigin?: string;
  cleanupId: number;
};

type NativePluginWindowBridge = {
  kind: "native";
  window: WebviewWindow;
  label: string;
  editorSource: MessageEventSource;
  editorOrigin: string;
  cleanup: UnlistenFn[];
};

type PluginWindowBridge = BrowserPluginWindowBridge | NativePluginWindowBridge;

function mergeEditorAISettings(
  current: EditorAISettings,
  value: unknown,
): EditorAISettings {
  const ai = value as Partial<EditorAISettings> | null;
  if (!ai || typeof ai !== "object") return current;
  return {
    providerID: typeof ai.providerID === "string" ? ai.providerID : current.providerID,
    apiKey: typeof ai.apiKey === "string" ? ai.apiKey : current.apiKey,
    modelID: typeof ai.modelID === "string" ? ai.modelID : current.modelID,
    customBaseURL: typeof ai.customBaseURL === "string" ? ai.customBaseURL : current.customBaseURL,
    customModelID: typeof ai.customModelID === "string" ? ai.customModelID : current.customModelID,
    customAPIType:
      ai.customAPIType === "completions" || ai.customAPIType === "responses"
        ? ai.customAPIType
        : current.customAPIType,
    maxOutputTokens:
      typeof ai.maxOutputTokens === "number" && Number.isFinite(ai.maxOutputTokens)
        ? Math.max(1024, Math.min(128000, Math.round(ai.maxOutputTokens)))
        : current.maxOutputTokens,
  };
}

const navItems = [
  { key: "home", label: "工作台", icon: WorkspaceHomeIcon },
  { key: "ai-studio", label: "AI Studio", icon: WorkspaceAiStudioIcon },
  { key: "editor", label: "开始设计", icon: WorkspaceEditorIcon },
] satisfies Array<{ key: WorkspacePageKey; label: string; icon: typeof WorkspaceHomeIcon }>;

export function Workbench() {
  const initialEditorLaunch = readEditorLaunchIntent();
  const [page, setPage] = useState<WorkspacePageKey>(initialEditorLaunch ? "editor" : "home");
  const [searchValue, setSearchValue] = useState("");
  const [settings, setSettings] = useState(() => readAppSettings());
  const [fontLibraryVersion, setFontLibraryVersion] = useState(0);
  const settingsRef = useRef(settings);
  const [systemTheme, setSystemTheme] = useState(() => getSystemTheme("light"));
  const [editorLaunch, setEditorLaunch] = useState<EditorLaunch | null>(initialEditorLaunch);
  const [editorMounted, setEditorMounted] = useState(Boolean(initialEditorLaunch));
  const [designProjects, setDesignProjects] = useState<DesignProjectSummary[]>([]);
  const [designProjectsLoading, setDesignProjectsLoading] = useState(false);
  const [designProjectBusyAction, setDesignProjectBusyAction] = useState<"new" | "open" | "refresh" | "delete" | undefined>();
  const [recentDesignHistory, setRecentDesignHistory] = useState<RecentDesignSummary[]>(() => readRecentDesignHistory());
  const [aiStudioMounted, setAiStudioMounted] = useState(page === "ai-studio");
  const resolvedTheme = settings.themeMode === "auto" ? systemTheme : settings.themeMode;
  const aiTaskProviderRef = useRef<{ source: MessageEventSource; origin: string } | null>(null);
  const pendingAiTasksRef = useRef(
    new Map<
      string,
      {
        source: MessageEventSource;
        origin: string;
        id: string;
        kind: unknown;
        payload: unknown;
        forwarded: boolean;
        timeout: number;
      }
    >(),
  );
  const pluginWindowsRef = useRef(new Map<string, PluginWindowBridge>());

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const updateSystemTheme = () => setSystemTheme(media.matches ? "dark" : "light");
    updateSystemTheme();
    media.addEventListener("change", updateSystemTheme);
    return () => media.removeEventListener("change", updateSystemTheme);
  }, []);

  useEffect(() => {
    if (settings.storageRoot.displayPath) return;
    let cancelled = false;
    void getDesktopRuntime()?.getDirectory?.("workspaceRoot").then((displayPath) => {
      if (cancelled || !displayPath) return;
      updateSettings(
        updateAppStorageRootSetting(readAppSettings(), {
          displayPath,
          provider: "desktop-provider",
          updatedAt: new Date().toISOString(),
        }),
      );
    }).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [settings.storageRoot.displayPath]);

  useEffect(() => {
    const isTrustedAiStudioOrigin = (origin: string) => origin === trustedAiStudioOrigin || origin === window.location.origin;
    const isTrustedEditorOrigin = (origin: string) => isTrustedEmbeddedEditorOrigin(origin);
    const isTrustedDesktopRuntimeOrigin = (origin: string) =>
      isTrustedAiStudioOrigin(origin) || isTrustedEditorOrigin(origin);
    const handleDesktopRuntimeRequest = async (event: MessageEvent) => {
      if (!isTrustedDesktopRuntimeOrigin(event.origin) || event.data?.type !== "gtw-desktop-runtime-request") return;
      const { id, method, payload } = event.data as {
        id?: string;
        method?: string;
        payload?: { kind?: string; detail?: Record<string, unknown>; path?: string; bytes?: ArrayBuffer; pluginId?: string; relativePath?: string; family?: string; style?: string } | RemoveBackgroundDesktopRequest;
      };
      if (!id) return;
      try {
        if (method === "readCanvasAgentConfig") {
          const result = await getDesktopRuntime()?.readCanvasAgentConfig?.();
          event.source?.postMessage({ type: "gtw-desktop-runtime-response", id, ok: true, result }, { targetOrigin: replyTargetOrigin(event.origin) });
          return;
        }
        if (method === "trackUsageEvent") {
          const trackPayload = payload as { kind?: string; detail?: Record<string, unknown> } | undefined;
          await getDesktopRuntime()?.trackUsageEvent?.(trackPayload?.kind || "", trackPayload?.detail);
          event.source?.postMessage({ type: "gtw-desktop-runtime-response", id, ok: true, result: { ok: true } }, { targetOrigin: replyTargetOrigin(event.origin) });
          return;
        }
        if (method === "removeImageBackground") {
          const result = await getDesktopRuntime()?.removeImageBackground?.(payload as RemoveBackgroundDesktopRequest);
          if (!result) throw new Error("工作台未提供本地抠图能力。");
          event.source?.postMessage({ type: "gtw-desktop-runtime-response", id, ok: true, result }, { targetOrigin: replyTargetOrigin(event.origin), transfer: [result.bytes] });
          return;
        }
        if (method === "chooseDesignSavePath") {
          const result = await getDesktopRuntime()?.chooseDesignSavePath?.();
          event.source?.postMessage({ type: "gtw-desktop-runtime-response", id, ok: true, result }, { targetOrigin: replyTargetOrigin(event.origin) });
          return;
        }
        if (method === "chooseDesignOpenPath") {
          const result = await getDesktopRuntime()?.chooseDesignOpenPath?.();
          event.source?.postMessage({ type: "gtw-desktop-runtime-response", id, ok: true, result }, { targetOrigin: replyTargetOrigin(event.origin) });
          return;
        }
        if (method === "readAbsoluteFile") {
          const bridgePayload = payload as { path?: string } | undefined;
          if (!bridgePayload?.path) throw new Error("读取设计文件缺少 path。");
          const result = await getDesktopRuntime()?.readAbsoluteFile?.(bridgePayload.path);
          if (!result) throw new Error("读取设计文件失败。");
          event.source?.postMessage({ type: "gtw-desktop-runtime-response", id, ok: true, result }, { targetOrigin: replyTargetOrigin(event.origin), transfer: [result] });
          return;
        }
        if (method === "writeAbsoluteFile") {
          const bridgePayload = payload as { path?: string; bytes?: ArrayBuffer } | undefined;
          if (!bridgePayload?.path || !bridgePayload.bytes) throw new Error("写入设计文件缺少 path 或 bytes。");
          await getDesktopRuntime()?.writeAbsoluteFile?.(bridgePayload.path, bridgePayload.bytes);
          void refreshDesignProjects();
          event.source?.postMessage({ type: "gtw-desktop-runtime-response", id, ok: true }, { targetOrigin: replyTargetOrigin(event.origin) });
          return;
        }
        if (method === "proxyHttpRequest") {
          const result = await getDesktopRuntime()?.proxyHttpRequest?.(payload as ProxyHttpRequest);
          if (!result) throw new Error("工作台未提供桌面 HTTP 代理。");
          event.source?.postMessage({ type: "gtw-desktop-runtime-response", id, ok: true, result }, { targetOrigin: replyTargetOrigin(event.origin), transfer: [result.body] });
          return;
        }
        if (method === "listDesignProjects") {
          const result = await getDesktopRuntime()?.listDesignProjects?.();
          event.source?.postMessage({ type: "gtw-desktop-runtime-response", id, ok: true, result: result ?? [] }, { targetOrigin: replyTargetOrigin(event.origin) });
          return;
        }
        if (method === "listPlugins") {
          const result = await getDesktopRuntime()?.listPlugins?.();
          event.source?.postMessage({ type: "gtw-desktop-runtime-response", id, ok: true, result: result ?? { plugins: [], errors: [] } }, { targetOrigin: replyTargetOrigin(event.origin) });
          return;
        }
        if (method === "readPluginFile") {
          const bridgePayload = payload as { pluginId?: string; relativePath?: string } | undefined;
          if (!bridgePayload?.pluginId || !bridgePayload.relativePath) throw new Error("读取插件文件缺少 pluginId 或 relativePath。");
          const result = await getDesktopRuntime()?.readPluginFile?.(bridgePayload.pluginId, bridgePayload.relativePath);
          if (!result) throw new Error("读取插件文件失败。");
          event.source?.postMessage({ type: "gtw-desktop-runtime-response", id, ok: true, result }, { targetOrigin: replyTargetOrigin(event.origin), transfer: [result] });
          return;
        }
        if (method === "revealPluginDirectory") {
          await getDesktopRuntime()?.revealPluginDirectory?.();
          event.source?.postMessage({ type: "gtw-desktop-runtime-response", id, ok: true, result: { ok: true } }, { targetOrigin: replyTargetOrigin(event.origin) });
          return;
        }
        if (method === "listLocalLogoAssets") {
          const result = await getDesktopRuntime()?.listLocalLogoAssets?.();
          event.source?.postMessage({ type: "gtw-desktop-runtime-response", id, ok: true, result: result ?? [] }, { targetOrigin: replyTargetOrigin(event.origin) });
          return;
        }
        if (method === "readLocalLogoAsset") {
          const bridgePayload = payload as { relativePath?: string } | undefined;
          if (!bridgePayload?.relativePath) throw new Error("读取 Logo 缺少 relativePath。");
          const result = await getDesktopRuntime()?.readLocalLogoAsset?.(bridgePayload.relativePath);
          if (!result) throw new Error("读取 Logo 文件失败。");
          event.source?.postMessage({ type: "gtw-desktop-runtime-response", id, ok: true, result }, { targetOrigin: replyTargetOrigin(event.origin), transfer: [result] });
          return;
        }
        if (method === "listSystemFonts") {
          const result = await getDesktopRuntime()?.listSystemFonts?.();
          event.source?.postMessage({ type: "gtw-desktop-runtime-response", id, ok: true, result: result ?? [] }, { targetOrigin: replyTargetOrigin(event.origin) });
          return;
        }
        if (method === "loadSystemFont") {
          const bridgePayload = payload as { family?: string; style?: string } | undefined;
          if (!bridgePayload?.family) throw new Error("加载系统字体缺少 family。");
          const result = await getDesktopRuntime()?.loadSystemFont?.(bridgePayload.family, bridgePayload.style || "Regular");
          if (!result) throw new Error("加载系统字体失败。");
          event.source?.postMessage({ type: "gtw-desktop-runtime-response", id, ok: true, result }, { targetOrigin: replyTargetOrigin(event.origin), transfer: [result] });
          return;
        }
        throw new Error(`当前工作台暂不支持桌面能力：${method || "unknown"}`);
      } catch (error) {
        event.source?.postMessage({ type: "gtw-desktop-runtime-response", id, ok: false, error: error instanceof Error ? error.message : String(error) }, { targetOrigin: replyTargetOrigin(event.origin) });
      }
    };

    const handleLocalDirectoryRequest = async (event: MessageEvent) => {
      if (!isTrustedAiStudioOrigin(event.origin) || event.data?.type !== "gtw-local-directory-request") return;
      const { id, method, payload } = event.data as {
        id?: string;
        method?: string;
        payload?: { key?: string; relativePath?: string; content?: string; bytes?: ArrayBuffer };
      };
      if (!id) return;
      const runtime = getDesktopRuntime();
      try {
        if (!runtime) throw new Error("工作台未提供桌面文件系统运行时。");
        const key = payload?.key as "designFiles" | "logos" | "aiStudio" | "materials" | "plugins";
        const relativePath = payload?.relativePath || "";
        if (method === "readFile") {
          const bytes = await runtime.readFile?.(key, relativePath);
          event.source?.postMessage({ type: "gtw-local-directory-response", id, ok: true, result: bytes }, { targetOrigin: replyTargetOrigin(event.origin), transfer: bytes ? [bytes] : [] });
          return;
        }
        if (method === "readTextFile") {
          const text = await runtime.readTextFile?.(key, relativePath);
          event.source?.postMessage({ type: "gtw-local-directory-response", id, ok: true, result: text }, { targetOrigin: replyTargetOrigin(event.origin) });
          return;
        }
        if (method === "writeFile") {
          if (!payload?.bytes) throw new Error("写入文件缺少 bytes。");
          await runtime.writeFile?.(key, relativePath, payload.bytes);
          event.source?.postMessage({ type: "gtw-local-directory-response", id, ok: true }, { targetOrigin: replyTargetOrigin(event.origin) });
          return;
        }
        if (method === "writeTextFile") {
          await runtime.writeTextFile?.(key, relativePath, payload?.content || "");
          event.source?.postMessage({ type: "gtw-local-directory-response", id, ok: true }, { targetOrigin: replyTargetOrigin(event.origin) });
          return;
        }
        if (method === "removeFile") {
          await runtime.removeFile?.(key, relativePath);
          event.source?.postMessage({ type: "gtw-local-directory-response", id, ok: true }, { targetOrigin: replyTargetOrigin(event.origin) });
          return;
        }
        throw new Error(`当前工作台暂不支持本地目录能力：${method || "unknown"}`);
      } catch (error) {
        event.source?.postMessage({ type: "gtw-local-directory-response", id, ok: false, error: error instanceof Error ? error.message : String(error) }, { targetOrigin: replyTargetOrigin(event.origin) });
      }
    };

    window.addEventListener("message", handleDesktopRuntimeRequest);
    window.addEventListener("message", handleLocalDirectoryRequest);
    const handleEmbeddedNavigation = (event: MessageEvent) => {
      if (!isTrustedEditorOrigin(event.origin) || event.data?.type !== embeddedNavigateHomeMessageType) return;
      setPage("home");
    };
    const handleEmbeddedThemeRequest = (event: MessageEvent) => {
      if (!isTrustedAiStudioOrigin(event.origin) || event.data?.type !== embeddedThemeRequestMessageType) return;
      const themeMode = event.data?.themeMode;
      if (themeMode !== "light" && themeMode !== "dark" && themeMode !== "auto") return;
      setSettings((current) => {
        if (current.themeMode === themeMode) return current;
        const next = { ...current, themeMode };
        writeAppSettings(next);
        return next;
      });
    };
    const handleEmbeddedAppContextRequest = (event: MessageEvent) => {
      if (!isTrustedDesktopRuntimeOrigin(event.origin) || event.data?.type !== embeddedAppContextRequestMessageType || !event.source) return;
      const currentSettings = settingsRef.current;
      event.source.postMessage(
        {
          type: embeddedAppContextMessageType,
          appKey: event.data?.appKey,
          active: true,
          profile: {
            avatarDataUrl: currentSettings.profile.avatarDataUrl,
            fullName: currentSettings.profile.fullName,
          },
          logo: {
            bridgeLogoDataUrl: currentSettings.logo.bridgeLogoDataUrl,
          },
          editor: {
            autosaveEnabled: currentSettings.editor.autosaveEnabled,
            ai: currentSettings.editor.ai,
          },
        },
        { targetOrigin: replyTargetOrigin(event.origin) },
      );
    };
    const handleEmbeddedEditorPreferences = (event: MessageEvent) => {
      if (!isTrustedEditorOrigin(event.origin) || event.data?.type !== embeddedEditorPreferencesMessageType) return;
      const autosaveEnabled = event.data?.editor?.autosaveEnabled;
      const aiSettings = event.data?.editor?.ai;
      if (typeof autosaveEnabled !== "boolean" && !aiSettings) return;
      setSettings((current) => {
        const nextAutosaveEnabled =
          typeof autosaveEnabled === "boolean" ? autosaveEnabled : current.editor.autosaveEnabled;
        const nextAI = mergeEditorAISettings(current.editor.ai, aiSettings);
        if (
          current.editor.autosaveEnabled === nextAutosaveEnabled &&
          current.editor.ai.providerID === nextAI.providerID &&
          current.editor.ai.apiKey === nextAI.apiKey &&
          current.editor.ai.modelID === nextAI.modelID &&
          current.editor.ai.customBaseURL === nextAI.customBaseURL &&
          current.editor.ai.customModelID === nextAI.customModelID &&
          current.editor.ai.customAPIType === nextAI.customAPIType &&
          current.editor.ai.maxOutputTokens === nextAI.maxOutputTokens
        ) {
          return current;
        }
        const next = {
          ...current,
          editor: {
            ...current.editor,
            autosaveEnabled: nextAutosaveEnabled,
            ai: nextAI,
          },
        };
        writeAppSettings(next);
        return next;
      });
    };
    const handleAiTaskMessage = (event: MessageEvent) => {
      if (!isTrustedDesktopRuntimeOrigin(event.origin)) return;
      const data = event.data as { type?: unknown; id?: unknown; kind?: unknown; payload?: unknown; ok?: unknown; result?: unknown; error?: unknown; provider?: unknown } | null;
      if (!data || typeof data.type !== "string") return;

      if (data.type === aiTaskProviderReadyMessageType && data.provider === "ai-studio" && event.source) {
        aiTaskProviderRef.current = { source: event.source, origin: event.origin };
        pendingAiTasksRef.current.forEach((pending, pendingId) => {
          if (pending.forwarded) return;
          forwardAiTaskToProvider(pendingId, pending);
        });
        return;
      }

      if (data.type === aiTaskRequestMessageType && typeof data.id === "string" && event.source) {
        const providerRequestId = createWorkbenchRequestId("ai-task");
        const timeout = window.setTimeout(() => {
          const pending = pendingAiTasksRef.current.get(providerRequestId);
          if (!pending) return;
          pendingAiTasksRef.current.delete(providerRequestId);
          postWindowMessage(pending.source, { type: aiTaskResponseMessageType, id: pending.id, ok: false, error: "AIStudio 任务服务启动超时。" }, pending.origin);
        }, 60_000);
        const pending = { source: event.source, origin: event.origin, id: data.id, kind: data.kind, payload: data.payload, forwarded: false, timeout };
        pendingAiTasksRef.current.set(providerRequestId, pending);
        if (!aiTaskProviderRef.current) {
          setAiStudioMounted(true);
          return;
        }
        forwardAiTaskToProvider(providerRequestId, pending);
        return;
      }

      if (data.type === aiTaskProviderResponseMessageType && typeof data.id === "string") {
        const pending = pendingAiTasksRef.current.get(data.id);
        if (!pending) return;
        pendingAiTasksRef.current.delete(data.id);
        window.clearTimeout(pending.timeout);
        postWindowMessage(
          pending.source,
          { type: aiTaskResponseMessageType, id: pending.id, ok: data.ok === true, result: data.result, error: typeof data.error === "string" ? data.error : undefined },
          pending.origin,
          transferablesFromUnknown(data.result),
        );
      }
    };
    const forwardAiTaskToProvider = (
      id: string,
      pending: {
        kind: unknown;
        payload: unknown;
        forwarded: boolean;
      },
    ) => {
      const provider = aiTaskProviderRef.current;
      const stored = pendingAiTasksRef.current.get(id);
      if (!provider || !stored || stored.forwarded) return;
      stored.forwarded = true;
      postWindowMessage(
        provider.source,
        { type: aiTaskProviderRequestMessageType, id, kind: pending.kind, payload: pending.payload },
        provider.origin,
        transferablesFromUnknown(pending.payload),
      );
    };
    const cleanupPluginBridge = (pluginId: string, notifyEditor = false) => {
      const bridge = pluginWindowsRef.current.get(pluginId);
      if (!bridge) return;
      if (bridge.kind === "browser") {
        window.clearInterval(bridge.cleanupId);
      } else {
        bridge.cleanup.forEach((fn) => fn());
      }
      pluginWindowsRef.current.delete(pluginId);
      if (notifyEditor) {
        postWindowMessage(
          bridge.editorSource,
          { type: pluginWindowClosedMessageType, pluginId },
          bridge.editorOrigin,
        );
      }
    };
    const handleNativePluginRequest = (payload: unknown) => {
      const request = payload as { pluginId?: unknown; pluginWindowLabel?: unknown; data?: unknown } | null;
      const pluginId = typeof request?.pluginId === "string" ? request.pluginId : "";
      const pluginWindowLabel = typeof request?.pluginWindowLabel === "string" ? request.pluginWindowLabel : "";
      const requestData = request?.data;
      if (!pluginId || !pluginWindowLabel) return;
      const bridge = pluginWindowsRef.current.get(pluginId);
      if (!bridge || bridge.kind !== "native" || bridge.label !== pluginWindowLabel) return;
      postWindowMessage(
        bridge.editorSource,
        {
          type: pluginWindowRelayMessageType,
          pluginId,
          pluginOrigin: "tauri://plugin-window",
          data: requestData,
        },
        bridge.editorOrigin,
      );
    };
    const handlePluginWindowMessage = (event: MessageEvent) => {
      const data = event.data as {
        type?: unknown;
        id?: unknown;
        pluginId?: unknown;
        url?: unknown;
        name?: unknown;
        features?: unknown;
        pluginOrigin?: unknown;
        kind?: unknown;
        data?: unknown;
      } | null;
      if (!data) return;

      if (data.type === pluginWindowOpenRequestMessageType) {
        if (!isTrustedEmbeddedEditorOrigin(event.origin) || !event.source) return;
        const pluginId = typeof data.pluginId === "string" ? data.pluginId : "";
        const url = typeof data.url === "string" ? data.url : "";
        const requestId = typeof data.id === "string" ? data.id : "";
        if (!pluginId || !url || !requestId) return;

        cleanupPluginBridge(pluginId);
        if (isTauriDesktop()) {
          void openNativePluginWindow(pluginId, url, typeof data.name === "string" ? data.name : undefined, typeof data.features === "string" ? data.features : undefined)
            .then(async (nativeWindow) => {
              const cleanup: UnlistenFn[] = [
                await nativeWindow.window.once("tauri://destroyed", () => {
                  cleanupPluginBridge(pluginId, true);
                }),
              ];
              pluginWindowsRef.current.set(pluginId, {
                kind: "native",
                window: nativeWindow.window,
                label: nativeWindow.label,
                editorSource: event.source as MessageEventSource,
                editorOrigin: event.origin,
                cleanup,
              });
              postWindowMessage(
                event.source as MessageEventSource,
                { type: pluginWindowOpenResponseMessageType, id: requestId, pluginId, ok: true },
                event.origin,
              );
            })
            .catch((error) => {
              postWindowMessage(
                event.source as MessageEventSource,
                {
                  type: pluginWindowOpenResponseMessageType,
                  id: requestId,
                  pluginId,
                  ok: false,
                  error: error instanceof Error ? error.message : "插件窗口打开失败。",
                },
                event.origin,
              );
            });
          return;
        }
        const child = window.open(
          url,
          typeof data.name === "string" ? data.name : `gaotuya-plugin-${pluginId}`,
          typeof data.features === "string" ? data.features : undefined,
        );
        if (!child) {
          postWindowMessage(
            event.source,
            {
              type: pluginWindowOpenResponseMessageType,
              id: requestId,
              pluginId,
              ok: false,
              error: "插件窗口被浏览器拦截。",
            },
            event.origin,
          );
          return;
        }

        const cleanupId = window.setInterval(() => {
          if (!child.closed) return;
          cleanupPluginBridge(pluginId, true);
        }, 1000);
        pluginWindowsRef.current.set(pluginId, {
          kind: "browser",
          child,
          editorSource: event.source,
          editorOrigin: event.origin,
          cleanupId,
        });
        postWindowMessage(
          event.source,
          { type: pluginWindowOpenResponseMessageType, id: requestId, pluginId, ok: true },
          event.origin,
        );
        return;
      }

      if (data.type === pluginWindowRelayMessageType) {
        if (!isTrustedEmbeddedEditorOrigin(event.origin)) return;
        const pluginId = typeof data.pluginId === "string" ? data.pluginId : "";
        const bridge = pluginId ? pluginWindowsRef.current.get(pluginId) : undefined;
        if (!bridge || event.source !== bridge.editorSource) return;
        if (bridge.kind === "native") {
          void emitNativePluginResponse(bridge.label, pluginId, data.data);
        } else {
          postPluginWindowMessage(
            bridge.child,
            data.data,
            typeof data.pluginOrigin === "string" ? data.pluginOrigin : bridge.pluginOrigin,
          );
        }
        return;
      }

      if (data.kind === "gaotuya.plugin.request") {
        const bridge = [...pluginWindowsRef.current.entries()].find(([, item]) => item.kind === "browser" && item.child === event.source);
        if (!bridge) return;
        const [pluginId, state] = bridge;
        if (state.kind !== "browser") return;
        state.pluginOrigin = event.origin;
        postWindowMessage(
          state.editorSource,
          {
            type: pluginWindowRelayMessageType,
            pluginId,
            pluginOrigin: event.origin,
            data,
          },
          state.editorOrigin,
        );
      }
    };
    window.addEventListener("message", handleEmbeddedNavigation);
    window.addEventListener("message", handleEmbeddedThemeRequest);
    window.addEventListener("message", handleEmbeddedAppContextRequest);
    window.addEventListener("message", handleEmbeddedEditorPreferences);
    window.addEventListener("message", handleAiTaskMessage);
    window.addEventListener("message", handlePluginWindowMessage);
    let nativePluginUnlisten: UnlistenFn | undefined;
    void import("@tauri-apps/api/event").then(({ listen }) =>
      listen(pluginNativeRequestEvent, (event) => {
        handleNativePluginRequest(event.payload);
      }).then((fn) => {
        nativePluginUnlisten = fn;
      }),
    ).catch(() => undefined);
    return () => {
      window.removeEventListener("message", handleDesktopRuntimeRequest);
      window.removeEventListener("message", handleLocalDirectoryRequest);
      window.removeEventListener("message", handleEmbeddedNavigation);
      window.removeEventListener("message", handleEmbeddedThemeRequest);
      window.removeEventListener("message", handleEmbeddedAppContextRequest);
      window.removeEventListener("message", handleEmbeddedEditorPreferences);
      window.removeEventListener("message", handleAiTaskMessage);
      window.removeEventListener("message", handlePluginWindowMessage);
      nativePluginUnlisten?.();
      pluginWindowsRef.current.forEach((bridge) => {
        if (bridge.kind === "browser") window.clearInterval(bridge.cleanupId);
        else bridge.cleanup.forEach((fn) => fn());
      });
      pluginWindowsRef.current.clear();
    };
  }, []);

  const updateSettings = (nextSettings: typeof settings) => {
    setSettings(nextSettings);
    writeAppSettings(nextSettings);
  };
  const editorCanvasOpen = page === "editor" && Boolean(editorLaunch);
  const showTopbar = !editorCanvasOpen && page !== "ai-studio";

  useEffect(() => {
    if (page === "ai-studio") setAiStudioMounted(true);
  }, [page]);

  useEffect(() => {
    if (page === "editor") setEditorMounted(true);
  }, [page]);

  const openEditor = async () => {
    clearEditorLaunchIntent();
    setEditorLaunch(null);
    setPage("editor");
  };

  const refreshDesignProjects = async () => {
    setDesignProjectsLoading(true);
    setDesignProjectBusyAction((current) => current ?? "refresh");
    try {
      const projects = (await getDesktopRuntime()?.listDesignProjects?.()) ?? [];
      setDesignProjects(projects);
    } catch (error) {
      console.warn("[workbench] 读取本地设计项目失败", error);
      setDesignProjects([]);
    } finally {
      setDesignProjectsLoading(false);
      setDesignProjectBusyAction((current) => (current === "refresh" ? undefined : current));
    }
  };

  useEffect(() => {
    if ((page !== "editor" && page !== "home") || editorLaunch) return;
    void refreshDesignProjects();
  }, [editorLaunch, page]);

  const openEditorCanvas = (filePath: string) => {
    if (!filePath) {
      void openEditor();
      return;
    }
    const launch = { nonce: Date.now(), filePath };
    writeEditorLaunchIntent(launch);
    setEditorMounted(true);
    setEditorLaunch(launch);
    setPage("editor");
  };

  const createBlankDesignProject = async () => {
    setDesignProjectBusyAction("new");
    try {
      const runtime = getDesktopRuntime();
      const designDirectory = await runtime?.getDirectory?.("designFiles");
      if (!designDirectory) {
        setPage("settings");
        return;
      }

      const existingNames = designProjects.map((project) => project.folderName.split(/[\\/]/).pop() || project.name);
      const fileName = nextBlankDesignFileName(existingNames);
      const launch = { nonce: Date.now(), blankFilePath: joinLocalPath(designDirectory, fileName) };
      writeEditorLaunchIntent(launch);
      setEditorLaunch(launch);
      setPage("editor");
    } catch (error) {
      console.warn("[workbench] 创建空白设计文件失败", error);
      setPage("settings");
    } finally {
      setDesignProjectBusyAction(undefined);
    }
  };

  const handleOpenDesignProject = async (project: DesignProjectSummary) => {
    setDesignProjectBusyAction("open");
    try {
      if (!project.absolutePath) {
        throw new Error("本地设计文件缺少真实路径。");
      }
      touchRecentDesignHistory(project, setRecentDesignHistory);
      openEditorCanvas(project.absolutePath);
    } finally {
      setDesignProjectBusyAction(undefined);
    }
  };

  const handleDeleteDesignProjects = async (projects: readonly DesignProjectSummary[]) => {
    if (projects.length === 0) return;
    setDesignProjectBusyAction("delete");
    try {
      const runtime = getDesktopRuntime();
      await Promise.all(
        projects.map((project) => runtime?.removeFile?.("designFiles", project.documentRelativePath)),
      );
      await refreshDesignProjects();
    } finally {
      setDesignProjectBusyAction(undefined);
    }
  };

  const selectPage = (nextPage: WorkspacePageKey) => {
    if (nextPage === "editor") {
      void openEditor();
      return;
    }
    setPage(nextPage);
  };

  const renderPage = () => {
    if (page === "editor") {
      return (
        <DesignProjectsPage
          projects={designProjects}
          recentDesignHistory={recentDesignHistory}
          loading={designProjectsLoading}
          busyAction={designProjectBusyAction}
          searchValue={searchValue}
          onRefresh={() => void refreshDesignProjects()}
          onCreateBlank={() => void createBlankDesignProject()}
          onOpenProject={(project) => void handleOpenDesignProject(project)}
          onDeleteProjects={(projects) => handleDeleteDesignProjects(projects)}
          onOpenRecent={(entry) => entry.folderName ? openEditorCanvas(entry.folderName) : void openEditor()}
          onOpenSettings={() => setPage("settings")}
        />
      );
    }

    if (page === "resources") {
      return (
        <ResourceCenterPage
          searchValue={searchValue}
          onFontLibraryChanged={() => setFontLibraryVersion((version) => version + 1)}
        />
      );
    }

    if (page === "settings") {
      return (
        <SettingsPage
          settings={settings}
          themeMode={settings.themeMode}
          onThemeModeChange={(themeMode) => updateSettings({ ...settings, themeMode })}
          onSettingsChange={updateSettings}
        />
      );
    }

    return (
      <HomePage
        onOpenAiStudio={() => setPage("ai-studio")}
        onOpenResources={() => setPage("resources")}
        onOpenEditor={() => void openEditor()}
        searchValue={searchValue}
        designProjects={designProjects}
      />
    );
  };

  const pageHostClassName =
    editorCanvasOpen
      ? "gtw-page-host gtw-page-host--editor"
      : page === "editor"
        ? "gtw-page-host"
        : `gtw-page-host gtw-page-host--${page}`;
  const activeMenuProfile = editorCanvasOpen ? "editor" : page === "ai-studio" ? "ai-studio" : "workbench";

  useEffect(() => {
    void getDesktopRuntime()?.setActiveAppMenu?.(activeMenuProfile).catch((error) => {
      console.warn("[workbench] 切换桌面菜单失败", error);
    });
  }, [activeMenuProfile]);

  useEffect(() => {
    void getDesktopRuntime()?.syncWindowAppearance?.(settings.themeMode, settings.closeWindowBehavior).catch((error) => {
      console.warn("[workbench] 同步桌面窗口外观失败", error);
    });
  }, [settings.closeWindowBehavior, settings.themeMode]);

  return (
    <main
      className="gtw-app-shell"
      data-gtw-theme={resolvedTheme}
      style={{ "--gtw-ui-scale": String(settings.uiScalePercent / 100) } as CSSProperties}
    >
      <section className="gtw-workspace-frame">
        <aside className="gtw-sidebar gtw-sidebar--collapsed" aria-label="工作台导航">
          <div className="gtw-logo-block">
            <div className="gtw-logo-image-wrap">
              <img src="/gaotuya-trimmed.png" alt="搞图鸭" className="gtw-logo-image" />
            </div>
          </div>

          <nav className="gtw-sidebar-nav">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  type="button"
                  className={page === item.key ? "gtw-nav-item gtw-nav-item--active" : "gtw-nav-item"}
                  onClick={() => selectPage(item.key)}
                  title={item.label}
                >
                  <span className="gtw-nav-icon">
                    <Icon size={17} strokeWidth={1.9} />
                  </span>
                </button>
              );
            })}
          </nav>

          <div className="gtw-sidebar-section">
            <button
              type="button"
              className={page === "resources" ? "gtw-nav-item gtw-nav-item--section gtw-nav-item--active" : "gtw-nav-item gtw-nav-item--section"}
              onClick={() => setPage("resources")}
              title="资源中心"
            >
              <span className="gtw-nav-icon">
                <WorkspaceResourcesIcon size={17} strokeWidth={1.9} />
              </span>
            </button>
          </div>

          <div className="gtw-sidebar-footer">
            <MessageSidebarButton />
            <div className="gtw-sidebar-utility-slot">
              <button
                className={page === "settings" ? "gtw-nav-item gtw-nav-item--active" : "gtw-nav-item"}
                type="button"
                onClick={() => setPage("settings")}
                title="全局设置"
              >
                <span className="gtw-nav-icon">
                  <WorkspaceSettingsIcon size={17} strokeWidth={1.9} />
                </span>
              </button>
            </div>
          </div>
        </aside>

        <section className="gtw-main-panel">
          <WindowTitlebar />
          {showTopbar ? (
            <header className="gtw-topbar">
              <label className="gtw-topbar-search">
                <WorkspaceSearchIcon size={15} strokeWidth={1.9} className="gtw-topbar-search-icon" />
                <input
                  placeholder="搜索项目、资源或工具"
                  value={searchValue}
                  onChange={(event) => setSearchValue(event.target.value)}
                />
              </label>
              <div className="gtw-topbar-user">
                <button className="gtw-topbar-profile" type="button" onClick={() => setPage("settings")}>
                  <img src={settings.profile.avatarDataUrl || "/gaotuya-trimmed.png"} alt="" className="gtw-topbar-avatar" />
                  <span className="gtw-topbar-user-copy">
                    <strong>{settings.profile.fullName || "搞图鸭"}</strong>
                    <span>{settings.profile.department || defaultProfileStatus}</span>
                  </span>
                </button>
              </div>
            </header>
          ) : null}

          {page !== "ai-studio" && !editorCanvasOpen ? <div className={pageHostClassName}>{renderPage()}</div> : null}
          {editorMounted ? (
            <section className={editorCanvasOpen ? "gtw-editor-route gtw-editor-route--active" : "gtw-editor-route gtw-editor-route--standby"} aria-hidden={!editorCanvasOpen}>
              <EmbeddedAppPage
                appKey="editor"
                title="开始设计"
                url={editorUrl}
                active={editorCanvasOpen}
                themeMode={settings.themeMode}
                resolvedTheme={resolvedTheme}
                profile={settings.profile}
                logo={settings.logo}
                editorPreferences={settings.editor}
                fontLibraryVersion={fontLibraryVersion}
                openFilePath={editorLaunch?.filePath}
                blankFilePath={editorLaunch?.blankFilePath}
                launchNonce={editorLaunch?.nonce}
                onBlankFileCreated={(path) => {
                  const launch = { nonce: editorLaunch?.nonce ?? Date.now(), filePath: path };
                  setEditorLaunch(launch);
                  touchRecentDesignHistory(
                    {
                      documentId: `file:${path}`,
                      name: path.split(/[\\/]/).pop()?.replace(/\.fig$/i, "") || "未命名设计",
                      updatedAt: new Date().toISOString(),
                      boardCount: 0,
                      assetCount: 0,
                      folderName: path,
                      documentRelativePath: path,
                      absolutePath: path,
                      previewRelativePath: undefined,
                    },
                    setRecentDesignHistory,
                  );
                  void refreshDesignProjects();
                }}
              />
            </section>
          ) : null}
          {aiStudioMounted ? (
            <section className={page === "ai-studio" ? "gtw-ai-studio-route gtw-ai-studio-route--active" : "gtw-ai-studio-route gtw-ai-studio-route--standby"} aria-hidden={page !== "ai-studio"}>
              <EmbeddedAppPage key="ai-studio" appKey="ai-studio" title="AI Studio" url={aiStudioUrl} active={page === "ai-studio"} themeMode={settings.themeMode} resolvedTheme={resolvedTheme} profile={settings.profile} logo={settings.logo} editorPreferences={settings.editor} />
            </section>
          ) : null}
        </section>
      </section>
    </main>
  );
}

function isWindowsTauriDesktop() {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window && navigator.userAgent.includes("Windows");
}

async function controlDesktopWindow(action: "minimize" | "toggleMaximize" | "close") {
  if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  const currentWindow = getCurrentWindow();
  if (action === "minimize") {
    await currentWindow.minimize();
    return;
  }
  if (action === "toggleMaximize") {
    await currentWindow.toggleMaximize();
    return;
  }
  await currentWindow.close();
}

async function startDesktopWindowDragging(event: MouseEvent<HTMLElement>) {
  if (event.button !== 0 || typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return;
  const target = event.target as HTMLElement | null;
  if (target?.closest("button")) return;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  await getCurrentWindow().startDragging();
}

function WindowTitlebar() {
  const [showWindowsControls, setShowWindowsControls] = useState(false);

  useEffect(() => {
    setShowWindowsControls(isWindowsTauriDesktop());
  }, []);

  return (
    <div className="gtw-window-titlebar-spacer" data-tauri-drag-region onMouseDown={(event) => void startDesktopWindowDragging(event)}>
      {showWindowsControls ? (
        <div className="gtw-window-controls" aria-label="窗口控制">
          <button type="button" className="gtw-window-control" aria-label="最小化" title="最小化" onClick={() => void controlDesktopWindow("minimize")}>
            <Minus size={14} strokeWidth={2} />
          </button>
          <button type="button" className="gtw-window-control" aria-label="最大化或还原" title="最大化或还原" onClick={() => void controlDesktopWindow("toggleMaximize")}>
            <Square size={12} strokeWidth={2} />
          </button>
          <button type="button" className="gtw-window-control gtw-window-control--close" aria-label="关闭" title="关闭" onClick={() => void controlDesktopWindow("close")}>
            <X size={15} strokeWidth={2} />
          </button>
        </div>
      ) : null}
    </div>
  );
}

const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

function readRecentDesignHistory(): RecentDesignSummary[] {
  try {
    const raw = window.localStorage.getItem(recentDesignHistoryStorageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RecentDesignSummary[];
    return Array.isArray(parsed) ? parsed.filter((entry) => entry && typeof entry.documentId === "string" && typeof entry.name === "string") : [];
  } catch {
    return [];
  }
}

function writeRecentDesignHistory(history: RecentDesignSummary[]) {
  window.localStorage.setItem(recentDesignHistoryStorageKey, JSON.stringify(history.slice(0, 12)));
}

function normalizeEditorLaunch(value: unknown): EditorLaunch | null {
  const launch = value as Partial<EditorLaunch> | null;
  if (!launch || typeof launch !== "object") return null;
  const filePath = typeof launch.filePath === "string" && launch.filePath ? launch.filePath : undefined;
  const blankFilePath = typeof launch.blankFilePath === "string" && launch.blankFilePath ? launch.blankFilePath : undefined;
  if (!filePath && !blankFilePath) return null;
  return {
    nonce: typeof launch.nonce === "number" && Number.isFinite(launch.nonce) ? launch.nonce : Date.now(),
    ...(filePath ? { filePath } : {}),
    ...(blankFilePath && !filePath ? { blankFilePath } : {}),
  };
}

function readEditorLaunchIntent(): EditorLaunch | null {
  try {
    const raw =
      window.localStorage.getItem(editorLaunchStorageKey) ??
      window.sessionStorage.getItem(editorLaunchStorageKey);
    if (!raw) return null;
    clearEditorLaunchIntent();
    return normalizeEditorLaunch(JSON.parse(raw));
  } catch {
    clearEditorLaunchIntent();
    return null;
  }
}

function writeEditorLaunchIntent(launch: EditorLaunch) {
  window.localStorage.setItem(editorLaunchStorageKey, JSON.stringify(launch));
  window.sessionStorage.setItem(editorLaunchStorageKey, JSON.stringify(launch));
}

function clearEditorLaunchIntent() {
  window.localStorage.removeItem(editorLaunchStorageKey);
  window.sessionStorage.removeItem(editorLaunchStorageKey);
}

function createWorkbenchRequestId(prefix: string) {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return `${prefix}-${crypto.randomUUID()}`;
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function postWindowMessage(source: MessageEventSource, message: unknown, targetOrigin: string, transfer: Transferable[] = []) {
  if ("postMessage" in source && typeof source.postMessage === "function") {
    source.postMessage(message, { targetOrigin, transfer });
  }
}

function replyTargetOrigin(origin: string) {
  return origin === "null" ? "*" : origin;
}

function isTrustedEmbeddedEditorOrigin(origin: string) {
  return origin === trustedEditorOrigin || origin === "gaotuya-editor://editor";
}

function postPluginWindowMessage(target: Window, message: unknown, targetOrigin?: string) {
  target.postMessage(message, targetOrigin && targetOrigin !== "null" ? targetOrigin : "*");
}

function isTauriDesktop() {
  return isTauriDesktopRuntime();
}

async function openNativePluginWindow(pluginId: string, url: string, name?: string, features?: string): Promise<{ label: string; window: WebviewWindow }> {
  const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
  const width = readWindowFeatureNumber(features, "width", 960);
  const height = readWindowFeatureNumber(features, "height", 720);
  const resizable = !features || !/resizable\s*=\s*no/i.test(features);
  const label = `plugin-${sanitizePluginWindowLabel(pluginId)}`;
  const existing = await WebviewWindow.getByLabel(label);
  if (existing) await existing.close().catch(() => undefined);
  const pluginWindow = new WebviewWindow(label, {
    url: appendPluginWindowLabel(url, label),
    title: name || `搞图鸭插件 - ${pluginId}`,
    width,
    height,
    minWidth: Math.min(width, 720),
    minHeight: Math.min(height, 520),
    resizable,
    center: true,
  });
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const timeout = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error("插件窗口创建超时。"));
    }, 8000);
    void pluginWindow.once("tauri://created", () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      resolve();
    });
    void pluginWindow.once("tauri://error", (event) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      reject(new Error(typeof event.payload === "string" ? event.payload : "插件窗口创建失败。"));
    });
  });
  return { label, window: pluginWindow };
}

async function emitNativePluginResponse(label: string, pluginId: string, data: unknown) {
  const { emitTo } = await import("@tauri-apps/api/event");
  await emitTo(label, pluginNativeResponseEvent, { pluginId, data });
}

function readWindowFeatureNumber(features: string | undefined, key: "width" | "height", fallback: number) {
  const match = features?.match(new RegExp(`${key}\\s*=\\s*(\\d+)`, "i"));
  return match ? Math.max(1, Number(match[1])) : fallback;
}

function sanitizePluginWindowLabel(pluginId: string) {
  const normalized = pluginId.replace(/[^a-zA-Z0-9_:/-]/g, "-");
  return normalized || "local";
}

function appendPluginWindowLabel(url: string, label: string) {
  try {
    const next = new URL(url);
    next.searchParams.set("gtwPluginWindowLabel", label);
    return next.toString();
  } catch {
    const separator = url.includes("?") ? "&" : "?";
    return `${url}${separator}gtwPluginWindowLabel=${encodeURIComponent(label)}`;
  }
}

function transferablesFromUnknown(value: unknown): Transferable[] {
  if (value instanceof ArrayBuffer) return [value];
  if (!value || typeof value !== "object") return [];
  const bytes = (value as { bytes?: unknown }).bytes;
  if (bytes instanceof ArrayBuffer) return [bytes];
  return [];
}

function touchRecentDesignHistory(project: DesignProjectSummary, setHistory: (updater: (current: RecentDesignSummary[]) => RecentDesignSummary[]) => void) {
  const entry: RecentDesignSummary = {
    documentId: project.documentId,
    name: project.name,
    updatedAt: project.updatedAt,
    boardCount: project.boardCount,
    assetCount: project.assetCount,
    openedAt: new Date().toISOString(),
    folderName: project.absolutePath,
    previewRelativePath: project.previewRelativePath,
  };
  setHistory((current) => {
    const next = [entry, ...current.filter((item) => item.documentId !== project.documentId)].slice(0, 12);
    writeRecentDesignHistory(next);
    return next;
  });
}

function getMessageIcon(message: AppMessage | null) {
  if (!message || message.kind === "info") return Info;
  if (message.kind === "success") return CheckCircle2;
  if (message.kind === "warning") return CircleAlert;
  return XCircle;
}

function MessageSidebarButton() {
  const { latestMessage, unreadCount, isCenterOpen, toggleCenter, closeCenter, dismiss, messages } = useAppMessages();
  const messageButtonRef = useRef<HTMLButtonElement | null>(null);
  const messageCardRef = useRef<HTMLDivElement | null>(null);
  const positionFrameRef = useRef<number | null>(null);
  const [messageCardStyle, setMessageCardStyle] = useState<CSSProperties>({ left: 96, top: 96 });
  const MessageIcon = getMessageIcon(latestMessage);
  const messageProgressPercent = latestMessage?.progressPercent;
  const showMessageProgressRing = messageProgressPercent !== undefined && messageProgressPercent < 100 && !isCenterOpen;

  useEffect(() => {
    return () => {
      if (positionFrameRef.current !== null) window.cancelAnimationFrame(positionFrameRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isCenterOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (messageButtonRef.current?.contains(target) || messageCardRef.current?.contains(target)) return;
      closeCenter();
    };
    window.addEventListener("pointerdown", handlePointerDown);
    return () => window.removeEventListener("pointerdown", handlePointerDown);
  }, [closeCenter, isCenterOpen]);

  useBrowserLayoutEffect(() => {
    if (!isCenterOpen || !latestMessage) return;
    const updateMessageCardPosition = () => {
      if (!messageButtonRef.current) return;
      const rect = messageButtonRef.current.getBoundingClientRect();
      const cardWidth = 312;
      const cardHeight = 90;
      const gap = 10;
      const maxLeft = Math.max(16, window.innerWidth - cardWidth - 16);
      const maxTop = Math.max(16, window.innerHeight - cardHeight - 16);
      const left = Math.max(16, Math.min(Math.round(rect.left + rect.width / 2 - cardWidth / 2), maxLeft));
      const top = Math.max(16, Math.min(Math.round(rect.bottom + gap), maxTop));
      setMessageCardStyle({ left, top });
    };
    const schedulePositionUpdate = () => {
      if (positionFrameRef.current !== null) window.cancelAnimationFrame(positionFrameRef.current);
      positionFrameRef.current = window.requestAnimationFrame(() => {
        positionFrameRef.current = null;
        updateMessageCardPosition();
      });
    };
    schedulePositionUpdate();
    window.addEventListener("resize", schedulePositionUpdate);
    return () => {
      window.removeEventListener("resize", schedulePositionUpdate);
      if (positionFrameRef.current !== null) {
        window.cancelAnimationFrame(positionFrameRef.current);
        positionFrameRef.current = null;
      }
    };
  }, [isCenterOpen, latestMessage]);

  return (
    <div className="gtw-sidebar-utility-slot">
      <button
        ref={messageButtonRef}
        className={isCenterOpen ? "gtw-nav-item gtw-nav-item--active" : "gtw-nav-item"}
        type="button"
        onClick={() => {
          if (messages.length === 0) {
            return;
          }
          toggleCenter();
        }}
        title="消息"
        aria-pressed={isCenterOpen}
        data-progress={showMessageProgressRing ? "true" : undefined}
        style={showMessageProgressRing ? ({ "--gtw-message-progress": `${messageProgressPercent}%` } as CSSProperties) : undefined}
      >
        <span className="gtw-nav-icon gtw-nav-icon--message">
          <WorkspaceMessagesIcon size={17} strokeWidth={1.9} />
          {unreadCount > 0 && !isCenterOpen ? <span className="gtw-nav-unread-dot" aria-hidden="true" /> : null}
        </span>
      </button>

      {isCenterOpen && latestMessage ? (
        <div className="gtw-sidebar-message-card-wrap" style={messageCardStyle}>
          <article
            ref={messageCardRef}
            className="gtw-sidebar-message-card"
            data-kind={latestMessage.kind}
            role={latestMessage.kind === "error" ? "alertdialog" : "dialog"}
            aria-label="侧边消息卡片"
          >
            <div className="gtw-sidebar-message-card__content">
              <div className="gtw-sidebar-message-card__badge" data-kind={latestMessage.kind}>
                <MessageIcon size={16} strokeWidth={2} aria-hidden="true" />
              </div>
              <div className="gtw-sidebar-message-card__copy">
                <strong>{latestMessage.title}</strong>
                {latestMessage.description ? <p>{latestMessage.description}</p> : null}
              </div>
              <button
                type="button"
                className="gtw-sidebar-message-card__close"
                onClick={() => dismiss(latestMessage.id)}
                aria-label={`关闭消息：${latestMessage.title}`}
              >
                <X size={14} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
            {latestMessage.progressPercent !== undefined ? (
              <div className="gtw-sidebar-message-card__progress" aria-label={`下载进度 ${latestMessage.progressPercent}%`}>
                <span style={{ width: `${latestMessage.progressPercent}%` }} />
              </div>
            ) : null}
          </article>
        </div>
      ) : null}
    </div>
  );
}

function buildEmbeddedAppUrl(url: string, themeMode: AppThemeMode, resolvedTheme: AppResolvedTheme) {
  const nextUrl = new URL(url, window.location.href);
  nextUrl.searchParams.set("gtwThemeMode", themeMode);
  nextUrl.searchParams.set("gtwResolvedTheme", resolvedTheme);
  return nextUrl.toString();
}

function EmbeddedAppPage({
  appKey,
  title,
  url,
  active,
  themeMode,
  resolvedTheme,
  profile,
  logo,
  editorPreferences,
  fontLibraryVersion,
  openFilePath,
  blankFilePath,
  launchNonce,
  onBlankFileCreated,
}: {
  appKey: "ai-studio" | "editor";
  title: string;
  url: string;
  active: boolean;
  themeMode: AppThemeMode;
  resolvedTheme: AppResolvedTheme;
  profile: {
    avatarDataUrl: string;
    fullName: string;
  };
  logo: {
    bridgeLogoDataUrl: string;
  };
  editorPreferences: {
    autosaveEnabled: boolean;
    ai: EditorAISettings;
  };
  fontLibraryVersion?: number;
  openFilePath?: string;
  blankFilePath?: string;
  launchNonce?: number;
  onBlankFileCreated?(path: string): void;
}) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const initialUrlRef = useRef(buildEmbeddedAppUrl(url, themeMode, resolvedTheme));
  const targetOrigin = new URL(url, window.location.href).origin;
  const messageTargetOrigin = appKey === "editor" ? editorMenuTargetOrigin : targetOrigin;
  const [iframeLoadVersion, setIframeLoadVersion] = useState(0);
  const iframeLoaded = iframeLoadVersion > 0;

  const syncThemeToEmbeddedApp = () => {
    if (!iframeLoaded) return;
    iframeRef.current?.contentWindow?.postMessage(
      {
        type: embeddedThemeMessageType,
        themeMode,
        resolvedTheme,
      },
      messageTargetOrigin,
    );
    iframeRef.current?.contentWindow?.postMessage(
      {
        type: embeddedAppContextMessageType,
        appKey,
        active,
        profile: {
          avatarDataUrl: profile.avatarDataUrl,
          fullName: profile.fullName,
        },
        logo: {
          bridgeLogoDataUrl: logo.bridgeLogoDataUrl,
        },
        editor: {
          autosaveEnabled: editorPreferences.autosaveEnabled,
          ai: editorPreferences.ai,
        },
      },
      messageTargetOrigin,
    );
  };

  const openDesignFileInEmbeddedApp = () => {
    if (!iframeLoaded || !openFilePath) return;
    iframeRef.current?.contentWindow?.postMessage(
      {
        type: embeddedOpenDesignFileMessageType,
        path: openFilePath,
      },
      messageTargetOrigin,
    );
  };

  const createBlankDesignFileInEmbeddedApp = () => {
    if (!iframeLoaded || !blankFilePath) return;
    iframeRef.current?.contentWindow?.postMessage(
      {
        type: embeddedCreateBlankDesignFileMessageType,
        path: blankFilePath,
      },
      messageTargetOrigin,
    );
  };

  const syncFontLibraryToEmbeddedEditor = () => {
    if (!iframeLoaded || appKey !== "editor" || !fontLibraryVersion) return;
    iframeRef.current?.contentWindow?.postMessage(
      {
        type: embeddedFontLibraryChangedMessageType,
        version: fontLibraryVersion,
      },
      messageTargetOrigin,
    );
  };

  useEffect(() => {
    syncThemeToEmbeddedApp();
  }, [active, appKey, editorPreferences.ai, editorPreferences.autosaveEnabled, iframeLoadVersion, logo.bridgeLogoDataUrl, profile.avatarDataUrl, profile.fullName, resolvedTheme, themeMode]);

  useEffect(() => {
    syncFontLibraryToEmbeddedEditor();
  }, [appKey, fontLibraryVersion, iframeLoadVersion]);

  useEffect(() => {
    openDesignFileInEmbeddedApp();
  }, [iframeLoadVersion, launchNonce, openFilePath]);

  useEffect(() => {
    createBlankDesignFileInEmbeddedApp();
  }, [blankFilePath, iframeLoadVersion, launchNonce]);

  useEffect(() => {
    if (!onBlankFileCreated) return;
    const handleBlankFileCreated = (event: MessageEvent) => {
      const trustedOrigin = appKey === "editor" ? isTrustedEmbeddedEditorOrigin(event.origin) : event.origin === targetOrigin;
      if (!trustedOrigin || event.data?.type !== embeddedBlankDesignFileCreatedMessageType) return;
      if (typeof event.data.error === "string") {
        console.warn("[workbench] 创建空白设计文件失败", event.data.error);
        return;
      }
      if (typeof event.data.path !== "string") return;
      onBlankFileCreated(event.data.path);
    };
    window.addEventListener("message", handleBlankFileCreated);
    return () => window.removeEventListener("message", handleBlankFileCreated);
  }, [appKey, onBlankFileCreated, targetOrigin]);

  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | undefined;

    void import("@tauri-apps/api/event").then(({ listen }) =>
      listen<string>("menu-event", (event) => {
        if (cancelled || !iframeLoaded || !active) return;
        iframeRef.current?.contentWindow?.postMessage(
          {
            type: embeddedAppMenuEventMessageType,
            id: event.payload,
          },
          messageTargetOrigin,
        );
        if (appKey !== "editor") return;
        iframeRef.current?.contentWindow?.postMessage(
          {
            type: embeddedMenuEventMessageType,
            id: event.payload,
          },
          messageTargetOrigin,
        );
      }).then((fn) => {
        if (cancelled) {
          fn();
          return;
        }
        unlisten = fn;
      }),
    ).catch(() => undefined);

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [active, appKey, iframeLoaded, messageTargetOrigin]);

  return (
    <section className="gtw-embedded-app-page" aria-label={title}>
      <iframe
        ref={iframeRef}
        className="gtw-embedded-app-frame"
        title={title}
        src={initialUrlRef.current}
        onLoad={() => {
          setIframeLoadVersion((version) => version + 1);
        }}
      />
    </section>
  );
}
