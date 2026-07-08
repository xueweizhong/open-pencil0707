import { describe, expect, test } from 'bun:test'

import { fontManager, textNeededFallbackScripts } from '@open-pencil/core/text'
import { SceneGraph } from '@open-pencil/scene-graph'

import { repoPath } from '#tests/helpers/paths'

async function loadArabicPrimaryFont() {
  const data = await Bun.file(repoPath('tests/fixtures/fonts/NotoNaskhArabic-Regular.ttf')).arrayBuffer()
  fontManager.markLoaded('Noto Naskh Arabic', 'Regular', data)
}

function textNode(text: string) {
  const graph = new SceneGraph()
  const page = graph.getPages()[0]
  return graph.createNode('TEXT', page.id, {
    text,
    fontFamily: 'Noto Naskh Arabic',
    fontWeight: 400,
    fontSize: 16
  })
}

describe('text fallback coverage', () => {
  test('requests CJK fallback when primary font coverage is unknown', () => {
    expect(textNeededFallbackScripts(textNode('未加载中文'))).toEqual(['cjk-sc'])
  })

  test('selects simplified Chinese fallback script for missing ideographs', async () => {
    await loadArabicPrimaryFont()

    expect(textNeededFallbackScripts(textNode('你好'))).toEqual(['cjk-sc'])
  })

  test('selects traditional Chinese fallback script for traditional-only ideographs', async () => {
    await loadArabicPrimaryFont()

    expect(textNeededFallbackScripts(textNode('繁體'))).toEqual(['cjk-tc'])
  })

  test('selects Japanese fallback script for kana', async () => {
    await loadArabicPrimaryFont()

    expect(textNeededFallbackScripts(textNode('こんにちは'))).toEqual(['cjk-jp'])
  })

  test('selects Korean fallback script for Hangul', async () => {
    await loadArabicPrimaryFont()

    expect(textNeededFallbackScripts(textNode('환경설정'))).toEqual(['cjk-kr'])
  })
})
