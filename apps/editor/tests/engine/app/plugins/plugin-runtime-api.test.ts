import { describe, expect, test } from 'bun:test'

import { createPluginRuntimeApi } from '@/app/plugins/plugin-runtime-api'

import type { LocalPluginSummary } from '@/app/plugins/local-plugin-types'

function plugin(capabilities: string[]): LocalPluginSummary {
  return {
    id: 'smart-replacement',
    name: '智能替换',
    version: '0.1.0',
    entryUrlPath: 'dist/index.html',
    capabilities,
    window: { width: 1280, height: 860, resizable: true }
  }
}

describe('plugin runtime api', () => {
  test('allows ping without capabilities', async () => {
    const api = createPluginRuntimeApi({ plugin: plugin([]) })

    await expect(api.invoke('ping', {})).resolves.toEqual({ ok: true })
  })

  test('rejects missing capability', async () => {
    const api = createPluginRuntimeApi({
      plugin: plugin([]),
      getDocumentSummary: () => ({ nodeCount: 0 })
    })

    await expect(api.invoke('document.summary', {})).rejects.toThrow('插件缺少能力：document.read')
  })

  test('rejects unknown methods', async () => {
    const api = createPluginRuntimeApi({
      plugin: plugin(['document.read']),
      getDocumentSummary: () => ({ nodeCount: 0 })
    })

    await expect(api.invoke('document.deleteEverything', {})).rejects.toThrow('未知插件方法')
  })

  test('invokes document summary after capability check', async () => {
    const api = createPluginRuntimeApi({
      plugin: plugin(['document.read']),
      getDocumentSummary: () => ({ documentName: 'Demo', nodeCount: 2 })
    })

    await expect(api.invoke('document.summary', {})).resolves.toEqual({
      documentName: 'Demo',
      nodeCount: 2
    })
  })

  test('supports legacy replacement field scan method', async () => {
    const api = createPluginRuntimeApi({
      plugin: plugin(['document.replacementFields']),
      scanReplacementFields: () => [{ nodeId: '1', name: 'Logo', kind: 'logo' }]
    })

    await expect(api.invoke('document.replacementFields', {})).resolves.toEqual([
      { nodeId: '1', name: 'Logo', kind: 'logo' }
    ])
  })

  test('updates replacement field settings through declared capability', async () => {
    const api = createPluginRuntimeApi({
      plugin: plugin(['document.replacementFields']),
      updateReplacementField: (settings) => ({ settings })
    })

    await expect(
      api.invoke('document.updateReplacementField', {
        fieldId: 'replacement:text:title:stable',
        name: '活动主题',
        aliases: ['主题'],
        required: true
      })
    ).resolves.toEqual({
      settings: {
        fieldId: 'replacement:text:title:stable',
        name: '活动主题',
        aliases: ['主题'],
        required: true
      }
    })
  })

  test('applies replacement rows with document write capability', async () => {
    const api = createPluginRuntimeApi({
      plugin: plugin(['document.write']),
      applyReplacementRow: (values) => ({ values })
    })

    await expect(api.invoke('document.applyReplacementRow', { values: { title: '新标题' } })).resolves.toEqual({
      values: { title: '新标题' }
    })
  })

  test('exports image batches through declared capability', async () => {
    const api = createPluginRuntimeApi({
      plugin: plugin(['export.image']),
      exportImagesBatch: (request) => ({
        exported: request.boardIds.length,
        format: request.format,
        replacementValues: request.replacementValues
      })
    })

    await expect(
      api.invoke('export.imagesBatch', {
        boardIds: ['board-1', 'board-2'],
        format: 'png',
        scale: 1,
        replacementValues: {
          title: '新标题',
          count: 12
        }
      })
    ).resolves.toEqual({
      exported: 2,
      format: 'png',
      replacementValues: {
        title: '新标题',
        count: '12'
      }
    })
  })

  test('rejects image export without export capability', async () => {
    const api = createPluginRuntimeApi({
      plugin: plugin([]),
      exportImagesBatch: () => ({ ok: true })
    })

    await expect(api.invoke('export.imagesBatch', { boardIds: ['board-1'] })).rejects.toThrow(
      '插件缺少能力：export.image'
    )
  })

  test('lists and reads logo library through declared capabilities', async () => {
    const api = createPluginRuntimeApi({
      plugin: plugin(['logoLibrary.read', 'assets.read']),
      listLogoLibrary: () => [{ relativePath: 'a.png', displayName: 'A' }],
      readLogoAsset: (relativePath) => new Uint8Array([relativePath.length]).buffer
    })

    await expect(api.invoke('logoLibrary.list', {})).resolves.toEqual([
      { relativePath: 'a.png', displayName: 'A' }
    ])
    await expect(api.invoke('logoLibrary.read', { relativePath: 'a.png' })).resolves.toBeInstanceOf(ArrayBuffer)
  })

  test('lists templates when host callback is available', async () => {
    const api = createPluginRuntimeApi({
      plugin: plugin(['templates.read']),
      listTemplates: () => [{ folderName: 'demo', name: 'Demo' }]
    })

    await expect(api.invoke('templates.list', {})).resolves.toEqual([{ folderName: 'demo', name: 'Demo' }])
  })

  test('returns a clear error for unsupported template document reads', async () => {
    const api = createPluginRuntimeApi({
      plugin: plugin(['templates.read'])
    })

    await expect(api.invoke('templates.readDocument', { folderName: 'demo' })).rejects.toThrow(
      '当前宿主暂不支持读取本地模板文档。'
    )
  })
})
