import { describe, expect, test } from 'bun:test'

import { createEditorStore } from '@/app/editor/session'
import { defaultLogoData, defaultQRCodeData, GAOTUYA_LOGO_KEY, GAOTUYA_QRCODE_KEY, readLogoData, readQRCodeData, upsertGaotuyaPluginData } from '@/app/gaotuya-tools/metadata'
import { applyReplacementRow, applyReplacementValuesToGraph, restoreReplacementPreviewSnapshot } from '@/app/plugins/replacement-fields/apply'
import { scanReplacementFields } from '@/app/plugins/replacement-fields/scan'

describe('apply replacement row', () => {
  test('writes text values through editor undo path', async () => {
    const store = createEditorStore()
    const text = store.graph.createNode('TEXT', store.state.currentPageId, {
      name: '学校名称',
      text: '旧学校'
    })
    const scan = scanReplacementFields(store.graph)
    const field = scan.fields.find((item) => item.name === '学校名称')

    await applyReplacementRow({
      store,
      values: { [field?.id ?? '']: '新学校' }
    })

    expect(store.graph.getNode(text.id)?.text).toBe('新学校')
    store.undo.undo()
    expect(store.graph.getNode(text.id)?.text).toBe('旧学校')
  })

  test('does not overwrite fields that are missing from a generation task', async () => {
    const store = createEditorStore()
    const text = store.graph.createNode('TEXT', store.state.currentPageId, {
      name: '学校名称',
      text: '旧学校'
    })

    await applyReplacementRow({
      store,
      values: {}
    })

    expect(store.graph.getNode(text.id)?.text).toBe('旧学校')
    expect(store.undo.canUndo).toBe(false)
  })

  test('writes qrcode values and updates source type', async () => {
    const store = createEditorStore()
    const qrcode = store.graph.createNode('RECTANGLE', store.state.currentPageId, {
      name: '报名二维码',
      pluginData: upsertGaotuyaPluginData([], GAOTUYA_QRCODE_KEY, defaultQRCodeData())
    })
    const scan = scanReplacementFields(store.graph)
    const field = scan.fields.find((item) => item.type === 'qrcode')

    await applyReplacementRow({
      store,
      values: { [field?.id ?? '']: 'https://example.com/apply' }
    })

    expect(readQRCodeData(store.graph.getNode(qrcode.id))?.value).toBe('https://example.com/apply')
    expect(readQRCodeData(store.graph.getNode(qrcode.id))?.sourceType).toBe('url')
    store.undo.undo()
    expect(readQRCodeData(store.graph.getNode(qrcode.id))?.value).toBe('https://gaotuya.com')
  })

  test('reports missing logo assets instead of silently clearing logo', async () => {
    const store = createEditorStore()
    store.graph.createNode('FRAME', store.state.currentPageId, {
      name: '学校 Logo',
      pluginData: upsertGaotuyaPluginData([], GAOTUYA_LOGO_KEY, defaultLogoData())
    })
    const field = scanReplacementFields(store.graph).fields.find((item) => item.type === 'logo')

    await expect(
      applyReplacementRow({
        store,
        values: { [field?.id ?? '']: '不存在的学校' },
        logoLibrary: [],
        readLogoAsset: async () => new ArrayBuffer(0)
      })
    ).rejects.toThrow('Logo 库未找到匹配项：不存在的学校')
  })

  test('applies logo assets through existing logo metadata path', async () => {
    const store = createEditorStore()
    const logo = store.graph.createNode('FRAME', store.state.currentPageId, {
      name: '学校 Logo',
      pluginData: upsertGaotuyaPluginData([], GAOTUYA_LOGO_KEY, defaultLogoData())
    })
    const field = scanReplacementFields(store.graph).fields.find((item) => item.type === 'logo')
    const bytes = new Uint8Array([137, 80, 78, 71])

    await applyReplacementRow({
      store,
      values: { [field?.id ?? '']: '第一小学' },
      logoLibrary: [{ relativePath: 'schools/first.png', displayName: '第一小学' }],
      readLogoAsset: async () => bytes.buffer
    })

    const node = store.graph.getNode(logo.id)
    expect(node?.fills[0]?.type).toBe('IMAGE')
    expect(readLogoData(node)?.librarySource?.relativePath).toBe('schools/first.png')
  })

  test('can restore non-undo preview replacement changes', async () => {
    const store = createEditorStore()
    const text = store.graph.createNode('TEXT', store.state.currentPageId, {
      name: '学校名称',
      text: '旧学校'
    })
    const scan = scanReplacementFields(store.graph)
    const field = scan.fields.find((item) => item.name === '学校名称')

    const snapshot = await applyReplacementValuesToGraph({
      graph: store.graph,
      values: { [field?.id ?? '']: '预览学校' }
    })

    expect(store.graph.getNode(text.id)?.text).toBe('预览学校')
    restoreReplacementPreviewSnapshot(store.graph, snapshot)
    expect(store.graph.getNode(text.id)?.text).toBe('旧学校')
    expect(store.undo.canUndo).toBe(false)
  })
})
