export const devEditorUrl = "http://127.0.0.1:1420/";
export const devAiStudioUrl = "/ai-studio/canvas";
export const devAiStudioOrigin = "http://127.0.0.1:3000";
export const devEditorOrigin = "http://127.0.0.1:1420";
export const desktopEditorUrl = "gaotuya-editor://editor/";
export const desktopAiStudioUrl = "http://127.0.0.1:17372/canvas";
export const desktopAiStudioOrigin = "http://127.0.0.1:17372";

export function isTauriDesktopRuntime(windowLike = globalThis.window) {
  return typeof windowLike !== "undefined" && "__TAURI_INTERNALS__" in windowLike;
}

export function isDevelopmentRuntime(envLike = import.meta.env) {
  return Boolean(envLike?.DEV);
}

export function embeddedAppUrls(windowLike = globalThis.window, envLike = import.meta.env) {
  const bundledDesktop = isTauriDesktopRuntime(windowLike) && !isDevelopmentRuntime(envLike);
  return {
    editorUrl: bundledDesktop ? desktopEditorUrl : devEditorUrl,
    aiStudioUrl: bundledDesktop ? desktopAiStudioUrl : devAiStudioUrl,
    trustedAiStudioOrigin: bundledDesktop ? desktopAiStudioOrigin : devAiStudioOrigin,
    trustedEditorOrigin: bundledDesktop ? "null" : devEditorOrigin,
    editorMenuTargetOrigin: bundledDesktop ? "*" : devEditorOrigin,
  };
}
