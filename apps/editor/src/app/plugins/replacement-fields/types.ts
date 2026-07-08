import type { Rect } from '@open-pencil/scene-graph/primitives'

export type ReplacementFieldType = 'text' | 'logo' | 'qrcode' | 'image'

export type ReplacementTextFillMode =
  | 'auto-height'
  | 'auto-width'
  | 'fixed-size'
  | 'fixed-size-auto-font'

export interface ReplacementFieldDefinition {
  id: string
  name: string
  type: ReplacementFieldType
  replacement: {
    enabled: boolean
    aliases: string[]
    required?: boolean
    textFillMode?: ReplacementTextFillMode
    logoMatchMode?: 'auto-by-name' | 'manual'
    qrcodeKind?: 'url' | 'text'
  }
}

export type ReplacementFieldBindingTarget = 'text.characters' | 'logo.asset' | 'qrcode.value'

export interface ReplacementFieldBinding {
  fieldId: string
  target: ReplacementFieldBindingTarget
  name?: string
  aliases?: string[]
  required?: boolean
}

export interface ReplacementFieldNodeBinding extends ReplacementFieldBinding {
  nodeId: string
}

export interface ReplacementFieldPreview {
  fieldId: string
  nodeId: string
  pageId: string | null
  pageName: string
  nodeName: string
  target: ReplacementFieldBindingTarget
  visible: boolean
  locked: boolean
  bounds: Rect
}

export interface ReplacementOutputBoard {
  id: string
  pageId: string
  name: string
  selected: boolean
  bounds: Rect
}

export interface ReplacementFieldScanResult {
  fields: ReplacementFieldDefinition[]
  bindings: ReplacementFieldNodeBinding[]
  previews: ReplacementFieldPreview[]
  boards: ReplacementOutputBoard[]
}
