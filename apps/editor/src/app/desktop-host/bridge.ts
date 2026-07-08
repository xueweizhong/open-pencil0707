import { randomHex } from '@open-pencil/core/random'

type DesktopHostMethod =
  | 'chooseDesignSavePath'
  | 'chooseDesignOpenPath'
  | 'readAbsoluteFile'
  | 'writeAbsoluteFile'
  | 'proxyHttpRequest'
  | 'listDesignProjects'
  | 'listPlugins'
  | 'readPluginFile'
  | 'revealPluginDirectory'
  | 'listLocalLogoAssets'
  | 'readLocalLogoAsset'
  | 'listSystemFonts'
  | 'loadSystemFont'

type DesktopHostResponse<T> =
  | { type?: unknown; id?: unknown; ok: true; result?: T }
  | { type?: unknown; id?: unknown; ok: false; error?: string }

const REQUEST_TYPE = 'gtw-desktop-runtime-request'
const RESPONSE_TYPE = 'gtw-desktop-runtime-response'
const timeoutMs = 60_000

export function hasDesktopHostBridge(): boolean {
  return 'window' in globalThis && window.parent !== window
}

export function requestDesktopHost<T>(
  method: DesktopHostMethod,
  payload?: Record<string, unknown>,
  transfers: Transferable[] = []
): Promise<T> {
  if (!hasDesktopHostBridge()) {
    return Promise.reject(new Error('当前环境没有搞图鸭桌面宿主。'))
  }

  return new Promise((resolve, reject) => {
    const id = createRequestId()
    const timeout = window.setTimeout(() => {
      cleanup()
      reject(new Error('搞图鸭桌面宿主响应超时。'))
    }, timeoutMs)
    const cleanup = () => {
      window.clearTimeout(timeout)
      window.removeEventListener('message', handleMessage)
    }
    const handleMessage = (event: MessageEvent<DesktopHostResponse<T>>) => {
      if (event.source !== window.parent) return
      if (event.data.type !== RESPONSE_TYPE || event.data.id !== id) return
      cleanup()
      if (event.data.ok) {
        resolve(event.data.result as T)
      } else {
        reject(new Error(event.data.error || '搞图鸭桌面宿主调用失败。'))
      }
    }
    window.addEventListener('message', handleMessage)
    window.parent.postMessage({ type: REQUEST_TYPE, id, method, payload }, '*', transfers)
  })
}

function createRequestId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `gtw-desktop-host-${Date.now().toString(36)}-${randomHex(8)}`
}
