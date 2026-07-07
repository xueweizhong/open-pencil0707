import { describe, expect, test } from 'bun:test'
import { ref } from 'vue'

import { SceneGraph } from '@open-pencil/scene-graph'
import { createEditorStore } from '@/app/editor/session'
import { createKeyboardActions } from '@/app/shell/keyboard/actions'

function makeGeometryBlob(ops: Array<{ cmd: number; floats?: number[] }>): Uint8Array {
  let size = 0
  for (const op of ops) size += 1 + (op.floats?.length ?? 0) * 4
  const buf = new ArrayBuffer(size)
  const view = new DataView(buf)
  let offset = 0
  for (const op of ops) {
    view.setUint8(offset, op.cmd)
    offset += 1
    for (const value of op.floats ?? []) {
      view.setFloat32(offset, value, true)
      offset += 4
    }
  }
  return new Uint8Array(buf)
}

function rectangleGeometryBlob(x: number, y: number, width: number, height: number): Uint8Array {
  return makeGeometryBlob([
    { cmd: 1, floats: [x, y] },
    { cmd: 2, floats: [x + width, y] },
    { cmd: 2, floats: [x + width, y + height] },
    { cmd: 2, floats: [x, y + height] },
    { cmd: 0 }
  ])
}

describe('vector edit', () => {
  test('enters node edit mode for imported vectors backed by fill geometry', () => {
    const store = createEditorStore()
    const vector = store.graph.createNode('VECTOR', store.state.currentPageId, {
      x: 10,
      y: 20,
      width: 100,
      height: 80,
      vectorNetwork: null,
      fillGeometry: [{ commandsBlob: rectangleGeometryBlob(0, 0, 100, 80), windingRule: 'NONZERO' }],
      strokeGeometry: []
    })

    store.enterNodeEditMode(vector.id)

    expect(store.state.nodeEditState?.nodeId).toBe(vector.id)
    expect(store.state.nodeEditState?.vertices).toHaveLength(4)
    expect(store.graph.getNode(vector.id)?.vectorNetwork?.vertices).toHaveLength(4)
    expect(store.graph.getNode(vector.id)?.fillGeometry).toHaveLength(0)
  })

  test('enters node edit mode for imported vectors backed by stroke geometry', () => {
    const store = createEditorStore()
    const vector = store.graph.createNode('VECTOR', store.state.currentPageId, {
      x: 10,
      y: 20,
      width: 100,
      height: 80,
      vectorNetwork: null,
      fillGeometry: [],
      strokeGeometry: [
        { commandsBlob: rectangleGeometryBlob(0, 0, 100, 80), windingRule: 'NONZERO' }
      ]
    })

    store.enterNodeEditMode(vector.id)

    expect(store.state.nodeEditState?.nodeId).toBe(vector.id)
    expect(store.state.nodeEditState?.vertices).toHaveLength(4)
    expect(store.graph.getNode(vector.id)?.vectorNetwork?.vertices).toHaveLength(4)
    expect(store.graph.getNode(vector.id)?.strokeGeometry).toHaveLength(0)
  })

  test('enter key opens point editing for a selected vector', () => {
    const store = createEditorStore()
    const vector = store.graph.createNode('VECTOR', store.state.currentPageId, {
      x: 10,
      y: 20,
      width: 100,
      height: 80,
      fillGeometry: [{ commandsBlob: rectangleGeometryBlob(0, 0, 100, 80), windingRule: 'NONZERO' }]
    })
    store.select([vector.id])
    const actions = createKeyboardActions({
      store,
      activeTab: ref('design'),
      isMobile: ref(false),
      runCommand: () => undefined
    })

    actions.confirmOrEnterText()

    expect(store.state.nodeEditState?.nodeId).toBe(vector.id)
  })

  test('uses the current graph after opening a file replaces the initial graph', () => {
    const store = createEditorStore()
    const importedGraph = new SceneGraph()
    const page = importedGraph.getPages()[0]
    const vector = importedGraph.createNode('VECTOR', page.id, {
      x: 10,
      y: 20,
      width: 100,
      height: 80,
      vectorNetwork: {
        vertices: [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
          { x: 100, y: 80 },
          { x: 0, y: 80 }
        ],
        segments: [
          { start: 0, end: 1, tangentStart: { x: 0, y: 0 }, tangentEnd: { x: 0, y: 0 } },
          { start: 1, end: 2, tangentStart: { x: 0, y: 0 }, tangentEnd: { x: 0, y: 0 } },
          { start: 2, end: 3, tangentStart: { x: 0, y: 0 }, tangentEnd: { x: 0, y: 0 } },
          { start: 3, end: 0, tangentStart: { x: 0, y: 0 }, tangentEnd: { x: 0, y: 0 } }
        ],
        regions: [{ windingRule: 'NONZERO', loops: [[0, 1, 2, 3]] }]
      }
    })

    store.replaceGraph(importedGraph)
    store.select([vector.id])
    store.enterNodeEditMode(vector.id)

    expect(store.state.nodeEditState?.nodeId).toBe(vector.id)
    expect(store.state.nodeEditState?.vertices).toHaveLength(4)
  })
})
