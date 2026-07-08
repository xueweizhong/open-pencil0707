import { create } from "zustand";
import { persist, type PersistStorage, type StorageValue } from "zustand/middleware";

import { nanoid } from "nanoid";
import { localForageStorage } from "@/lib/localforage-storage";
import type { CanvasBackgroundMode } from "@/lib/canvas-theme";
import { readTextFromConfiguredDirectory, writeTextToConfiguredDirectory } from "@/services/local-directory";
import type { CanvasAssistantSession, CanvasConnection, CanvasNodeData, ViewportTransform } from "../types";

export type CanvasProject = {
    id: string;
    title: string;
    createdAt: string;
    updatedAt: string;
    nodes: CanvasNodeData[];
    connections: CanvasConnection[];
    chatSessions: CanvasAssistantSession[];
    activeChatId: string | null;
    backgroundMode: CanvasBackgroundMode;
    showImageInfo: boolean;
    viewport: ViewportTransform;
};

type CanvasStore = {
    hydrated: boolean;
    projects: CanvasProject[];
    createProject: (title?: string) => string;
    importProject: (project: Partial<CanvasProject>) => string;
    openProject: (id: string) => CanvasProject | null;
    renameProject: (id: string, title: string) => void;
    deleteProjects: (ids: string[]) => void;
    replaceProjects: (projects: CanvasProject[]) => void;
    updateProject: (id: string, patch: Partial<Pick<CanvasProject, "nodes" | "connections" | "chatSessions" | "activeChatId" | "backgroundMode" | "showImageInfo" | "viewport">>) => void;
};

const initialViewport: ViewportTransform = { x: 0, y: 0, k: 1 };
const CANVAS_STORE_KEY = "infinite-canvas:canvas_store";
const CANVAS_PROJECT_INDEX_PATH = "indexes/canvas-projects.index.json";
type PersistedCanvasState = Pick<CanvasStore, "projects">;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let queuedPersistState: PersistedCanvasState | null = null;

const canvasStorage: PersistStorage<CanvasStore> = {
    getItem: async (name) => {
        const [directoryProjects, value] = await Promise.all([readCanvasProjectsFromDirectory(), localForageStorage.getItem(name)]);
        if (directoryProjects) {
            const parsed = value ? (JSON.parse(value) as StorageValue<CanvasStore>) : undefined;
            const next = {
                state: {
                    ...(parsed?.state || {}),
                    projects: mergeCanvasProjects(directoryProjects, parsed?.state?.projects || []),
                },
                version: parsed?.version,
            } as StorageValue<CanvasStore>;
            queuedPersistState = { projects: next.state.projects };
            void localForageStorage.setItem(name, JSON.stringify(next));
            return next;
        }
        if (!value) return null;
        const parsed = JSON.parse(value) as StorageValue<CanvasStore>;
        queuedPersistState = parsed.state as PersistedCanvasState;
        return parsed;
    },
    setItem: (name, value) => {
        const nextState = value.state as PersistedCanvasState;
        if (queuedPersistState && queuedPersistState.projects === nextState.projects) return;
        queuedPersistState = nextState;
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
            saveTimer = null;
            const serialized = JSON.stringify(value);
            void localForageStorage.setItem(name, serialized);
            void writeCanvasProjectsToDirectory(nextState.projects);
        }, 400);
    },
    removeItem: (name) => {
        void writeCanvasProjectsToDirectory([]);
        return localForageStorage.removeItem(name);
    },
};

async function readCanvasProjectsFromDirectory() {
    try {
        const raw = await readTextFromConfiguredDirectory("aiStudio", CANVAS_PROJECT_INDEX_PATH);
        if (!raw) return undefined;
        const parsed = JSON.parse(raw) as Partial<{ projects: CanvasProject[] }>;
        return Array.isArray(parsed.projects) ? parsed.projects.map(normalizeCanvasProject).filter(Boolean) : undefined;
    } catch (error) {
        if (!isKnownDirectoryAccessError(error)) console.warn("read canvas project index failed", error);
        return undefined;
    }
}

async function writeCanvasProjectsToDirectory(projects: CanvasProject[]) {
    try {
        await writeTextToConfiguredDirectory(
            "aiStudio",
            CANVAS_PROJECT_INDEX_PATH,
            `${JSON.stringify({ app: "infinite-canvas", version: 1, updatedAt: new Date().toISOString(), projects: projects.map(normalizeCanvasProject).filter(Boolean) }, null, 2)}\n`,
        );
    } catch (error) {
        if (!isKnownDirectoryAccessError(error)) console.warn("write canvas project index failed", error);
    }
}

function mergeCanvasProjects(primary: CanvasProject[], fallback: CanvasProject[]) {
    const byId = new Map<string, CanvasProject>();
    for (const project of [...fallback, ...primary]) {
        const previous = byId.get(project.id);
        if (!previous || Date.parse(project.updatedAt || "") >= Date.parse(previous.updatedAt || "")) {
            byId.set(project.id, project);
        }
    }
    return Array.from(byId.values()).sort((left, right) => Date.parse(right.updatedAt || "") - Date.parse(left.updatedAt || ""));
}

function normalizeCanvasProject(project: Partial<CanvasProject> | undefined) {
    if (!project || typeof project.id !== "string" || !project.id) return undefined;
    const now = new Date().toISOString();
    return {
        id: project.id,
        title: typeof project.title === "string" && project.title ? project.title : "未命名画布",
        createdAt: typeof project.createdAt === "string" ? project.createdAt : now,
        updatedAt: typeof project.updatedAt === "string" ? project.updatedAt : now,
        nodes: Array.isArray(project.nodes) ? project.nodes : [],
        connections: Array.isArray(project.connections) ? project.connections : [],
        chatSessions: Array.isArray(project.chatSessions) ? project.chatSessions : [],
        activeChatId: typeof project.activeChatId === "string" ? project.activeChatId : null,
        backgroundMode: project.backgroundMode || "lines",
        showImageInfo: Boolean(project.showImageInfo),
        viewport: project.viewport || initialViewport,
    } satisfies CanvasProject;
}

function isKnownDirectoryAccessError(error: unknown) {
    const message = error instanceof Error ? error.message : "";
    return message.includes("尚未选择") || message.includes("权限") || message.includes("不支持本地目录访问") || message.includes("父级工作台");
}

export const useCanvasStore = create<CanvasStore>()(
    persist(
        (set, get) => ({
            hydrated: false,
            projects: [],
            createProject: (title = "未命名画布") => {
                const now = new Date().toISOString();
                const id = nanoid();
                const project: CanvasProject = {
                    id,
                    title,
                    createdAt: now,
                    updatedAt: now,
                    nodes: [],
                    connections: [],
                    chatSessions: [],
                    activeChatId: null,
                    backgroundMode: "lines",
                    showImageInfo: false,
                    viewport: initialViewport,
                };
                set((state) => ({ projects: [project, ...state.projects] }));
                return id;
            },
            importProject: (source) => {
                const now = new Date().toISOString();
                const project: CanvasProject = {
                    id: nanoid(),
                    title: source.title || "导入画布",
                    createdAt: source.createdAt || now,
                    updatedAt: now,
                    nodes: source.nodes || [],
                    connections: source.connections || [],
                    chatSessions: source.chatSessions || [],
                    activeChatId: source.activeChatId || null,
                    backgroundMode: source.backgroundMode || "lines",
                    showImageInfo: source.showImageInfo || false,
                    viewport: source.viewport || initialViewport,
                };
                set((state) => ({ projects: [project, ...state.projects] }));
                return project.id;
            },
            openProject: (id) => {
                return get().projects.find((item) => item.id === id) || null;
            },
            renameProject: (id, title) =>
                set((state) => ({
                    projects: state.projects.map((project) => (project.id === id ? { ...project, title: title.trim() || project.title, updatedAt: new Date().toISOString() } : project)),
                })),
            deleteProjects: (ids) =>
                set((state) => {
                    const projects = state.projects.filter((project) => !ids.includes(project.id));
                    return { projects };
                }),
            replaceProjects: (projects) => set({ projects }),
            updateProject: (id, patch) =>
                set((state) => ({
                    projects: state.projects.map((project) => (project.id === id ? { ...project, ...patch, updatedAt: new Date().toISOString() } : project)),
                })),
        }),
        {
            name: CANVAS_STORE_KEY,
            storage: canvasStorage,
            partialize: (state) =>
                ({
                    projects: state.projects,
                }) as StorageValue<CanvasStore>["state"],
            onRehydrateStorage: () => () => {
                useCanvasStore.setState({ hydrated: true });
            },
        },
    ),
);
