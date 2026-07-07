import { requestDesktopHost } from '@/app/desktop-host/bridge'

import { IS_BROWSER } from '@open-pencil/core/constants'

import type { LocalPluginScanResult, LocalPluginSummary } from './local-plugin-types'

function noopDispose() {
  return undefined
}

export async function listLocalPlugins(): Promise<LocalPluginScanResult> {
  return requestDesktopHost<LocalPluginScanResult>('listPlugins')
}

export async function revealLocalPluginDirectory() {
  await requestDesktopHost<{ ok: true }>('revealPluginDirectory')
}

export type LocalPluginEntry = {
  url: string
  allowedOrigins: Set<string>
  dispose: () => void
}

export function pluginEntryUrl(plugin: LocalPluginSummary): LocalPluginEntry {
  if (plugin.devUrl) {
    const url = plugin.devUrl
    return {
      url,
      allowedOrigins: new Set([new URL(url).origin]),
      dispose: noopDispose
    }
  }

  if (hasDesktopHostBridge()) {
    const url = `gaotuya-plugin://localhost/${encodeURIComponent(plugin.id)}/${encodePluginPath(plugin.entryUrlPath)}`
    return {
      url,
      allowedOrigins: new Set([
        'gaotuya-plugin://localhost',
        'http://gaotuya-plugin.localhost',
        'https://gaotuya-plugin.localhost'
      ]),
      dispose: noopDispose
    }
  }

  const baseUrl = parentWorkbenchUrl()
  const url = new URL(
    `/__gaotuya/plugins/${encodeURIComponent(plugin.id)}/${plugin.entryUrlPath}`,
    baseUrl
  ).toString()
  return {
    url,
    allowedOrigins: new Set([new URL(url).origin]),
    dispose: noopDispose
  }
}

function parentWorkbenchUrl(): string {
  if (IS_BROWSER && document.referrer) return document.referrer
  return IS_BROWSER ? window.location.origin : 'http://localhost/'
}

function hasDesktopHostBridge(): boolean {
  return IS_BROWSER && window.parent !== window
}

function encodePluginPath(path: string): string {
  return path.split('/').map((segment) => encodeURIComponent(segment)).join('/')
}
