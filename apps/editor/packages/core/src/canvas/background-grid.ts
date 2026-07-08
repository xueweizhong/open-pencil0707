import type { Canvas } from 'canvaskit-wasm'

import type { Color } from '@open-pencil/scene-graph/primitives'

import type { SkiaRenderer } from './renderer'

const GRID_WORLD_STEP = 1
const GRID_MAJOR_EVERY = 10
const GRID_MIN_SCREEN_STEP = 6
const GRID_FULL_ALPHA_SCREEN_STEP = 14
const GRID_LIGHT_RGB = { r: 0.72, g: 0.72, b: 0.72 }
const GRID_DARK_RGB = { r: 1, g: 1, b: 1 }

export interface BackgroundGridLine {
  position: number
  major: boolean
}

export interface BackgroundGrid {
  alpha: number
  lineWidth: number
  vertical: BackgroundGridLine[]
  horizontal: BackgroundGridLine[]
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function isDarkColor(color: Color): boolean {
  return color.r * 0.2126 + color.g * 0.7152 + color.b * 0.0722 < 0.45
}

function lineAlpha(screenStep: number): number {
  return clamp01(
    (screenStep - GRID_MIN_SCREEN_STEP) / (GRID_FULL_ALPHA_SCREEN_STEP - GRID_MIN_SCREEN_STEP)
  )
}

function collectGridLines(
  startWorld: number,
  endWorld: number,
  pan: number,
  zoom: number
): BackgroundGridLine[] {
  const first = Math.ceil(startWorld / GRID_WORLD_STEP) * GRID_WORLD_STEP
  const lines: BackgroundGridLine[] = []
  for (let world = first; world <= endWorld; world += GRID_WORLD_STEP) {
    const roundedWorld = Math.round(world)
    lines.push({
      position: world * zoom + pan,
      major: roundedWorld % GRID_MAJOR_EVERY === 0
    })
  }
  return lines
}

export function createBackgroundGrid(args: {
  panX: number
  panY: number
  zoom: number
  viewportWidth: number
  viewportHeight: number
}): BackgroundGrid | null {
  const screenStep = GRID_WORLD_STEP * args.zoom
  if (screenStep < GRID_MIN_SCREEN_STEP) return null

  const startX = -args.panX / args.zoom
  const startY = -args.panY / args.zoom
  const endX = (args.viewportWidth - args.panX) / args.zoom
  const endY = (args.viewportHeight - args.panY) / args.zoom
  return {
    alpha: lineAlpha(screenStep),
    lineWidth: 1,
    vertical: collectGridLines(startX, endX, args.panX, args.zoom),
    horizontal: collectGridLines(startY, endY, args.panY, args.zoom)
  }
}

export function drawBackgroundGrid(r: SkiaRenderer, canvas: Canvas): void {
  const grid = createBackgroundGrid({
    panX: r.panX,
    panY: r.panY,
    zoom: r.zoom,
    viewportWidth: r.viewportWidth,
    viewportHeight: r.viewportHeight
  })
  if (!grid) return

  const rgb = isDarkColor(r.pageColor) ? GRID_DARK_RGB : GRID_LIGHT_RGB
  r.auxFill.setAntiAlias(false)
  for (const line of grid.vertical) {
    const alpha = grid.alpha * (line.major ? 0.34 : 0.22)
    r.auxFill.setColor(r.ck.Color4f(rgb.r, rgb.g, rgb.b, alpha))
    const x = Math.round(line.position)
    canvas.drawRect(r.ck.LTRBRect(x, 0, x + grid.lineWidth, r.viewportHeight), r.auxFill)
  }
  for (const line of grid.horizontal) {
    const alpha = grid.alpha * (line.major ? 0.34 : 0.22)
    r.auxFill.setColor(r.ck.Color4f(rgb.r, rgb.g, rgb.b, alpha))
    const y = Math.round(line.position)
    canvas.drawRect(r.ck.LTRBRect(0, y, r.viewportWidth, y + grid.lineWidth), r.auxFill)
  }
  r.auxFill.setAntiAlias(true)
}
