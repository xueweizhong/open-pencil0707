export function shouldHandleCanvasPageShortcut(input: {
    target: EventTarget | null;
    activeElement?: Element | null;
    container: HTMLElement | null;
}) {
    const container = input.container;
    if (!container) return false;

    const target = isElementLike(input.target) ? input.target : null;
    const activeElement = input.activeElement ?? (typeof document !== "undefined" ? document.activeElement : null);

    if (target && isCanvasShortcutBlockedElement(target)) return false;
    if (isElementLike(activeElement) && isCanvasShortcutBlockedElement(activeElement)) return false;

    if (target && container.contains(target)) return true;
    if (isElementLike(activeElement) && container.contains(activeElement)) return true;

    return false;
}

export function isCanvasShortcutBlockedElement(element: Pick<Element, "closest">) {
    return Boolean(
        element.closest(
            [
                "input",
                "textarea",
                "select",
                "button",
                "[contenteditable='true']",
                "[data-canvas-no-zoom]",
                ".ant-modal",
                ".ant-popover",
                ".ant-dropdown",
                ".ant-select-dropdown",
                ".ant-picker-dropdown",
            ].join(","),
        ),
    );
}

function isElementLike(value: unknown): value is Element {
    return Boolean(value && typeof value === "object" && "closest" in value);
}
