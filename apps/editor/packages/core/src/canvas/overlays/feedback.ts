import type { Canvas } from 'canvaskit-wasm'

import type { SceneGraph } from '@open-pencil/scene-graph'
import type { Rect } from '@open-pencil/scene-graph/primitives'
import type {
  SmartSpacingOverlay,
  SnapGuide,
  SpacingMeasurement
} from '@open-pencil/scene-graph/snap'

import { drawNodeHighlightRect } from '#core/canvas/highlight-rect'
import type { RenderOverlays, SkiaRenderer } from '#core/canvas/renderer'
import {
  FLASH_ATTACK_MS,
  FLASH_COLOR,
  FLASH_HOLD_MS,
  FLASH_OVERSHOOT,
  FLASH_RELEASE_MS,
  LAYOUT_INDICATOR_STROKE,
  MARQUEE_FILL_ALPHA
} from '#core/constants'

export function drawSnapGuides(r: SkiaRenderer, canvas: Canvas, guides?: SnapGuide[]): void {
  if (!guides || guides.length === 0) return

  for (const guide of guides) {
    if (guide.axis === 'x') {
      const x = guide.position * r.zoom + r.panX
      const y1 = guide.from * r.zoom + r.panY
      const y2 = guide.to * r.zoom + r.panY
      canvas.drawLine(x, y1, x, y2, r.snapPaint)
    } else {
      const y = guide.position * r.zoom + r.panY
      const x1 = guide.from * r.zoom + r.panX
      const x2 = guide.to * r.zoom + r.panX
      canvas.drawLine(x1, y, x2, y, r.snapPaint)
    }
  }
}

function screenX(r: SkiaRenderer, x: number): number {
  return x * r.zoom + r.panX
}

function screenY(r: SkiaRenderer, y: number): number {
  return y * r.zoom + r.panY
}

function drawSmartSpacingRect(r: SkiaRenderer, canvas: Canvas, rect: Rect) {
  canvas.drawRect(
    r.ck.LTRBRect(
      screenX(r, rect.x),
      screenY(r, rect.y),
      screenX(r, rect.x + rect.width),
      screenY(r, rect.y + rect.height)
    ),
    r.auxStroke
  )
}

function drawSmartSpacingPill(r: SkiaRenderer, canvas: Canvas, text: string, x: number, y: number) {
  if (!r.labelFont) return
  const width = Math.max(32, text.length * 8 + 14)
  const height = 22
  const rect = r.ck.RRectXY(
    r.ck.LTRBRect(x - width / 2, y - height / 2, x + width / 2, y + height / 2),
    4,
    4
  )
  r.auxFill.setColor(r.ck.Color4f(1, 0.12, 0, 1))
  canvas.drawRRect(rect, r.auxFill)
  r.auxFill.setColor(r.ck.WHITE)
  canvas.drawText(text, x - width / 2 + 7, y + 5, r.auxFill, r.labelFont)
}

function drawSmartSpacingMeasure(r: SkiaRenderer, canvas: Canvas, measurement: SpacingMeasurement) {
  if (measurement.label <= 0) return
  r.auxStroke.setPathEffect(null)
  if (measurement.axis === 'x') {
    const y = screenY(r, (measurement.crossFrom + measurement.crossTo) / 2)
    const x1 = screenX(r, measurement.from)
    const x2 = screenX(r, measurement.to)
    canvas.drawLine(x1, y, x2, y, r.auxStroke)
    drawSmartSpacingPill(r, canvas, String(Math.round(measurement.label)), (x1 + x2) / 2, y)
    return
  }
  const x = screenX(r, (measurement.crossFrom + measurement.crossTo) / 2)
  const y1 = screenY(r, measurement.from)
  const y2 = screenY(r, measurement.to)
  canvas.drawLine(x, y1, x, y2, r.auxStroke)
  drawSmartSpacingPill(r, canvas, String(Math.round(measurement.label)), x, (y1 + y2) / 2)
}

function drawSmartSpacingExtension(
  r: SkiaRenderer,
  canvas: Canvas,
  measurement: SpacingMeasurement
) {
  if (!measurement.extensions || measurement.extensions.length === 0) return
  r.auxStroke.setPathEffect(r.ck.PathEffect.MakeDash([6, 6], 0))
  for (const line of measurement.extensions) {
    canvas.drawLine(
      screenX(r, line.x1),
      screenY(r, line.y1),
      screenX(r, line.x2),
      screenY(r, line.y2),
      r.auxStroke
    )
  }
}

export function drawSmartSpacingOverlay(
  r: SkiaRenderer,
  canvas: Canvas,
  overlay?: SmartSpacingOverlay | null
): void {
  if (!overlay || overlay.measurements.length === 0) return
  r.auxStroke.setStrokeWidth(1)
  r.auxStroke.setColor(r.ck.Color4f(1, 0.12, 0, 1))
  r.auxStroke.setPathEffect(null)

  const referenceRects = overlay.referenceRects ?? []
  drawSmartSpacingRect(r, canvas, overlay.source)
  if (referenceRects.length === 0) {
    drawSmartSpacingRect(r, canvas, overlay.target)
  }
  for (const rect of referenceRects) {
    drawSmartSpacingRect(r, canvas, rect)
  }
  for (const measurement of overlay.measurements) {
    drawSmartSpacingExtension(r, canvas, measurement)
    drawSmartSpacingMeasure(r, canvas, measurement)
  }
  r.auxStroke.setPathEffect(null)
}

export function drawMarquee(r: SkiaRenderer, canvas: Canvas, marquee?: Rect | null): void {
  if (!marquee || marquee.width <= 0 || marquee.height <= 0) return

  const x1 = marquee.x * r.zoom + r.panX
  const y1 = marquee.y * r.zoom + r.panY
  const x2 = (marquee.x + marquee.width) * r.zoom + r.panX
  const y2 = (marquee.y + marquee.height) * r.zoom + r.panY
  const rect = r.ck.LTRBRect(x1, y1, x2, y2)

  r.auxFill.setColor(r.selColor(MARQUEE_FILL_ALPHA))
  canvas.drawRect(rect, r.auxFill)
  canvas.drawRect(rect, r.selectionPaint)
}

export function drawFlashes(r: SkiaRenderer, canvas: Canvas, graph: SceneGraph): void {
  if (r._flashes.length === 0) return

  const now = performance.now()
  const totalMs = FLASH_ATTACK_MS + FLASH_HOLD_MS + FLASH_RELEASE_MS

  for (let i = r._flashes.length - 1; i >= 0; i--) {
    const flash = r._flashes[i]
    const elapsed = now - flash.startTime
    if (elapsed > totalMs) {
      r._flashes.splice(i, 1)
      continue
    }

    let opacity: number
    let extraPad: number

    if (elapsed < FLASH_ATTACK_MS) {
      const t = elapsed / FLASH_ATTACK_MS
      const ease = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
      opacity = ease
      extraPad = (1 - ease) * FLASH_OVERSHOOT
    } else if (elapsed < FLASH_ATTACK_MS + FLASH_HOLD_MS) {
      opacity = 1
      extraPad = 0
    } else {
      const t = (elapsed - FLASH_ATTACK_MS - FLASH_HOLD_MS) / FLASH_RELEASE_MS
      opacity = 1 - t * t
      extraPad = 0
    }

    if (!drawNodeHighlightRect(r, canvas, graph, flash.nodeId, FLASH_COLOR, opacity, extraPad)) {
      r._flashes.splice(i, 1)
    }
  }
}

export function drawLayoutInsertIndicator(
  r: SkiaRenderer,
  canvas: Canvas,
  indicator?: RenderOverlays['layoutInsertIndicator']
): void {
  if (!indicator) return

  r.auxStroke.setStrokeWidth(LAYOUT_INDICATOR_STROKE)
  r.auxStroke.setColor(r.selColor())
  r.auxStroke.setPathEffect(null)

  if (indicator.direction === 'HORIZONTAL') {
    const y = indicator.y * r.zoom + r.panY
    const x1 = indicator.x * r.zoom + r.panX
    const x2 = (indicator.x + indicator.length) * r.zoom + r.panX
    canvas.drawLine(x1, y, x2, y, r.auxStroke)
  } else {
    const x = indicator.x * r.zoom + r.panX
    const y1 = indicator.y * r.zoom + r.panY
    const y2 = (indicator.y + indicator.length) * r.zoom + r.panY
    canvas.drawLine(x, y1, x, y2, r.auxStroke)
  }
}
