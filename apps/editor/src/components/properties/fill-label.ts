import { colorToHexRaw } from '@open-pencil/core/color'
import type { Fill, Variable } from '@open-pencil/scene-graph'

export interface FillLabelMessages {
  linearGradient: string
  radialGradient: string
  angularGradient: string
  diamondGradient: string
}

export function fillLabel(
  fill: Fill,
  messages: FillLabelMessages,
  boundVariable?: Variable
): string {
  if (boundVariable) return boundVariable.name
  if (fill.type === 'SOLID') return colorToHexRaw(fill.color)
  if (fill.type === 'GRADIENT_LINEAR') return messages.linearGradient
  if (fill.type === 'GRADIENT_RADIAL') return messages.radialGradient
  if (fill.type === 'GRADIENT_ANGULAR') return messages.angularGradient
  if (fill.type === 'GRADIENT_DIAMOND') return messages.diamondGradient
  return fill.type
}
