import { describe, expect, test } from 'bun:test'

import { createBackgroundGrid } from '#core/canvas/background-grid'

describe('background grid', () => {
  test('is hidden until one world pixel has enough screen spacing', () => {
    expect(
      createBackgroundGrid({
        panX: 0,
        panY: 0,
        zoom: 5,
        viewportWidth: 100,
        viewportHeight: 100
      })
    ).toBeNull()
  })

  test('draws fixed 1px screen lines aligned to world coordinates', () => {
    const grid = createBackgroundGrid({
      panX: 3,
      panY: 4,
      zoom: 8,
      viewportWidth: 40,
      viewportHeight: 40
    })

    expect(grid?.lineWidth).toBe(1)
    expect(grid?.vertical.map((line) => line.position)).toContain(3)
    expect(grid?.horizontal.map((line) => line.position)).toContain(4)
  })

  test('marks every tenth world pixel as a major line', () => {
    const grid = createBackgroundGrid({
      panX: 0,
      panY: 0,
      zoom: 10,
      viewportWidth: 120,
      viewportHeight: 120
    })

    expect(grid?.vertical.find((line) => line.position === 100)?.major).toBe(true)
    expect(grid?.vertical.find((line) => line.position === 90)?.major).toBe(false)
  })
})
