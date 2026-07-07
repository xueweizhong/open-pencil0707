import { describe, expect, it, vi } from "vitest";

import { copyCanvasImageNodeToSystemClipboard, readCanvasClipboardData } from "../src/app/(user)/canvas/utils/canvas-image-clipboard";
import { CanvasNodeType, type CanvasNodeData } from "../src/app/(user)/canvas/types";

const imageNode: CanvasNodeData = {
    id: "image-1",
    type: CanvasNodeType.Image,
    title: "Image",
    position: { x: 0, y: 0 },
    width: 320,
    height: 240,
    metadata: { content: "blob:image", mimeType: "image/png" },
};

class FakeClipboardItem {
    constructor(public readonly items: Record<string, Blob>) {}
}

describe("canvas image clipboard", () => {
    it("writes a selected generated image node as an image clipboard item", async () => {
        const write = vi.fn(async () => undefined);
        const blob = new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" });

        await expect(
            copyCanvasImageNodeToSystemClipboard(imageNode, {
                clipboard: { write },
                ClipboardItem: FakeClipboardItem as unknown as ClipboardItemConstructor,
                resolveBlob: async () => blob,
            }),
        ).resolves.toBe(true);

        expect(write).toHaveBeenCalledTimes(1);
        const item = write.mock.calls[0][0][0] as unknown as FakeClipboardItem;
        expect(item.items["image/png"]).toBe(blob);
    });

    it("does not handle non-image nodes so internal node copy can continue", async () => {
        await expect(
            copyCanvasImageNodeToSystemClipboard(
                { ...imageNode, type: CanvasNodeType.Text, metadata: { content: "hello" } },
                {
                    clipboard: { write: vi.fn() },
                    ClipboardItem: FakeClipboardItem as unknown as ClipboardItemConstructor,
                    resolveBlob: async () => new Blob(),
                },
            ),
        ).resolves.toBe(false);
    });

    it("reads pasted text from the paste event clipboard data", () => {
        expect(
            readCanvasClipboardData({
                files: [],
                items: [],
                getData: (type) => (type === "text/plain" ? "hello desktop" : ""),
            }),
        ).toEqual({ kind: "text", text: "hello desktop" });
    });
});

type ClipboardItemConstructor = new (items: Record<string, Blob>) => ClipboardItem;
