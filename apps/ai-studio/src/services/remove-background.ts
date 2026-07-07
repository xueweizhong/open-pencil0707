"use client";

import { removeImageBackgroundFromDesktop } from "@/services/desktop-runtime";
import { imageToDataUrl, uploadImage, type UploadedImage } from "@/services/image-storage";

export type RemoveBackgroundSourceImage = {
    title?: string;
    dataUrl?: string;
    url?: string;
    storageKey?: string;
    localRelativePath?: string;
    mimeType?: string;
};

export type RemovedBackgroundImage = {
    image: UploadedImage;
    backendId: string;
};

export async function removeBackgroundFromCanvasImage(source: RemoveBackgroundSourceImage): Promise<RemovedBackgroundImage> {
    const dataUrl = await imageToDataUrl({
        dataUrl: source.dataUrl,
        url: source.url,
        storageKey: source.storageKey,
        localRelativePath: source.localRelativePath,
    });
    if (!dataUrl) {
        throw new Error("图片数据为空，无法移除背景。");
    }
    const sourceBlob = await (await fetch(dataUrl)).blob();
    const result = await removeImageBackgroundFromDesktop({
        fileName: source.title || "canvas-image.png",
        mimeType: source.mimeType || sourceBlob.type || "image/png",
        bytes: await sourceBlob.arrayBuffer(),
    });
    const outputBlob = new Blob([result.bytes], { type: result.mimeType || "image/png" });
    return {
        image: await uploadImage(outputBlob),
        backendId: result.backendId,
    };
}
