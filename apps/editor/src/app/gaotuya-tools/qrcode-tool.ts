import type { Editor } from '@open-pencil/core/editor'

import { pushCreateNodeUndo } from './create-node'
import { defaultQRCodeData, GAOTUYA_QRCODE_KEY, upsertGaotuyaPluginData } from './metadata'

const QR_CODE_FILL = {
  type: 'SOLID' as const,
  color: { r: 0.05, g: 0.05, b: 0.05, a: 1 },
  opacity: 1,
  visible: true
}

export function createQRCodeToolNode(
  editor: Editor,
  bounds: { x: number; y: number; width: number; height: number; parentId?: string }
): string {
  const parentId = bounds.parentId ?? editor.state.currentPageId
  const node = editor.graph.createNode('RECTANGLE', parentId, {
    name: 'QRCode',
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    fills: [{ ...QR_CODE_FILL }],
    pluginData: upsertGaotuyaPluginData([], GAOTUYA_QRCODE_KEY, defaultQRCodeData())
  })
  pushCreateNodeUndo(editor, node, parentId, 'Create QR code')
  return node.id
}
