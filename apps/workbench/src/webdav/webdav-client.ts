export type WebDavEntry = {
  href: string;
  name: string;
  isDirectory: boolean;
  size?: number;
  modifiedAt?: string;
};

export type WebDavConnection = {
  baseUrl: string;
  username: string;
  password: string;
};

function normalizeBaseUrl(baseUrl: string) {
  return baseUrl.trim().replace(/\/+$/g, '');
}

export function normalizeWebDavPath(path: string) {
  const raw = path.trim();
  if (!raw || raw === '/') return '/';
  return `/${raw.replace(/^\/+/g, '').replace(/\/+$/g, '')}`;
}

function buildUrl(connection: WebDavConnection, path: string) {
  return `${normalizeBaseUrl(connection.baseUrl)}${normalizeWebDavPath(path)}`;
}

function buildAuthHeader(connection: WebDavConnection) {
  const username = connection.username.trim();
  if (!username) return undefined;
  return `Basic ${window.btoa(`${username}:${connection.password}`)}`;
}

async function requestWebDav(
  connection: WebDavConnection,
  method: string,
  path: string,
  init: RequestInit = {},
) {
  const headers = new Headers(init.headers);
  const authHeader = buildAuthHeader(connection);
  if (authHeader) headers.set('Authorization', authHeader);

  const response = await fetch(buildUrl(connection, path), {
    ...init,
    method,
    headers,
  });

  if (!response.ok) {
    throw new Error(`WebDAV ${method} ${normalizeWebDavPath(path)} 失败：${response.status}`);
  }

  return response;
}

export async function listWebDavDirectory(connection: WebDavConnection, path: string) {
  const response = await requestWebDav(connection, 'PROPFIND', path, {
    headers: {
      Depth: '1',
    },
  });
  const xml = await response.text();
  return parsePropfindResponse(xml, normalizeWebDavPath(path));
}

export async function downloadWebDavFile(connection: WebDavConnection, href: string) {
  const response = await requestWebDav(connection, 'GET', href);
  return response.blob();
}

function parsePropfindResponse(xml: string, currentPath: string): WebDavEntry[] {
  const document = new DOMParser().parseFromString(xml, 'application/xml');
  const responses = Array.from(document.getElementsByTagNameNS('*', 'response'));
  return responses
    .map((response) => {
      const href = decodeURIComponent(response.getElementsByTagNameNS('*', 'href')[0]?.textContent || '');
      const normalizedHref = normalizeHrefPath(href);
      const isDirectory = response.getElementsByTagNameNS('*', 'collection').length > 0 || normalizedHref.endsWith('/');
      const contentLength = response.getElementsByTagNameNS('*', 'getcontentlength')[0]?.textContent;
      const modifiedAt = response.getElementsByTagNameNS('*', 'getlastmodified')[0]?.textContent || undefined;
      return {
        href: normalizedHref,
        name: getEntryName(normalizedHref),
        isDirectory,
        size: contentLength ? Number(contentLength) : undefined,
        modifiedAt,
      } satisfies WebDavEntry;
    })
    .filter((entry) => entry.name && normalizeWebDavPath(entry.href) !== normalizeWebDavPath(currentPath));
}

function normalizeHrefPath(href: string) {
  try {
    const url = new URL(href);
    return url.pathname || '/';
  } catch {
    return href || '/';
  }
}

function getEntryName(href: string) {
  const parts = href.replace(/\/+$/g, '').split('/').filter(Boolean);
  return parts.at(-1) || '';
}

export function saveBlob(blob: Blob, fileName: string) {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fileName || 'download';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
}
