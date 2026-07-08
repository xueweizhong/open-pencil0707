import { describe, expect, test } from 'bun:test'

import type { Fill, SceneNode } from '@open-pencil/scene-graph'

import {
  findSchoolNameTextValue,
  matchLogoAssetForSchoolName,
  shouldUseTextNodeAsSchoolNameField
} from '@/app/gaotuya-tools/logo-auto-match'
import {
  GAOTUYA_LOGO_KEY,
  defaultLogoData,
  readLogoData,
  upsertGaotuyaPluginData
} from '@/app/gaotuya-tools/metadata'
import type { LocalLogoAsset } from '@/app/gaotuya-tools/logo-library'
import { firstPageId, makeSceneGraph } from '#tests/helpers/scene'

function createText(graph: ReturnType<typeof makeSceneGraph>, parentId: string, name: string, text: string) {
  return graph.createNode('TEXT', parentId, {
    name,
    text,
    width: 200,
    height: 24
  })
}

function imageFill(hash: string): Fill {
  return {
    type: 'IMAGE',
    imageHash: hash,
    imageScaleMode: 'FIT',
    color: { r: 0, g: 0, b: 0, a: 0 },
    opacity: 1,
    visible: true
  }
}

function createLogo(graph: ReturnType<typeof makeSceneGraph>, parentId: string, name: string, linkedByName = true): SceneNode {
  return graph.createNode('FRAME', parentId, {
    name,
    width: 120,
    height: 48,
    fills: [imageFill('old-hash')],
    pluginData: upsertGaotuyaPluginData([], GAOTUYA_LOGO_KEY, {
      ...defaultLogoData(),
      linkedByName,
      asset: { imageHash: 'old-hash', name: 'old.png' }
    })
  })
}

describe('gaotuya logo auto match', () => {
  test('uses only text nodes whose layer name is a school-name field', () => {
    const graph = makeSceneGraph()
    const pageId = firstPageId(graph)
    createText(graph, pageId, '标题', '阿坝师范学院')
    createText(graph, pageId, '学校名称', '四川大学')

    expect(findSchoolNameTextValue(graph)).toBe('四川大学')
  })

  test('finds school-name fields across the whole file', () => {
    const graph = makeSceneGraph()
    const secondPage = graph.addPage('物料 2')
    createText(graph, secondPage.id, '院校名称', '阿坝师范学院')

    expect(findSchoolNameTextValue(graph)).toBe('阿坝师范学院')
  })

  test('does not treat arbitrary text content as a school-name field', () => {
    const graph = makeSceneGraph()
    const pageId = firstPageId(graph)
    createText(graph, pageId, '正文', '阿坝师范学院')

    expect(findSchoolNameTextValue(graph)).toBe('')
  })

  test('matches logo assets by display name or file name', () => {
    const assets: LocalLogoAsset[] = [
      { relativePath: 'logos/四川大学.png', displayName: '四川大学' },
      { relativePath: 'logos/阿坝师范学院.svg', displayName: '' }
    ]

    expect(matchLogoAssetForSchoolName('阿坝师范学院', assets)?.relativePath).toBe('logos/阿坝师范学院.svg')
    expect(matchLogoAssetForSchoolName('四川大学', assets)?.relativePath).toBe('logos/四川大学.png')
  })

  test('identifies supported school-name field layers', () => {
    expect(shouldUseTextNodeAsSchoolNameField({ type: 'TEXT', name: '学校名称' } as SceneNode)).toBe(true)
    expect(shouldUseTextNodeAsSchoolNameField({ type: 'TEXT', name: '标题' } as SceneNode)).toBe(false)
  })

  test('auto-match fixture keeps linked logo metadata readable', () => {
    const graph = makeSceneGraph()
    const pageId = firstPageId(graph)
    const logo = createLogo(graph, pageId, 'LOGO 一')

    expect(readLogoData(logo)?.linkedByName).toBe(true)
  })
})
