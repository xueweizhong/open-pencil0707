import type { Editor } from '@open-pencil/core/editor'

import { createLogoToolNode } from './logo-tool'
import { GAOTUYA_LOGO_TOOL, GAOTUYA_QRCODE_TOOL } from './metadata'
import { createQRCodeToolNode } from './qrcode-tool'
import { registerGaotuyaNodeRenderers } from './render'

export function registerGaotuyaTools(editor: Editor) {
  registerGaotuyaNodeRenderers()

  const unregisterLogo = editor.registerToolDrawHandler(GAOTUYA_LOGO_TOOL, (bounds) =>
    createLogoToolNode(editor, bounds)
  )
  const unregisterQRCode = editor.registerToolDrawHandler(GAOTUYA_QRCODE_TOOL, (bounds) =>
    createQRCodeToolNode(editor, bounds)
  )

  return () => {
    unregisterLogo()
    unregisterQRCode()
  }
}
