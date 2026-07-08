import { describe, expect, test } from 'bun:test'

import { DEFAULT_FONT_FAMILY } from '@open-pencil/core/constants'
import { SceneGraph } from '@open-pencil/scene-graph'

import { createEditorStore } from '@/app/editor/session'

function createGraphWithInterText(): SceneGraph {
  const graph = new SceneGraph()
  const page = graph.getPages()[0]
  graph.createNode('TEXT', page.id, {
    text: '旧默认字体',
    fontFamily: 'Inter'
  })
  return graph
}

describe('editor store font migration', () => {
  test('migrates initial graphs from workbench/tab open path', () => {
    const store = createEditorStore(createGraphWithInterText())
    const text = [...store.graph.getAllNodes()].find((node) => node.type === 'TEXT')

    expect(text?.fontFamily).toBe(DEFAULT_FONT_FAMILY)
  })

  test('migrates replacement graphs from direct replaceGraph path', () => {
    const store = createEditorStore()

    store.replaceGraph(createGraphWithInterText())
    const text = [...store.graph.getAllNodes()].find((node) => node.type === 'TEXT')

    expect(text?.fontFamily).toBe(DEFAULT_FONT_FAMILY)
  })
})
