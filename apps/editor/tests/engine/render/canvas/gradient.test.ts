import { describe, expect, test } from 'bun:test'

import {
  linearGradientEndpoints,
  linearGradientTransformFromEndpoints
} from '#core/canvas/fills'
import type { Vector } from '@open-pencil/scene-graph/primitives'

function expectPointClose(actual: Vector, expected: Vector) {
  expect(actual.x).toBeCloseTo(expected.x)
  expect(actual.y).toBeCloseTo(expected.y)
}

describe('canvas gradients', () => {
  test('maps figma linear gradient start color to transformed x-axis endpoint', () => {
    const endpoints = linearGradientEndpoints(188, 270, {
      m00: 0,
      m01: 1,
      m02: 0,
      m10: -1,
      m11: 0,
      m12: 1
    })

    expect(endpoints.start).toEqual({ x: 0, y: 0 })
    expect(endpoints.end).toEqual({ x: 0, y: 270 })
  })

  test('builds figma linear gradient transform from editable endpoints', () => {
    const transform = linearGradientTransformFromEndpoints(
      200,
      100,
      { x: 20, y: 30 },
      { x: 180, y: 70 }
    )

    expect(transform).toEqual({
      m00: -0.8,
      m01: 0,
      m02: 0.9,
      m10: -0.4,
      m11: 0,
      m12: 0.7
    })

    const endpoints = linearGradientEndpoints(200, 100, transform)
    expectPointClose(endpoints.start, { x: 20, y: 30 })
    expectPointClose(endpoints.end, { x: 180, y: 70 })
  })
})
