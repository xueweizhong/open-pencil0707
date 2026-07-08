import { describe, expect, mock, test } from 'bun:test'

import { drawLogoPlaceholderCheckerboard, resolveBridgeLogoDestination } from '@/app/gaotuya-tools/render'
import type { SkiaRenderer } from '@open-pencil/core/canvas'
import type { Canvas } from 'canvaskit-wasm'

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

  test('draws a checkerboard placeholder for empty logo nodes', () => {
    const canvas = { drawRect: mock(() => undefined) } as Canvas
    const renderer = {
      ck: {
        Color4f: mock((r: number, g: number, b: number, a: number) => [r, g, b, a]),
        LTRBRect: mock((left: number, top: number, right: number, bottom: number) => [
          left,
          top,
          right,
          bottom
        ])
      },
      fillPaint: {
        setAlphaf: mock(() => undefined),
        setBlendMode: mock(() => undefined),
        setColor: mock(() => undefined),
        setShader: mock(() => undefined)
      }
    } as SkiaRenderer

    drawLogoPlaceholderCheckerboard(renderer, canvas, 24, 24)

    expect(canvas.drawRect).toHaveBeenCalled()
    expect(renderer.fillPaint.setShader).toHaveBeenCalledWith(null)
  })
})
