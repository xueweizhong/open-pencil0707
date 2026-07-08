import { describe, expect, test } from 'bun:test'

import type { Fill, SceneNode } from '@open-pencil/scene-graph'

import {
  GAOTUYA_LOGO_KEY,
  defaultLogoData,
  readLogoData,
  upsertGaotuyaPluginData
} from '@/app/gaotuya-tools/metadata'
import {
  applyLogoImageToLinkedLogos,
  applyLogoImageToNamedLinkedLogos
} from '@/app/gaotuya-tools/logo-sync'
import { firstPageId, makeSceneGraph } from '#tests/helpers/scene'

function imageFill(hash: string): Fill {
  return {
    type: 'IMAGE',
    imageHash: hash,
    imageScaleMode: 'FIT',
    horizontalAlignment: 'CENTER',
    verticalAlignment: 'CENTER',
    color: { r: 0, g: 0, b: 0, a: 0 },
    opacity: 1,
    visible: true
  }
}

function createLogoNode(
  graph: ReturnType<typeof makeSceneGraph>,
  parentId: string,
  name: string,
  overrides: Partial<NonNullable<ReturnType<typeof readLogoData>>> = {}
): SceneNode {
  const data = {
    ...defaultLogoData(),
    ...overrides,
    asset: {
      imageHash: 'old-hash',
      name: 'old.png'
    }
  }
  return graph.createNode('FRAME', parentId, {
    name,
    width: 100,
    height: 40,
    fills: [imageFill('old-hash')],
    pluginData: upsertGaotuyaPluginData([], GAOTUYA_LOGO_KEY, data)
  })
}

describe('gaotuya linked logo sync', () => {
  test('updates other linked logo nodes with the same layer name', () => {
    const graph = makeSceneGraph()
    const pageId = firstPageId(graph)
    const source = createLogoNode(graph, pageId, 'LOGO 一', { linkedByName: true, align: 'left' })
    const sameName = createLogoNode(graph, pageId, 'LOGO 一', {
      safePadding: 28,
      align: 'right',
      bridgeLogo: { visible: false, scale: 0.5, offset: 88 }
    })
    const secondPage = graph.addPage('Page 2')
    const sameNameOnOtherPage = createLogoNode(graph, secondPage.id, 'LOGO 一')
    const otherName = createLogoNode(graph, pageId, 'LOGO 二')

    const changedIds = applyLogoImageToNamedLinkedLogos(graph, source.id, {
      fill: imageFill('new-hash'),
      asset: {
        imageHash: 'new-hash',
        name: 'new.png',
        width: 200,
        height: 80,
        alphaBounds: { x: 10, y: 4, width: 120, height: 40 },
        mimeType: 'image/png'
      },
      librarySource: {
        kind: 'downloaded',
        relativePath: 'logos/new.png',
        name: 'new.png',
        width: 200,
        height: 80,
        mimeType: 'image/png'
      }
    })

    expect(changedIds).toEqual([source.id, sameName.id, sameNameOnOtherPage.id])
    expect(readLogoData(graph.getNode(source.id))?.asset?.imageHash).toBe('new-hash')
    expect(readLogoData(graph.getNode(sameName.id))?.asset?.imageHash).toBe('new-hash')
    expect(readLogoData(graph.getNode(sameNameOnOtherPage.id))?.asset?.imageHash).toBe('new-hash')
    expect(readLogoData(graph.getNode(otherName.id))?.asset?.imageHash).toBe('old-hash')
    expect(readLogoData(graph.getNode(sameName.id))?.safePadding).toBe(28)
    expect(readLogoData(graph.getNode(sameName.id))?.bridgeLogo).toEqual({
      visible: false,
      scale: 0.5,
      offset: 88
    })
    expect((graph.getNode(sameName.id)?.fills[0] as Fill | undefined)?.horizontalAlignment).toBe('END')
  })

  test('updates only the selected logo when name linking is disabled', () => {
    const graph = makeSceneGraph()
    const pageId = firstPageId(graph)
    const source = createLogoNode(graph, pageId, 'LOGO 一', { linkedByName: false })
    const sameName = createLogoNode(graph, pageId, 'LOGO 一')

    const changedIds = applyLogoImageToNamedLinkedLogos(graph, source.id, {
      fill: imageFill('new-hash'),
      asset: { imageHash: 'new-hash', name: 'new.png' }
    })

    expect(changedIds).toEqual([source.id])
    expect(readLogoData(graph.getNode(source.id))?.asset?.imageHash).toBe('new-hash')
    expect(readLogoData(graph.getNode(sameName.id))?.asset?.imageHash).toBe('old-hash')
  })

  test('auto-matching can update every linked logo across the file regardless of layer name', () => {
    const graph = makeSceneGraph()
    const pageId = firstPageId(graph)
    const secondPage = graph.addPage('Page 2')
    const first = createLogoNode(graph, pageId, 'LOGO 一', { linkedByName: true })
    const second = createLogoNode(graph, secondPage.id, 'LOGO 二', { linkedByName: true })
    const disabled = createLogoNode(graph, secondPage.id, 'LOGO 三', { linkedByName: false })

    const changedIds = applyLogoImageToLinkedLogos(graph, {
      fill: imageFill('school-hash'),
      asset: { imageHash: 'school-hash', name: 'school.png' }
    })

    expect(changedIds).toEqual([first.id, second.id])
    expect(readLogoData(graph.getNode(first.id))?.asset?.imageHash).toBe('school-hash')
    expect(readLogoData(graph.getNode(second.id))?.asset?.imageHash).toBe('school-hash')
    expect(readLogoData(graph.getNode(disabled.id))?.asset?.imageHash).toBe('old-hash')
  })
})
