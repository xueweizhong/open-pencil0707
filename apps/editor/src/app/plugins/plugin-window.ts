export const pluginWindowOpenRequestMessageType = 'gtw-plugin-window-open-request'
export const pluginWindowOpenResponseMessageType = 'gtw-plugin-window-open-response'
export const pluginWindowRelayMessageType = 'gtw-plugin-window-relay'
export const pluginWindowClosedMessageType = 'gtw-plugin-window-closed'

export function createPluginWindowRequestId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `gtw-plugin-window-${crypto.randomUUID()}`
  }
  const bytes = new Uint32Array(2)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes)
  }
  return `gtw-plugin-window-${Date.now().toString(36)}-${bytes[0]?.toString(36) ?? '0'}-${bytes[1]?.toString(36) ?? '0'}`
}
