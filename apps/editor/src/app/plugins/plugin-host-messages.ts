import { isPluginRequestMessage } from './plugin-rpc'

import type { LocalPluginSummary } from './local-plugin-types'
import type { PluginRequestMessage, PluginResponseMessage } from './plugin-rpc'

export interface PluginRuntimeApi {
  invoke(method: string, payload: unknown): Promise<unknown>
}

export interface PluginHostMessageEvent {
  source: unknown
  origin: string
  data: unknown
}

export interface PluginMessageTargetWindow {
  postMessage(message: PluginResponseMessage, targetOrigin: string): void
}

export interface PluginHostMessageHandlerContext {
  plugin: LocalPluginSummary
  runtimeApi: PluginRuntimeApi
  getPluginWindow(): PluginMessageTargetWindow | null | undefined
  resolveTargetOrigin?: (eventOrigin: string) => string | null
}

export function createPluginHostMessageHandler(context: PluginHostMessageHandlerContext) {
  return async (event: PluginHostMessageEvent) => {
    const pluginWindow = context.getPluginWindow()
    if (!pluginWindow || event.source !== pluginWindow || !isPluginRequestMessage(event.data)) {
      return
    }

    const request = event.data
    if (request.pluginId !== context.plugin.id) return

    const targetOrigin = context.resolveTargetOrigin
      ? context.resolveTargetOrigin(event.origin)
      : resolvePluginResponseTargetOrigin(event.origin)
    if (!targetOrigin) return

    pluginWindow.postMessage(await createPluginResponse(context.runtimeApi, request), targetOrigin)
  }
}

export function resolvePluginResponseTargetOrigin(eventOrigin: string): string {
  if (!eventOrigin || eventOrigin === 'null' || eventOrigin.startsWith('gaotuya-plugin://')) {
    return '*'
  }
  return eventOrigin
}

async function createPluginResponse(
  runtimeApi: PluginRuntimeApi,
  request: PluginRequestMessage
): Promise<PluginResponseMessage> {
  try {
    return {
      kind: 'gaotuya.plugin.response',
      requestId: request.requestId,
      pluginId: request.pluginId,
      ok: true,
      payload: await runtimeApi.invoke(request.method, request.payload)
    }
  } catch (error) {
    return {
      kind: 'gaotuya.plugin.response',
      requestId: request.requestId,
      pluginId: request.pluginId,
      ok: false,
      error: error instanceof Error ? error.message : '插件调用失败。'
    }
  }
}
