import { describe, expect, test } from 'bun:test'

import { fillLabel } from '@/components/properties/fill-label'

import type { Fill, Variable } from '@open-pencil/scene-graph'

const baseFill = {
  color: { r: 1, g: 0, b: 0, a: 1 },
  opacity: 1,
  visible: true
} satisfies Pick<Fill, 'color' | 'opacity' | 'visible'>

const panels = {
  linearGradient: '线性',
  radialGradient: '径向',
  angularGradient: '角度',
  diamondGradient: '菱形'
}

describe('fillLabel', () => {
  test('uses localized labels for gradient fills', () => {
    expect(fillLabel({ ...baseFill, type: 'GRADIENT_LINEAR' }, panels)).toBe('线性')
    expect(fillLabel({ ...baseFill, type: 'GRADIENT_RADIAL' }, panels)).toBe('径向')
    expect(fillLabel({ ...baseFill, type: 'GRADIENT_ANGULAR' }, panels)).toBe('角度')
    expect(fillLabel({ ...baseFill, type: 'GRADIENT_DIAMOND' }, panels)).toBe('菱形')
  })

  test('shows a bound variable name before the fill type label', () => {
    const variable = {
      id: 'var:color',
      name: '品牌主色',
      type: 'COLOR',
      collectionId: 'collection:brand',
      valuesByMode: { default: { r: 1, g: 0, b: 0, a: 1 } },
      description: '',
      hiddenFromPublishing: false
    } satisfies Variable

    expect(fillLabel({ ...baseFill, type: 'GRADIENT_LINEAR' }, panels, variable)).toBe('品牌主色')
  })
})
