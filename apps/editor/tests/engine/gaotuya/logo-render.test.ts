import { describe, expect, test } from 'bun:test'

import { resolveBridgeLogoDestination } from '@/app/gaotuya-tools/render'

describe('gaotuya logo render placement', () => {
  test('places the bridge logo from the visible main logo bounds', () => {
    const rect = resolveBridgeLogoDestination(
      { x: 24, y: 10, width: 96, height: 40 },
      120,
      60,
      0.8,
      32
    )

    expect(rect.x).toBe(152)
    expect(rect.y).toBe(14)
    expect(rect.width).toBe(64)
    expect(rect.height).toBe(32)
  })

  test('keeps a minimum visual gap without falling back to the node width', () => {
    const rect = resolveBridgeLogoDestination(
      { x: 12, y: 0, width: 48, height: 20 },
      80,
      40,
      1,
      0
    )

    expect(rect.x).toBe(76)
  })
})
