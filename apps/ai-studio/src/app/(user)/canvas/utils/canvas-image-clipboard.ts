"use client";

import { CanvasNodeType, type CanvasNodeData } from "../types";

type ClipboardWriter = {
    write(items: ClipboardItem[]): Promise<void>;
};

type ClipboardDataReader = {
    files?: ArrayLike<File>;
    items?: ArrayLike<DataTransferItem>;
    getData(type: string): string;
};

type ClipboardItemConstructor = new (items: Record<string, Blob>) => ClipboardItem;

export type CopyCanvasImageNodeOptions = {
    clipboard?: ClipboardWriter;
    ClipboardItem?: ClipboardItemConstructor;
    resolveBlob?(node: CanvasNodeData): Promise<Blob | undefined>;
};

export type CanvasSystemClipboardContent = { kind: "image"; file: File } | { kind: "text"; text: string } | { kind: "empty" };

export async function copyCanvasImageNodeToSystemClipboard(node: CanvasNodeData | undefined, options: CopyCanvasImageNodeOptions = {}) {
    if (!isCopyableImageNode(node)) return false;
    const clipboard = options.clipboard ?? (typeof navigator === "undefined" ? undefined : navigator.clipboard);
    const ClipboardItemCtor = options.ClipboardItem ?? (typeof ClipboardItem === "undefined" ? undefined : ClipboardItem);
    if (!clipboard?.write || !ClipboardItemCtor) {
        throw new Error("当前环境不支持复制图片到系统剪贴板。");
    }
    const sourceBlob = await (options.resolveBlob ?? readCanvasImageNodeBlob)(node);
    if (!sourceBlob || sourceBlob.size === 0) {
        throw new Error("图片数据为空，无法复制。");
    }
    const clipboardBlob = await normalizeClipboardImageBlob(sourceBlob);
    await clipboard.write([new ClipboardItemCtor({ [clipboardBlob.type]: clipboardBlob })]);
    return true;
}

export function readCanvasClipboardData(clipboardData: ClipboardDataReader): CanvasSystemClipboardContent {
    const fileImage = Array.from(clipboardData.files ?? []).find((file) => file.type.startsWith("image/"));
    if (fileImage) return { kind: "image", file: fileImage };

    const itemImage = Array.from(clipboardData.items ?? [])
        .find((item) => item.kind === "file" && item.type.startsWith("image/"))
        ?.getAsFile();
    if (itemImage) return { kind: "image", file: itemImage };

    const text = clipboardData.getData("text/plain");
    return text ? { kind: "text", text } : { kind: "empty" };
}

function isCopyableImageNode(node: CanvasNodeData | undefined): node is CanvasNodeData {
    return Boolean(node?.type === CanvasNodeType.Image && node.metadata?.content);
}

async function readCanvasImageNodeBlob(node: CanvasNodeData) {
    const { imageToDataUrl } = await import("../../../../services/image-storage");
    const dataUrl = await imageToDataUrl({
        dataUrl: node.metadata?.content,
        storageKey: node.metadata?.storageKey,
        localRelativePath: node.metadata?.localRelativePath,
    });
    if (!dataUrl) return undefined;
    return (await fetch(dataUrl)).blob();
}

async function normalizeClipboardImageBlob(blob: Blob) {
    if (blob.type === "image/png") return blob;
    const pngBlob = await convertImageBlobToPng(blob);
    return pngBlob ?? blob;
}

async function convertImageBlobToPng(blob: Blob): Promise<Blob | undefined> {
    if (typeof createImageBitmap !== "function" || typeof document === "undefined") return undefined;
    const bitmap = await createImageBitmap(blob);
    try {
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const context = canvas.getContext("2d");
        if (!context) return undefined;
        context.drawImage(bitmap, 0, 0);
        return await new Promise<Blob | undefined>((resolve) => {
            canvas.toBlob((result) => resolve(result ?? undefined), "image/png");
        });
    } finally {
        bitmap.close?.();
    }
}
