import type { Vector } from '@open-pencil/scene-graph/primitives'

import { computeLayout } from '#core/layout'
import { collectNodePositions, pushPositionUndo } from './history/position'
import type { EditorContext } from './types'

const NUDGE_COMMIT_DELAY = 300

export function createNudgeActions(ctx: EditorContext) {
  let nudgeOriginals: Map<string, Vector> | null = null
  let nudgeCommitTimer: ReturnType<typeof setTimeout> | null = null

  function commitNudge() {
    if (!nudgeOriginals) return
    const originals = nudgeOriginals
    nudgeOriginals = null
    nudgeCommitTimer = null

    const finals = collectNodePositions(ctx, originals.keys())
    pushPositionUndo(ctx, 'Nudge', originals, finals)
  }

  function reorderAutoLayoutSelection(dx: number, dy: number): boolean {
    if (ctx.state.selectedIds.size !== 1) return false

    const id = [...ctx.state.selectedIds][0]
    const node = ctx.graph.getNode(id)
    if (!node || node.locked || node.layoutPositioning === 'ABSOLUTE' || !node.parentId) {
      return false
    }

    const parent = ctx.graph.getNode(node.parentId)
    if (!parent || (parent.layoutMode !== 'HORIZONTAL' && parent.layoutMode !== 'VERTICAL')) {
      return false
    }

    const step =
      parent.layoutMode === 'HORIZONTAL' ? Math.sign(dx) : parent.layoutMode === 'VERTICAL' ? Math.sign(dy) : 0
    if (step === 0) return true

    const siblings = parent.childIds.filter((childId) => {
      const child = ctx.graph.getNode(childId)
      return child && child.layoutPositioning !== 'ABSOLUTE'
    })
    const currentIndex = siblings.indexOf(id)
    if (currentIndex === -1) return true

    const nextIndex = currentIndex + step
    if (nextIndex < 0 || nextIndex >= siblings.length) return true

    commitNudge()

    const originalChildIds = [...parent.childIds]
    const targetSiblingId = siblings[nextIndex]
    const targetIndex = parent.childIds.indexOf(targetSiblingId)
    ctx.graph.reorderChild(id, parent.id, targetIndex)
    computeLayout(ctx.graph, parent.id)
    ctx.runLayoutForNode(parent.id)

    const finalChildIds = [...(ctx.graph.getNode(parent.id)?.childIds ?? [])]
    ctx.undo.push({
      label: 'Reorder',
      forward: () => {
        ctx.graph.updateNode(parent.id, { childIds: finalChildIds })
        if (node.parentId !== parent.id) ctx.graph.updateNode(id, { parentId: parent.id })
        computeLayout(ctx.graph, parent.id)
        ctx.runLayoutForNode(parent.id)
      },
      inverse: () => {
        ctx.graph.updateNode(parent.id, { childIds: originalChildIds })
        if (node.parentId !== parent.id) ctx.graph.updateNode(id, { parentId: parent.id })
        computeLayout(ctx.graph, parent.id)
        ctx.runLayoutForNode(parent.id)
      }
    })
    ctx.requestRender()
    return true
  }

  function nudgeSelected(dx: number, dy: number) {
    const ids = [...ctx.state.selectedIds]
    if (ids.length === 0) return
    if (reorderAutoLayoutSelection(dx, dy)) return

    const movable: string[] = []
    for (const id of ids) {
      const node = ctx.graph.getNode(id)
      if (node && !node.locked) movable.push(id)
    }
    if (movable.length === 0) return

    if (!nudgeOriginals) {
      nudgeOriginals = new Map()
      for (const id of movable) {
        const node = ctx.graph.getNode(id)
        if (node) nudgeOriginals.set(id, { x: node.x, y: node.y })
      }
    }

    for (const id of movable) {
      const node = ctx.graph.getNode(id)
      if (!node) continue
      ctx.graph.updateNode(id, { x: node.x + dx, y: node.y + dy })
      ctx.runLayoutForNode(id)
    }

    if (nudgeCommitTimer) clearTimeout(nudgeCommitTimer)
    nudgeCommitTimer = setTimeout(commitNudge, NUDGE_COMMIT_DELAY)

    ctx.requestRender()
  }

  function flushNudge() {
    if (nudgeCommitTimer) {
      clearTimeout(nudgeCommitTimer)
      commitNudge()
    }
  }

  return { nudgeSelected, flushNudge }
}
