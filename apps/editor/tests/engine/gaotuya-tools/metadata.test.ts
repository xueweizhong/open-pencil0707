import { describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'

import {
  defaultQRCodeData,
  GAOTUYA_QRCODE_KEY,
  readQRCodeData,
  upsertGaotuyaPluginData
} from '@/app/gaotuya-tools/metadata'

describe('Gaotuya QR code metadata', () => {
  test('defaults to an opaque background', () => {
    expect(defaultQRCodeData()).toEqual({
      kind: 'qrcode',
      version: 1,
      value: 'https://gaotuya.com',
      sourceType: 'url',
      errorCorrectionLevel: 'M',
      cornerRadius: 0,
      transparentBackground: false
    })
  })

  test('normalizes legacy QR code data without transparent background metadata', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    expect(page).toBeDefined()
    if (!page) return

    const node = graph.createNode('RECTANGLE', page.id, {
      pluginData: upsertGaotuyaPluginData([], GAOTUYA_QRCODE_KEY, {
        kind: 'qrcode',
        version: 1,
        value: 'https://gaotuya.com/legacy',
        sourceType: 'url',
        errorCorrectionLevel: 'M',
        cornerRadius: 2
      })
    })

    expect(readQRCodeData(node)).toEqual({
      kind: 'qrcode',
      version: 1,
      value: 'https://gaotuya.com/legacy',
      sourceType: 'url',
      errorCorrectionLevel: 'M',
      cornerRadius: 2,
      transparentBackground: false
    })
  })
})
