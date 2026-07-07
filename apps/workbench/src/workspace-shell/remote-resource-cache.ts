import { getDesktopRuntime, type RemoteResourceCenterData } from '../settings/file-system-provider';

const remoteResourceCacheTtlMs = 10 * 60 * 1000;

type RemoteResourceCacheEntry = {
  data: RemoteResourceCenterData;
  loadedAt: number;
};

let cacheEntry: RemoteResourceCacheEntry | undefined;
let pendingRequest: Promise<RemoteResourceCenterData> | undefined;

export function getCachedRemoteResourceCenterSnapshot() {
  return cacheEntry?.data;
}

export function isRemoteResourceCenterCacheFresh(now = Date.now()) {
  return Boolean(cacheEntry && now - cacheEntry.loadedAt < remoteResourceCacheTtlMs);
}

export async function readRemoteResourceCenterCached(options: { force?: boolean } = {}) {
  if (!options.force && cacheEntry && isRemoteResourceCenterCacheFresh()) {
    return cacheEntry.data;
  }
  if (!options.force && pendingRequest) {
    return pendingRequest;
  }

  const readRemoteResourceCenter = getDesktopRuntime()?.readRemoteResourceCenter;
  if (!readRemoteResourceCenter) {
    throw new Error('当前工作台缺少内嵌资源运行时。');
  }

  pendingRequest = readRemoteResourceCenter()
    .then((data) => {
      cacheEntry = { data, loadedAt: Date.now() };
      return data;
    })
    .finally(() => {
      pendingRequest = undefined;
    });
  return pendingRequest;
}
