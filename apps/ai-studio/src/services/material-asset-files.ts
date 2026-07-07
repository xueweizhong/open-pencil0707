"use client";

import { nanoid } from "nanoid";
import { getImageBlob } from "@/services/image-storage";
import { writeBlobToConfiguredDirectory } from "@/services/local-directory";

type PersistImageAssetInput = {
    title: string;
    dataUrl: string;
    storageKey?: string;
    mimeType?: string;
    existingPath?: string;
};

export async function persistMaterialImageAssetFile({ title, dataUrl, storageKey, mimeType, existingPath }: PersistImageAssetInput) {
    let blob: Blob | null | undefined;
    if (storageKey) {
        try {
            blob = await getImageBlob(storageKey);
        } catch (error) {
            console.warn("read material image from indexedDB failed", error);
        }
    }
    const imageBlob = blob ?? (await fetchMaterialImageBlob(dataUrl));
    const relativePath = existingPath || `images/${safeFileBase(title || "image")}-${nanoid(8)}.${fileExtension(imageBlob.type || mimeType || "image/png")}`;
    await writeBlobToConfiguredDirectory("materials", relativePath, imageBlob);
    return relativePath;
}

async function fetchMaterialImageBlob(dataUrl: string): Promise<Blob> {
    const response = await fetch(dataUrl);
    if (!response.ok) throw new Error(`读取素材图片失败：${response.status}`);
    return response.blob();
}

function fileExtension(mimeType: string) {
    if (mimeType.includes("jpeg") || mimeType.includes("jpg")) return "jpg";
    if (mimeType.includes("webp")) return "webp";
    if (mimeType.includes("gif")) return "gif";
    return "png";
}

function safeFileBase(value: string) {
    return (
        value
            .trim()
            .replace(/\.[a-z0-9]+$/i, "")
            .replace(/[\\/:*?"<>|#%&{}$!'@+`=]/g, "-")
            .replace(/\s+/g, "-")
            .replace(/-+/g, "-")
            .slice(0, 48) || "image"
    );
}
