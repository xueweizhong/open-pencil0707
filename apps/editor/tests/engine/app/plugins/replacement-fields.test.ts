import { describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'
import { defaultLogoData, defaultQRCodeData, GAOTUYA_LOGO_KEY, GAOTUYA_QRCODE_KEY, upsertGaotuyaPluginData } from '@/app/gaotuya-tools/metadata'
import { upsertReplacementBinding } from '@/app/plugins/replacement-fields/metadata'
import { scanReplacementFields } from '@/app/plugins/replacement-fields/scan'

describe('replacement fields', () => {
  test('scans text, logo, and qrcode nodes into stable fields', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const text = graph.createNode('TEXT', page.id, {
      name: '学校名称',
      x: 10,
      y: 20,
      width: 120,
      height: 32,
      text: '第一小学'
    })
    const logo = graph.createNode('FRAME', page.id, {
      name: '学校 Logo',
      x: 30,
      y: 80,
      width: 96,
      height: 96,
      pluginData: upsertGaotuyaPluginData([], GAOTUYA_LOGO_KEY, defaultLogoData())
    })
    const qrcode = graph.createNode('RECTANGLE', page.id, {
      name: '报名二维码',
      x: 180,
      y: 80,
      width: 80,
      height: 80,
      pluginData: upsertGaotuyaPluginData([], GAOTUYA_QRCODE_KEY, defaultQRCodeData())
    })

    const scan = scanReplacementFields(graph)

    expect(scan.fields.map((field) => [field.name, field.type])).toEqual([
      ['学校名称', 'text'],
      ['学校 Logo', 'logo'],
      ['报名二维码', 'qrcode']
    ])
    expect(scan.bindings.map((binding) => [binding.nodeId, binding.target])).toEqual([
      [text.id, 'text.characters'],
      [logo.id, 'logo.asset'],
      [qrcode.id, 'qrcode.value']
    ])
    expect(scan.previews[0]).toMatchObject({
      nodeId: text.id,
      bounds: { x: 10, y: 20, width: 120, height: 32 }
    })
  })

  test('aggregates same-name fields by type', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    graph.createNode('TEXT', page.id, { name: '标题', text: 'A' })
    graph.createNode('TEXT', page.id, { name: '标题', text: 'B', x: 100 })
    graph.createNode('RECTANGLE', page.id, {
      name: '标题',
      pluginData: upsertGaotuyaPluginData([], GAOTUYA_QRCODE_KEY, defaultQRCodeData())
    })

    const scan = scanReplacementFields(graph)

    expect(scan.fields.map((field) => [field.name, field.type])).toEqual([
      ['标题', 'text'],
      ['标题', 'qrcode']
    ])
    expect(scan.bindings).toHaveLength(3)
    expect(new Set(scan.bindings.slice(0, 2).map((binding) => binding.fieldId)).size).toBe(1)
  })

  test('skips hidden and locked unbound nodes', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    graph.createNode('TEXT', page.id, { name: '隐藏', visible: false, text: 'A' })
    graph.createNode('TEXT', page.id, { name: '锁定', locked: true, text: 'B' })

    const scan = scanReplacementFields(graph)

    expect(scan.fields).toHaveLength(0)
    expect(scan.bindings).toHaveLength(0)
  })

  test('keeps existing field ids from replacement binding metadata', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    graph.createNode('TEXT', page.id, {
      name: '标题',
      text: 'A',
      pluginData: upsertReplacementBinding([], {
        fieldId: 'replacement:text:title:stable',
        target: 'text.characters'
      })
    })

    const scan = scanReplacementFields(graph)

    expect(scan.fields[0]?.id).toBe('replacement:text:title:stable')
    expect(scan.bindings[0]).toMatchObject({
      fieldId: 'replacement:text:title:stable',
      target: 'text.characters'
    })
  })

  test('reads replacement field settings from binding metadata', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    graph.createNode('TEXT', page.id, {
      name: '原始图层名',
      text: 'A',
      pluginData: upsertReplacementBinding([], {
        fieldId: 'replacement:text:title:stable',
        target: 'text.characters',
        name: '活动主题',
        aliases: ['主题', '讲座标题'],
        required: true
      })
    })

    const scan = scanReplacementFields(graph)

    expect(scan.fields[0]).toMatchObject({
      id: 'replacement:text:title:stable',
      name: '活动主题',
      replacement: {
        aliases: ['主题', '讲座标题'],
        required: true
      }
    })
  })

  test('returns visible top-level frames as output boards', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const poster = graph.createNode('FRAME', page.id, {
      name: '横版海报',
      x: 40,
      y: 60,
      width: 1280,
      height: 720
    })
    const cover = graph.createNode('SECTION', page.id, {
      name: '活动封面',
      x: 1400,
      y: 60,
      width: 900,
      height: 900
    })
    graph.createNode('FRAME', page.id, {
      name: '草稿',
      visible: false,
      x: 2400,
      y: 60,
      width: 300,
      height: 300
    })

    const scan = scanReplacementFields(graph)

    expect(scan.boards).toEqual([
      {
        id: poster.id,
        pageId: page.id,
        name: '横版海报',
        selected: true,
        bounds: { x: 40, y: 60, width: 1280, height: 720 }
      },
      {
        id: cover.id,
        pageId: page.id,
        name: '活动封面',
        selected: true,
        bounds: { x: 1400, y: 60, width: 900, height: 900 }
      }
    ])
  })
})
