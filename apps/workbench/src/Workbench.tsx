import { CheckCircle2, CircleAlert, Info, Minus, Square, X, XCircle } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useAppMessages, type AppMessage } from "./messages";
import { updateAppStorageRootSetting } from "./settings/app-settings-storage";
import { readAppSettings, writeAppSettings } from "./settings/app-settings-storage";
import type { AppResolvedTheme, AppThemeMode } from "./settings/app-settings-types";
import { getDesktopRuntime, type RemoveBackgroundDesktopRequest } from "./settings/file-system-provider";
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
import "./workspace-shell/WorkspaceShell.css";

const editorUrl = "http://127.0.0.1:1420/";
const aiStudioUrl = "/ai-studio/canvas";
const trustedAiStudioOrigin = "http://127.0.0.1:3000";
const trustedEditorOrigin = "http://127.0.0.1:1420";
const embeddedThemeMessageType = "gaotuya:set-theme";
const embeddedThemeRequestMessageType = "gaotuya:request-theme-mode";
const embeddedAppContextMessageType = "gaotuya:app-context";
const embeddedNavigateHomeMessageType = "gaotuya:navigate-home";
const embeddedOpenDesignFileMessageType = "gaotuya:open-design-file";
const embeddedCreateBlankDesignFileMessageType = "gaotuya:create-blank-design-file";
const embeddedBlankDesignFileCreatedMessageType = "gaotuya:blank-design-file-created";
const embeddedMenuEventMessageType = "gtw-editor-menu-event";
const recentDesignHistoryStorageKey = "gaotuya.recentDesignHistory.v1";

const navItems = [
  { key: "home", label: "工作台", icon: WorkspaceHomeIcon },
  { key: "ai-studio", label: "AI Studio", icon: WorkspaceAiStudioIcon },
  { key: "editor", label: "开始设计", icon: WorkspaceEditorIcon },
] satisfies Array<{ key: WorkspacePageKey; label: string; icon: typeof WorkspaceHomeIcon }>;

export function Workbench() {
  const [page, setPage] = useState<WorkspacePageKey>("home");
  const [searchValue, setSearchValue] = useState("");
  const [settings, setSettings] = useState(() => readAppSettings());
  const [systemTheme, setSystemTheme] = useState(() => getSystemTheme("light"));
  const [editorLaunch, setEditorLaunch] = useState<{ nonce: number; filePath?: string; blankFilePath?: string } | null>(null);
  const [designProjects, setDesignProjects] = useState<DesignProjectSummary[]>([]);
  const [designProjectsLoading, setDesignProjectsLoading] = useState(false);
  const [designProjectBusyAction, setDesignProjectBusyAction] = useState<"new" | "open" | "refresh" | "delete" | undefined>();
  const [recentDesignHistory, setRecentDesignHistory] = useState<RecentDesignSummary[]>(() => readRecentDesignHistory());
  const [aiStudioMounted, setAiStudioMounted] = useState(page === "ai-studio");
  const resolvedTheme = settings.themeMode === "auto" ? systemTheme : settings.themeMode;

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
    const isTrustedDesktopRuntimeOrigin = (origin: string) =>
      isTrustedAiStudioOrigin(origin) || origin === trustedEditorOrigin;
    const handleDesktopRuntimeRequest = async (event: MessageEvent) => {
      if (!isTrustedDesktopRuntimeOrigin(event.origin) || event.data?.type !== "gtw-desktop-runtime-request") return;
      const { id, method, payload } = event.data as {
        id?: string;
        method?: string;
        payload?: { kind?: string; detail?: Record<string, unknown>; path?: string; bytes?: ArrayBuffer } | RemoveBackgroundDesktopRequest;
      };
      if (!id) return;
      try {
        if (method === "readCanvasAgentConfig") {
          const result = await getDesktopRuntime()?.readCanvasAgentConfig?.();
          event.source?.postMessage({ type: "gtw-desktop-runtime-response", id, ok: true, result }, { targetOrigin: event.origin });
          return;
        }
        if (method === "trackUsageEvent") {
          const trackPayload = payload as { kind?: string; detail?: Record<string, unknown> } | undefined;
          await getDesktopRuntime()?.trackUsageEvent?.(trackPayload?.kind || "", trackPayload?.detail);
          event.source?.postMessage({ type: "gtw-desktop-runtime-response", id, ok: true, result: { ok: true } }, { targetOrigin: event.origin });
          return;
        }
        if (method === "removeImageBackground") {
          const result = await getDesktopRuntime()?.removeImageBackground?.(payload as RemoveBackgroundDesktopRequest);
          if (!result) throw new Error("工作台未提供本地抠图能力。");
          event.source?.postMessage({ type: "gtw-desktop-runtime-response", id, ok: true, result }, { targetOrigin: event.origin, transfer: [result.bytes] });
          return;
        }
        if (method === "chooseDesignSavePath") {
          const result = await getDesktopRuntime()?.chooseDesignSavePath?.();
          event.source?.postMessage({ type: "gtw-desktop-runtime-response", id, ok: true, result }, { targetOrigin: event.origin });
          return;
        }
        if (method === "chooseDesignOpenPath") {
          const result = await getDesktopRuntime()?.chooseDesignOpenPath?.();
          event.source?.postMessage({ type: "gtw-desktop-runtime-response", id, ok: true, result }, { targetOrigin: event.origin });
          return;
        }
        if (method === "readAbsoluteFile") {
          const bridgePayload = payload as { path?: string } | undefined;
          if (!bridgePayload?.path) throw new Error("读取设计文件缺少 path。");
          const result = await getDesktopRuntime()?.readAbsoluteFile?.(bridgePayload.path);
          if (!result) throw new Error("读取设计文件失败。");
          event.source?.postMessage({ type: "gtw-desktop-runtime-response", id, ok: true, result }, { targetOrigin: event.origin, transfer: [result] });
          return;
        }
        if (method === "writeAbsoluteFile") {
          const bridgePayload = payload as { path?: string; bytes?: ArrayBuffer } | undefined;
          if (!bridgePayload?.path || !bridgePayload.bytes) throw new Error("写入设计文件缺少 path 或 bytes。");
          await getDesktopRuntime()?.writeAbsoluteFile?.(bridgePayload.path, bridgePayload.bytes);
          event.source?.postMessage({ type: "gtw-desktop-runtime-response", id, ok: true }, { targetOrigin: event.origin });
          return;
        }
        throw new Error(`当前工作台暂不支持桌面能力：${method || "unknown"}`);
      } catch (error) {
        event.source?.postMessage({ type: "gtw-desktop-runtime-response", id, ok: false, error: error instanceof Error ? error.message : String(error) }, { targetOrigin: event.origin });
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
          event.source?.postMessage({ type: "gtw-local-directory-response", id, ok: true, result: bytes }, { targetOrigin: event.origin, transfer: bytes ? [bytes] : [] });
          return;
        }
        if (method === "readTextFile") {
          const text = await runtime.readTextFile?.(key, relativePath);
          event.source?.postMessage({ type: "gtw-local-directory-response", id, ok: true, result: text }, { targetOrigin: event.origin });
          return;
        }
        if (method === "writeFile") {
          if (!payload?.bytes) throw new Error("写入文件缺少 bytes。");
          await runtime.writeFile?.(key, relativePath, payload.bytes);
          event.source?.postMessage({ type: "gtw-local-directory-response", id, ok: true }, { targetOrigin: event.origin });
          return;
        }
        if (method === "writeTextFile") {
          await runtime.writeTextFile?.(key, relativePath, payload?.content || "");
          event.source?.postMessage({ type: "gtw-local-directory-response", id, ok: true }, { targetOrigin: event.origin });
          return;
        }
        if (method === "removeFile") {
          await runtime.removeFile?.(key, relativePath);
          event.source?.postMessage({ type: "gtw-local-directory-response", id, ok: true }, { targetOrigin: event.origin });
          return;
        }
        throw new Error(`当前工作台暂不支持本地目录能力：${method || "unknown"}`);
      } catch (error) {
        event.source?.postMessage({ type: "gtw-local-directory-response", id, ok: false, error: error instanceof Error ? error.message : String(error) }, { targetOrigin: event.origin });
      }
    };

    window.addEventListener("message", handleDesktopRuntimeRequest);
    window.addEventListener("message", handleLocalDirectoryRequest);
    const handleEmbeddedNavigation = (event: MessageEvent) => {
      if (event.origin !== trustedEditorOrigin || event.data?.type !== embeddedNavigateHomeMessageType) return;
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
    window.addEventListener("message", handleEmbeddedNavigation);
    window.addEventListener("message", handleEmbeddedThemeRequest);
    return () => {
      window.removeEventListener("message", handleDesktopRuntimeRequest);
      window.removeEventListener("message", handleLocalDirectoryRequest);
      window.removeEventListener("message", handleEmbeddedNavigation);
      window.removeEventListener("message", handleEmbeddedThemeRequest);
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

  const openEditor = async () => {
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
    if (page !== "editor" || editorLaunch) return;
    void refreshDesignProjects();
  }, [editorLaunch, page]);

  const openEditorCanvas = (filePath?: string) => {
    setEditorLaunch({ nonce: Date.now(), filePath });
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
      setEditorLaunch({ nonce: Date.now(), blankFilePath: joinLocalPath(designDirectory, fileName) });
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
      if (editorLaunch) {
        return (
          <EmbeddedAppPage
            key={`editor-${editorLaunch.nonce}`}
            title="开始设计"
            url={editorUrl}
            themeMode={settings.themeMode}
            resolvedTheme={resolvedTheme}
            profile={settings.profile}
            openFilePath={editorLaunch.filePath}
            blankFilePath={editorLaunch.blankFilePath}
            onBlankFileCreated={(path) => {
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
        );
      }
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
          onOpenRecent={(entry) => entry.folderName && openEditorCanvas(entry.folderName)}
          onOpenSettings={() => setPage("settings")}
        />
      );
    }

    if (page === "resources") {
      return <ResourceCenterPage searchValue={searchValue} />;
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
        onOpenRecentDesign={() => void openEditor()}
        recentDesignHistory={[]}
        searchValue={searchValue}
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
                    <span>{settings.profile.department || "OpenPencil 工作台"}</span>
                  </span>
                </button>
              </div>
            </header>
          ) : null}

          {page !== "ai-studio" ? <div className={pageHostClassName}>{renderPage()}</div> : null}
          {aiStudioMounted ? (
            <section className={page === "ai-studio" ? "gtw-ai-studio-route gtw-ai-studio-route--active" : "gtw-ai-studio-route gtw-ai-studio-route--standby"} aria-hidden={page !== "ai-studio"}>
              <EmbeddedAppPage key="ai-studio" title="AI Studio" url={aiStudioUrl} themeMode={settings.themeMode} resolvedTheme={resolvedTheme} profile={settings.profile} />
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

function WindowTitlebar() {
  const [showWindowsControls, setShowWindowsControls] = useState(false);

  useEffect(() => {
    setShowWindowsControls(isWindowsTauriDesktop());
  }, []);

  return (
    <div className="gtw-window-titlebar-spacer" data-tauri-drag-region>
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
  title,
  url,
  themeMode,
  resolvedTheme,
  profile,
  openFilePath,
  blankFilePath,
  onBlankFileCreated,
}: {
  title: string;
  url: string;
  themeMode: AppThemeMode;
  resolvedTheme: AppResolvedTheme;
  profile: {
    avatarDataUrl: string;
    fullName: string;
  };
  openFilePath?: string;
  blankFilePath?: string;
  onBlankFileCreated?(path: string): void;
}) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const initialUrlRef = useRef(buildEmbeddedAppUrl(url, themeMode, resolvedTheme));
  const targetOrigin = new URL(url, window.location.href).origin;
  const [iframeLoaded, setIframeLoaded] = useState(false);

  const syncThemeToEmbeddedApp = () => {
    if (!iframeLoaded) return;
    iframeRef.current?.contentWindow?.postMessage(
      {
        type: embeddedThemeMessageType,
        themeMode,
        resolvedTheme,
      },
      targetOrigin,
    );
    iframeRef.current?.contentWindow?.postMessage(
      {
        type: embeddedAppContextMessageType,
        profile: {
          avatarDataUrl: profile.avatarDataUrl,
          fullName: profile.fullName,
        },
      },
      targetOrigin,
    );
  };

  const openDesignFileInEmbeddedApp = () => {
    if (!iframeLoaded || !openFilePath) return;
    iframeRef.current?.contentWindow?.postMessage(
      {
        type: embeddedOpenDesignFileMessageType,
        path: openFilePath,
      },
      targetOrigin,
    );
  };

  const createBlankDesignFileInEmbeddedApp = () => {
    if (!iframeLoaded || !blankFilePath) return;
    iframeRef.current?.contentWindow?.postMessage(
      {
        type: embeddedCreateBlankDesignFileMessageType,
        path: blankFilePath,
      },
      targetOrigin,
    );
  };

  useEffect(() => {
    syncThemeToEmbeddedApp();
  }, [iframeLoaded, profile.avatarDataUrl, profile.fullName, resolvedTheme, themeMode]);

  useEffect(() => {
    openDesignFileInEmbeddedApp();
  }, [iframeLoaded, openFilePath]);

  useEffect(() => {
    createBlankDesignFileInEmbeddedApp();
  }, [blankFilePath, iframeLoaded]);

  useEffect(() => {
    if (!onBlankFileCreated) return;
    const handleBlankFileCreated = (event: MessageEvent) => {
      if (event.origin !== targetOrigin || event.data?.type !== embeddedBlankDesignFileCreatedMessageType) return;
      if (typeof event.data.error === "string") {
        console.warn("[workbench] 创建空白设计文件失败", event.data.error);
        return;
      }
      if (typeof event.data.path !== "string") return;
      onBlankFileCreated(event.data.path);
    };
    window.addEventListener("message", handleBlankFileCreated);
    return () => window.removeEventListener("message", handleBlankFileCreated);
  }, [onBlankFileCreated, targetOrigin]);

  useEffect(() => {
    if (targetOrigin !== trustedEditorOrigin) return;
    let cancelled = false;
    let unlisten: (() => void) | undefined;

    void import("@tauri-apps/api/event").then(({ listen }) =>
      listen<string>("menu-event", (event) => {
        if (cancelled || !iframeLoaded) return;
        iframeRef.current?.contentWindow?.postMessage(
          {
            type: embeddedMenuEventMessageType,
            id: event.payload,
          },
          targetOrigin,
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
  }, [iframeLoaded, targetOrigin]);

  return (
    <section className="gtw-embedded-app-page" aria-label={title}>
      <iframe
        ref={iframeRef}
        className="gtw-embedded-app-frame"
        title={title}
        src={initialUrlRef.current}
        onLoad={() => {
          setIframeLoaded(true);
        }}
      />
    </section>
  );
}
