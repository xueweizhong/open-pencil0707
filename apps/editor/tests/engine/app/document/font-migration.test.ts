import { describe, expect, test } from 'bun:test'

import { DEFAULT_FONT_FAMILY } from '@open-pencil/core/constants'
import { SceneGraph } from '@open-pencil/scene-graph'

import { migrateLegacyDefaultFonts } from '@/app/document/io/font-migration'

describe('migrateLegacyDefaultFonts', () => {
  test('migrates legacy Inter text nodes to the current default font', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const text = graph.createNode('TEXT', page.id, {
      parentId: page.id,
      text: '旧默认字体',
      fontFamily: 'Inter',
      textPicture: 'stale-picture',
      figmaDerivedLayout: { width: 64, height: 20 },
      figmaDerivedTextGlyphs: [
        {
          commandsBlob: new Uint8Array([1, 2, 3]),
          x: 0,
          y: 12,
          fontSize: 12
        }
      ],
      styleRuns: [
        {
          start: 0,
          end: 2,
          style: { fontFamily: 'Inter', fontWeight: 700 }
        }
      ],
      source: {
        format: 'fig',
        id: '1:1',
        orderKey: null,
        fig: {
          rawSize: null,
          rawTransform: null,
          rawNodeFields: {
            derivedTextData: {
              glyphs: [],
              baselines: [],
              fontMetaData: []
            }
          },
          layout: null,
          symbolOverrides: [],
          componentPropAssignments: [],
          derivedSymbolData: [],
          derivedSymbolDataLayoutVersion: null,
          uniformScaleFactor: null
        }
      }
    })

    const changed = migrateLegacyDefaultFonts(graph)

    expect(changed).toBe(true)
    expect(text.fontFamily).toBe(DEFAULT_FONT_FAMILY)
    expect(text.styleRuns[0]?.style.fontFamily).toBe(DEFAULT_FONT_FAMILY)
    expect(text.textPicture).toBeNull()
    expect(text.figmaDerivedLayout).toBeNull()
    expect(text.figmaDerivedTextGlyphs).toBeNull()
    expect(text.source.fig.rawNodeFields.derivedTextData).toBeUndefined()
  })

  test('keeps explicitly selected non-legacy fonts unchanged', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const text = graph.createNode('TEXT', page.id, {
      parentId: page.id,
      text: '品牌字体',
      fontFamily: 'Alibaba PuHuiTi 3.0'
    })

    const changed = migrateLegacyDefaultFonts(graph)

    expect(changed).toBe(false)
    expect(text.fontFamily).toBe('Alibaba PuHuiTi 3.0')
  })
})
