export interface PluginRequestMessage {
  kind: 'gaotuya.plugin.request'
  requestId: string
  pluginId: string
  method: string
  payload: unknown
}

export interface PluginResponseMessage {
  kind: 'gaotuya.plugin.response'
  requestId: string
  pluginId: string
  ok: boolean
  payload?: unknown
  error?: string
}

let requestSequence = 0

export function createPluginRequest(
  pluginId: string,
  method: string,
  payload: unknown
): PluginRequestMessage {
  requestSequence += 1
  return {
    kind: 'gaotuya.plugin.request',
    requestId: `plugin_req_${Date.now().toString(36)}_${requestSequence}`,
    pluginId,
    method,
    payload
  }
}

export function isPluginRequestMessage(value: unknown): value is PluginRequestMessage {
  if (typeof value !== 'object' || value === null) return false
  const message = value as Partial<PluginRequestMessage>
  return (
    message.kind === 'gaotuya.plugin.request' &&
    typeof message.requestId === 'string' &&
    typeof message.pluginId === 'string' &&
    typeof message.method === 'string'
  )
}

export function isPluginResponseForRequest(
  request: PluginRequestMessage,
  response: unknown
): response is PluginResponseMessage {
  if (typeof response !== 'object' || response === null) return false
  const message = response as Partial<PluginResponseMessage>
  return (
    message.kind === 'gaotuya.plugin.response' &&
    message.requestId === request.requestId &&
    message.pluginId === request.pluginId
  )
}
