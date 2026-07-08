import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, promises as fs } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { homedir } from 'node:os';
import { gunzip } from 'node:zlib';
import { promisify } from 'node:util';

const gunzipAsync = promisify(gunzip);
const execFileAsync = promisify(execFile);

const directorySubfolders = {
  workspaceRoot: '',
  designFiles: '设计模板',
  logos: 'Logo',
  aiStudio: 'AI Studio 生图结果',
  materials: '我的素材',
  plugins: '插件',
};

export default defineConfig({
  plugins: [react(), gaotuyaEmbeddedResourceRuntime()],
  server: {
    proxy: {
      '/ai-studio': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
        ws: true,
      },
    },
  },
});

function gaotuyaEmbeddedResourceRuntime() {
  return {
    name: 'gaotuya-embedded-resource-runtime',
    configureServer(server) {
      server.middlewares.use('/__gaotuya/remote-resource-center', route(async (_req, res) => {
        sendJson(res, await readRemoteResourceCenter());
      }));
      server.middlewares.use('/__gaotuya/remote-template-file', route(async (req, res) => {
        const body = await readJsonBody(req);
        const config = await readWebDavRuntimeConfig();
        const buffer = await fetchWebDavBuffer(config, `templates/${safeRelativePath(body.remoteDirPath)}/${safeRelativePath(body.relativePath)}`);
        sendBuffer(res, buffer);
      }));
      server.middlewares.use('/__gaotuya/remote-library-file', route(async (req, res) => {
        const body = await readJsonBody(req);
        const kind = assertRemoteLibraryKind(body.kind);
        const config = await readWebDavRuntimeConfig();
        const buffer = await fetchWebDavBuffer(config, buildRemoteLibraryFilePath(kind, body.relativePath));
        sendBuffer(res, buffer);
      }));
      server.middlewares.use('/__gaotuya/remote-library-download-statuses', route(async (req, res) => {
        const body = await readJsonBody(req);
        const kind = assertRemoteLibraryKind(body.kind);
        sendJson(res, await readRemoteLibraryDownloadStatuses(kind, Array.isArray(body.resources) ? body.resources : [], body.directories));
      }));
      server.middlewares.use('/__gaotuya/download-remote-library-file', route(async (req, res) => {
        const body = await readJsonBody(req);
        const kind = assertRemoteLibraryKind(body.kind);
        sendJson(res, await downloadRemoteLibraryFile(kind, body.relativePath, body.metadata, body.directories));
      }));
      server.middlewares.use('/__gaotuya/download-remote-template-package', route(async (req, res) => {
        const body = await readJsonBody(req);
        sendJson(res, await downloadRemoteTemplatePackage(body.template, body.directories));
      }));
      server.middlewares.use('/__gaotuya/pick-directory', route(async (req, res) => {
        const body = await readJsonBody(req);
        sendJson(res, await pickDirectory(assertStorageDirectoryKey(body.key)));
      }));
      server.middlewares.use('/__gaotuya/get-directory', route(async (req, res) => {
        const body = await readJsonBody(req);
        sendJson(res, { path: await getConfiguredStoragePath(assertStorageDirectoryKey(body.key)) });
      }));
      server.middlewares.use('/__gaotuya/ensure-directory', route(async (req, res) => {
        const body = await readJsonBody(req);
        const rootDirectory = await getConfiguredDirectory(assertDirectoryKey(body.key));
        const absolutePath = resolveDirectoryInsideDirectory(rootDirectory, String(body.relativePath || ''));
        await fs.mkdir(absolutePath, { recursive: true });
        sendJson(res, { ok: true });
      }));
      server.middlewares.use('/__gaotuya/read-file', route(async (req, res) => {
        const body = await readJsonBody(req);
        const rootDirectory = await getConfiguredDirectory(assertDirectoryKey(body.key));
        const absolutePath = resolveInsideDirectory(rootDirectory, String(body.relativePath || ''));
        try {
          const buffer = await fs.readFile(absolutePath);
          sendJson(res, { exists: true, dataBase64: buffer.toString('base64') });
        } catch (error) {
          if (error?.code === 'ENOENT') {
            sendJson(res, { exists: false });
            return;
          }
          throw error;
        }
      }));
      server.middlewares.use('/__gaotuya/write-file', route(async (req, res) => {
        const body = await readJsonBody(req);
        const rootDirectory = await getConfiguredDirectory(assertDirectoryKey(body.key));
        const absolutePath = resolveInsideDirectory(rootDirectory, String(body.relativePath || ''));
        await fs.mkdir(dirname(absolutePath), { recursive: true });
        await fs.writeFile(absolutePath, Buffer.from(String(body.dataBase64 || ''), 'base64'));
        sendJson(res, { ok: true });
      }));
      server.middlewares.use('/__gaotuya/remove-file', route(async (req, res) => {
        const body = await readJsonBody(req);
        const rootDirectory = await getConfiguredDirectory(assertDirectoryKey(body.key));
        const absolutePath = resolveInsideDirectory(rootDirectory, String(body.relativePath || ''));
        await fs.rm(absolutePath, { force: true });
        sendJson(res, { ok: true });
      }));
      server.middlewares.use('/__gaotuya/list-plugins', route(async (_req, res) => {
        sendJson(res, await listPlugins());
      }));
      server.middlewares.use('/__gaotuya/plugins', route(async (req, res) => {
        await sendPluginAsset(req, res);
      }));
      server.middlewares.use('/__gaotuya/reveal-plugin-directory', route(async (_req, res) => {
        await revealPath('plugins');
        sendJson(res, { ok: true });
      }));
      server.middlewares.use('/__gaotuya/reveal-path', route(async (req, res) => {
        const body = await readJsonBody(req);
        await revealPath(assertStorageDirectoryKey(body.key), String(body.relativePath || ''));
        sendJson(res, { ok: true });
      }));
    },
  };
}

function route(handler) {
  return (req, res) => {
    handler(req, res).catch((error) => {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end(error instanceof Error ? error.message : String(error));
    });
  };
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function sendJson(res, payload) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function sendBuffer(res, buffer) {
  res.setHeader('Content-Type', 'application/octet-stream');
  res.end(buffer);
}

async function sendPluginAsset(req, res) {
  const pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname;
  const parts = pathname.split('/').filter(Boolean);
  const pluginId = parts[0];
  const relativePath = parts.slice(1).join('/');
  if (!pluginId || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(pluginId)) {
    throw new Error('插件 id 非法。');
  }
  if (!relativePath || !isSafeRelativePath(relativePath)) {
    throw new Error('插件资源路径非法。');
  }
  const pluginsRoot = await getConfiguredDirectory('plugins');
  const pluginRoot = resolveInsideDirectory(pluginsRoot, pluginId);
  const absolutePath = resolveInsideDirectory(pluginRoot, relativePath);
  const buffer = await fs.readFile(absolutePath);
  res.setHeader('Content-Type', contentTypeForPath(relativePath));
  res.end(buffer);
}

function contentTypeForPath(pathname) {
  if (pathname.endsWith('.html')) return 'text/html; charset=utf-8';
  if (pathname.endsWith('.js')) return 'text/javascript; charset=utf-8';
  if (pathname.endsWith('.css')) return 'text/css; charset=utf-8';
  if (pathname.endsWith('.json')) return 'application/json; charset=utf-8';
  if (pathname.endsWith('.svg')) return 'image/svg+xml; charset=utf-8';
  if (pathname.endsWith('.png')) return 'image/png';
  if (pathname.endsWith('.jpg') || pathname.endsWith('.jpeg')) return 'image/jpeg';
  if (pathname.endsWith('.webp')) return 'image/webp';
  return 'application/octet-stream';
}

function getDirectoryStorePath() {
  return resolve(process.cwd(), '..', '..', 'data', 'directories.json');
}

function getDefaultWorkspaceRoot() {
  return resolve(process.cwd(), '..', '..', 'data', '搞图鸭工作目录');
}

async function readDirectoryMap() {
  try {
    const parsed = JSON.parse(await fs.readFile(getDirectoryStorePath(), 'utf8'));
    if (parsed?.workspaceRoot) return parsed;
    return ensureDefaultDirectoryMap(parsed || {});
  } catch (error) {
    if (error?.code === 'ENOENT') return ensureDefaultDirectoryMap({});
    throw error;
  }
}

async function writeDirectoryMap(nextMap) {
  const storePath = getDirectoryStorePath();
  await fs.mkdir(dirname(storePath), { recursive: true });
  await fs.writeFile(storePath, `${JSON.stringify(nextMap, null, 2)}\n`, 'utf8');
}

async function ensureDefaultDirectoryMap(currentMap) {
  const workspaceRoot = getDefaultWorkspaceRoot();
  const nextMap = { ...currentMap, workspaceRoot };
  await Promise.all(
    Object.entries(directorySubfolders)
      .filter(([key]) => key !== 'workspaceRoot')
      .map(([, subfolder]) => fs.mkdir(join(workspaceRoot, subfolder), { recursive: true })),
  );
  await writeDirectoryMap(nextMap);
  return nextMap;
}

function assertDirectoryKey(key) {
  if (key !== 'designFiles' && key !== 'logos' && key !== 'aiStudio' && key !== 'materials' && key !== 'plugins') {
    throw new Error(`不支持的本地目录类型：${key}`);
  }
  return key;
}

function assertStorageDirectoryKey(key) {
  if (key === 'workspaceRoot') return key;
  return assertDirectoryKey(key);
}

async function pickDirectory(key) {
  const selectedDirectory = await chooseDirectoryWithMacDialog();
  const directories = await readDirectoryMap();
  if (key === 'workspaceRoot') {
    directories.workspaceRoot = selectedDirectory;
    await Promise.all(
      Object.entries(directorySubfolders)
        .filter(([subKey]) => subKey !== 'workspaceRoot')
        .map(([, subfolder]) => fs.mkdir(join(selectedDirectory, subfolder), { recursive: true })),
    );
  } else {
    directories[key] = selectedDirectory;
    await fs.mkdir(selectedDirectory, { recursive: true });
  }
  await writeDirectoryMap(directories);
  return { key, displayPath: selectedDirectory, provider: 'desktop-provider' };
}

async function chooseDirectoryWithMacDialog() {
  if (process.platform !== 'darwin') {
    throw new Error('当前开发运行时暂只支持 macOS 原生目录选择。');
  }
  const script = 'POSIX path of (choose folder with prompt "选择搞图鸭本地目录")';
  const { stdout } = await execFileAsync('osascript', ['-e', script]);
  const selectedDirectory = stdout.trim().replace(/\/$/, '');
  if (!selectedDirectory) throw new Error('已取消目录选择。');
  return selectedDirectory;
}

async function getConfiguredStoragePath(key) {
  if (key === 'workspaceRoot') {
    const directories = await readDirectoryMap();
    if (!directories.workspaceRoot) throw new Error('尚未选择搞图鸭工作目录，请先到工作台设置里绑定目录。');
    await fs.mkdir(directories.workspaceRoot, { recursive: true });
    return directories.workspaceRoot;
  }
  return getConfiguredDirectory(key);
}

async function getConfiguredDirectory(key, directoriesFromRequest) {
  const persistedDirectories = await readDirectoryMap();
  const directories = directoriesFromRequest ? { ...persistedDirectories, ...directoriesFromRequest } : persistedDirectories;
  const specificDirectory = directories?.[key];
  const workspaceRoot = directories?.workspaceRoot;
  const directory = workspaceRoot && specificDirectory === workspaceRoot ? join(workspaceRoot, directorySubfolders[key]) : specificDirectory;
  if (directory) {
    await fs.mkdir(directory, { recursive: true });
    return directory;
  }
  if (workspaceRoot) {
    const derivedDirectory = join(workspaceRoot, directorySubfolders[key]);
    await fs.mkdir(derivedDirectory, { recursive: true });
    return derivedDirectory;
  }
  if (key === 'plugins') {
    const pluginsDirectory = resolve(process.cwd(), '..', '..', 'data', directorySubfolders.plugins);
    await fs.mkdir(pluginsDirectory, { recursive: true });
    return pluginsDirectory;
  }
  throw new Error('尚未选择搞图鸭工作目录，请先到工作台设置里绑定目录。');
}

function getWebDavConfigCandidates() {
  return [
    process.env.GAOTUYA_RESOURCE_ADMIN_CONFIG_PATH,
    process.env.GAOTUYA_WEBDAV_CONFIG_PATH,
    resolve(process.cwd(), 'data', 'webdav-config.json'),
    resolve(process.cwd(), '..', '..', 'data', 'webdav-config.json'),
    resolve(process.cwd(), '..', '..', '..', '搞图鸭开发', '搞图鸭-资源管理后台', 'data', 'webdav-config.json'),
    resolve(process.cwd(), '..', '..', '..', '搞图鸭开发', '搞图鸭-新模板设计器', 'data', 'webdav-config.json'),
    join(homedir(), 'Desktop', '搞图鸭开发', '搞图鸭-资源管理后台', 'data', 'webdav-config.json'),
    join(homedir(), 'Desktop', '搞图鸭开发', '搞图鸭-新模板设计器', 'data', 'webdav-config.json'),
  ].filter(Boolean);
}

async function readWebDavRuntimeConfig() {
  for (const configPath of getWebDavConfigCandidates()) {
    try {
      const parsed = JSON.parse(await fs.readFile(configPath, 'utf8'));
      if (!parsed.baseUrl) continue;
      const readerUsername = parsed.readerUsername || parsed.adminUsername;
      const readerPassword = parsed.readerPassword || parsed.adminPassword;
      if (!readerUsername || !readerPassword) continue;
      return {
        baseUrl: parsed.baseUrl,
        rootPath: parsed.rootPath || '',
        readerUsername,
        readerPassword,
      };
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
  }
  throw new Error('尚未找到 WebDAV 客户端配置，请先确认资源管理后台的 webdav-config.json 是否存在。');
}

function normalizeWebDavPath(value) {
  return String(value || '').split('/').map((segment) => segment.trim()).filter(Boolean).join('/');
}

function buildWebDavUrl(config, relativePath) {
  const base = new URL(config.baseUrl);
  base.search = '';
  base.hash = '';
  const encodedPath = [normalizeWebDavPath(base.pathname), normalizeWebDavPath(config.rootPath), normalizeWebDavPath(relativePath)]
    .filter(Boolean)
    .join('/')
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  base.pathname = `/${encodedPath}`;
  return base.toString();
}

async function fetchWebDavJson(config, relativePath) {
  return enqueueWebDavRequest(async () => {
    const response = await fetch(buildWebDavUrl(config, relativePath), {
      headers: {
        Authorization: `Basic ${Buffer.from(`${config.readerUsername}:${config.readerPassword}`, 'utf8').toString('base64')}`,
      },
    });
    if (!response.ok) throw new Error(`读取远端资源失败：${relativePath} (${response.status})`);
    return response.json();
  });
}

async function fetchWebDavBuffer(config, relativePath) {
  return enqueueWebDavRequest(async () => {
    const response = await fetch(buildWebDavUrl(config, relativePath), {
      headers: {
        Authorization: `Basic ${Buffer.from(`${config.readerUsername}:${config.readerPassword}`, 'utf8').toString('base64')}`,
      },
    });
    if (!response.ok) throw new Error(`读取远端资源失败：${relativePath} (${response.status})`);
    return Buffer.from(await response.arrayBuffer());
  });
}

let webDavRequestQueue = Promise.resolve();

function enqueueWebDavRequest(task) {
  const request = webDavRequestQueue.then(task, task);
  webDavRequestQueue = request.then(
    () => undefined,
    () => undefined,
  );
  return request;
}

async function readRemoteResourceCenter() {
  const config = await readWebDavRuntimeConfig();
  const templateManifest = await fetchWebDavJson(config, 'manifest.json');
  const logoManifest = await fetchWebDavJson(config, 'libraries/logo-manifest.json');
  const fontManifest = await fetchWebDavJson(config, 'libraries/font-manifest.json').then(
    (manifest) => ({ status: { ok: true }, manifest }),
    (error) => ({ status: { ok: false, message: error instanceof Error ? error.message : String(error) }, manifest: { files: [] } }),
  );
  return {
    loadedAt: new Date().toISOString(),
    templates: normalizeRemoteTemplates(templateManifest),
    logos: normalizeRemoteLibraryFiles(logoManifest),
    fonts: normalizeRemoteLibraryFiles(fontManifest.manifest),
    fontsStatus: fontManifest.status,
  };
}

function normalizeRemoteTemplates(manifest) {
  return (Array.isArray(manifest?.templates) ? manifest.templates : [])
    .map((template) => ({
      id: String(template.id || '').trim(),
      name: String(template.name || '').trim(),
      category: String(template.category || '未分类').trim(),
      tags: Array.isArray(template.tags) ? template.tags.map((tag) => String(tag || '').trim()).filter(Boolean) : [],
      remoteDirPath: String(template.remoteDirPath || template.id || '').trim(),
      filePaths: Array.isArray(template.filePaths) ? template.filePaths.map((filePath) => String(filePath || '').trim()).filter(Boolean) : [],
      previewPath: typeof template.previewPath === 'string' && template.previewPath.trim() ? template.previewPath.trim() : undefined,
      packagePath: typeof template.packagePath === 'string' && template.packagePath.trim() ? template.packagePath.trim() : undefined,
      packageHash: typeof template.packageHash === 'string' && template.packageHash.trim() ? template.packageHash.trim() : undefined,
      packageSize: typeof template.packageSize === 'number' ? template.packageSize : undefined,
      updatedAt: String(template.updatedAt || '').trim() || new Date().toISOString(),
    }))
    .filter((template) => template.id && template.name && template.remoteDirPath);
}

function normalizeRemoteLibraryFiles(manifest) {
  return (Array.isArray(manifest?.files) ? manifest.files : [])
    .map((file) => ({
      relativePath: String(file.relativePath || '').trim(),
      displayName: String(file.displayName || file.relativePath || '').split('/').at(-1) || '',
      updatedAt: String(file.updatedAt || '').trim() || new Date().toISOString(),
      size: typeof file.size === 'number' ? file.size : undefined,
      hash: typeof file.hash === 'string' ? file.hash : undefined,
      family: typeof file.family === 'string' ? file.family : undefined,
      familyDisplayName: readFontFamilyDisplayName(file),
      weight: typeof file.weight === 'number' ? file.weight : undefined,
      style: typeof file.style === 'string' ? file.style : undefined,
    }))
    .filter((file) => file.relativePath && file.displayName);
}

function readFontFamilyDisplayName(file) {
  for (const key of ['familyDisplayName', 'displayFamilyName', 'localizedFamilyName', 'familyNameZh', 'displayNameZh']) {
    if (typeof file[key] === 'string' && file[key].trim()) return file[key].trim();
  }
  return undefined;
}

function assertRemoteLibraryKind(kind) {
  if (kind !== 'logo' && kind !== 'font') throw new Error(`不支持的线上资源类型：${kind}`);
  return kind;
}

function safeRelativePath(value) {
  const normalized = String(value || '').trim();
  if (!normalized) throw new Error('路径不能为空。');
  for (const segment of normalized.split('/')) {
    if (!segment || segment === '.' || segment === '..' || segment.includes('\\')) {
      throw new Error(`非法路径片段：${segment}`);
    }
  }
  return normalized;
}

function buildRemoteLibraryFilePath(kind, relativePath) {
  return `libraries/${kind}/${safeRelativePath(relativePath)}`;
}

function getRemoteLibraryStorageKey(kind) {
  return kind === 'font' ? 'materials' : 'logos';
}

function getRemoteLibraryLocalRelativePath(kind, relativePath) {
  return `online/${kind}/${safeRelativePath(relativePath)}`;
}

function getRemoteLibraryDownloadIndexPath(kind) {
  return `online/${kind}/.gaotuya-downloads.json`;
}

function resolveInsideDirectory(rootDirectory, relativePath) {
  safeRelativePath(relativePath);
  const absolutePath = resolve(rootDirectory, relativePath);
  const relativePathFromRoot = relative(rootDirectory, absolutePath);
  if (relativePathFromRoot.startsWith('..')) throw new Error(`非法路径：${relativePath}`);
  return absolutePath;
}

function resolveDirectoryInsideDirectory(rootDirectory, relativePath) {
  if (!String(relativePath || '').trim()) return rootDirectory;
  return resolveInsideDirectory(rootDirectory, relativePath);
}

async function readRemoteLibraryDownloadIndex(kind, directories) {
  const localRoot = await getConfiguredDirectory(getRemoteLibraryStorageKey(kind), directories);
  const absolutePath = resolveInsideDirectory(localRoot, getRemoteLibraryDownloadIndexPath(kind));
  try {
    return normalizeResourceDownloadIndex(await fs.readFile(absolutePath, 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') return normalizeResourceDownloadIndex(undefined);
    throw error;
  }
}

async function writeRemoteLibraryDownloadIndex(kind, index, directories) {
  const localRoot = await getConfiguredDirectory(getRemoteLibraryStorageKey(kind), directories);
  const absolutePath = resolveInsideDirectory(localRoot, getRemoteLibraryDownloadIndexPath(kind));
  const temporaryPath = `${absolutePath}.tmp`;
  await fs.mkdir(dirname(absolutePath), { recursive: true });
  await fs.writeFile(temporaryPath, `${JSON.stringify(index, null, 2)}\n`);
  await fs.rename(temporaryPath, absolutePath);
}

async function hashLocalFile(absolutePath) {
  const hash = createHash('sha256');
  await new Promise((resolvePromise, reject) => {
    const stream = createReadStream(absolutePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', resolvePromise);
  });
  return hash.digest('hex');
}

function hashBuffer(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

async function probeRemoteLibraryLocalResource(kind, resource, directories) {
  const localRoot = await getConfiguredDirectory(getRemoteLibraryStorageKey(kind), directories);
  const absolutePath = resolveInsideDirectory(localRoot, getRemoteLibraryLocalRelativePath(kind, resource.relativePath));
  try {
    const stats = await fs.stat(absolutePath);
    if (!stats.isFile()) return { exists: false };
    return { exists: true, size: stats.size, hash: resource.hash ? await hashLocalFile(absolutePath) : undefined };
  } catch (error) {
    if (error?.code === 'ENOENT') return { exists: false };
    throw error;
  }
}

async function readRemoteLibraryDownloadStatuses(kind, resources, directories) {
  const index = await readRemoteLibraryDownloadIndex(kind, directories).catch(() => normalizeResourceDownloadIndex(undefined));
  const result = {};
  for (const resource of resources) {
    result[resource.relativePath] = resolveRemoteResourceDownloadStatus(resource, await probeRemoteLibraryLocalResource(kind, resource, directories), index.files[resource.relativePath]);
  }
  return result;
}

async function downloadRemoteLibraryFile(kind, relativePath, metadata, directories) {
  const config = await readWebDavRuntimeConfig();
  const buffer = await fetchWebDavBuffer(config, buildRemoteLibraryFilePath(kind, relativePath));
  const localRelativePath = getRemoteLibraryLocalRelativePath(kind, relativePath);
  const localRoot = await getConfiguredDirectory(getRemoteLibraryStorageKey(kind), directories);
  const absolutePath = resolveInsideDirectory(localRoot, localRelativePath);
  await fs.mkdir(dirname(absolutePath), { recursive: true });
  await fs.writeFile(absolutePath, buffer);
  const index = await readRemoteLibraryDownloadIndex(kind, directories);
  index.files[relativePath] = {
    remoteUpdatedAt: metadata?.updatedAt,
    size: metadata?.size ?? buffer.byteLength,
    hash: metadata?.hash,
    downloadedAt: new Date().toISOString(),
  };
  await writeRemoteLibraryDownloadIndex(kind, index, directories);
  return { kind, relativePath, localRelativePath, bytes: buffer.byteLength };
}

async function listPlugins() {
  const pluginsRoot = await getConfiguredDirectory('plugins');
  const entries = await fs.readdir(pluginsRoot, { withFileTypes: true }).catch(() => []);
  const plugins = [];
  const errors = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    try {
      const raw = JSON.parse(await fs.readFile(join(pluginsRoot, entry.name, 'plugin.json'), 'utf8'));
      const parsed = parsePluginManifest(entry.name, raw);
      if (!parsed.ok) {
        errors.push({ folderName: entry.name, message: parsed.error });
        continue;
      }
      const manifest = parsed.manifest;
      plugins.push({
        id: manifest.id,
        name: manifest.name,
        version: manifest.version,
        description: manifest.description,
        entryUrlPath: manifest.entry.main,
        devUrl: manifest.entry.devUrl,
        icon: manifest.ui?.icon,
        capabilities: manifest.capabilities,
        window: {
          width: manifest.ui?.window?.width ?? 1280,
          height: manifest.ui?.window?.height ?? 860,
          resizable: manifest.ui?.window?.resizable ?? true,
        },
      });
    } catch (error) {
      errors.push({ folderName: entry.name, message: error instanceof Error ? error.message : '插件读取失败。' });
    }
  }
  return { plugins, errors };
}

function parsePluginManifest(pluginFolderName, raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'plugin.json 必须是对象。' };
  const id = readString(raw.id);
  if (!id || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) return { ok: false, error: '插件 id 只能包含小写字母、数字和短横线。' };
  if (id !== pluginFolderName) return { ok: false, error: '插件 id 必须等于插件目录名。' };
  const name = readString(raw.name);
  if (!name) return { ok: false, error: '插件 name 不能为空。' };
  const version = readString(raw.version);
  if (!version || !/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) return { ok: false, error: '插件 version 必须是 semver，例如 0.1.0。' };
  if (!raw.entry || typeof raw.entry !== 'object' || Array.isArray(raw.entry)) return { ok: false, error: '插件 entry 必须是对象。' };
  const main = readString(raw.entry.main);
  if (!main || !isSafeRelativePath(main)) return { ok: false, error: 'entry.main 不是安全相对路径。' };
  const devUrl = readString(raw.entry.devUrl);
  const capabilities = Array.isArray(raw.capabilities) ? raw.capabilities.filter((capability) => typeof capability === 'string') : [];
  return {
    ok: true,
    manifest: {
      id,
      name,
      version,
      description: readString(raw.description),
      entry: { main, devUrl },
      ui: raw.ui && typeof raw.ui === 'object' && !Array.isArray(raw.ui) ? raw.ui : undefined,
      capabilities,
    },
  };
}

function readString(value) {
  return typeof value === 'string' ? value.trim() || undefined : undefined;
}

function isSafeRelativePath(value) {
  return !value.startsWith('/') && value.split('/').every((segment) => segment && segment !== '.' && segment !== '..' && !segment.includes('\\'));
}

async function revealPath(key, relativePath = '') {
  const rootDirectory = await getConfiguredStoragePath(key);
  const absolutePath = relativePath ? resolveInsideDirectory(rootDirectory, relativePath) : rootDirectory;
  if (process.platform === 'darwin') {
    await execFileAsync('open', ['-R', absolutePath]).catch(async () => execFileAsync('open', [rootDirectory]));
    return;
  }
  await execFileAsync('open', [rootDirectory]);
}

async function downloadRemoteTemplatePackage(template, directories) {
  const remoteDirPath = safeRelativePath(String(template?.remoteDirPath || template?.id || '').trim());
  const config = await readWebDavRuntimeConfig();
  if (!template.packagePath) return downloadLegacyRemoteTemplateFiles(config, template, remoteDirPath, directories);
  const packagePath = safeRelativePath(String(template.packagePath).trim());
  const packageBuffer = await fetchWebDavBuffer(config, `templates/${remoteDirPath}/${packagePath}`);
  if (template.packageHash && hashBuffer(packageBuffer) !== template.packageHash) {
    throw new Error(`模板包校验失败：${template.name}`);
  }
  if (isDesignFilePackagePath(packagePath)) {
    return writeDesignTemplateFile(template, packagePath, packageBuffer, directories);
  }
  const templatePackage = await parseTemplatePackage(packageBuffer);
  const designFilesRoot = await getConfiguredDirectory('designFiles', directories);
  const localRelativePath = `online/${safeRelativePath(template.id)}`;
  const targetDir = resolveInsideDirectory(designFilesRoot, localRelativePath);
  await fs.rm(targetDir, { recursive: true, force: true });
  await fs.mkdir(targetDir, { recursive: true });
  for (const file of templatePackage.files) {
    const outputPath = resolveInsideDirectory(targetDir, file.relativePath);
    await fs.mkdir(dirname(outputPath), { recursive: true });
    await fs.writeFile(outputPath, Buffer.from(file.dataBase64, 'base64'));
  }
  await fs.writeFile(resolveInsideDirectory(targetDir, '.gaotuya-remote-template.json'), JSON.stringify({
    id: template.id,
    name: template.name,
    remoteDirPath,
    packagePath,
    packageHash: template.packageHash,
    packageSize: template.packageSize ?? packageBuffer.byteLength,
    updatedAt: template.updatedAt,
    downloadedAt: new Date().toISOString(),
  }, null, 2), 'utf8');
  return { templateId: template.id, localRelativePath, bytes: packageBuffer.byteLength, fileCount: templatePackage.files.length };
}

function isDesignFilePackagePath(packagePath) {
  return ['fig', 'pen'].includes(packagePath.split('.').pop()?.toLowerCase());
}

async function writeDesignTemplateFile(template, packagePath, packageBuffer, directories) {
  const designFilesRoot = await getConfiguredDirectory('designFiles', directories);
  const extension = packagePath.split('.').pop()?.toLowerCase() || 'fig';
  const localRelativePath = `online/${safeRelativePath(template.id)}.${extension}`;
  const outputPath = resolveInsideDirectory(designFilesRoot, localRelativePath);
  await fs.mkdir(dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, packageBuffer);
  return { templateId: template.id, localRelativePath, bytes: packageBuffer.byteLength, fileCount: 1 };
}

async function downloadLegacyRemoteTemplateFiles(config, template, remoteDirPath, directories) {
  const filePaths = Array.isArray(template.filePaths) ? template.filePaths : [];
  if (filePaths.length === 0) throw new Error(`模板缺少可下载文件：${template.name}`);
  const designFilesRoot = await getConfiguredDirectory('designFiles', directories);
  const localRelativePath = `online/${safeRelativePath(template.id)}`;
  const targetDir = resolveInsideDirectory(designFilesRoot, localRelativePath);
  await fs.rm(targetDir, { recursive: true, force: true });
  await fs.mkdir(targetDir, { recursive: true });
  let totalBytes = 0;
  for (const filePath of filePaths) {
    const safeFilePath = safeRelativePath(filePath);
    const buffer = await fetchWebDavBuffer(config, `templates/${remoteDirPath}/${safeFilePath}`);
    const outputPath = resolveInsideDirectory(targetDir, safeFilePath);
    await fs.mkdir(dirname(outputPath), { recursive: true });
    await fs.writeFile(outputPath, buffer);
    totalBytes += buffer.byteLength;
  }
  return { templateId: template.id, localRelativePath, bytes: totalBytes, fileCount: filePaths.length };
}

async function parseTemplatePackage(buffer) {
  const payload = JSON.parse((await gunzipAsync(buffer)).toString('utf8'));
  if (payload.kind !== 'gaotuya.template.package' || payload.version !== 1 || !Array.isArray(payload.files)) {
    throw new Error('模板包格式不正确');
  }
  if (!payload.files.some((file) => /(^|\/)(document|template)\.json$/i.test(file.relativePath))) {
    throw new Error('模板包缺少 document.json');
  }
  return {
    kind: 'gaotuya.template.package',
    version: 1,
    files: payload.files
      .map((file) => ({ relativePath: String(file.relativePath || '').trim(), dataBase64: String(file.dataBase64 || '') }))
      .filter((file) => file.relativePath && file.dataBase64),
  };
}

function normalizeResourceDownloadIndex(raw) {
  if (!raw) return { version: 1, files: {} };
  try {
    const parsed = JSON.parse(raw);
    return { version: 1, files: parsed.files && typeof parsed.files === 'object' ? parsed.files : {} };
  } catch {
    return { version: 1, files: {} };
  }
}

function normalizeResourceHash(value) {
  return String(value || '').trim().toLowerCase().replace(/^sha256:/, '');
}

function resolveRemoteResourceDownloadStatus(remote, local, indexed) {
  if (!local.exists) return 'not-downloaded';
  if (remote.hash) return normalizeResourceHash(remote.hash) === normalizeResourceHash(local.hash ?? '') ? 'downloaded' : 'update-available';
  if (remote.size !== undefined && local.size !== undefined && remote.size !== local.size) return 'update-available';
  if (indexed) {
    if (remote.updatedAt && indexed.remoteUpdatedAt && remote.updatedAt !== indexed.remoteUpdatedAt) return 'update-available';
    if (remote.size !== undefined && indexed.size !== undefined && remote.size !== indexed.size) return 'update-available';
  }
  return 'downloaded';
}
