import { describe, test, expect } from 'bun:test'

import {
  computeSmartSpacingOverlay,
  computeSnap,
  computeSelectionBounds,
  type SceneNode
} from '@open-pencil/core'

import { expectDefined } from '#tests/helpers/assert'

function node(overrides: Partial<SceneNode> & { id: string }): SceneNode {
  return { x: 0, y: 0, width: 100, height: 100, rotation: 0, ...overrides } as SceneNode
}

describe('computeSelectionBounds', () => {
  test('empty array returns null', () => {
    expect(computeSelectionBounds([])).toBeNull()
  })

  test('single node', () => {
    const bounds = computeSelectionBounds([node({ id: 'a', x: 10, y: 20, width: 100, height: 50 })])
    expect(bounds).toEqual({ x: 10, y: 20, width: 100, height: 50 })
  })

  test('two nodes gives union', () => {
    const bounds = computeSelectionBounds([
      node({ id: 'a', x: 0, y: 0, width: 50, height: 50 }),
      node({ id: 'b', x: 100, y: 100, width: 50, height: 50 })
    ])
    expect(bounds).toEqual({ x: 0, y: 0, width: 150, height: 150 })
  })

  test('rotated node expands bbox', () => {
    const bounds = expectDefined(
      computeSelectionBounds([node({ id: 'a', x: 0, y: 0, width: 100, height: 0, rotation: 45 })]),
      'rotated node bounds'
    )
    expect(bounds.width).toBeGreaterThan(0)
    expect(bounds.height).toBeGreaterThan(0)
  })
})

describe('computeSnap', () => {
  test('no targets returns zero', () => {
    const result = computeSnap(new Set(['moving']), { x: 50, y: 50, width: 100, height: 100 }, [
      node({ id: 'moving' })
    ])
    expect(result.dx).toBe(0)
    expect(result.dy).toBe(0)
    expect(result.guides).toHaveLength(0)
  })

  test('snaps to aligned left edge', () => {
    const target = node({ id: 'target', x: 100, y: 200, width: 50, height: 50 })
    const result = computeSnap(new Set(['moving']), { x: 102, y: 50, width: 80, height: 80 }, [
      node({ id: 'moving' }),
      target
    ])
    expect(result.dx).toBe(-2)
  })

  test('snaps to aligned top edge', () => {
    const target = node({ id: 'target', x: 200, y: 100, width: 50, height: 50 })
    const result = computeSnap(new Set(['moving']), { x: 50, y: 103, width: 80, height: 80 }, [
      node({ id: 'moving' }),
      target
    ])
    expect(result.dy).toBe(-3)
  })

  test('no snap when far away', () => {
    const target = node({ id: 'target', x: 500, y: 500, width: 50, height: 50 })
    const result = computeSnap(new Set(['moving']), { x: 0, y: 0, width: 50, height: 50 }, [
      node({ id: 'moving' }),
      target
    ])
    expect(result.dx).toBe(0)
    expect(result.dy).toBe(0)
  })

  test('center-to-center snap', () => {
    // target center at x=50, moving center at x=-2+50=48 → dx=+2
    const target = node({ id: 'target', x: 0, y: 0, width: 100, height: 100 })
    const result = computeSnap(new Set(['moving']), { x: -2, y: 300, width: 100, height: 100 }, [
      node({ id: 'moving' }),
      target
    ])
    expect(result.dx).toBe(2)
  })

  test('snaps edge to target center', () => {
    const target = node({ id: 'target', x: 100, y: 0, width: 100, height: 100 })
    const result = computeSnap(new Set(['moving']), { x: 1, y: 220, width: 150, height: 100 }, [
      node({ id: 'moving' }),
      target
    ])
    expect(result.dx).toBe(-1)
    expect(result.guides.some((guide) => guide.axis === 'x' && guide.position === 150)).toBe(true)
  })

  test('keeps equally close guides on the same axis', () => {
    const result = computeSnap(new Set(['moving']), { x: 98, y: 120, width: 50, height: 50 }, [
      node({ id: 'moving' }),
      node({ id: 'a', x: 100, y: 0, width: 50, height: 50 }),
      node({ id: 'b', x: 100, y: 220, width: 50, height: 50 })
    ])
    expect(result.dx).toBe(2)
    expect(result.guides.filter((guide) => guide.axis === 'x')).toHaveLength(2)
  })

  test('snaps to equal vertical spacing between two targets', () => {
    const result = computeSnap(new Set(['moving']), { x: 0, y: 128, width: 100, height: 100 }, [
      node({ id: 'moving' }),
      node({ id: 'top', x: 0, y: 0, width: 100, height: 100 }),
      node({ id: 'bottom', x: 0, y: 250, width: 100, height: 100 })
    ])

    expect(result.dy).toBe(-3)
    expect(result.smartSpacingOverlay?.measurements).toEqual([
      { axis: 'y', from: 100, to: 125, crossFrom: 50, crossTo: 50, label: 25 },
      { axis: 'y', from: 225, to: 250, crossFrom: 50, crossTo: 50, label: 25 }
    ])
  })

  test('snaps to equal vertical spacing after two targets', () => {
    const result = computeSnap(new Set(['moving']), { x: 0, y: 363, width: 100, height: 100 }, [
      node({ id: 'moving' }),
      node({ id: 'first', x: 0, y: 0, width: 100, height: 100 }),
      node({ id: 'second', x: 0, y: 180, width: 100, height: 100 })
    ])

    expect(result.dy).toBe(-3)
    expect(result.smartSpacingOverlay?.measurements).toEqual([
      { axis: 'y', from: 100, to: 180, crossFrom: 50, crossTo: 50, label: 80 },
      { axis: 'y', from: 280, to: 360, crossFrom: 50, crossTo: 50, label: 80 }
    ])
  })

  test('keeps dense sibling snap computation within an interaction frame budget', () => {
    const targets: SceneNode[] = [node({ id: 'moving', x: 123, y: 77, width: 44, height: 44 })]
    const cols = 40
    for (let i = 0; i < 1_000; i++) {
      targets.push(
        node({
          id: `target-${i}`,
          x: (i % cols) * 56,
          y: Math.floor(i / cols) * 56,
          width: 44,
          height: 44
        })
      )
    }

    const startedAt = performance.now()
    for (let i = 0; i < 20; i++) {
      computeSnap(
        new Set(['moving']),
        { x: 123 + i * 0.7, y: 77 + i * 0.4, width: 44, height: 44 },
        targets
      )
    }
    const duration = performance.now() - startedAt

    expect(duration).toBeLessThan(100)
  })
})

describe('computeSmartSpacingOverlay', () => {
  test('measures horizontal and vertical gaps between separated bounds', () => {
    const overlay = computeSmartSpacingOverlay(
      { x: 0, y: 0, width: 100, height: 100 },
      { x: 140, y: 130, width: 60, height: 80 }
    )

    expect(overlay.measurements).toEqual([
      {
        axis: 'x',
        from: 100,
        to: 140,
        crossFrom: 110,
        crossTo: 110,
        label: 40,
        extensions: [
          { x1: 100, y1: 100, x2: 100, y2: 110 },
          { x1: 140, y1: 130, x2: 140, y2: 110 }
        ]
      },
      {
        axis: 'y',
        from: 100,
        to: 130,
        crossFrom: 110,
        crossTo: 110,
        label: 30,
        extensions: [
          { x1: 100, y1: 100, x2: 110, y2: 100 },
          { x1: 140, y1: 130, x2: 110, y2: 130 }
        ]
      }
    ])
  })

  test('measures the single gap when bounds overlap on one axis', () => {
    const overlay = computeSmartSpacingOverlay(
      { x: 0, y: 0, width: 100, height: 100 },
      { x: 40, y: 130, width: 60, height: 80 }
    )

    expect(overlay.measurements).toEqual([
      { axis: 'y', from: 100, to: 130, crossFrom: 40, crossTo: 100, label: 30 }
    ])
  })

  test('measures inner spacing to containing bounds', () => {
    const overlay = computeSmartSpacingOverlay(
      { x: 100, y: 120, width: 300, height: 200 },
      { x: 40, y: 60, width: 500, height: 420 }
    )

    expect(overlay.measurements).toEqual([
      { axis: 'x', from: 40, to: 100, crossFrom: 120, crossTo: 320, label: 60 },
      { axis: 'x', from: 400, to: 540, crossFrom: 120, crossTo: 320, label: 140 },
      { axis: 'y', from: 60, to: 120, crossFrom: 100, crossTo: 400, label: 60 },
      { axis: 'y', from: 320, to: 480, crossFrom: 100, crossTo: 400, label: 160 }
    ])
  })
})
