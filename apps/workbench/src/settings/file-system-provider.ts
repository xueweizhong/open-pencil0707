import type { AppDirectoryKey, AppStorageRootKey, AppThemeMode, CloseWindowBehavior } from './app-settings-types';
import { readAppSettings } from './app-settings-storage';
import type { RemoteResourceDescriptor, RemoteResourceDownloadStatusMap } from '../workspace-shell/resource-download-status';
import type { DesignProjectSummary } from '../workspace-shell/workspace-types';

export type RemoteResourceCenterData = {
  loadedAt?: string;
  templates: Array<{
    id: string;
    name: string;
    category: string;
    tags: string[];
    remoteDirPath: string;
    filePaths?: string[];
    previewPath?: string;
    packagePath?: string;
    packageHash?: string;
    packageSize?: number;
    updatedAt: string;
  }>;
  logos: Array<{
    relativePath: string;
    displayName: string;
    size?: number;
    hash?: string;
    updatedAt: string;
  }>;
  fonts?: Array<{
    relativePath: string;
    displayName: string;
    updatedAt: string;
    size?: number;
    family?: string;
    familyDisplayName?: string;
    weight?: number;
    style?: string;
  }>;
  fontsStatus?: { ok: true } | { ok: false; message: string };
};

export type RemoteLibraryKind = 'logo' | 'font';
export type RemoteTemplateDescriptor = RemoteResourceCenterData['templates'][number];

export interface RemoteLibraryDownloadResult {
  kind: RemoteLibraryKind;
  relativePath: string;
  localRelativePath: string;
  bytes: number;
  installed?: boolean;
  installMessage?: string;
}

export interface RemoteTemplateDownloadResult {
  templateId: string;
  localRelativePath: string;
  bytes: number;
  fileCount: number;
}

export type PickedDirectory = {
  key: AppStorageRootKey | AppDirectoryKey;
  displayPath: string;
  provider: 'desktop-provider';
};

export type PluginScanResult = {
  plugins: Array<{
    id: string;
    name: string;
    version: string;
    description?: string;
    entryUrlPath: string;
    devUrl?: string;
    icon?: string;
    capabilities: string[];
    window: { width: number; height: number; resizable: boolean };
  }>;
  errors: Array<{ folderName: string; message: string }>;
};

export type LocalLogoAsset = {
  relativePath: string;
  displayName: string;
  size?: number;
  updatedAt?: string;
  hash?: string;
};

export type RemoveBackgroundDesktopRequest = {
  fileName?: string;
  mimeType?: string;
  bytes: ArrayBuffer;
};

export type RemoveBackgroundDesktopResult = {
  bytes: ArrayBuffer;
  width: number;
  height: number;
  mimeType: string;
  backendId: string;
};

export type ProxyHttpHeader = {
  name: string;
  value: string;
};

export type ProxyHttpRequest = {
  url: string;
  method?: string;
  headers?: ProxyHttpHeader[];
  body?: ArrayBuffer;
};

export type ProxyHttpResponse = {
  status: number;
  headers: ProxyHttpHeader[];
  body: ArrayBuffer;
};

export type CanvasAgentConfig = {
  url: string;
  token: string;
  pid?: number;
  version?: string;
  managedBy?: string;
  runtimeId?: string;
  canvasUrl?: string;
  entryPath?: string;
  startedAt?: string;
};

export type SystemFontFamily = {
  family: string;
  displayName?: string;
  styles: string[];
};

export type DesktopRuntime = {
  pickDirectory?: (key: AppStorageRootKey | AppDirectoryKey) => Promise<PickedDirectory>;
  getDirectory?: (key: AppStorageRootKey | AppDirectoryKey) => Promise<string>;
  ensureDirectory?: (key: AppDirectoryKey, relativePath: string) => Promise<void>;
  readFile?: (key: AppDirectoryKey, relativePath: string) => Promise<ArrayBuffer | undefined>;
  readTextFile?: (key: AppDirectoryKey, relativePath: string) => Promise<string | undefined>;
  writeFile?: (key: AppDirectoryKey, relativePath: string, bytes: ArrayBuffer) => Promise<void>;
  writeTextFile?: (key: AppDirectoryKey, relativePath: string, content: string) => Promise<void>;
  writeBlobFile?: (key: AppDirectoryKey, relativePath: string, blob: Blob) => Promise<void>;
  removeFile?: (key: AppDirectoryKey, relativePath: string) => Promise<void>;
  listDesignProjects?: () => Promise<DesignProjectSummary[]>;
  listPlugins?: () => Promise<PluginScanResult>;
  readPluginFile?: (pluginId: string, relativePath: string) => Promise<ArrayBuffer>;
  revealPluginDirectory?: () => Promise<void>;
  listLocalLogoAssets?: () => Promise<LocalLogoAsset[]>;
  readLocalLogoAsset?: (relativePath: string) => Promise<ArrayBuffer>;
  listSystemFonts?: () => Promise<SystemFontFamily[]>;
  loadSystemFont?: (family: string, style: string) => Promise<ArrayBuffer>;
  revealPath?: (key: AppStorageRootKey | AppDirectoryKey, relativePath?: string) => Promise<void>;
  readCanvasAgentConfig?: () => Promise<CanvasAgentConfig | undefined>;
  trackUsageEvent?: (kind: string, detail?: Record<string, unknown>) => Promise<{ ok: true }>;
  removeImageBackground?: (request: RemoveBackgroundDesktopRequest) => Promise<RemoveBackgroundDesktopResult>;
  chooseDesignSavePath?: () => Promise<string | undefined>;
  chooseDesignOpenPath?: () => Promise<string | undefined>;
  readAbsoluteFile?: (path: string) => Promise<ArrayBuffer>;
  writeAbsoluteFile?: (path: string, bytes: ArrayBuffer) => Promise<void>;
  proxyHttpRequest?: (request: ProxyHttpRequest) => Promise<ProxyHttpResponse>;
  setActiveAppMenu?: (profile: 'workbench' | 'ai-studio' | 'editor') => Promise<void>;
  syncWindowAppearance?: (themeMode: AppThemeMode, closeBehavior: CloseWindowBehavior) => Promise<void>;
  readRemoteResourceCenter?: () => Promise<RemoteResourceCenterData>;
  readRemoteTemplateFile?: (remoteDirPath: string, previewPath: string) => Promise<ArrayBuffer>;
  downloadRemoteTemplatePackage?: (template: RemoteTemplateDescriptor) => Promise<RemoteTemplateDownloadResult>;
  readRemoteLibraryFile?: (kind: RemoteLibraryKind, relativePath: string) => Promise<ArrayBuffer>;
  readRemoteLibraryDownloadStatuses?: (kind: RemoteLibraryKind, resources: RemoteResourceDescriptor[]) => Promise<RemoteResourceDownloadStatusMap>;
  downloadRemoteLibraryFile?: (
    kind: RemoteLibraryKind,
    relativePath: string,
    family?: string,
    weight?: number,
    style?: string,
    metadata?: RemoteResourceDescriptor,
  ) => Promise<RemoteLibraryDownloadResult>;
};

async function requestRuntimeJson<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(text || `内嵌资源运行时请求失败：${response.status}`);
  }
  return response.json() as Promise<T>;
}

async function requestRuntimeBytes(path: string, body: unknown): Promise<ArrayBuffer> {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(text || `内嵌资源运行时请求失败：${response.status}`);
  }
  return response.arrayBuffer();
}

function arrayBufferToBase64(bytes: ArrayBuffer) {
  const values = new Uint8Array(bytes);
  let binary = '';
  for (let index = 0; index < values.byteLength; index += 1) {
    binary += String.fromCharCode(values[index]);
  }
  return window.btoa(binary);
}

function base64ToArrayBuffer(value: string) {
  const binary = window.atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes.buffer;
}

function arrayLikeToArrayBuffer(value: unknown) {
  if (value instanceof ArrayBuffer) return value;
  if (Array.isArray(value)) {
    const source = new Uint8Array(value as number[]);
    const copy = new ArrayBuffer(source.byteLength);
    new Uint8Array(copy).set(source);
    return copy;
  }
  if (value && typeof value === 'object' && 'buffer' in value) {
    const view = value as Uint8Array;
    const copy = new ArrayBuffer(view.byteLength);
    new Uint8Array(copy).set(view);
    return copy;
  }
  return undefined;
}

async function getTauriInvoke() {
  if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return undefined;
  const api = await import('@tauri-apps/api/core');
  return api.invoke;
}

function createTauriDesktopRuntime(): DesktopRuntime | undefined {
  if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return undefined;

  const invokeCommand = async <T,>(command: string, args?: Record<string, unknown>) => {
    const invoke = await getTauriInvoke();
    if (!invoke) throw new Error('Tauri 桌面运行时不可用。');
    return invoke<T>(command, args);
  };

  const runtime: DesktopRuntime = {
    pickDirectory: (key) => invokeCommand('pick_directory', { key }),
    getDirectory: (key) => invokeCommand<string>('get_directory', { key }),
    ensureDirectory: async (key, relativePath) => {
      await invokeCommand('ensure_directory', { key, relativePath });
    },
    readFile: async (key, relativePath) => {
      const bytes = await invokeCommand<unknown>('read_file', { key, relativePath });
      return bytes == null ? undefined : arrayLikeToArrayBuffer(bytes);
    },
    readTextFile: async (key, relativePath) => {
      const bytes = await runtime.readFile?.(key, relativePath);
      return bytes ? new TextDecoder().decode(bytes) : undefined;
    },
    writeFile: async (key, relativePath, bytes) => {
      await invokeCommand('write_file', { key, relativePath, bytes: Array.from(new Uint8Array(bytes)) });
    },
    writeTextFile: async (key, relativePath, content) => {
      await runtime.writeFile?.(key, relativePath, new TextEncoder().encode(content).buffer);
    },
    writeBlobFile: async (key, relativePath, blob) => {
      await runtime.writeFile?.(key, relativePath, await blob.arrayBuffer());
    },
    removeFile: async (key, relativePath) => {
      await invokeCommand('remove_file', { key, relativePath });
    },
    listDesignProjects: () => invokeCommand('list_design_projects'),
    listPlugins: () => invokeCommand('list_plugins'),
    readPluginFile: async (pluginId, relativePath) => {
      const bytes = await runtime.readFile?.('plugins', `${pluginId}/${relativePath}`);
      if (!bytes) throw new Error('插件文件不存在。');
      return bytes;
    },
    revealPluginDirectory: async () => {
      await invokeCommand('reveal_plugin_directory');
    },
    listLocalLogoAssets: async () => readLocalLogoAssets(runtime),
    readLocalLogoAsset: async (relativePath) => {
      const bytes = await runtime.readFile?.('logos', getDownloadedLogoRelativePath(relativePath));
      if (!bytes) throw new Error('Logo 文件不存在。');
      return bytes;
    },
    listSystemFonts: () => invokeCommand<SystemFontFamily[]>('list_system_fonts'),
    loadSystemFont: async (family, style) => {
      const bytes = await invokeCommand<unknown>('load_system_font', { family, style });
      const buffer = arrayLikeToArrayBuffer(bytes);
      if (!buffer) throw new Error('系统字体文件为空。');
      return buffer;
    },
    revealPath: async (key, relativePath = '') => {
      await invokeCommand('reveal_path', { key, relativePath });
    },
    readCanvasAgentConfig: () => invokeCommand<CanvasAgentConfig | undefined>('read_canvas_agent_config'),
    trackUsageEvent: async () => ({ ok: true }),
    removeImageBackground: async (request) => {
      const result = await invokeCommand<{
        bytes: unknown;
        width: number;
        height: number;
        mimeType: string;
        backendId: string;
      }>('remove_image_background', {
        request: {
          fileName: request.fileName,
          mimeType: request.mimeType,
          bytes: Array.from(new Uint8Array(request.bytes)),
        },
      });
      const bytes = arrayLikeToArrayBuffer(result.bytes);
      if (!bytes) throw new Error('本地抠图结果为空。');
      return { ...result, bytes };
    },
    chooseDesignSavePath: async () => (await invokeCommand<string | null>('choose_design_save_path')) ?? undefined,
    chooseDesignOpenPath: async () => (await invokeCommand<string | null>('choose_design_open_path')) ?? undefined,
    readAbsoluteFile: async (path) => {
      const bytes = await invokeCommand<unknown>('read_absolute_file', { path });
      const buffer = arrayLikeToArrayBuffer(bytes);
      if (!buffer) throw new Error('设计文件为空。');
      return buffer;
    },
    writeAbsoluteFile: async (path, bytes) => {
      await invokeCommand('write_absolute_file', { path, bytes: Array.from(new Uint8Array(bytes)) });
    },
    proxyHttpRequest: async (request) => {
      const response = await invokeCommand<{
        status: number;
        headers: ProxyHttpHeader[];
        body: unknown;
      }>('proxy_http_request', {
        request: {
          ...request,
          body: request.body ? Array.from(new Uint8Array(request.body)) : undefined,
        },
      });
      const body = arrayLikeToArrayBuffer(response.body);
      if (!body) throw new Error('桌面 HTTP 代理响应为空。');
      return { status: response.status, headers: response.headers, body };
    },
    setActiveAppMenu: async (profile) => {
      await invokeCommand('set_active_app_menu', { profile });
    },
    syncWindowAppearance: async (themeMode, closeBehavior) => {
      await invokeCommand('sync_window_appearance', { themeMode, closeBehavior });
    },
    readRemoteResourceCenter: () => invokeCommand('read_remote_resource_center'),
    readRemoteTemplateFile: async (remoteDirPath, relativePath) => {
      const bytes = await invokeCommand<unknown>('read_remote_template_file', { remoteDirPath, relativePath });
      const buffer = arrayLikeToArrayBuffer(bytes);
      if (!buffer) throw new Error('远端模板文件为空。');
      return buffer;
    },
    downloadRemoteTemplatePackage: (template) => invokeCommand('download_remote_template_package', { template }),
    readRemoteLibraryFile: async (kind, relativePath) => {
      const bytes = await invokeCommand<unknown>('read_remote_library_file', { kind, relativePath });
      const buffer = arrayLikeToArrayBuffer(bytes);
      if (!buffer) throw new Error('远端素材文件为空。');
      return buffer;
    },
    readRemoteLibraryDownloadStatuses: (kind, resources) =>
      invokeCommand('read_remote_library_download_statuses', { kind, resources }),
    downloadRemoteLibraryFile: (kind, relativePath, _family, _weight, _style, metadata) =>
      invokeCommand('download_remote_library_file', { kind, relativePath, metadata }),
  };

  return runtime;
}

function readLocalDirectories() {
  const settings = readAppSettings();
  return {
    workspaceRoot: settings.storageRoot.displayPath,
    designFiles: settings.directories.designFiles.displayPath,
    logos: settings.directories.logos.displayPath,
    aiStudio: settings.directories.aiStudio.displayPath,
    materials: settings.directories.materials.displayPath,
    plugins: settings.directories.plugins.displayPath,
  };
}

const browserEmbeddedRuntime: DesktopRuntime = {
  pickDirectory: (key) => requestRuntimeJson('/__gaotuya/pick-directory', { key }),
  getDirectory: async (key) => {
    const result = await requestRuntimeJson<{ path: string }>('/__gaotuya/get-directory', { key });
    return result.path;
  },
  ensureDirectory: async (key, relativePath) => {
    await requestRuntimeJson('/__gaotuya/ensure-directory', { key, relativePath });
  },
  readFile: async (key, relativePath) => {
    const result = await requestRuntimeJson<{ exists: boolean; dataBase64?: string }>('/__gaotuya/read-file', { key, relativePath });
    return result.exists && result.dataBase64 ? base64ToArrayBuffer(result.dataBase64) : undefined;
  },
  readTextFile: async (key, relativePath) => {
    const bytes = await browserEmbeddedRuntime.readFile?.(key, relativePath);
    return bytes ? new TextDecoder().decode(bytes) : undefined;
  },
  writeFile: async (key, relativePath, bytes) => {
    await requestRuntimeJson('/__gaotuya/write-file', { key, relativePath, dataBase64: arrayBufferToBase64(bytes) });
  },
  writeTextFile: async (key, relativePath, content) => {
    await browserEmbeddedRuntime.writeFile?.(key, relativePath, new TextEncoder().encode(content).buffer);
  },
  writeBlobFile: async (key, relativePath, blob) => {
    await browserEmbeddedRuntime.writeFile?.(key, relativePath, await blob.arrayBuffer());
  },
  removeFile: async (key, relativePath) => {
    await requestRuntimeJson('/__gaotuya/remove-file', { key, relativePath });
  },
  listDesignProjects: () => requestRuntimeJson('/__gaotuya/list-design-projects'),
  listPlugins: () => requestRuntimeJson('/__gaotuya/list-plugins'),
  readPluginFile: (pluginId, relativePath) =>
    requestRuntimeBytes('/__gaotuya/plugins/' + encodeURIComponent(pluginId) + '/' + relativePath, {}),
  revealPluginDirectory: async () => {
    await requestRuntimeJson('/__gaotuya/reveal-plugin-directory');
  },
  listLocalLogoAssets: async () => readLocalLogoAssets(browserEmbeddedRuntime),
  readLocalLogoAsset: async (relativePath) => {
    const bytes = await browserEmbeddedRuntime.readFile?.('logos', getDownloadedLogoRelativePath(relativePath));
    if (!bytes) throw new Error('Logo 文件不存在。');
    return bytes;
  },
  revealPath: async (key, relativePath = '') => {
    await requestRuntimeJson('/__gaotuya/reveal-path', { key, relativePath });
  },
  readCanvasAgentConfig: async () => undefined,
  trackUsageEvent: async () => ({ ok: true }),
  readRemoteResourceCenter: () => requestRuntimeJson('/__gaotuya/remote-resource-center'),
  readRemoteTemplateFile: (remoteDirPath, relativePath) =>
    requestRuntimeBytes('/__gaotuya/remote-template-file', { remoteDirPath, relativePath }),
  downloadRemoteTemplatePackage: (template) =>
    requestRuntimeJson('/__gaotuya/download-remote-template-package', { template, directories: readLocalDirectories() }),
  readRemoteLibraryFile: (kind, relativePath) =>
    requestRuntimeBytes('/__gaotuya/remote-library-file', { kind, relativePath }),
  readRemoteLibraryDownloadStatuses: (kind, resources) =>
    requestRuntimeJson('/__gaotuya/remote-library-download-statuses', { kind, resources, directories: readLocalDirectories() }),
  downloadRemoteLibraryFile: (kind, relativePath, family, weight, style, metadata) =>
    requestRuntimeJson('/__gaotuya/download-remote-library-file', { kind, relativePath, family, weight, style, metadata, directories: readLocalDirectories() }),
};

async function readLocalLogoAssets(runtime: DesktopRuntime): Promise<LocalLogoAsset[]> {
  const indexText = await runtime.readTextFile?.('logos', getDownloadedLogoRelativePath('.gaotuya-downloads.json'));
  if (!indexText) return [];
  const parsed = JSON.parse(indexText) as {
    files?: Record<string, {
      relativePath?: unknown;
      displayName?: unknown;
      size?: unknown;
      updatedAt?: unknown;
      hash?: unknown;
    }>;
  };
  return Object.entries(parsed.files ?? {})
    .map(([key, value]) => {
      const relativePath = typeof value.relativePath === 'string' ? value.relativePath : key;
      return {
        relativePath,
        displayName: typeof value.displayName === 'string' && value.displayName.trim() ? value.displayName : getFileNameFromPath(relativePath),
        size: typeof value.size === 'number' ? value.size : undefined,
        updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : undefined,
        hash: typeof value.hash === 'string' ? value.hash : undefined,
      };
    })
    .filter((asset) => isSafeRelativePath(asset.relativePath) && isImagePath(asset.relativePath))
    .sort((left, right) => left.displayName.localeCompare(right.displayName, 'zh-Hans-CN'));
}

function getDownloadedLogoRelativePath(relativePath: string) {
  if (!isSafeRelativePath(relativePath)) throw new Error('Logo 路径非法。');
  return `online/logo/${relativePath}`;
}

function isSafeRelativePath(path: string) {
  return path.split('/').every((segment) => segment && segment !== '.' && segment !== '..' && !segment.includes('\\'));
}

function isImagePath(path: string) {
  const lower = path.toLowerCase();
  return lower.endsWith('.svg') || lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.webp');
}

function getFileNameFromPath(path: string) {
  return path.split('/').pop() || path;
}

export function getDesktopRuntime(win: Window | undefined = typeof window === 'undefined' ? undefined : window): DesktopRuntime | undefined {
  const injectedRuntime = (win as (Window & { gaotuyaDesktop?: DesktopRuntime }) | undefined)?.gaotuyaDesktop;
  return injectedRuntime ?? createTauriDesktopRuntime() ?? (import.meta.env.DEV ? browserEmbeddedRuntime : undefined);
}

export function installBrowserEmbeddedRuntime(win: Window | undefined = typeof window === 'undefined' ? undefined : window) {
  if (!win) return;
  const targetWindow = win as Window & { gaotuyaDesktop?: DesktopRuntime };
  if (!targetWindow.gaotuyaDesktop) {
    const runtime = createTauriDesktopRuntime() ?? (import.meta.env.DEV ? browserEmbeddedRuntime : undefined);
    if (runtime) targetWindow.gaotuyaDesktop = runtime;
  }
}

installBrowserEmbeddedRuntime();

export async function readBlobFileFromStoredDirectory(directoryKey: AppDirectoryKey, relativePath: string) {
  const bytes = await getDesktopRuntime()?.readFile?.(directoryKey, relativePath);
  return bytes ? new Blob([bytes]) : undefined;
}
