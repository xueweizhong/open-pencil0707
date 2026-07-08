import { describe, expect, test } from 'bun:test'

import { createEditor } from '@open-pencil/core/editor'
import { computeLayout } from '@open-pencil/core/layout'

import { clearAutoLayoutReorderPreview } from '#vue/shared/input/auto-layout'
import { handleMoveMove, handleMoveUp, MOVE_DRAG_START_THRESHOLD_PX } from '#vue/shared/input/move'
import { createSelectionMoveDrag } from '#vue/shared/input/select/move'
import type { DragMove } from '#vue/shared/input/types'

function setupMoveDrag(): {
  editor: ReturnType<typeof createEditor>
  drag: DragMove
  nodeId: string
} {
  const editor = createEditor()
  const pageId = editor.state.currentPageId
  const node = editor.graph.createNode('RECTANGLE', pageId, {
    name: 'Box',
    x: 10,
    y: 20,
    width: 100,
    height: 80
  })
  editor.select([node.id])
  const drag = createSelectionMoveDrag(10, 20, 100, 200, editor, false)
  if (drag.type !== 'move') throw new Error('Expected move drag')
  return { editor, drag, nodeId: node.id }
}

describe('selection move drag threshold', () => {
  test('does not move selected nodes for click jitter below threshold', () => {
    const { editor, drag, nodeId } = setupMoveDrag()

    handleMoveMove(drag, 11, 21, 100 + MOVE_DRAG_START_THRESHOLD_PX - 1, 200, editor)
    handleMoveUp(drag, editor)

    const node = editor.graph.getNode(nodeId)
    expect(node?.x).toBe(10)
    expect(node?.y).toBe(20)
    expect(drag.dragStarted).toBe(false)
  })

  test('moves selected nodes once pointer movement exceeds threshold', () => {
    const { editor, drag, nodeId } = setupMoveDrag()

    handleMoveMove(drag, 16, 27, 100 + MOVE_DRAG_START_THRESHOLD_PX + 1, 200, editor)
    handleMoveUp(drag, editor)

    const node = editor.graph.getNode(nodeId)
    expect(node?.x).toBe(16)
    expect(node?.y).toBe(27)
    expect(drag.dragStarted).toBe(true)
  })

  test('commits the snapped preview position on mouse up', () => {
    const { editor, drag, nodeId } = setupMoveDrag()
    const pageId = editor.state.currentPageId
    editor.graph.createNode('RECTANGLE', pageId, {
      name: 'Snap target',
      x: 100,
      y: 20,
      width: 100,
      height: 80
    })

    handleMoveMove(drag, 102, 20, 100 + MOVE_DRAG_START_THRESHOLD_PX + 1, 200, editor)
    expect(editor.graph.getNode(nodeId)?.x).toBe(100)

    handleMoveUp(drag, editor)

    const node = editor.graph.getNode(nodeId)
    expect(node?.x).toBe(100)
    expect(node?.y).toBe(20)
  })

  test('removes duplicate created for alt-click without movement', () => {
    const editor = createEditor()
    const pageId = editor.state.currentPageId
    const node = editor.graph.createNode('RECTANGLE', pageId, {
      name: 'Box',
      x: 10,
      y: 20,
      width: 100,
      height: 80
    })
    editor.select([node.id])

    const drag = createSelectionMoveDrag(10, 20, 100, 200, editor, true)
    if (drag.type !== 'move') throw new Error('Expected move drag')
    expect(editor.graph.getChildren(pageId)).toHaveLength(2)

    handleMoveUp(drag, editor)

    expect(editor.graph.getChildren(pageId).map((child) => child.id)).toEqual([node.id])
    expect([...editor.state.selectedIds]).toEqual([node.id])
  })

  test('previews auto-layout reorder so siblings make room while dragging', () => {
    const editor = createEditor()
    const pageId = editor.state.currentPageId
    const frame = editor.graph.createNode('FRAME', pageId, {
      name: 'Row',
      x: 100,
      y: 100,
      width: 220,
      height: 60,
      layoutMode: 'HORIZONTAL',
      primaryAxisSizing: 'FIXED',
      counterAxisSizing: 'FIXED',
      paddingTop: 10,
      paddingRight: 10,
      paddingBottom: 10,
      paddingLeft: 10,
      itemSpacing: 10
    })
    const first = editor.graph.createNode('RECTANGLE', frame.id, {
      name: 'A',
      width: 20,
      height: 20
    })
    const second = editor.graph.createNode('RECTANGLE', frame.id, {
      name: 'B',
      width: 20,
      height: 20
    })
    const third = editor.graph.createNode('RECTANGLE', frame.id, {
      name: 'C',
      width: 20,
      height: 20
    })
    computeLayout(editor.graph, frame.id)

    editor.select([first.id])
    const drag = createSelectionMoveDrag(120, 120, 120, 120, editor, false)
    if (drag.type !== 'move') throw new Error('Expected move drag')

    handleMoveMove(drag, 200, 120, 124, 120, editor)

    expect(editor.graph.getNode(frame.id)?.childIds).toEqual([second.id, third.id])
    expect(editor.graph.getNode(second.id)?.x).toBe(10)
    expect(editor.graph.getNode(third.id)?.x).toBe(40)

    clearAutoLayoutReorderPreview(drag, editor)

    expect(editor.graph.getNode(frame.id)?.childIds).toEqual([first.id, second.id, third.id])
    expect(editor.graph.getNode(first.id)?.parentId).toBe(frame.id)
  })
})
