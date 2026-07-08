import type { Editor } from '@open-pencil/core/editor'
import { hitTestLinearGradientHandle } from '@open-pencil/core/canvas'
import { getAbsoluteRotation } from '@open-pencil/scene-graph/coordinate'

import {
  buildResizeCursor,
  cornerRotationCursor,
  getHitHandleByMatrix,
  hitTestCornerRotationByMatrix
} from '#vue/shared/input/geometry'
import { getNodeEditState } from '#vue/shared/input/node-edit'
import type { HitTestFns } from '#vue/shared/input/select'

function getResizeCursorForSelection(cx: number, cy: number, editor: Editor): string | null {
  for (const id of editor.state.selectedIds) {
    const node = editor.graph.getNode(id)
    if (!node) continue

    const handleHit = getHitHandleByMatrix(cx, cy, node, editor.graph, editor.renderer?.zoom ?? 1)
    if (handleHit?.handle) return buildResizeCursor(handleHit.rotation)
  }
  return null
}

function getGradientCursorForSelection(cx: number, cy: number, editor: Editor): string | null {
  if (editor.state.selectedIds.size !== 1) return null

  const id = [...editor.state.selectedIds][0]
  const node = editor.graph.getNode(id)
  if (!node) return null

  const hit = hitTestLinearGradientHandle(cx, cy, node, editor.graph, editor.renderer?.zoom ?? 1)
  return hit ? 'grab' : null
}

function getRotationCursorForSelection(cx: number, cy: number, editor: Editor): string | null {
  if (editor.state.selectedIds.size !== 1) return null

  const id = [...editor.state.selectedIds][0]
  const node = editor.graph.getNode(id)
  if (!node) return null

  const corner = hitTestCornerRotationByMatrix(
    cx,
    cy,
    node,
    editor.graph,
    editor.renderer?.zoom ?? 1
  )
  if (!corner) return null

  const absoluteRotation = getAbsoluteRotation(node, editor.graph)
  return cornerRotationCursor(corner, absoluteRotation)
}

function updateHoveredNode(
  cx: number,
  cy: number,
  editor: Editor,
  fns: Pick<
    HitTestFns,
    'hitTestInScope' | 'hitTestSectionTitle' | 'hitTestComponentLabel' | 'hitTestFrameTitle'
  >
) {
  const hit =
    fns.hitTestFrameTitle(cx, cy) ??
    fns.hitTestSectionTitle(cx, cy) ??
    fns.hitTestComponentLabel(cx, cy) ??
    fns.hitTestInScope(cx, cy, false)
  const editNodeId = getNodeEditState(editor)?.nodeId
  editor.setHoveredNode(
    hit && !editor.state.selectedIds.has(hit.id) && hit.id !== editNodeId ? hit.id : null
  )
}

export function updateHoverCursor(
  cx: number,
  cy: number,
  editor: Editor,
  fns: Pick<
    HitTestFns,
    'hitTestInScope' | 'hitTestSectionTitle' | 'hitTestComponentLabel' | 'hitTestFrameTitle'
  >
): string | null {
  if (getNodeEditState(editor)) {
    editor.setHoveredNode(null)
    return null
  }

  const cursor =
    getGradientCursorForSelection(cx, cy, editor) ??
    getResizeCursorForSelection(cx, cy, editor) ??
    getRotationCursorForSelection(cx, cy, editor)
  updateHoveredNode(cx, cy, editor, fns)
  return cursor
}
