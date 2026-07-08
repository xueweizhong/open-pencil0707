import type { SceneNode } from './'
import { rotatedBBox } from './geometry'
import type { Rect } from './primitives'

const SNAP_THRESHOLD = 5
const DISTRIBUTION_NEIGHBOR_WINDOW = 12

export interface SnapGuide {
  axis: 'x' | 'y'
  position: number
  from: number
  to: number
}

export interface SnapResult {
  dx: number
  dy: number
  guides: SnapGuide[]
  smartSpacingOverlay: SmartSpacingOverlay | null
}

export interface SnapOptions {
  distributionTargetFilter?: (node: SceneNode) => boolean
}

export interface SpacingMeasurement {
  axis: 'x' | 'y'
  from: number
  to: number
  crossFrom: number
  crossTo: number
  label: number
  extensions?: SpacingExtension[]
}

export interface SpacingExtension {
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface SmartSpacingOverlay {
  source: Rect
  target: Rect
  referenceRects?: Rect[]
  measurements: SpacingMeasurement[]
}

interface AxisPoint {
  value: number
  kind: 'min' | 'center' | 'max'
}

interface SnapCandidate {
  delta: number
  priority: number
  guide?: SnapGuide
  smartSpacingOverlay?: SmartSpacingOverlay
}

function getEdges(node: SceneNode) {
  return rotatedBBox(node.x, node.y, node.width, node.height, node.rotation)
}

function getBounds(node: SceneNode): Rect {
  const edges = getEdges(node)
  return {
    x: edges.left,
    y: edges.top,
    width: edges.right - edges.left,
    height: edges.bottom - edges.top
  }
}

function rectPoints(rect: Rect, axis: 'x' | 'y'): AxisPoint[] {
  if (axis === 'x') {
    return [
      { value: rect.x, kind: 'min' },
      { value: rect.x + rect.width / 2, kind: 'center' },
      { value: rect.x + rect.width, kind: 'max' }
    ]
  }
  return [
    { value: rect.y, kind: 'min' },
    { value: rect.y + rect.height / 2, kind: 'center' },
    { value: rect.y + rect.height, kind: 'max' }
  ]
}

function snapPriority(moving: AxisPoint, target: AxisPoint): number {
  if (moving.kind === target.kind) return moving.kind === 'center' ? 0 : 1
  if (moving.kind !== 'center' && target.kind !== 'center') return 2
  return 3
}

function guideForAxis(axis: 'x' | 'y', position: number, moving: Rect, target: Rect): SnapGuide {
  if (axis === 'x') {
    return {
      axis,
      position,
      from: Math.min(moving.y, target.y),
      to: Math.max(moving.y + moving.height, target.y + target.height)
    }
  }
  return {
    axis,
    position,
    from: Math.min(moving.x, target.x),
    to: Math.max(moving.x + moving.width, target.x + target.width)
  }
}

function collectAlignCandidates(axis: 'x' | 'y', moving: Rect, targets: Rect[]): SnapCandidate[] {
  const movingPoints = rectPoints(moving, axis)
  const candidates: SnapCandidate[] = []

  for (const target of targets) {
    for (const m of movingPoints) {
      for (const t of rectPoints(target, axis)) {
        const delta = t.value - m.value
        const distance = Math.abs(delta)
        if (distance > SNAP_THRESHOLD) continue
        candidates.push({
          delta,
          guide: guideForAxis(axis, t.value, moving, target),
          priority: snapPriority(m, t) + 10
        })
      }
    }
  }

  return candidates
}

function axisStart(rect: Rect, axis: 'x' | 'y'): number {
  return axis === 'x' ? rect.x : rect.y
}

function axisEnd(rect: Rect, axis: 'x' | 'y'): number {
  return axisStart(rect, axis) + (axis === 'x' ? rect.width : rect.height)
}

function axisSize(rect: Rect, axis: 'x' | 'y'): number {
  return axis === 'x' ? rect.width : rect.height
}

function crossStart(rect: Rect, axis: 'x' | 'y'): number {
  return axis === 'x' ? rect.y : rect.x
}

function crossEnd(rect: Rect, axis: 'x' | 'y'): number {
  return crossStart(rect, axis) + (axis === 'x' ? rect.height : rect.width)
}

function rectWithAxisStart(rect: Rect, axis: 'x' | 'y', start: number): Rect {
  if (axis === 'x') return { ...rect, x: start }
  return { ...rect, y: start }
}

function unionRect(rects: Rect[]): Rect {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const rect of rects) {
    minX = Math.min(minX, rect.x)
    minY = Math.min(minY, rect.y)
    maxX = Math.max(maxX, rect.x + rect.width)
    maxY = Math.max(maxY, rect.y + rect.height)
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

function spacingMeasurementBetween(axis: 'x' | 'y', first: Rect, second: Rect): SpacingMeasurement {
  const from = axisEnd(first, axis)
  const to = axisStart(second, axis)
  const overlapStart = Math.max(crossStart(first, axis), crossStart(second, axis))
  const overlapEnd = Math.min(crossEnd(first, axis), crossEnd(second, axis))
  const cross =
    overlapEnd >= overlapStart
      ? (overlapStart + overlapEnd) / 2
      : (crossStart(first, axis) +
          crossEnd(first, axis) +
          crossStart(second, axis) +
          crossEnd(second, axis)) /
        4
  return {
    axis,
    from,
    to,
    crossFrom: cross,
    crossTo: cross,
    label: to - from
  }
}

function spacingOverlayForOrder(
  axis: 'x' | 'y',
  ordered: [Rect, Rect, Rect],
  moving: Rect
): SmartSpacingOverlay {
  const references = ordered.filter((rect) => rect !== moving)
  return {
    source: moving,
    target: unionRect(references),
    referenceRects: references,
    measurements: [
      spacingMeasurementBetween(axis, ordered[0], ordered[1]),
      spacingMeasurementBetween(axis, ordered[1], ordered[2])
    ]
  }
}

function hasCrossOverlap(axis: 'x' | 'y', a: Rect, b: Rect, c: Rect): boolean {
  const start = Math.max(crossStart(a, axis), crossStart(b, axis), crossStart(c, axis))
  const end = Math.min(crossEnd(a, axis), crossEnd(b, axis), crossEnd(c, axis))
  return end >= start
}

function addDistributionCandidate(
  candidates: SnapCandidate[],
  axis: 'x' | 'y',
  moving: Rect,
  first: Rect,
  second: Rect,
  desiredStart: number,
  order: 'before' | 'middle' | 'after'
) {
  const delta = desiredStart - axisStart(moving, axis)
  if (Math.abs(delta) > SNAP_THRESHOLD) return

  const moved = rectWithAxisStart(moving, axis, desiredStart)
  if (!hasCrossOverlap(axis, moved, first, second)) return
  let ordered: [Rect, Rect, Rect]
  if (order === 'before') ordered = [moved, first, second]
  else if (order === 'middle') ordered = [first, moved, second]
  else ordered = [first, second, moved]
  if (
    ordered.some(
      (rect, index) => index > 0 && axisStart(rect, axis) < axisEnd(ordered[index - 1], axis)
    )
  ) {
    return
  }
  const gapA = axisStart(ordered[1], axis) - axisEnd(ordered[0], axis)
  const gapB = axisStart(ordered[2], axis) - axisEnd(ordered[1], axis)
  if (gapA < 0 || gapB < 0 || Math.abs(gapA - gapB) > 0.001) return

  candidates.push({
    delta,
    priority: 0,
    smartSpacingOverlay: spacingOverlayForOrder(axis, ordered, moved)
  })
}

function collectDistributionCandidates(
  axis: 'x' | 'y',
  moving: Rect,
  targets: Rect[]
): SnapCandidate[] {
  const candidates: SnapCandidate[] = []
  const sorted = targets.toSorted((a, b) => axisStart(a, axis) - axisStart(b, axis))
  const movingStart = axisStart(moving, axis)
  const insertion = lowerBoundAxisStart(sorted, axis, movingStart)
  const start = Math.max(0, insertion - DISTRIBUTION_NEIGHBOR_WINDOW)
  const end = Math.min(sorted.length, insertion + DISTRIBUTION_NEIGHBOR_WINDOW + 1)
  const nearby = sorted.slice(start, end)

  for (let i = 0; i < nearby.length; i++) {
    for (let j = i + 1; j < nearby.length; j++) {
      const first = nearby[i]
      const second = nearby[j]
      const staticGap = axisStart(second, axis) - axisEnd(first, axis)
      if (staticGap < 0) continue

      addDistributionCandidate(
        candidates,
        axis,
        moving,
        first,
        second,
        axisStart(first, axis) - staticGap - axisSize(moving, axis),
        'before'
      )
      addDistributionCandidate(
        candidates,
        axis,
        moving,
        first,
        second,
        (axisEnd(first, axis) + axisStart(second, axis) - axisSize(moving, axis)) / 2,
        'middle'
      )
      addDistributionCandidate(
        candidates,
        axis,
        moving,
        first,
        second,
        axisEnd(second, axis) + staticGap,
        'after'
      )
    }
  }
  return candidates
}

function lowerBoundAxisStart(rects: Rect[], axis: 'x' | 'y', value: number): number {
  let low = 0
  let high = rects.length
  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    if (axisStart(rects[mid], axis) < value) low = mid + 1
    else high = mid
  }
  return low
}

function collectAxisCandidates(
  axis: 'x' | 'y',
  moving: Rect,
  alignTargets: Rect[],
  distributionTargets: Rect[]
): SnapCandidate[] {
  const candidates = [
    ...collectDistributionCandidates(axis, moving, distributionTargets),
    ...collectAlignCandidates(axis, moving, alignTargets)
  ]

  if (candidates.length === 0) return []
  let bestDistance = Infinity
  let bestPriority = Infinity
  for (const candidate of candidates) {
    const distance = Math.abs(candidate.delta)
    if (
      distance < bestDistance ||
      (distance === bestDistance && candidate.priority < bestPriority)
    ) {
      bestDistance = distance
      bestPriority = candidate.priority
    }
  }
  return candidates
    .filter(
      (candidate) =>
        Math.abs(candidate.delta) === bestDistance && candidate.priority === bestPriority
    )
    .map(({ delta, guide, priority, smartSpacingOverlay }) => ({
      delta,
      guide,
      priority,
      smartSpacingOverlay
    }))
}

export function computeSnap(
  movingIds: Set<string>,
  movingBounds: Rect,
  allNodes: SceneNode[],
  options: SnapOptions = {}
): SnapResult {
  const targets = allNodes.filter((n) => !movingIds.has(n.id))
  if (targets.length === 0) return { dx: 0, dy: 0, guides: [], smartSpacingOverlay: null }

  const targetBounds = targets.map(getBounds)
  const distributionTargetBounds = targets
    .filter((target) => options.distributionTargetFilter?.(target) ?? true)
    .map(getBounds)
  const xCandidates = collectAxisCandidates(
    'x',
    movingBounds,
    targetBounds,
    distributionTargetBounds
  )
  const yCandidates = collectAxisCandidates(
    'y',
    movingBounds,
    targetBounds,
    distributionTargetBounds
  )
  const bestDx = xCandidates[0]?.delta ?? 0
  const bestDy = yCandidates[0]?.delta ?? 0

  return {
    dx: bestDx,
    dy: bestDy,
    guides: [
      ...xCandidates.map((candidate) => candidate.guide),
      ...yCandidates.map((candidate) => candidate.guide)
    ].filter((guide): guide is SnapGuide => guide !== undefined),
    smartSpacingOverlay:
      xCandidates.find((candidate) => candidate.smartSpacingOverlay)?.smartSpacingOverlay ??
      yCandidates.find((candidate) => candidate.smartSpacingOverlay)?.smartSpacingOverlay ??
      null
  }
}

export function computeSelectionBounds(nodes: SceneNode[]): Rect | null {
  if (nodes.length === 0) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const n of nodes) {
    const edges = getEdges(n)
    minX = Math.min(minX, edges.left)
    minY = Math.min(minY, edges.top)
    maxX = Math.max(maxX, edges.right)
    maxY = Math.max(maxY, edges.bottom)
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

function horizontalGap(a: Rect, b: Rect): SpacingMeasurement | null {
  const aRight = a.x + a.width
  const bRight = b.x + b.width
  let from: number | null = null
  let to: number | null = null
  let fromRect: Rect | null = null
  let toRect: Rect | null = null
  if (aRight <= b.x) {
    from = aRight
    to = b.x
    fromRect = a
    toRect = b
  } else if (bRight <= a.x) {
    from = bRight
    to = a.x
    fromRect = b
    toRect = a
  }
  if (from === null || to === null || !fromRect || !toRect) return null
  const crossFrom = Math.max(a.y, b.y)
  const crossTo = Math.min(a.y + a.height, b.y + b.height)
  if (crossTo >= crossFrom) {
    return {
      axis: 'x',
      from,
      to,
      crossFrom,
      crossTo,
      label: to - from
    }
  }
  const [fallbackCross] = fallbackCrossRange(a, b, 'x')
  const fromY = clamp(fallbackCross, fromRect.y, fromRect.y + fromRect.height)
  const toY = clamp(fallbackCross, toRect.y, toRect.y + toRect.height)
  return {
    axis: 'x',
    from,
    to,
    crossFrom: fallbackCross,
    crossTo: fallbackCross,
    label: to - from,
    extensions: [
      { x1: from, y1: fromY, x2: from, y2: fallbackCross },
      { x1: to, y1: toY, x2: to, y2: fallbackCross }
    ].filter((line) => line.y1 !== line.y2)
  }
}

function containsRect(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  )
}

function horizontalInnerGaps(inner: Rect, outer: Rect): SpacingMeasurement[] {
  if (!containsRect(outer, inner)) return []
  const measurements: SpacingMeasurement[] = [
    {
      axis: 'x',
      from: outer.x,
      to: inner.x,
      crossFrom: inner.y,
      crossTo: inner.y + inner.height,
      label: inner.x - outer.x
    },
    {
      axis: 'x',
      from: inner.x + inner.width,
      to: outer.x + outer.width,
      crossFrom: inner.y,
      crossTo: inner.y + inner.height,
      label: outer.x + outer.width - (inner.x + inner.width)
    }
  ]
  return measurements.filter((measurement) => measurement.label > 0)
}

function verticalGap(a: Rect, b: Rect): SpacingMeasurement | null {
  const aBottom = a.y + a.height
  const bBottom = b.y + b.height
  let from: number | null = null
  let to: number | null = null
  let fromRect: Rect | null = null
  let toRect: Rect | null = null
  if (aBottom <= b.y) {
    from = aBottom
    to = b.y
    fromRect = a
    toRect = b
  } else if (bBottom <= a.y) {
    from = bBottom
    to = a.y
    fromRect = b
    toRect = a
  }
  if (from === null || to === null || !fromRect || !toRect) return null
  const crossFrom = Math.max(a.x, b.x)
  const crossTo = Math.min(a.x + a.width, b.x + b.width)
  if (crossTo >= crossFrom) {
    return {
      axis: 'y',
      from,
      to,
      crossFrom,
      crossTo,
      label: to - from
    }
  }
  const [fallbackCross] = fallbackCrossRange(a, b, 'y')
  const fromX = clamp(fallbackCross, fromRect.x, fromRect.x + fromRect.width)
  const toX = clamp(fallbackCross, toRect.x, toRect.x + toRect.width)
  return {
    axis: 'y',
    from,
    to,
    crossFrom: fallbackCross,
    crossTo: fallbackCross,
    label: to - from,
    extensions: [
      { x1: fromX, y1: from, x2: fallbackCross, y2: from },
      { x1: toX, y1: to, x2: fallbackCross, y2: to }
    ].filter((line) => line.x1 !== line.x2)
  }
}

function verticalInnerGaps(inner: Rect, outer: Rect): SpacingMeasurement[] {
  if (!containsRect(outer, inner)) return []
  const measurements: SpacingMeasurement[] = [
    {
      axis: 'y',
      from: outer.y,
      to: inner.y,
      crossFrom: inner.x,
      crossTo: inner.x + inner.width,
      label: inner.y - outer.y
    },
    {
      axis: 'y',
      from: inner.y + inner.height,
      to: outer.y + outer.height,
      crossFrom: inner.x,
      crossTo: inner.x + inner.width,
      label: outer.y + outer.height - (inner.y + inner.height)
    }
  ]
  return measurements.filter((measurement) => measurement.label > 0)
}

function fallbackCrossRange(a: Rect, b: Rect, axis: 'x' | 'y'): [number, number] {
  if (axis === 'x') {
    const aCenter = a.y + a.height / 2
    const bCenter = b.y + b.height / 2
    const center = (aCenter + bCenter) / 2
    return [center, center]
  }
  const aCenter = a.x + a.width / 2
  const bCenter = b.x + b.width / 2
  const center = (aCenter + bCenter) / 2
  return [center, center]
}

export function computeSmartSpacingOverlay(source: Rect, target: Rect): SmartSpacingOverlay {
  const measurements: SpacingMeasurement[] = []
  const horizontal = horizontalGap(source, target)
  const vertical = verticalGap(source, target)

  measurements.push(...horizontalInnerGaps(source, target))
  measurements.push(...verticalInnerGaps(source, target))
  measurements.push(...horizontalInnerGaps(target, source))
  measurements.push(...verticalInnerGaps(target, source))

  if (horizontal) {
    measurements.push(horizontal)
  }

  if (vertical) {
    measurements.push(vertical)
  }

  return { source, target, measurements }
}
