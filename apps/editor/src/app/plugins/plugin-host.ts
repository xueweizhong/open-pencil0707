import { useIntervalFn } from '@vueuse/core'

import { IS_BROWSER } from '@open-pencil/core/constants'

import type { EditorStore } from '@/app/editor/session/create'
import { listLocalLogoAssets, readLocalLogoAsset } from '@/app/gaotuya-tools/logo-library'
import { scanReplacementFields } from '@/app/plugins/replacement-fields/scan'
import { applyReplacementRow } from '@/app/plugins/replacement-fields/apply'

import type { LocalPluginSummary } from './local-plugin-types'
import { pluginEntryUrl } from './local-plugin-runtime'
import { listLocalTemplates } from './template-runtime'
import { createPluginHostMessageHandler } from './plugin-host-messages'
import { createPluginRuntimeApi } from './plugin-runtime-api'
import {
  createPluginWindowRequestId,
  pluginWindowClosedMessageType,
  pluginWindowOpenRequestMessageType,
  pluginWindowOpenResponseMessageType,
  pluginWindowRelayMessageType
} from './plugin-window'
import type { PluginRequestMessage, PluginResponseMessage } from './plugin-rpc'

type WorkbenchPluginWindowMessage = {
  type?: unknown
  id?: unknown
  pluginId?: unknown
  pluginOrigin?: unknown
  data?: unknown
  ok?: unknown
  error?: unknown
}

export async function openLocalPlugin(plugin: LocalPluginSummary, store: EditorStore) {
  const width = Math.max(480, plugin.window.width || 960)
  const height = Math.max(360, plugin.window.height || 720)
  const features = [
    `width=${width}`,
    `height=${height}`,
    plugin.window.resizable ? 'resizable=yes' : 'resizable=no'
  ].join(',')
  const entry = pluginEntryUrl(plugin)
  const runtimeApi = createEditorPluginRuntimeApi(plugin, store)

  const child = openPluginWindowSynchronously(plugin, entry.url, features)
  if (child) {
    installDirectPluginWindow(plugin, entry, runtimeApi, child)
    return
  }

  if (hasWorkbenchPluginWindowBridge()) {
    await openLocalPluginThroughWorkbench(plugin, entry, features, runtimeApi)
    return
  }

  throw new Error('插件窗口被浏览器拦截。')
}

function openPluginWindowSynchronously(
  plugin: LocalPluginSummary,
  url: string,
  features: string
): Window | null {
  const child = window.open('about:blank', `gaotuya-plugin-${plugin.id}`, features)
  if (!child) return null
  try {
    child.location.href = url
    return child
  } catch {
    child.close()
    return null
  }
}

function installDirectPluginWindow(
  plugin: LocalPluginSummary,
  entry: ReturnType<typeof pluginEntryUrl>,
  runtimeApi: ReturnType<typeof createPluginRuntimeApi>,
  child: Window
) {
  const handlePluginMessage = createPluginHostMessageHandler({
    plugin,
    runtimeApi,
    getPluginWindow: () => child,
    resolveTargetOrigin: (eventOrigin) => pluginTargetOrigin(eventOrigin, entry.allowedOrigins)
  })
  const onMessage = (event: MessageEvent) => {
    void handlePluginMessage(event)
  }

  window.addEventListener('message', onMessage)
  const { pause } = useIntervalFn(() => {
    if (!child.closed) return
    pause()
    window.removeEventListener('message', onMessage)
    entry.dispose()
  }, 1000)
}

function openLocalPluginThroughWorkbench(
  plugin: LocalPluginSummary,
  entry: ReturnType<typeof pluginEntryUrl>,
  features: string,
  runtimeApi: ReturnType<typeof createPluginRuntimeApi>
) {
  return new Promise<void>((resolve, reject) => {
    const requestId = createPluginWindowRequestId()
    const timeout = window.setTimeout(() => {
      cleanup()
      reject(new Error('工作台打开插件窗口超时。'))
    }, 10_000)
    const cleanup = () => {
      window.clearTimeout(timeout)
      window.removeEventListener('message', onMessage)
      entry.dispose()
    }
    const onMessage = (event: MessageEvent<WorkbenchPluginWindowMessage>) => {
      if (event.source !== window.parent) return
      void handleWorkbenchPluginMessage(
        event.data,
        requestId,
        plugin,
        entry,
        runtimeApi,
        cleanup,
        resolve,
        reject
      )
    }

    window.addEventListener('message', onMessage)
    window.parent.postMessage(
      {
        type: pluginWindowOpenRequestMessageType,
        id: requestId,
        pluginId: plugin.id,
        url: entry.url,
        name: `gaotuya-plugin-${plugin.id}`,
        features
      },
      '*'
    )
  })
}

async function handleWorkbenchPluginMessage(
  message: WorkbenchPluginWindowMessage,
  requestId: string,
  plugin: LocalPluginSummary,
  entry: ReturnType<typeof pluginEntryUrl>,
  runtimeApi: ReturnType<typeof createPluginRuntimeApi>,
  cleanup: () => void,
  resolve: () => void,
  reject: (reason?: unknown) => void
) {
  if (message.type === pluginWindowOpenResponseMessageType && message.id === requestId) {
    if (message.ok === true) {
      cleanup()
      resolve()
    } else {
      cleanup()
      reject(new Error(typeof message.error === 'string' ? message.error : '插件窗口被浏览器拦截。'))
    }
    return
  }
  if (message.type === pluginWindowClosedMessageType && message.pluginId === plugin.id) {
    cleanup()
    return
  }
  if (message.type !== pluginWindowRelayMessageType || message.pluginId !== plugin.id) return
  const pluginOrigin = typeof message.pluginOrigin === 'string' ? message.pluginOrigin : ''
  const targetOrigin = pluginTargetOrigin(pluginOrigin, entry.allowedOrigins)
  if (!targetOrigin) return
  const response = await handlePluginRequest(
    message.data as PluginRequestMessage,
    plugin,
    runtimeApi
  )
  if (!response) return
  window.parent.postMessage(
    {
      type: pluginWindowRelayMessageType,
      pluginId: plugin.id,
      pluginOrigin: targetOrigin,
      data: response
    },
    '*'
  )
}

async function handlePluginRequest(
  message: PluginRequestMessage,
  plugin: LocalPluginSummary,
  runtimeApi: ReturnType<typeof createPluginRuntimeApi>
): Promise<PluginResponseMessage | null> {
  if (message.pluginId !== plugin.id) return null

  try {
    const payload = await runtimeApi.invoke(message.method, message.payload)
    return {
      kind: 'gaotuya.plugin.response',
      requestId: message.requestId,
      pluginId: plugin.id,
      ok: true,
      payload
    }
  } catch (error) {
    return {
      kind: 'gaotuya.plugin.response',
      requestId: message.requestId,
      pluginId: plugin.id,
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    }
  }
}

function hasWorkbenchPluginWindowBridge(): boolean {
  return IS_BROWSER && window.parent !== window
}

function createEditorPluginRuntimeApi(plugin: LocalPluginSummary, store: EditorStore) {
  return createPluginRuntimeApi({
    plugin,
    getDocumentSummary: () => ({
      documentName: store.state.documentName,
      currentPageId: store.state.currentPageId,
      selectedIds: [...store.state.selectedIds],
      nodeCount: [...store.graph.getAllNodes()].length
    }),
    scanReplacementFields: () => scanReplacementFields(store.graph),
    applyReplacementRow: async (values) =>
      applyReplacementRow({
        store,
        values,
        logoLibrary: await listLocalLogoAssets().catch(() => []),
        readLogoAsset: readLocalLogoAsset
      }),
    listLogoLibrary: () => listLocalLogoAssets(),
    readLogoAsset: (relativePath) => readLocalLogoAsset(relativePath),
    listTemplates: () => listLocalTemplates(),
    notify: (_kind, payload) => {
      const message = notificationMessage(payload)
      if (message) window.dispatchEvent(new CustomEvent('gaotuya-plugin-notification', { detail: message }))
    }
  })
}

function notificationMessage(payload: Record<string, unknown>): string {
  if (typeof payload.message === 'string') return payload.message
  if (typeof payload.title === 'string') return payload.title
  return ''
}

function pluginTargetOrigin(eventOrigin: string, allowedOrigins: Set<string>): string | null {
  if (eventOrigin === 'null' && allowedOrigins.has('gaotuya-plugin://localhost')) return '*'
  for (const allowedOrigin of allowedOrigins) {
    if (eventOrigin === allowedOrigin) return allowedOrigin
    if (eventOrigin.startsWith(`${allowedOrigin}/`)) return allowedOrigin
  }
  return null
}
