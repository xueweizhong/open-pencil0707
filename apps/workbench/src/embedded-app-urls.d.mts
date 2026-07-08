export const devEditorUrl: string;
export const devAiStudioUrl: string;
export const devAiStudioOrigin: string;
export const devEditorOrigin: string;
export const desktopEditorUrl: string;
export const desktopAiStudioUrl: string;
export const desktopAiStudioOrigin: string;

export function isTauriDesktopRuntime(windowLike?: Window | typeof globalThis): boolean;

export function embeddedAppUrls(windowLike?: Window | typeof globalThis): {
  editorUrl: string;
  aiStudioUrl: string;
  trustedAiStudioOrigin: string;
  trustedEditorOrigin: string;
  editorMenuTargetOrigin: string;
};
