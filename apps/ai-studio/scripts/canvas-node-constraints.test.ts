import { describe, expect, it } from "vitest";

import { constrainNodeResize, normalizeCanvasNode } from "../src/app/(user)/canvas/utils/canvas-node-constraints";
import { CanvasNodeType, type CanvasNodeData } from "../src/app/(user)/canvas/types";

const imageNode: CanvasNodeData = {
    id: "image-1",
    type: CanvasNodeType.Image,
    title: "Image",
    position: { x: 100, y: 50 },
    width: 400,
    height: 200,
    metadata: { naturalWidth: 1600, naturalHeight: 800, freeResize: false },
};

describe("canvas node constraints", () => {
    it("preserves image aspect ratio and minimum size unless free resize is enabled", () => {
        expect(constrainNodeResize(imageNode, { width: 10, height: 10, anchor: "bottom-right" })).toEqual({
            width: 320,
            height: 160,
            position: { x: 100, y: 50 },
        });

        expect(constrainNodeResize(imageNode, { width: 500, height: 500, anchor: "top-left" })).toEqual({
            width: 500,
            height: 250,
            position: { x: 0, y: 0 },
        });

        expect(constrainNodeResize(
            { ...imageNode, metadata: { ...imageNode.metadata, freeResize: true } },
            { width: 10, height: 10, anchor: "bottom-right" },
        )).toEqual({
            width: 220,
            height: 160,
            position: { x: 100, y: 50 },
        });
    });

    it("normalizes invalid node dimensions", () => {
        expect(normalizeCanvasNode({ ...imageNode, width: -50, height: Number.POSITIVE_INFINITY })).toEqual({
            ...imageNode,
            width: 320,
            height: 160,
        });
    });
});
