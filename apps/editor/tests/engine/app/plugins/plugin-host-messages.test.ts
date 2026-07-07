import { describe, expect, test } from 'bun:test'

import { createPluginHostMessageHandler } from '@/app/plugins/plugin-host-messages'

import type { LocalPluginSummary } from '@/app/plugins/local-plugin-types'
import type { PluginRequestMessage } from '@/app/plugins/plugin-rpc'

function createPlugin(): LocalPluginSummary {
  return {
    id: 'smart-replacement',
    name: '智能替换',
    version: '0.1.0',
    entryUrlPath: 'dist/index.html',
    capabilities: ['document.read'],
    window: { width: 1280, height: 860, resizable: true }
  }
}

describe('plugin host messages', () => {
  test('invokes runtime api and posts response to plugin window', async () => {
    const responses: Array<{ message: unknown; origin: string }> = []
    const pluginWindow = {
      postMessage(message: unknown, origin: string) {
        responses.push({ message, origin })
      }
    }
    const request: PluginRequestMessage = {
      kind: 'gaotuya.plugin.request',
      requestId: 'req-1',
      pluginId: 'smart-replacement',
      method: 'document.getCurrent',
      payload: {}
    }
    const handler = createPluginHostMessageHandler({
      plugin: createPlugin(),
      runtimeApi: { invoke: async () => ({ name: 'demo' }) },
      getPluginWindow: () => pluginWindow
    })

    await handler({ source: pluginWindow, origin: 'gaotuya-plugin://localhost', data: request })

    expect(responses).toHaveLength(1)
    expect(responses[0]?.origin).toBe('*')
    expect(responses[0]?.message).toMatchObject({
      kind: 'gaotuya.plugin.response',
      requestId: 'req-1',
      pluginId: 'smart-replacement',
      ok: true,
      payload: { name: 'demo' }
    })
  })

  test('ignores other windows and other plugin ids', async () => {
    const responses: unknown[] = []
    const pluginWindow = {
      postMessage(message: unknown) {
        responses.push(message)
      }
    }
    const handler = createPluginHostMessageHandler({
      plugin: createPlugin(),
      runtimeApi: { invoke: async () => ({ ok: true }) },
      getPluginWindow: () => pluginWindow
    })

    await handler({
      source: { postMessage: (_message: unknown) => undefined },
      origin: 'gaotuya-plugin://localhost',
      data: {
        kind: 'gaotuya.plugin.request',
        requestId: 'req-1',
        pluginId: 'smart-replacement',
        method: 'ping',
        payload: {}
      }
    })
    await handler({
      source: pluginWindow,
      origin: 'gaotuya-plugin://localhost',
      data: {
        kind: 'gaotuya.plugin.request',
        requestId: 'req-2',
        pluginId: 'other-plugin',
        method: 'ping',
        payload: {}
      }
    })

    expect(responses).toHaveLength(0)
  })

  test('posts runtime errors back to the plugin window', async () => {
    const responses: unknown[] = []
    const pluginWindow = {
      postMessage(message: unknown) {
        responses.push(message)
      }
    }
    const handler = createPluginHostMessageHandler({
      plugin: createPlugin(),
      runtimeApi: {
        invoke: async () => {
          throw new Error('插件缺少能力：document.read')
        }
      },
      getPluginWindow: () => pluginWindow
    })

    await handler({
      source: pluginWindow,
      origin: 'gaotuya-plugin://localhost',
      data: {
        kind: 'gaotuya.plugin.request',
        requestId: 'req-1',
        pluginId: 'smart-replacement',
        method: 'document.getCurrent',
        payload: {}
      }
    })

    expect(responses[0]).toMatchObject({
      kind: 'gaotuya.plugin.response',
      requestId: 'req-1',
      pluginId: 'smart-replacement',
      ok: false,
      error: '插件缺少能力：document.read'
    })
  })
})
