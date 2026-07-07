import { describe, expect, test } from 'bun:test'

import {
  createPluginRequest,
  isPluginRequestMessage,
  isPluginResponseForRequest
} from '@/app/plugins/plugin-rpc'

describe('plugin rpc', () => {
  test('creates and recognizes plugin requests', () => {
    const request = createPluginRequest('smart-replacement', 'ping', {})

    expect(request.kind).toBe('gaotuya.plugin.request')
    expect(request.pluginId).toBe('smart-replacement')
    expect(request.requestId).toMatch(/^plugin_req_/)
    expect(isPluginRequestMessage(request)).toBe(true)
    expect(isPluginRequestMessage({ ...request, method: 12 })).toBe(false)
  })

  test('matches responses to requests', () => {
    const request = createPluginRequest('smart-replacement', 'ping', {})

    expect(
      isPluginResponseForRequest(request, {
        kind: 'gaotuya.plugin.response',
        requestId: request.requestId,
        pluginId: 'smart-replacement',
        ok: true,
        payload: { ok: true }
      })
    ).toBe(true)
    expect(
      isPluginResponseForRequest(request, {
        kind: 'gaotuya.plugin.response',
        requestId: request.requestId,
        pluginId: 'other-plugin',
        ok: true
      })
    ).toBe(false)
  })
})
