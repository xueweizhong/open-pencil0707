import {
  copyFills,
  hitTestLinearGradientHandle,
  updateLinearGradientTransformFromWorldPoint
} from '@open-pencil/core/canvas'
import type { Editor } from '@open-pencil/core/editor'

import type { DragLinearGradient } from '#vue/shared/input/types'

export function tryStartLinearGradientDrag(
  cx: number,
  cy: number,
  editor: Editor
): DragLinearGradient | null {
  if (editor.state.selectedIds.size !== 1) return null
  const nodeId = [...editor.state.selectedIds][0]
  const node = editor.graph.getNode(nodeId)
  if (!node) return null

  const hit = hitTestLinearGradientHandle(cx, cy, node, editor.graph, editor.state.zoom)
  if (!hit) return null

  return {
    type: 'linear-gradient',
    nodeId,
    fillIndex: hit.fillIndex,
    handle: hit.handle,
    originalFills: copyFills(node.fills)
  }
}

export function handleLinearGradientMove(
  drag: DragLinearGradient,
  cx: number,
  cy: number,
  editor: Editor
): void {
  const node = editor.graph.getNode(drag.nodeId)
  if (!node) return

  const fill = updateLinearGradientTransformFromWorldPoint(
    node,
    editor.graph,
    drag.fillIndex,
    drag.handle,
    { x: cx, y: cy }
  )
  if (!fill) return

  const fills = copyFills(node.fills)
  fills[drag.fillIndex] = fill
  editor.updateNode(drag.nodeId, { fills })
  editor.requestRepaint()
}

export function commitLinearGradientDrag(drag: DragLinearGradient, editor: Editor): void {
  const node = editor.graph.getNode(drag.nodeId)
  if (!node) return

  const finalFills = copyFills(node.fills)
  editor.updateNode(drag.nodeId, { fills: copyFills(drag.originalFills) })
  editor.updateNodeWithUndo(drag.nodeId, { fills: finalFills }, 'Update gradient')
}
