"use client";

type AppDirectoryKey = "designFiles" | "aiStudio" | "materials";

interface DesktopRuntime {
    readFile(key: AppDirectoryKey, relativePath: string): Promise<ArrayBuffer | undefined>;
    readTextFile(key: AppDirectoryKey, relativePath: string): Promise<string | undefined>;
    writeFile(key: AppDirectoryKey, relativePath: string, bytes: ArrayBuffer): Promise<void>;
    writeTextFile(key: AppDirectoryKey, relativePath: string, content: string): Promise<void>;
    writeBlobFile(key: AppDirectoryKey, relativePath: string, blob: Blob): Promise<void>;
    removeFile(key: AppDirectoryKey, relativePath: string): Promise<void>;
}

interface WindowWithDesktopRuntime extends Window {
    gaotuyaDesktop?: DesktopRuntime;
}

interface FileSystemFileHandleLike {
    getFile(): Promise<File>;
    createWritable(): Promise<{
        write(data: BlobPart | BufferSource | string): Promise<void>;
        close(): Promise<void>;
    }>;
}

interface FileSystemDirectoryHandleLike {
    getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FileSystemDirectoryHandleLike>;
    getFileHandle(name: string, options?: { create?: boolean }): Promise<FileSystemFileHandleLike>;
    removeEntry?(name: string): Promise<void>;
    queryPermission?(descriptor: { mode: "readwrite" }): Promise<PermissionState>;
    requestPermission?(descriptor: { mode: "readwrite" }): Promise<PermissionState>;
}

const directoryHandleDatabaseName = "gaotuya-template-designer-v2-file-handles";
const directoryHandleStoreName = "directory-handles";
const hostDirectoryBridgeTimeoutMs = 30_000;

export async function writeBlobToConfiguredDirectory(key: AppDirectoryKey, relativePath: string, blob: Blob) {
    const desktopRuntime = getDesktopRuntime();
    if (desktopRuntime) {
        await desktopRuntime.writeBlobFile(key, relativePath, blob);
        return;
    }
    if (await writeBlobThroughHostBridge(key, relativePath, blob)) return;

    const fileHandle = await getFileHandleForRelativePath(key, relativePath, true);
    if (!fileHandle) throw new Error(`无法创建本地文件：${relativePath}`);
    const writable = await fileHandle.createWritable();
    await writable.write(blob);
    await writable.close();
}

export async function writeTextToConfiguredDirectory(key: AppDirectoryKey, relativePath: string, content: string) {
    const desktopRuntime = getDesktopRuntime();
    if (desktopRuntime) {
        await desktopRuntime.writeTextFile(key, relativePath, content);
        return;
    }
    if (await invokeHostLocalDirectory("writeTextFile", { key, relativePath, content }).then(() => true, () => false)) return;

    const fileHandle = await getFileHandleForRelativePath(key, relativePath, true);
    if (!fileHandle) throw new Error(`无法创建本地文件：${relativePath}`);
    const writable = await fileHandle.createWritable();
    await writable.write(content);
    await writable.close();
}

export async function readBlobFromConfiguredDirectory(key: AppDirectoryKey, relativePath: string) {
    const desktopRuntime = getDesktopRuntime();
    if (desktopRuntime) {
        const bytes = await desktopRuntime.readFile(key, relativePath);
        return bytes ? new Blob([bytes]) : undefined;
    }
    const hostBytes = await invokeHostLocalDirectory<ArrayBuffer | undefined>("readFile", { key, relativePath }).catch(() => undefined);
    if (hostBytes) return new Blob([hostBytes]);

    const fileHandle = await getFileHandleForRelativePath(key, relativePath, false);
    return fileHandle?.getFile();
}

export async function readTextFromConfiguredDirectory(key: AppDirectoryKey, relativePath: string) {
    const desktopRuntime = getDesktopRuntime();
    if (desktopRuntime) {
        return desktopRuntime.readTextFile(key, relativePath);
    }
    const hostText = await invokeHostLocalDirectory<string | undefined>("readTextFile", { key, relativePath }).catch(() => undefined);
    if (hostText !== undefined) return hostText;

    const file = await readBlobFromConfiguredDirectory(key, relativePath);
    return file ? file.text() : undefined;
}

export async function removeFileFromConfiguredDirectory(key: AppDirectoryKey, relativePath: string) {
    const desktopRuntime = getDesktopRuntime();
    if (desktopRuntime) {
        await desktopRuntime.removeFile(key, relativePath);
        return;
    }
    if (await invokeHostLocalDirectory("removeFile", { key, relativePath }).then(() => true, () => false)) return;

    const segments = normalizeRelativePath(relativePath);
    if (!segments.length) {
        return;
    }

    const fileName = segments.pop()!;
    const directory = await ensureConfiguredDirectory(key, segments.join("/"));
    if (!directory.removeEntry) {
        return;
    }

    try {
        await directory.removeEntry(fileName);
    } catch (error) {
        if (!isNotFoundError(error)) {
            throw error;
        }
    }
}

async function getFileHandleForRelativePath(key: AppDirectoryKey, relativePath: string, create: boolean) {
    const segments = normalizeRelativePath(relativePath);
    if (!segments.length) {
        throw new Error("文件路径不能为空。");
    }
    const fileName = segments.pop()!;
    const directory = await ensureConfiguredDirectory(key, segments.join("/"));
    try {
        return await directory.getFileHandle(fileName, { create });
    } catch (error) {
        if (!create && isNotFoundError(error)) {
            return undefined;
        }
        throw error;
    }
}

async function ensureConfiguredDirectory(key: AppDirectoryKey, relativePath = "") {
    const handle = await getStoredDirectoryHandle(key);
    const permission = await handle.queryPermission?.({ mode: "readwrite" });
    if (permission !== "granted") {
        const nextPermission = await handle.requestPermission?.({ mode: "readwrite" });
        if (nextPermission && nextPermission !== "granted") {
            throw new Error("本地目录读写权限未授权。");
        }
    }

    let current = handle;
    for (const segment of normalizeRelativePath(relativePath)) {
        current = await current.getDirectoryHandle(segment, { create: true });
    }
    return current;
}

async function getStoredDirectoryHandle(key: AppDirectoryKey) {
    if (typeof indexedDB === "undefined") {
        throw new Error("当前环境不支持本地目录访问。");
    }

    const database = await openDirectoryHandleDatabase();
    try {
        const handle = await new Promise<FileSystemDirectoryHandleLike | undefined>((resolve, reject) => {
            const transaction = database.transaction(directoryHandleStoreName, "readonly");
            const request = transaction.objectStore(directoryHandleStoreName).get(key);
            request.onsuccess = () => resolve((request.result as FileSystemDirectoryHandleLike | undefined) ?? undefined);
            request.onerror = () => reject(request.error);
        });

        if (!handle) {
            throw new Error("尚未选择本地目录，请先到工作台设置里绑定目录。");
        }
        return handle;
    } finally {
        database.close();
    }
}

function openDirectoryHandleDatabase(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(directoryHandleDatabaseName, 1);
        request.onupgradeneeded = () => {
            const database = request.result;
            if (!database.objectStoreNames.contains(directoryHandleStoreName)) {
                database.createObjectStore(directoryHandleStoreName);
            }
        };
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
    });
}

function normalizeRelativePath(relativePath: string) {
    return relativePath
        .split("/")
        .map((segment) => segment.trim())
        .filter(Boolean)
        .map((segment) => {
            if (segment === "." || segment === ".." || segment.includes("\\")) {
                throw new Error(`非法路径片段：${segment}`);
            }
            return segment;
        });
}

function isNotFoundError(error: unknown) {
    return error instanceof DOMException ? error.name === "NotFoundError" : typeof error === "object" && error !== null && "name" in error && (error as { name?: unknown }).name === "NotFoundError";
}

function getDesktopRuntime() {
    if (typeof window === "undefined") {
        return undefined;
    }
    const currentWindowRuntime = (window as WindowWithDesktopRuntime).gaotuyaDesktop;
    if (currentWindowRuntime) {
        return currentWindowRuntime;
    }

    try {
        return (window.parent as WindowWithDesktopRuntime | undefined)?.gaotuyaDesktop;
    } catch {
        return undefined;
    }
}

async function writeBlobThroughHostBridge(key: AppDirectoryKey, relativePath: string, blob: Blob) {
    const bytes = await blob.arrayBuffer();
    return invokeHostLocalDirectory("writeFile", { key, relativePath, bytes }, [bytes]).then(() => true, () => false);
}

function invokeHostLocalDirectory<T = void>(
    method: "readFile" | "readTextFile" | "writeFile" | "writeTextFile" | "removeFile",
    payload: { key: AppDirectoryKey; relativePath: string; content?: string; bytes?: ArrayBuffer },
    transfers: Transferable[] = [],
): Promise<T> {
    if (typeof window === "undefined" || !window.parent || window.parent === window) {
        return Promise.reject(new Error("当前环境没有父级工作台。"));
    }

    return new Promise((resolve, reject) => {
        const id = createBridgeRequestId();
        const timeout = window.setTimeout(() => {
            cleanup();
            reject(new Error("工作台本地目录能力响应超时。"));
        }, hostDirectoryBridgeTimeoutMs);
        const cleanup = () => {
            window.clearTimeout(timeout);
            window.removeEventListener("message", handleMessage);
        };
        const handleMessage = (event: MessageEvent<{ type?: string; id?: string; ok?: boolean; result?: T; error?: string }>) => {
            if (event.source !== window.parent || event.data?.type !== "gtw-local-directory-response" || event.data.id !== id) return;
            cleanup();
            if (event.data.ok) {
                resolve(event.data.result as T);
            } else {
                reject(new Error(event.data.error || "工作台本地目录能力调用失败。"));
            }
        };
        window.addEventListener("message", handleMessage);
        window.parent.postMessage({ type: "gtw-local-directory-request", id, method, payload }, "*", transfers);
    });
}

function createBridgeRequestId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
    return `local-directory-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}
