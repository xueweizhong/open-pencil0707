import { describe, expect, it } from "vitest";

import { shouldHandleCanvasPageShortcut } from "../src/app/(user)/canvas/utils/canvas-shortcut-scope";

function element(tagName = "div") {
    const node = {
        tagName: tagName.toUpperCase(),
        parent: null as ReturnType<typeof element> | null,
        blocked: false,
        closest(selector: string) {
            if (selector.includes(this.tagName.toLowerCase())) return this;
            if (this.blocked && selector.includes("[data-canvas-no-zoom]")) return this;
            return this.parent?.closest(selector) ?? null;
        },
        contains(candidate: unknown): boolean {
            let current = candidate as ReturnType<typeof element> | null;
            while (current) {
                if (current === this) return true;
                current = current.parent;
            }
            return false;
        },
    };
    return node;
}

describe("canvas shortcut scope", () => {
    it("handles shortcuts when the focused element belongs to the canvas", () => {
        const canvas = element();
        const node = element();
        node.parent = canvas;

        expect(
            shouldHandleCanvasPageShortcut({
                target: node as unknown as EventTarget,
                activeElement: node as unknown as Element,
                container: canvas as unknown as HTMLElement,
            }),
        ).toBe(true);
    });

    it("does not let page-level canvas shortcuts leak into assistant panels or dialogs", () => {
        const canvas = element();
        const assistantButton = element("button");
        const outsidePanel = element();
        assistantButton.parent = outsidePanel;

        expect(
            shouldHandleCanvasPageShortcut({
                target: assistantButton as unknown as EventTarget,
                activeElement: assistantButton as unknown as Element,
                container: canvas as unknown as HTMLElement,
            }),
        ).toBe(false);
    });

    it("does not handle body-level shortcuts after focus has left the canvas", () => {
        const canvas = element();
        const body = element();
        const outsidePanel = element();
        outsidePanel.parent = body;

        expect(
            shouldHandleCanvasPageShortcut({
                target: body as unknown as EventTarget,
                activeElement: outsidePanel as unknown as Element,
                container: canvas as unknown as HTMLElement,
            }),
        ).toBe(false);
    });
});
