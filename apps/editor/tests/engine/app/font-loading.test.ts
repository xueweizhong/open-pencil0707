import { describe, expect, test } from 'bun:test'

import { fontManager, type FontFallbackScript } from '@open-pencil/core/text'
import { SceneGraph } from '@open-pencil/scene-graph'

import { ensureCurrentPageFonts, ensureGraphFonts } from '@/app/editor/fonts'
import { createEditorStore } from '@/app/editor/session'

import { expectDefined } from '#tests/helpers/assert'
import { repoPath } from '#tests/helpers/paths'

describe('app font loading', () => {
  test('ensureGraphFonts loads fallback packs when loaded primary font misses CJK glyphs', async () => {
    const fontData = await Bun.file(
      repoPath('tests/fixtures/fonts/NotoNaskhArabic-Regular.ttf')
    ).arrayBuffer()
    fontManager.markLoaded('Noto Naskh Arabic', 'Regular', fontData)

    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const text = graph.createNode('TEXT', page.id, {
      text: '你好世界',
      fontFamily: 'Noto Naskh Arabic',
      fontSize: 32,
      textPicture: new Uint8Array([1, 2, 3])
    })

    const originalEnsureFallbackPack = fontManager.ensureFallbackPack.bind(fontManager)
    let requestedScripts: FontFallbackScript[] = []
    fontManager.ensureFallbackPack = async (scripts = ['cjk', 'arabic']) => {
      requestedScripts = [...scripts]
      return { cjk: ['Regression CJK Fallback'], arabic: [] }
    }

    try {
      const changed = await ensureGraphFonts(graph, [text.id])

      expect(changed).toBe(true)
      expect(requestedScripts).toEqual(['cjk-sc'])
      expect(expectDefined(graph.getNode(text.id), 'text node').textPicture).toBeNull()
    } finally {
      fontManager.ensureFallbackPack = originalEnsureFallbackPack
    }
  })

  test('ensureCurrentPageFonts clears stale imported text pictures and requests a repaint', async () => {
    const fontData = await Bun.file(
      repoPath('tests/fixtures/fonts/NotoNaskhArabic-Regular.ttf')
    ).arrayBuffer()
    fontManager.markLoaded('Noto Naskh Arabic', 'Regular', fontData)

    const store = createEditorStore()
    const page = store.graph.getPages()[0]
    const text = store.graph.createNode('TEXT', page.id, {
      text: '打开文件后的中文',
      fontFamily: 'Noto Naskh Arabic',
      fontSize: 32,
      textPicture: new Uint8Array([1, 2, 3])
    })

    const originalEnsureFallbackPack = fontManager.ensureFallbackPack.bind(fontManager)
    const originalRequestRender = store.requestRender
    let renderRequests = 0

    fontManager.ensureFallbackPack = async () => ({ 'cjk-sc': ['Regression CJK Fallback'] })
    store.requestRender = () => {
      renderRequests += 1
    }

    try {
      const changed = await ensureCurrentPageFonts(store)

      expect(changed).toBe(true)
      expect(expectDefined(store.graph.getNode(text.id), 'text node').textPicture).toBeNull()
      expect(renderRequests).toBe(1)
    } finally {
      fontManager.ensureFallbackPack = originalEnsureFallbackPack
      store.requestRender = originalRequestRender
    }
  })
})
