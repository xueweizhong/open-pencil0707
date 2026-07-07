import type { Editor } from '@open-pencil/core/editor'
import type { SceneNode } from '@open-pencil/scene-graph'
import {
  computeBounds,
  computeSmartSpacingOverlay,
  getAbsolutePositionFull
} from '@open-pencil/scene-graph'
import type { Rect } from '@open-pencil/scene-graph/primitives'

function nodeBounds(node: SceneNode, editor: Editor): Rect {
  const bounds = getAbsolutePositionFull(node, editor.graph)
  return {
    x: bounds.boundX,
    y: bounds.boundY,
    width: bounds.width,
    height: bounds.height
  }
}

function selectedBounds(editor: Editor): Rect | null {
  const bounds: Rect[] = []
  for (const id of editor.state.selectedIds) {
    const node = editor.graph.getNode(id)
    if (node) bounds.push(nodeBounds(node, editor))
  }
  return bounds.length > 0 ? computeBounds(bounds) : null
}

export function updateSmartSpacingOverlay(editor: Editor) {
  const hoveredId = editor.state.hoveredNodeId
  if (
    !hoveredId ||
    editor.state.selectedIds.size === 0 ||
    editor.state.selectedIds.has(hoveredId)
  ) {
    editor.setSmartSpacingOverlay(null)
    return
  }

  const hover = editor.graph.getNode(hoveredId)
  const source = selectedBounds(editor)
  const target = hover ? nodeBounds(hover, editor) : null
  if (!source || !target) {
    editor.setSmartSpacingOverlay(null)
    return
  }

  const overlay = computeSmartSpacingOverlay(source, target)
  editor.setSmartSpacingOverlay(overlay.measurements.length > 0 ? overlay : null)
}
