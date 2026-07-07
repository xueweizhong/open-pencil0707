"use client";

import { create } from "zustand";
import { persist, type PersistStorage, type StorageValue } from "zustand/middleware";

import { nanoid } from "nanoid";
import { localForageStorage } from "@/lib/localforage-storage";
import { cleanupUnusedImages, resolveImageUrl } from "@/services/image-storage";
import { cleanupUnusedMedia, resolveMediaUrl } from "@/services/file-storage";
import { readBlobFromConfiguredDirectory, readTextFromConfiguredDirectory, writeTextToConfiguredDirectory } from "@/services/local-directory";

export type AssetKind = "text" | "image" | "video";
export type TextAsset = AssetBase<"text"> & { data: { content: string } };
export type ImageAsset = AssetBase<"image"> & { data: { dataUrl: string; storageKey?: string; width: number; height: number; bytes: number; mimeType: string } };
export type VideoAsset = AssetBase<"video"> & { data: { url: string; storageKey?: string; width: number; height: number; bytes: number; mimeType: string } };
export type Asset = TextAsset | ImageAsset | VideoAsset;

type AssetBase<T extends AssetKind> = {
    id: string;
    kind: T;
    title: string;
    coverUrl: string;
    tags: string[];
    source?: string;
    note?: string;
    createdAt: string;
    updatedAt: string;
    metadata?: Record<string, unknown>;
};

type AssetStore = {
    hydrated: boolean;
    assets: Asset[];
    addAsset: (asset: Omit<Asset, "id" | "createdAt" | "updatedAt">) => string;
    updateAsset: (id: string, patch: Partial<Omit<Asset, "id" | "createdAt">>) => void;
    removeAsset: (id: string) => void;
    replaceAssets: (assets: Asset[]) => void;
    restoreMaterialsIndex: () => Promise<number>;
    cleanupImages: (extra?: unknown) => void;
};

const ASSET_STORE_KEY = "infinite-canvas:asset_store";
const MATERIALS_INDEX_PATH = "indexes/materials.index.json";
let materialsIndexSyncTimer: number | undefined;

const assetStorage: PersistStorage<AssetStore> = {
    getItem: async (name) => {
        const value = await localForageStorage.getItem(name);
        if (!value) {
            const assets = await readMaterialsIndexFromDirectory({ quiet: true });
            return assets ? ({ state: { assets }, version: 0 } as StorageValue<AssetStore>) : null;
        }
        const parsed = JSON.parse(value) as StorageValue<AssetStore>;
        return parsed;
    },
    setItem: (name, value) => {
        scheduleMaterialsIndexSync(value.state.assets);
        return localForageStorage.setItem(name, JSON.stringify(value));
    },
    removeItem: (name) => localForageStorage.removeItem(name),
};

export const useAssetStore = create<AssetStore>()(
    persist(
        (set, get) => ({
            hydrated: false,
            assets: [],
            addAsset: (asset) => {
                const now = new Date().toISOString();
                const id = nanoid();
                set((state) => ({ assets: [{ ...asset, id, createdAt: now, updatedAt: now } as Asset, ...state.assets] }));
                scheduleMaterialsIndexSync(get().assets);
                return id;
            },
            updateAsset: (id, patch) => {
                set((state) => ({
                    assets: state.assets.map((asset) => (asset.id === id ? ({ ...asset, ...patch, updatedAt: new Date().toISOString() } as Asset) : asset)),
                }));
                scheduleMaterialsIndexSync(get().assets);
            },
            removeAsset: (id) => {
                set((state) => {
                    const assets = state.assets.filter((asset) => asset.id !== id);
                    get().cleanupImages({ assets });
                    return { assets };
                });
                scheduleMaterialsIndexSync(get().assets);
            },
            replaceAssets: (assets) => {
                set({ assets });
                scheduleMaterialsIndexSync(get().assets);
            },
            restoreMaterialsIndex: async () => {
                const assets = await readMaterialsIndexFromDirectory();
                if (!assets?.length) return 0;
                set({ assets });
                return assets.length;
            },
            cleanupImages: (extra) => {
                window.setTimeout(async () => {
                    const { useCanvasStore } = await import("@/app/(user)/canvas/stores/use-canvas-store");
                    await cleanupUnusedImages({ assets: get().assets, projects: useCanvasStore.getState().projects, extra });
                    await cleanupUnusedMedia({ assets: get().assets, projects: useCanvasStore.getState().projects, extra });
                }, 0);
            },
        }),
        {
            name: ASSET_STORE_KEY,
            storage: assetStorage,
            partialize: (state) => ({ assets: state.assets }) as StorageValue<AssetStore>["state"],
            onRehydrateStorage: () => () => {
                useAssetStore.setState({ hydrated: true });
            },
        },
    ),
);

export async function resolveAssetRuntimeUrls(asset: Asset): Promise<Asset> {
    const localFile = await readLocalAssetBlob(asset);
    if (localFile && asset.kind === "image") {
        const url = URL.createObjectURL(localFile);
        return {
            ...asset,
            coverUrl: asset.coverUrl.startsWith("blob:") || !asset.coverUrl ? url : asset.coverUrl,
            data: { ...asset.data, dataUrl: url, bytes: localFile.size, mimeType: localFile.type || asset.data.mimeType },
        };
    }
    if (localFile && asset.kind === "video") {
        return {
            ...asset,
            data: { ...asset.data, url: URL.createObjectURL(localFile), bytes: localFile.size, mimeType: localFile.type || asset.data.mimeType },
        };
    }
    if (asset.kind === "video" && asset.data.storageKey) return { ...asset, data: { ...asset.data, url: await resolveMediaUrl(asset.data.storageKey, asset.data.url) } };
    if (asset.kind !== "image") return asset;
    if (asset.data.storageKey) {
        const dataUrl = await resolveImageUrl(asset.data.storageKey, asset.data.dataUrl);
        return {
            ...asset,
            coverUrl: asset.coverUrl.startsWith("blob:") || !asset.coverUrl ? dataUrl : asset.coverUrl,
            data: { ...asset.data, dataUrl },
        };
    }
    return asset;
}

async function hydrateAssetUrls(assets: Asset[]) {
    return Promise.all(assets.map(resolveAssetRuntimeUrls));
}

async function readMaterialsIndexFromDirectory(options: { quiet?: boolean; hydrate?: boolean } = {}) {
    try {
        const raw = await readTextFromConfiguredDirectory("materials", MATERIALS_INDEX_PATH);
        if (!raw) return undefined;
        const parsed = JSON.parse(raw) as Partial<{ assets: Asset[] }>;
        if (!Array.isArray(parsed.assets)) return undefined;
        return options.hydrate ? hydrateAssetUrls(parsed.assets) : parsed.assets;
    } catch (error) {
        if (!options.quiet && !isKnownDirectoryAccessError(error)) {
            console.warn("read materials index failed", error);
        }
        return undefined;
    }
}

function scheduleMaterialsIndexSync(assets: Asset[]) {
    if (typeof window === "undefined") return;
    window.clearTimeout(materialsIndexSyncTimer);
    const snapshot = assets.map(stripRuntimeUrls);
    materialsIndexSyncTimer = window.setTimeout(async () => {
        try {
            await writeTextToConfiguredDirectory("materials", MATERIALS_INDEX_PATH, `${JSON.stringify({ app: "gaotuya", version: 1, updatedAt: new Date().toISOString(), assets: snapshot }, null, 2)}\n`);
        } catch (error) {
            if (!isKnownDirectoryAccessError(error)) {
                console.warn("sync materials index failed", error);
            }
        }
    }, 250);
}

function stripRuntimeUrls(asset: Asset): Asset {
    if (asset.kind === "image" && asset.data.dataUrl.startsWith("blob:")) {
        return { ...asset, coverUrl: asset.coverUrl.startsWith("blob:") ? "" : asset.coverUrl, data: { ...asset.data, dataUrl: "" } };
    }
    if (asset.kind === "video" && asset.data.url.startsWith("blob:")) {
        return { ...asset, data: { ...asset.data, url: "" } };
    }
    return asset;
}

async function readLocalAssetBlob(asset: Asset) {
    const localRelativePath = asset.metadata?.localRelativePath;
    if (typeof localRelativePath !== "string" || !localRelativePath) return undefined;
    try {
        return await readBlobFromConfiguredDirectory("materials", localRelativePath);
    } catch {
        return undefined;
    }
}

function isKnownDirectoryAccessError(error: unknown) {
    const message = error instanceof Error ? error.message : "";
    return message.includes("尚未选择") || message.includes("权限") || message.includes("不支持本地目录访问");
}
