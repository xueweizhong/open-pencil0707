import type { MouseEvent as ReactMouseEvent } from "react";
import React from "react";

import { canvasThemes } from "@/lib/canvas-theme";
import { useThemeStore } from "@/stores/use-theme-store";
import type { CanvasConnection, CanvasNodeData, ConnectionHandle, Position } from "../types";

function makeSvgId(value: string) {
    return value.replace(/[^a-zA-Z0-9_-]/g, "_");
}

export function ConnectionPath({
    connection,
    from,
    to,
    active,
    onSelect,
    onContextMenu,
}: {
    connection: CanvasConnection;
    from: CanvasNodeData;
    to: CanvasNodeData;
    active: boolean;
    onSelect: (connectionId: string) => void;
    onContextMenu?: (event: ReactMouseEvent<SVGPathElement>, connectionId: string) => void;
}) {
    const theme = canvasThemes[useThemeStore((state) => state.theme)];
    const startX = from.position.x + from.width;
    const startY = from.position.y + from.height / 2;
    const endX = to.position.x;
    const endY = to.position.y + to.height / 2;
    const dx = Math.abs(endX - startX);
    const curvature = Math.max(dx * 0.5, 50);
    const pathD = `M ${startX} ${startY} C ${startX + curvature} ${startY}, ${endX - curvature} ${endY}, ${endX} ${endY}`;
    const flowId = `canvas-flow-gradient-${makeSvgId(connection.id)}`;

    return (
        <g>
            {active ? (
                <defs>
                    <linearGradient id={flowId} gradientUnits="userSpaceOnUse" x1={startX} y1={startY} x2={endX} y2={endY}>
                        <stop offset="0%" stopColor="#2f80ff" stopOpacity="0" />
                        <stop offset="18%" stopColor="#75d0ff" stopOpacity="0.2" />
                        <stop offset="34%" stopColor="#bdeeff" stopOpacity="0.58" />
                        <stop offset="50%" stopColor="#f4fbff" stopOpacity="0.9" />
                        <stop offset="66%" stopColor="#a5e5ff" stopOpacity="0.56" />
                        <stop offset="82%" stopColor="#5dbdff" stopOpacity="0.2" />
                        <stop offset="100%" stopColor="#2f80ff" stopOpacity="0" />
                    </linearGradient>
                </defs>
            ) : null}
            <path
                data-connection-id={connection.id}
                d={pathD}
                stroke="transparent"
                strokeWidth="16"
                fill="none"
                style={{ cursor: "pointer", pointerEvents: "stroke" }}
                onClick={(event) => {
                    event.stopPropagation();
                    onSelect(connection.id);
                }}
                onContextMenu={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    onContextMenu?.(event, connection.id);
                }}
            />
            <path
                d={pathD}
                stroke={active ? "#2f80ff" : theme.node.muted}
                strokeWidth={active ? 4.8 : 2}
                strokeOpacity={active ? 0.95 : 0.46}
                fill="none"
                strokeLinecap="round"
                style={{ pointerEvents: "none" }}
            />
            <path
                className={active ? "canvas-flow-path canvas-flow-path-active" : "canvas-flow-path"}
                d={pathD}
                stroke={active ? `url(#${flowId})` : theme.node.muted}
                strokeWidth={active ? 3.4 : 2.4}
                strokeLinecap="round"
                pathLength={active ? 1 : undefined}
                strokeDasharray={active ? "0.44 0.56" : undefined}
                strokeOpacity={active ? 1 : 0.62}
                fill="none"
                style={{ pointerEvents: "none" }}
            />
        </g>
    );
}

export const MemoConnectionPath = React.memo(ConnectionPath);

export function ActiveConnectionPath({ node, handle, mouseWorld, target }: { node?: CanvasNodeData; handle: ConnectionHandle; mouseWorld: Position; target?: CanvasNodeData }) {
    const theme = canvasThemes[useThemeStore((state) => state.theme)];
    if (!node) return null;

    const startX = handle.handleType === "source" ? node.position.x + node.width : mouseWorld.x;
    const startY = handle.handleType === "source" ? node.position.y + node.height / 2 : mouseWorld.y;
    const endX = handle.handleType === "source" ? mouseWorld.x : node.position.x;
    const endY = handle.handleType === "source" ? mouseWorld.y : node.position.y + node.height / 2;
    const snappedStartX = handle.handleType === "target" && target ? target.position.x + target.width : startX;
    const snappedStartY = handle.handleType === "target" && target ? target.position.y + target.height / 2 : startY;
    const snappedEndX = handle.handleType === "source" && target ? target.position.x : endX;
    const snappedEndY = handle.handleType === "source" && target ? target.position.y + target.height / 2 : endY;
    const distance = Math.abs(snappedEndX - snappedStartX);
    const pathD = `M ${snappedStartX} ${snappedStartY} C ${snappedStartX + distance * 0.5} ${snappedStartY}, ${snappedEndX - distance * 0.5} ${snappedEndY}, ${snappedEndX} ${snappedEndY}`;

    return <path d={pathD} stroke={theme.node.activeStroke} strokeWidth="2" fill="none" strokeDasharray="5,5" />;
}
