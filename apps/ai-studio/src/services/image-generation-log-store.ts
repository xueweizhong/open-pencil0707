import localforage from "localforage";

import { nanoid } from "nanoid";
import type { AiConfig } from "@/stores/use-config-store";
import { trackUsageEventFromDesktop } from "@/services/desktop-runtime";
import { getImageBlob, resolveImageUrl } from "@/services/image-storage";
import { readBlobFromConfiguredDirectory, readTextFromConfiguredDirectory, writeBlobToConfiguredDirectory, writeTextToConfiguredDirectory } from "@/services/local-directory";
import type { ReferenceImage } from "@/types/image";

export type GeneratedImage = {
    id: string;
    dataUrl: string;
    storageKey?: string;
    durationMs: number;
    width: number;
    height: number;
    bytes: number;
    mimeType?: string;
    localRelativePath?: string;
};

export type GenerationLogConfig = Pick<AiConfig, "model" | "imageModel" | "quality" | "size" | "count">;

export type GenerationLog = {
    id: string;
    createdAt: number;
    title: string;
    prompt: string;
    time: string;
    model: string;
    config: GenerationLogConfig;
    references: ReferenceImage[];
    durationMs: number;
    successCount: number;
    failCount: number;
    imageCount: number;
    size: string;
    quality: string;
    status: "成功" | "失败";
    images: GeneratedImage[];
    thumbnails: string[];
};

export const imageGenerationLogStore = localforage.createInstance({
    name: "infinite-canvas",
    storeName: "image_generation_logs",
});

export async function readImageGenerationLogs(options: { hydrateImages?: boolean } = {}) {
    const hydrateImages = options.hydrateImages ?? true;
    if (typeof window === "undefined") return [];
    const values = new Map<string, GenerationLog>();
    const localLogs = await readImageGenerationLogsFromDirectory();
    const localLogIds = new Set(localLogs.map((log) => log.id));
    const indexedDbOnlyLogs: GenerationLog[] = [];
    localLogs.forEach((log) => values.set(log.id, log));

    try {
        await imageGenerationLogStore.iterate<GenerationLog, void>((value) => {
            if (!values.has(value.id)) values.set(value.id, value);
            if (!localLogIds.has(value.id)) indexedDbOnlyLogs.push(value);
        });
    } catch (error) {
        if (!isKnownIndexedDbError(error)) console.warn("read image generation logs from indexedDB failed", error);
    }
    if (hydrateImages && indexedDbOnlyLogs.length) await backfillImageGenerationLogsToDirectory(indexedDbOnlyLogs);

    const logs = await Promise.all(Array.from(values.values()).map((log) => normalizeImageGenerationLog(log, { hydrateImages })));
    return logs.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

export async function syncMissingImageGenerationFiles() {
    if (typeof window === "undefined") return { removedImages: 0, removedLogs: 0 };
    const logs = await readRawImageGenerationLogs();
    let removedImages = 0;
    const nextLogs: GenerationLog[] = [];

    for (const log of logs) {
        const images: GeneratedImage[] = [];
        for (const image of log.images || []) {
            if (await generatedImageExists(image)) {
                images.push(image);
            } else {
                removedImages += 1;
            }
        }
        if (images.length > 0 || (log.images || []).length === 0) {
            nextLogs.push({ ...log, images, imageCount: images.length, successCount: Math.min(log.successCount || images.length, images.length) });
        }
    }

    const removedLogs = logs.length - nextLogs.length;
    if (removedImages > 0 || removedLogs > 0) {
        await writeImageGenerationLogsToDirectory(nextLogs);
        await syncIndexedDbLogsAfterPrune(nextLogs, logs);
    }
    return { removedImages, removedLogs };
}

async function readRawImageGenerationLogs() {
    const values = new Map<string, GenerationLog>();
    const localLogs = await readImageGenerationLogsFromDirectory();
    localLogs.forEach((log) => values.set(log.id, log));
    try {
        await imageGenerationLogStore.iterate<GenerationLog, void>((value) => {
            if (!values.has(value.id)) values.set(value.id, value);
        });
    } catch (error) {
        if (!isKnownIndexedDbError(error)) console.warn("read raw image generation logs from indexedDB failed", error);
    }
    return Array.from(values.values());
}

export async function saveImageGenerationLog(log: GenerationLog) {
    const withLocalFiles = await persistLogImagesToDirectory(log);
    const serialized = serializeImageGenerationLog(withLocalFiles);
    await upsertImageGenerationLogInDirectory(serialized);
    try {
        await imageGenerationLogStore.setItem(serialized.id, serialized);
    } catch (error) {
            if (!isKnownIndexedDbError(error)) console.warn("save image generation log to indexedDB failed", error);
    }
    await trackSavedImageGenerationLog(withLocalFiles);
    return withLocalFiles;
}

export async function removeImageGenerationLogs(ids: string[]) {
    await removeImageGenerationLogsFromDirectory(ids);
    try {
        await Promise.all(ids.map((id) => imageGenerationLogStore.removeItem(id)));
    } catch (error) {
        if (!isKnownIndexedDbError(error)) console.warn("remove image generation logs from indexedDB failed", error);
    }
}

export function serializeImageGenerationLog(log: GenerationLog): GenerationLog {
    return {
        ...log,
        references: log.references.map((item) => ({ ...item, dataUrl: item.storageKey ? "" : item.dataUrl })),
        images: log.images.map((image) => ({ ...image, dataUrl: image.storageKey || image.localRelativePath ? "" : image.dataUrl })),
        thumbnails: [],
    };
}

export async function persistGeneratedImageToDirectory(image: GeneratedImage, createdAt = Date.now(), index = 0) {
    try {
        return await persistGeneratedImageFile(image, createdAt, index);
    } catch (error) {
        if (!isKnownDirectoryAccessError(error)) console.warn("sync generated image file failed", error);
        return image;
    }
}

export async function findGeneratedImageLocalPath(storageKey?: string) {
    if (!storageKey) return undefined;
    const logs = await readImageGenerationLogsFromDirectory();
    for (const log of logs) {
        const image = log.images.find((item) => item.storageKey === storageKey);
        if (image?.localRelativePath) return image.localRelativePath;
    }
    return undefined;
}

async function normalizeImageGenerationLog(log: Partial<GenerationLog>, options: { hydrateImages: boolean }): Promise<GenerationLog> {
    const references = options.hydrateImages
        ? await Promise.all(
              (log.references || []).map(async (item) => ({
                  ...item,
                  dataUrl: await resolveImageUrl(item.storageKey, item.dataUrl),
              })),
          )
        : log.references || [];
    const images = options.hydrateImages
        ? await Promise.all(
              (log.images || []).map(async (item) => ({
                  ...item,
                  dataUrl: await resolveGeneratedImageUrl(item),
              })),
          )
        : log.images || [];
    const config = normalizeLogConfig(log);
    return {
        id: log.id || nanoid(),
        createdAt: log.createdAt || Date.now(),
        title: log.title || log.model || "未命名",
        prompt: log.prompt || log.title || "",
        time: log.time || new Date().toLocaleString("zh-CN", { hour12: false }),
        model: log.model || config.imageModel || "",
        config,
        references,
        durationMs: log.durationMs || 0,
        successCount: log.successCount ?? log.imageCount ?? 0,
        failCount: log.failCount || 0,
        imageCount: log.imageCount || log.successCount || 0,
        size: log.size || config.size || "",
        quality: log.quality || config.quality || "",
        status: log.status || "成功",
        images,
        thumbnails: images.map((image) => image.dataUrl).filter(Boolean),
    };
}

export async function resolveGeneratedImageUrl(image: Partial<GeneratedImage>) {
    const indexedDbUrl = await resolveImageUrl(image.storageKey, image.dataUrl);
    if (indexedDbUrl) return indexedDbUrl;
    if (!image.localRelativePath) return image.dataUrl || "";
    try {
        const blob = await readBlobFromConfiguredDirectory("aiStudio", image.localRelativePath);
        return blob ? URL.createObjectURL(blob) : image.dataUrl || "";
    } catch {
        return image.dataUrl || "";
    }
}

async function generatedImageExists(image: Partial<GeneratedImage>) {
    if (image.dataUrl) return true;
    if (image.storageKey) {
        const blob = await getImageBlob(image.storageKey).catch(() => undefined);
        if (blob) return true;
    }
    if (!image.localRelativePath) return false;
    try {
        const blob = await readBlobFromConfiguredDirectory("aiStudio", image.localRelativePath);
        return Boolean(blob);
    } catch (error) {
        if (!isKnownDirectoryAccessError(error)) console.warn("check generated image file failed", error);
        return true;
    }
}

async function syncIndexedDbLogsAfterPrune(nextLogs: GenerationLog[], previousLogs: GenerationLog[]) {
    const nextById = new Map(nextLogs.map((log) => [log.id, serializeImageGenerationLog(log)]));
    await Promise.all(
        previousLogs.map(async (log) => {
            const next = nextById.get(log.id);
            if (next) {
                await imageGenerationLogStore.setItem(log.id, next);
            } else {
                await imageGenerationLogStore.removeItem(log.id);
            }
        }),
    ).catch((error) => {
        if (!isKnownIndexedDbError(error)) console.warn("sync pruned image generation logs to indexedDB failed", error);
    });
}

async function persistLogImagesToDirectory(log: GenerationLog) {
    try {
        const images = await Promise.all(log.images.map((image, index) => persistGeneratedImageFile(image, log.createdAt, index)));
        return { ...log, images };
    } catch (error) {
        if (!isKnownDirectoryAccessError(error)) console.warn("sync image generation files failed", error);
        return log;
    }
}

async function persistGeneratedImageFile(image: GeneratedImage, createdAt: number, index: number) {
    if (image.localRelativePath) return image;
    const blob = image.storageKey ? await getImageBlob(image.storageKey) : undefined;
    const imageBlob = blob || (image.dataUrl ? await fetch(image.dataUrl).then((response) => response.blob()) : undefined);
    if (!imageBlob) return image;
    const relativePath = `images/${safeFileName(`${createdAt}-${index + 1}-${image.storageKey || image.id}`)}.${fileExtension(imageBlob.type || image.mimeType || "image/png")}`;
    await writeBlobToConfiguredDirectory("aiStudio", relativePath, imageBlob);
    return { ...image, localRelativePath: relativePath, bytes: image.bytes || imageBlob.size, mimeType: image.mimeType || imageBlob.type || "image/png" };
}

async function upsertImageGenerationLogInDirectory(log: GenerationLog) {
    try {
        const logs = await readImageGenerationLogsFromDirectory();
        const next = [log, ...logs.filter((item) => item.id !== log.id)];
        await writeImageGenerationLogsToDirectory(next);
    } catch (error) {
        if (!isKnownDirectoryAccessError(error)) console.warn("sync image generation index failed", error);
    }
}

async function removeImageGenerationLogsFromDirectory(ids: string[]) {
    try {
        const removeIds = new Set(ids);
        const logs = await readImageGenerationLogsFromDirectory();
        await writeImageGenerationLogsToDirectory(logs.filter((log) => !removeIds.has(log.id)));
    } catch (error) {
        if (!isKnownDirectoryAccessError(error)) console.warn("remove image generation index entries failed", error);
    }
}

async function backfillImageGenerationLogsToDirectory(logs: GenerationLog[]) {
    for (const log of logs) {
        try {
            const withLocalFiles = await persistLogImagesToDirectory(log);
            await upsertImageGenerationLogInDirectory(serializeImageGenerationLog(withLocalFiles));
        } catch (error) {
            if (!isKnownDirectoryAccessError(error)) console.warn("backfill image generation log failed", error);
        }
    }
}

async function writeImageGenerationLogsToDirectory(logs: GenerationLog[]) {
    await writeTextToConfiguredDirectory(
        "aiStudio",
        "indexes/image-generation.index.json",
        `${JSON.stringify({ app: "gaotuya", version: 1, updatedAt: new Date().toISOString(), logs: logs.map(serializeImageGenerationLog) }, null, 2)}\n`,
    );
}

async function readImageGenerationLogsFromDirectory() {
    try {
        const raw = await readTextFromConfiguredDirectory("aiStudio", "indexes/image-generation.index.json");
        if (!raw) return [];
        const parsed = JSON.parse(raw) as Partial<{ logs: GenerationLog[] }>;
        return Array.isArray(parsed.logs) ? parsed.logs : [];
    } catch (error) {
        if (!isKnownDirectoryAccessError(error)) console.warn("read image generation index failed", error);
        return [];
    }
}

function fileExtension(mimeType: string) {
    if (mimeType.includes("jpeg") || mimeType.includes("jpg")) return "jpg";
    if (mimeType.includes("webp")) return "webp";
    if (mimeType.includes("gif")) return "gif";
    return "png";
}

function safeFileName(value: string) {
    return (
        value
            .replace(/^(image:|video:|audio:|file:)/, "")
            .replace(/[\\/:*?"<>|#%&{}$!'@+`=]/g, "-")
            .replace(/\s+/g, "-")
            .replace(/-+/g, "-")
            .slice(0, 96) || nanoid()
    );
}

async function trackSavedImageGenerationLog(log: GenerationLog) {
    if (log.status !== "成功" || log.successCount <= 0) return;
    try {
        await trackUsageEventFromDesktop("ai.image.generated", {
            imageCount: log.successCount,
            model: log.model || log.config.imageModel || "",
            size: log.size || log.config.size || "",
            sourceSurface: "ai-studio",
            durationMs: Math.round(log.durationMs || 0),
            referenceCount: log.references.length,
        });
    } catch (error) {
        console.warn("track ai image generated usage event failed", error);
    }
}

function isKnownDirectoryAccessError(error: unknown) {
    const message = error instanceof Error ? error.message : "";
    return message.includes("尚未选择") || message.includes("权限") || message.includes("不支持本地目录访问");
}

function isKnownIndexedDbError(error: unknown) {
    const message = error instanceof Error ? error.message : "";
    return message.includes("IndexedDB") || message.includes("IDB") || message.includes("Quota") || message.includes("database");
}

function normalizeLogConfig(log: Partial<GenerationLog>): GenerationLogConfig {
    return {
        model: log.config?.model || log.model || "",
        imageModel: log.config?.imageModel || log.model || "",
        quality: log.config?.quality || log.quality || "",
        size: log.config?.size || log.size || "",
        count: log.config?.count || String(log.imageCount || log.successCount || 1),
    };
}
