import type { Editor } from '@open-pencil/core/editor'
import { computeLayout } from '@open-pencil/core/layout'
import { resolveNodeLayoutDirection } from '@open-pencil/core/text'
import type { SceneNode } from '@open-pencil/scene-graph'
import type { Vector } from '@open-pencil/scene-graph/primitives'

import type { DragMove } from '#vue/shared/input/types'

function resolveLayoutDirection(parent: SceneNode, editor: Editor): 'LTR' | 'RTL' {
  const ancestor = parent.parentId ? editor.graph.getNode(parent.parentId) : null
  const inheritedDirection = ancestor ? resolveLayoutDirection(ancestor, editor) : 'LTR'
  return resolveNodeLayoutDirection(parent, inheritedDirection)
}

function isRtlRow(parent: SceneNode, isRow: boolean, editor: Editor) {
  return isRow && resolveLayoutDirection(parent, editor) === 'RTL'
}

export function computeIndicatorPosition(
  children: SceneNode[],
  insertIndex: number,
  parent: SceneNode,
  parentAbs: Vector,
  isRow: boolean,
  editor: Editor
): number {
  const rtlRow = isRtlRow(parent, isRow, editor)

  if (children.length === 0) {
    if (isRow) {
      return rtlRow
        ? parentAbs.x + parent.width - parent.paddingRight
        : parentAbs.x + parent.paddingLeft
    }
    return parentAbs.y + parent.paddingTop
  }
  if (insertIndex === 0) {
    const firstAbs = editor.graph.getAbsolutePosition(children[0].id)
    if (isRow) {
      return rtlRow
        ? firstAbs.x + children[0].width + parent.itemSpacing / 2
        : firstAbs.x - parent.itemSpacing / 2
    }
    return firstAbs.y - parent.itemSpacing / 2
  }
  if (insertIndex >= children.length) {
    const last = children[children.length - 1]
    const lastAbs = editor.graph.getAbsolutePosition(last.id)
    if (isRow) {
      return rtlRow
        ? lastAbs.x - parent.itemSpacing / 2
        : lastAbs.x + last.width + parent.itemSpacing / 2
    }
    return lastAbs.y + last.height + parent.itemSpacing / 2
  }
  const prev = children[insertIndex - 1]
  const next = children[insertIndex]
  const prevAbs = editor.graph.getAbsolutePosition(prev.id)
  const nextAbs = editor.graph.getAbsolutePosition(next.id)
  if (isRow) {
    return rtlRow
      ? (prevAbs.x + nextAbs.x + next.width) / 2
      : (prevAbs.x + prev.width + nextAbs.x) / 2
  }
  return (prevAbs.y + prev.height + nextAbs.y) / 2
}

export function filteredToRealIndex(
  parentId: string,
  insertIndex: number,
  editor: Editor,
  movingIds = editor.state.selectedIds
): number {
  const allChildren = editor.graph.getChildren(parentId)
  let realIndex = 0
  let filteredCount = 0
  for (const child of allChildren) {
    if (movingIds.has(child.id)) continue
    if (child.layoutPositioning === 'ABSOLUTE') {
      realIndex++
      continue
    }
    if (filteredCount === insertIndex) break
    filteredCount++
    realIndex++
  }
  return realIndex
}

export function computeAutoLayoutIndicatorForFrame(
  parent: SceneNode,
  cx: number,
  cy: number,
  editor: Editor,
  movingIds = editor.state.selectedIds
) {
  const children = editor.graph
    .getChildren(parent.id)
    .filter((c) => c.layoutPositioning !== 'ABSOLUTE' && !movingIds.has(c.id))

  const parentAbs = editor.graph.getAbsolutePosition(parent.id)
  const isRow = parent.layoutMode === 'HORIZONTAL'
  const rtlRow = isRtlRow(parent, isRow, editor)

  let insertIndex = children.length
  for (let i = 0; i < children.length; i++) {
    const childAbs = editor.graph.getAbsolutePosition(children[i].id)
    const mid = isRow ? childAbs.x + children[i].width / 2 : childAbs.y + children[i].height / 2
    const cursor = isRow ? cx : cy
    const shouldInsertBefore = rtlRow ? cursor > mid : cursor < mid
    if (shouldInsertBefore) {
      insertIndex = i
      break
    }
  }

  const realIndex = filteredToRealIndex(parent.id, insertIndex, editor, movingIds)
  if (movingIds.size === 1) {
    const movingId = [...movingIds][0]
    const movingNode = editor.graph.getNode(movingId)
    const currentIndex = parent.childIds.indexOf(movingId)
    if (movingNode?.parentId === parent.id && realIndex === currentIndex) {
      editor.setLayoutInsertIndicator(null)
      return
    }
  }

  const indicatorPos = computeIndicatorPosition(
    children,
    insertIndex,
    parent,
    parentAbs,
    isRow,
    editor
  )
  const crossStart = isRow ? parentAbs.y + parent.paddingTop : parentAbs.x + parent.paddingLeft
  const crossLength = isRow
    ? parent.height - parent.paddingTop - parent.paddingBottom
    : parent.width - parent.paddingLeft - parent.paddingRight

  editor.setLayoutInsertIndicator({
    parentId: parent.id,
    index: realIndex,
    x: isRow ? indicatorPos : crossStart,
    y: isRow ? crossStart : indicatorPos,
    length: crossLength,
    direction: isRow ? 'VERTICAL' : 'HORIZONTAL'
  })
}

export function computeAutoLayoutIndicator(d: DragMove, cx: number, cy: number, editor: Editor) {
  if (!d.autoLayoutParentId) return
  const parent = editor.graph.getNode(d.autoLayoutParentId)
  if (!parent || parent.layoutMode === 'NONE') return
  computeAutoLayoutIndicatorForFrame(parent, cx, cy, editor, new Set(d.originals.keys()))
}

function restoreOriginalDragPositions(d: DragMove, editor: Editor) {
  for (const [id, original] of d.originals) {
    editor.graph.updateNodePreview(id, {
      parentId: original.parentId,
      x: original.x,
      y: original.y
    })
  }
}

function restoreAutoLayoutPreview(d: DragMove, editor: Editor) {
  const preview = d.autoLayoutPreview
  if (!preview) return

  d.autoLayoutPreview = undefined
  editor.graph.runPreviewUpdates(() => {
    for (const { parentId, childIds } of preview.parentChildIds) {
      const parent = editor.graph.getNode(parentId)
      if (!parent) continue
      editor.graph.updateNodePreview(parentId, { childIds })
    }
    restoreOriginalDragPositions(d, editor)
    for (const { parentId } of preview.parentChildIds) {
      const parent = editor.graph.getNode(parentId)
      if (parent?.layoutMode !== 'NONE') {
        computeLayout(editor.graph, parentId)
      }
    }
  })
}

function previewKey(parentId: string, index: number, movingIds: string[]) {
  return `${parentId}:${index}:${movingIds.join(',')}`
}

export function clearAutoLayoutReorderPreview(d: DragMove, editor: Editor) {
  if (!d.autoLayoutPreview) return
  restoreAutoLayoutPreview(d, editor)
  editor.requestRepaint()
}

export function applyAutoLayoutReorderPreview(d: DragMove, editor: Editor) {
  const indicator = editor.state.layoutInsertIndicator
  if (!indicator) {
    clearAutoLayoutReorderPreview(d, editor)
    return
  }

  const parent = editor.graph.getNode(indicator.parentId)
  if (!parent || parent.layoutMode === 'NONE') {
    clearAutoLayoutReorderPreview(d, editor)
    return
  }

  const movingIds = [...d.originals.keys()].filter((id) => editor.graph.getNode(id))
  if (movingIds.length === 0) {
    clearAutoLayoutReorderPreview(d, editor)
    return
  }

  const nextKey = previewKey(parent.id, indicator.index, movingIds)
  if (d.autoLayoutPreview?.key === nextKey) return

  restoreAutoLayoutPreview(d, editor)

  const originalChildIds = [...parent.childIds]
  const movingSet = new Set(movingIds)
  const nextChildIds = originalChildIds.filter((id) => !movingSet.has(id))

  const parentChildIds = new Map<string, string[]>()
  parentChildIds.set(parent.id, originalChildIds)
  for (const id of movingIds) {
    const originalParentId = d.originals.get(id)?.parentId
    if (originalParentId && !parentChildIds.has(originalParentId)) {
      const originalParent = editor.graph.getNode(originalParentId)
      if (originalParent) parentChildIds.set(originalParentId, [...originalParent.childIds])
    }
  }

  d.autoLayoutPreview = {
    key: nextKey,
    parentChildIds: [...parentChildIds].map(([parentId, childIds]) => ({ parentId, childIds }))
  }

  editor.graph.runPreviewUpdates(() => {
    const previewParents = d.autoLayoutPreview?.parentChildIds ?? []
    for (const { parentId, childIds } of previewParents) {
      if (parentId === parent.id) continue
      const originalParent = editor.graph.getNode(parentId)
      if (!originalParent) continue
      editor.graph.updateNodePreview(parentId, {
        childIds: childIds.filter((id) => !movingSet.has(id))
      })
    }
    for (const id of movingIds) {
      const node = editor.graph.getNode(id)
      if (!node) continue
      if (node.parentId !== parent.id) {
        const abs = editor.graph.getAbsolutePosition(id)
        const parentAbs = editor.graph.getAbsolutePosition(parent.id)
        editor.graph.updateNodePreview(id, {
          parentId: parent.id,
          x: abs.x - parentAbs.x,
          y: abs.y - parentAbs.y
        })
      }
    }
    editor.graph.updateNodePreview(parent.id, { childIds: nextChildIds })
    for (const { parentId } of previewParents) {
      const previewParent = editor.graph.getNode(parentId)
      if (parentId !== parent.id && previewParent?.layoutMode !== 'NONE') {
        computeLayout(editor.graph, parentId)
      }
    }
    computeLayout(editor.graph, parent.id)
  })
  editor.requestRepaint()
}
