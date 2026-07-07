"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";

import { canvasThemes, type CanvasBackgroundMode } from "@/lib/canvas-theme";
import { isHostAppActive } from "@/lib/host-app-context";
import { useThemeStore } from "@/stores/use-theme-store";
import type { ViewportTransform } from "../types";

type InfiniteCanvasProps = {
    containerRef: React.RefObject<HTMLDivElement | null>;
    viewport: ViewportTransform;
    backgroundMode?: CanvasBackgroundMode;
    onViewportChange: (viewport: ViewportTransform) => void;
    onCanvasMouseDown?: (event: React.PointerEvent<HTMLDivElement>) => void;
    onCanvasDeselect?: () => void;
    onContextMenu?: (event: React.MouseEvent) => void;
    onDrop?: (event: React.DragEvent<HTMLDivElement>) => void;
    children: React.ReactNode;
};

function sameViewport(a: ViewportTransform, b: ViewportTransform) {
    return a.x === b.x && a.y === b.y && a.k === b.k;
}

export function InfiniteCanvas({ containerRef, viewport, backgroundMode = "lines", onViewportChange, onCanvasMouseDown, onCanvasDeselect, onContextMenu, onDrop, children }: InfiniteCanvasProps) {
    const theme = canvasThemes[useThemeStore((state) => state.theme)];
    const contentRef = useRef<HTMLDivElement>(null);
    const gridRef = useRef<HTMLDivElement>(null);
    const viewportRef = useRef(viewport);
    const committedViewportRef = useRef(viewport);
    const onViewportChangeRef = useRef(onViewportChange);
    const panState = useRef({
        isPanning: false,
        startX: 0,
        startY: 0,
        initialX: 0,
        initialY: 0,
        hasMoved: false,
    });
    const scaleRef = useRef(viewport.k);
    const frameRef = useRef<number | null>(null);
    const nextViewportRef = useRef<ViewportTransform | null>(null);
    const commitTimerRef = useRef<number | null>(null);
    const wheelHandlerRef = useRef<((event: WheelEvent) => void) | null>(null);
    const [isSpacePressed, setIsSpacePressed] = useState(false);

    const applyViewportToDom = (next: ViewportTransform) => {
        if (contentRef.current) {
            contentRef.current.style.transform = `translate3d(${next.x}px, ${next.y}px, 0) scale(${next.k})`;
        }
        if (gridRef.current && backgroundMode !== "blank") {
            const gridSize = 48 * next.k;
            const dotSize = next.k < 0.12 ? 0.8 : 1.15;
            gridRef.current.style.backgroundImage =
                backgroundMode === "dots"
                    ? `radial-gradient(circle, ${theme.canvas.dot} ${dotSize}px, transparent ${dotSize + 0.2}px)`
                    : `linear-gradient(${theme.canvas.line} 1px, transparent 1px), linear-gradient(90deg, ${theme.canvas.line} 1px, transparent 1px)`;
            gridRef.current.style.backgroundSize = `${gridSize}px ${gridSize}px`;
            gridRef.current.style.backgroundPosition = `${next.x % gridSize}px ${next.y % gridSize}px`;
        }
    };

    useLayoutEffect(() => {
        committedViewportRef.current = viewport;
        viewportRef.current = viewport;
        scaleRef.current = viewport.k;
        applyViewportToDom(viewport);
    }, [backgroundMode, theme.canvas.dot, theme.canvas.line, viewport]);

    useEffect(() => {
        onViewportChangeRef.current = onViewportChange;
    }, [onViewportChange]);

    useEffect(
        () => () => {
            if (frameRef.current) cancelAnimationFrame(frameRef.current);
            if (commitTimerRef.current) window.clearTimeout(commitTimerRef.current);
        },
        [],
    );

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (!isHostAppActive()) return;
            if (event.code !== "Space") return;
            if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
            setIsSpacePressed(true);
        };

        const handleKeyUp = (event: KeyboardEvent) => {
            if (event.code === "Space") setIsSpacePressed(false);
        };

        window.addEventListener("keydown", handleKeyDown);
        window.addEventListener("keyup", handleKeyUp);
        return () => {
            window.removeEventListener("keydown", handleKeyDown);
            window.removeEventListener("keyup", handleKeyUp);
        };
    }, []);

    const commitViewportChange = (next: ViewportTransform) => {
        if (commitTimerRef.current) {
            window.clearTimeout(commitTimerRef.current);
            commitTimerRef.current = null;
        }
        if (sameViewport(committedViewportRef.current, next)) return;
        committedViewportRef.current = next;
        onViewportChangeRef.current(next);
    };

    const scheduleViewportCommit = (next: ViewportTransform) => {
        if (commitTimerRef.current) window.clearTimeout(commitTimerRef.current);
        commitTimerRef.current = window.setTimeout(() => {
            commitTimerRef.current = null;
            commitViewportChange(next);
        }, 80);
    };

    const emitViewportChange = (next: ViewportTransform, commit: "defer" | "now" = "defer") => {
        const queued = nextViewportRef.current;
        if (queued && sameViewport(queued, next)) return;
        if (!queued && sameViewport(viewportRef.current, next)) return;
        nextViewportRef.current = next;
        if (frameRef.current) return;
        frameRef.current = requestAnimationFrame(() => {
            frameRef.current = null;
            const queuedViewport = nextViewportRef.current;
            nextViewportRef.current = null;
            if (!queuedViewport || sameViewport(viewportRef.current, queuedViewport)) return;
            viewportRef.current = queuedViewport;
            scaleRef.current = queuedViewport.k;
            applyViewportToDom(queuedViewport);
            if (commit === "now") {
                commitViewportChange(queuedViewport);
            } else {
                scheduleViewportCommit(queuedViewport);
            }
        });
    };

    const handleWheel = (event: WheelEvent) => {
        const target = event.target instanceof Element ? event.target : null;
        if (target?.closest("[data-canvas-no-zoom],.ant-modal,.ant-popover,.ant-dropdown,.ant-select-dropdown,.ant-picker-dropdown")) return;

        event.preventDefault();
        const delta = -event.deltaY;
        const factor = Math.pow(1.1, delta / 100);
        const currentViewport = nextViewportRef.current ?? viewportRef.current;
        const newScale = Math.min(Math.max(currentViewport.k * factor, 0.05), 5);
        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect) return;

        const mouseX = event.clientX - rect.left;
        const mouseY = event.clientY - rect.top;
        const worldX = (mouseX - currentViewport.x) / currentViewport.k;
        const worldY = (mouseY - currentViewport.y) / currentViewport.k;

        emitViewportChange({
            x: mouseX - worldX * newScale,
            y: mouseY - worldY * newScale,
            k: newScale,
        });
    };
    wheelHandlerRef.current = handleWheel;

    const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
        const target = event.target instanceof Element ? event.target : null;
        if (target?.closest("[data-canvas-no-zoom]")) return;
        event.currentTarget.focus({ preventScroll: true });
        if (target?.closest("[data-connection-create-menu]")) return;
        const isBackgroundClick = !target?.closest("[data-node-id],[data-connection-id]");

        if (event.button === 0 && (event.ctrlKey || event.metaKey) && isBackgroundClick) {
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            onCanvasMouseDown?.(event);
            return;
        }

        if (event.button === 1 || (event.button === 0 && !isSpacePressed && isBackgroundClick)) {
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            panState.current = {
                isPanning: true,
                startX: event.clientX,
                startY: event.clientY,
                initialX: viewport.x,
                initialY: viewport.y,
                hasMoved: false,
            };
            document.body.style.cursor = "grabbing";
            return;
        }

        if (event.button === 0 && isSpacePressed && isBackgroundClick) {
            event.preventDefault();
        }
    };

    useEffect(() => {
        const handlePointerMove = (event: PointerEvent) => {
            if (!panState.current.isPanning) return;

            const dx = event.clientX - panState.current.startX;
            const dy = event.clientY - panState.current.startY;
            if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
                panState.current.hasMoved = true;
            }

            emitViewportChange({
                x: panState.current.initialX + dx,
                y: panState.current.initialY + dy,
                k: scaleRef.current,
            });
        };

        const handlePointerUp = () => {
            if (!panState.current.isPanning) return;

            if (!panState.current.hasMoved) {
                onCanvasDeselect?.();
            }
            commitViewportChange(viewportRef.current);
            panState.current.isPanning = false;
            document.body.style.cursor = "default";
        };

        window.addEventListener("pointermove", handlePointerMove);
        window.addEventListener("pointerup", handlePointerUp);
        return () => {
            window.removeEventListener("pointermove", handlePointerMove);
            window.removeEventListener("pointerup", handlePointerUp);
        };
    }, [onCanvasDeselect]);

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;

        const handleNativeWheel = (event: WheelEvent) => wheelHandlerRef.current?.(event);
        container.addEventListener("wheel", handleNativeWheel, { passive: false });
        return () => container.removeEventListener("wheel", handleNativeWheel);
    }, [containerRef]);

    return (
        <div
            ref={containerRef}
            tabIndex={-1}
            data-canvas-shortcut-scope="true"
            className="relative h-full w-full cursor-grab select-none overflow-hidden"
            style={{ background: theme.canvas.background }}
            onPointerDown={handlePointerDown}
            onContextMenu={onContextMenu}
            onDragOver={(event) => event.preventDefault()}
            onDrop={onDrop}
        >
            <CanvasGrid ref={gridRef} viewport={viewport} mode={backgroundMode} />
            <div
                ref={contentRef}
                className="absolute origin-top-left"
                style={{
                    transform: `translate3d(${viewport.x}px, ${viewport.y}px, 0) scale(${viewport.k})`,
                    willChange: "transform",
                }}
            >
                {children}
            </div>
        </div>
    );
}

const CanvasGrid = React.forwardRef<HTMLDivElement, { viewport: ViewportTransform; mode: CanvasBackgroundMode }>(function CanvasGrid({ viewport, mode }, ref) {
    const theme = canvasThemes[useThemeStore((state) => state.theme)];
    if (mode === "blank") return null;

    const gridSize = 48 * viewport.k;
    const x = viewport.x % gridSize;
    const y = viewport.y % gridSize;
    const dotSize = viewport.k < 0.12 ? 0.8 : 1.15;
    const backgroundImage =
        mode === "dots" ? `radial-gradient(circle, ${theme.canvas.dot} ${dotSize}px, transparent ${dotSize + 0.2}px)` : `linear-gradient(${theme.canvas.line} 1px, transparent 1px), linear-gradient(90deg, ${theme.canvas.line} 1px, transparent 1px)`;

    return (
        <div
            ref={ref}
            className="pointer-events-none absolute inset-0 opacity-40"
            style={{
                backgroundImage,
                backgroundSize: `${gridSize}px ${gridSize}px`,
                backgroundPosition: `${x}px ${y}px`,
            }}
        />
    );
});
