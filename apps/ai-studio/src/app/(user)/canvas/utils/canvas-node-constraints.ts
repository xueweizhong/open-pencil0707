import { CanvasNodeType, type CanvasNodeData, type Position } from "../types";

export type CanvasNodeResizeAnchor = "top-left" | "top-right" | "bottom-left" | "bottom-right" | "center";
export type CanvasNodeResizeAxis = "width" | "height";

export const CANVAS_NODE_MIN_WIDTH = 220;
export const CANVAS_NODE_MIN_HEIGHT = 160;
export const CANVAS_NODE_MAX_SIZE = 4096;

type ResizeInput = {
    width: number;
    height: number;
    position?: Position;
    anchor?: CanvasNodeResizeAnchor;
    axis?: CanvasNodeResizeAxis;
};

export function normalizeCanvasNode(node: CanvasNodeData): CanvasNodeData {
    const constrained = constrainNodeResize(node, { width: node.width, height: node.height, position: node.position, anchor: "bottom-right" });
    if (constrained.width === node.width && constrained.height === node.height && samePosition(constrained.position, node.position)) return node;
    return { ...node, width: constrained.width, height: constrained.height, position: constrained.position };
}

export function constrainNodeResize(node: CanvasNodeData, input: ResizeInput) {
    const startPosition = input.position || node.position;
    const size = constrainNodeSize(node, input.width, input.height, input.axis);
    return {
        ...size,
        position: anchorPosition({
            anchor: input.anchor || "bottom-right",
            startPosition,
            startWidth: finitePositive(node.width, CANVAS_NODE_MIN_WIDTH),
            startHeight: finitePositive(node.height, CANVAS_NODE_MIN_HEIGHT),
            width: size.width,
            height: size.height,
        }),
    };
}

export function constrainNodeSize(node: CanvasNodeData, width: number, height: number, axis: CanvasNodeResizeAxis = "width") {
    const keepRatio = shouldKeepNodeAspectRatio(node);
    const ratio = nodeAspectRatio(node);
    if (!keepRatio || !ratio) {
        return {
            width: clampDimension(width, CANVAS_NODE_MIN_WIDTH),
            height: clampDimension(height, CANVAS_NODE_MIN_HEIGHT),
        };
    }

    let nextWidth = axis === "height" ? finitePositive(height, node.height) * ratio : finitePositive(width, node.width);
    let nextHeight = nextWidth / ratio;

    if (nextWidth < CANVAS_NODE_MIN_WIDTH) {
        nextWidth = CANVAS_NODE_MIN_WIDTH;
        nextHeight = nextWidth / ratio;
    }
    if (nextHeight < CANVAS_NODE_MIN_HEIGHT) {
        nextHeight = CANVAS_NODE_MIN_HEIGHT;
        nextWidth = nextHeight * ratio;
    }
    if (nextWidth > CANVAS_NODE_MAX_SIZE) {
        nextWidth = CANVAS_NODE_MAX_SIZE;
        nextHeight = nextWidth / ratio;
    }
    if (nextHeight > CANVAS_NODE_MAX_SIZE) {
        nextHeight = CANVAS_NODE_MAX_SIZE;
        nextWidth = nextHeight * ratio;
    }

    return { width: nextWidth, height: nextHeight };
}

export function shouldKeepNodeAspectRatio(node: CanvasNodeData) {
    return (node.type === CanvasNodeType.Image && !node.metadata?.freeResize) || node.type === CanvasNodeType.Video;
}

function nodeAspectRatio(node: CanvasNodeData) {
    const width = finitePositive(node.metadata?.naturalWidth, finitePositive(node.width, 1));
    const height = finitePositive(node.metadata?.naturalHeight, finitePositive(node.height, 1));
    const ratio = width / height;
    return Number.isFinite(ratio) && ratio > 0 ? ratio : null;
}

function anchorPosition(input: { anchor: CanvasNodeResizeAnchor; startPosition: Position; startWidth: number; startHeight: number; width: number; height: number }): Position {
    const right = input.startPosition.x + input.startWidth;
    const bottom = input.startPosition.y + input.startHeight;
    const centerX = input.startPosition.x + input.startWidth / 2;
    const centerY = input.startPosition.y + input.startHeight / 2;

    if (input.anchor === "top-left") return { x: right - input.width, y: bottom - input.height };
    if (input.anchor === "top-right") return { x: input.startPosition.x, y: bottom - input.height };
    if (input.anchor === "bottom-left") return { x: right - input.width, y: input.startPosition.y };
    if (input.anchor === "center") return { x: centerX - input.width / 2, y: centerY - input.height / 2 };
    return input.startPosition;
}

function clampDimension(value: number, min: number) {
    return Math.min(CANVAS_NODE_MAX_SIZE, Math.max(min, finitePositive(value, min)));
}

function finitePositive(value: unknown, fallback: number) {
    return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback;
}

function samePosition(left: Position, right: Position) {
    return left.x === right.x && left.y === right.y;
}
