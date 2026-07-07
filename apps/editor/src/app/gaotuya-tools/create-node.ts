import type { Editor } from '@open-pencil/core/editor'
import type { SceneNode } from '@open-pencil/scene-graph'

export function pushCreateNodeUndo(
  editor: Editor,
  node: SceneNode,
  parentId: string,
  label: string
) {
  const snapshot = {
    ...node,
    childIds: [...node.childIds],
    fills: node.fills.map((fill) => ({ ...fill })),
    strokes: node.strokes.map((stroke) => ({ ...stroke })),
    effects: node.effects.map((effect) => ({ ...effect })),
    pluginData: [...node.pluginData]
  }
  editor.undo.push({
    label,
    forward: () => {
      editor.graph.createNode(snapshot.type, parentId, snapshot)
    },
    inverse: () => {
      editor.graph.deleteNode(snapshot.id)
      const next = new Set(editor.state.selectedIds)
      next.delete(snapshot.id)
      editor.select([...next])
    }
  })
}
