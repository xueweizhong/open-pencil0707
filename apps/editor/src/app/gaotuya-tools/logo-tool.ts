import type { Editor } from '@open-pencil/core/editor'

import { pushCreateNodeUndo } from './create-node'
import { defaultLogoData, upsertGaotuyaPluginData, GAOTUYA_LOGO_KEY } from './metadata'

export function createLogoToolNode(
  editor: Editor,
  bounds: { x: number; y: number; width: number; height: number; parentId?: string }
): string {
  const parentId = bounds.parentId ?? editor.state.currentPageId
  const node = editor.graph.createNode('FRAME', parentId, {
    name: 'Logo',
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    fills: [],
    clipsContent: false,
    pluginData: upsertGaotuyaPluginData([], GAOTUYA_LOGO_KEY, defaultLogoData())
  })
  pushCreateNodeUndo(editor, node, parentId, 'Create logo')
  return node.id
}
