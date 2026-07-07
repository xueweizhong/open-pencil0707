"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { emitHostAppOverlayState } from "@/lib/host-app-message";

const MIN_PREVIEW_SCALE = 0.2;
const MAX_PREVIEW_SCALE = 8;

type PreviewTransform = {
    scale: number;
    x: number;
    y: number;
};

type DragState = {
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
};

function clamp(value: number, min: number, max: number) {
    return Math.min(max, Math.max(min, value));
}

export function CanvasImagePreviewOverlay({
    src,
    alt,
    open,
    onClose,
}: {
    src?: string | null;
    alt?: string;
    open: boolean;
    onClose: () => void;
}) {
    const [mounted, setMounted] = useState(false);
    const [transform, setTransform] = useState<PreviewTransform>({ scale: 1, x: 0, y: 0 });
    const dragRef = useRef<DragState | null>(null);
    const overlayRef = useRef<HTMLDivElement>(null);
    const wheelHandlerRef = useRef<((event: WheelEvent) => void) | null>(null);

    useEffect(() => {
        setMounted(true);
    }, []);

    useEffect(() => {
        if (!open) return;
        setTransform({ scale: 1, x: 0, y: 0 });
    }, [open, src]);

    useEffect(() => {
        if (!open) return;
        emitHostAppOverlayState("ai-studio-image-preview", true);
        return () => {
            emitHostAppOverlayState("ai-studio-image-preview", false);
        };
    }, [open]);

    useEffect(() => {
        if (!open) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            onClose();
        };
        const handleHostAppAction = (event: MessageEvent) => {
            const data = event.data;
            if (!data || typeof data !== "object") return;
            if (data.type === "gtw-host-app-action" && data.kind === "close-ai-studio-image-preview") onClose();
        };
        document.addEventListener("keydown", handleKeyDown, true);
        window.addEventListener("message", handleHostAppAction);
        return () => {
            document.removeEventListener("keydown", handleKeyDown, true);
            window.removeEventListener("message", handleHostAppAction);
        };
    }, [onClose, open]);

    const handleWheel = useCallback((event: WheelEvent) => {
        event.preventDefault();
        event.stopPropagation();

        const rect = overlayRef.current?.getBoundingClientRect();
        if (!rect) return;
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        const pointerX = event.clientX - centerX;
        const pointerY = event.clientY - centerY;
        const zoomFactor = event.deltaY < 0 ? 1.12 : 0.88;

        setTransform((current) => {
            const nextScale = clamp(current.scale * zoomFactor, MIN_PREVIEW_SCALE, MAX_PREVIEW_SCALE);
            const ratio = nextScale / current.scale;
            return {
                scale: nextScale,
                x: pointerX - (pointerX - current.x) * ratio,
                y: pointerY - (pointerY - current.y) * ratio,
            };
        });
    }, []);
    wheelHandlerRef.current = handleWheel;

    useEffect(() => {
        if (!open) return;
        const overlay = overlayRef.current;
        if (!overlay) return;

        const handleNativeWheel = (event: WheelEvent) => wheelHandlerRef.current?.(event);
        overlay.addEventListener("wheel", handleNativeWheel, { passive: false });
        return () => overlay.removeEventListener("wheel", handleNativeWheel);
    }, [open]);

    const handlePointerDown = useCallback(
        (event: ReactPointerEvent<HTMLImageElement>) => {
            event.preventDefault();
            event.stopPropagation();
            dragRef.current = {
                pointerId: event.pointerId,
                startClientX: event.clientX,
                startClientY: event.clientY,
                startX: transform.x,
                startY: transform.y,
            };
            event.currentTarget.setPointerCapture(event.pointerId);
        },
        [transform.x, transform.y],
    );

    const handlePointerMove = useCallback((event: ReactPointerEvent<HTMLImageElement>) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        event.preventDefault();
        event.stopPropagation();
        setTransform((current) => ({
            ...current,
            x: drag.startX + event.clientX - drag.startClientX,
            y: drag.startY + event.clientY - drag.startClientY,
        }));
    }, []);

    const finishDrag = useCallback((event: ReactPointerEvent<HTMLImageElement>) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        dragRef.current = null;
        event.currentTarget.releasePointerCapture(event.pointerId);
    }, []);

    if (!mounted || !open || !src) return null;

    return createPortal(
        <div
            ref={overlayRef}
            className="fixed inset-0 z-[2147483647] flex items-center justify-center overflow-hidden"
            style={{
                background: "rgba(31,31,31,.76)",
                backdropFilter: "blur(18px)",
                WebkitBackdropFilter: "blur(18px)",
            }}
            data-canvas-no-zoom
            role="dialog"
            aria-modal="true"
            aria-label="查看原图"
            onPointerDown={(event) => event.stopPropagation()}
        >
            <img
                src={src}
                alt={alt || "图片"}
                draggable={false}
                className="max-h-[92vh] max-w-[92vw] select-none object-contain"
                style={{
                    cursor: dragRef.current ? "grabbing" : "grab",
                    transform: `translate3d(${transform.x}px, ${transform.y}px, 0) scale(${transform.scale})`,
                    transformOrigin: "center center",
                    willChange: "transform",
                }}
                onDragStart={(event) => event.preventDefault()}
                onDoubleClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    setTransform({ scale: 1, x: 0, y: 0 });
                }}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={finishDrag}
                onPointerCancel={finishDrag}
            />
            <button
                type="button"
                className="absolute right-7 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white shadow-[0_18px_60px_rgba(0,0,0,.35)] backdrop-blur-md transition hover:bg-white/18"
                aria-label="关闭"
                title="关闭"
                onClick={(event) => {
                    event.stopPropagation();
                    onClose();
                }}
            >
                <X className="size-5" />
            </button>
        </div>,
        document.body,
    );
}
