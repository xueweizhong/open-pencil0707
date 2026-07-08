import type { Fill, SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { getWorldMatrix } from '@open-pencil/scene-graph/coordinate'
import Matrix from '@open-pencil/scene-graph/matrix'
import type { Vector } from '@open-pencil/scene-graph/primitives'

import {
  linearGradientEndpoints,
  linearGradientTransformFromEndpoints
} from './fills'

const GRADIENT_HANDLE_HIT_RADIUS = 10
const GRADIENT_HANDLE_SWATCH_OFFSET = 18
const GRADIENT_HANDLE_SWATCH_HALF_SIZE = 11
const DEFAULT_WIDTH_HANDLE_RATIO = 0.18

export type LinearGradientHandle = 'start' | 'end' | 'width'

export interface LinearGradientControl {
  nodeId: string
  fillIndex: number
  fill: Fill
  start: Vector
  end: Vector
  width: Vector
}

export interface LinearGradientHandleTarget {
  handle: LinearGradientHandle
  anchor: Vector
  swatch?: Vector
}

function isEditableLinearGradient(fill: Fill): boolean {
  return fill.visible && fill.type === 'GRADIENT_LINEAR' && !!fill.gradientTransform
}

export function getLinearGradientControl(node: SceneNode): LinearGradientControl | null {
  const fillIndex = node.fills.findIndex(isEditableLinearGradient)
  if (fillIndex === -1) return null
  const fill = node.fills[fillIndex]
  const transform = fill.gradientTransform
  if (!transform) return null
  const { start, end } = linearGradientEndpoints(node.width, node.height, transform)
  const midpoint = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }
  const explicitWidth = {
    x: midpoint.x + transform.m01 * node.width,
    y: midpoint.y + transform.m11 * node.height
  }
  const width =
    Math.hypot(explicitWidth.x - midpoint.x, explicitWidth.y - midpoint.y) > 0.0001
      ? explicitWidth
      : defaultWidthHandle(start, end, node.width, node.height)
  return { nodeId: node.id, fillIndex, fill, start, end, width }
}

function defaultWidthHandle(start: Vector, end: Vector, width: number, height: number): Vector {
  const midpoint = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }
  const dx = end.x - start.x
  const dy = end.y - start.y
  const length = Math.hypot(dx, dy)
  const normal = length === 0 ? { x: 1, y: 0 } : { x: -dy / length, y: dx / length }
  const distance = Math.max(24, Math.min(width, height) * DEFAULT_WIDTH_HANDLE_RATIO)
  return {
    x: midpoint.x + normal.x * distance,
    y: midpoint.y + normal.y * distance
  }
}

export function getLinearGradientWorldControl(
  node: SceneNode,
  graph: SceneGraph
): LinearGradientControl | null {
  const control = getLinearGradientControl(node)
  if (!control) return null
  const world = getWorldMatrix(node, graph)
  return {
    ...control,
    start: Matrix.mapPoint(world, control.start),
    end: Matrix.mapPoint(world, control.end),
    width: Matrix.mapPoint(world, control.width)
  }
}

export function getLinearGradientHandleTargets(
  control: Pick<LinearGradientControl, 'start' | 'end' | 'width'>,
  zoom = 1
): LinearGradientHandleTarget[] {
  const dx = control.end.x - control.start.x
  const dy = control.end.y - control.start.y
  const length = Math.hypot(dx, dy)
  const offset = GRADIENT_HANDLE_SWATCH_OFFSET / zoom
  const normal = length === 0 ? { x: 1, y: 0 } : { x: dy / length, y: -dx / length }

  return [
    {
      handle: 'start',
      anchor: control.start,
      swatch: {
        x: control.start.x + normal.x * offset,
        y: control.start.y + normal.y * offset
      }
    },
    {
      handle: 'end',
      anchor: control.end,
      swatch: {
        x: control.end.x + normal.x * offset,
        y: control.end.y + normal.y * offset
      }
    },
    {
      handle: 'width',
      anchor: control.width
    }
  ]
}

function isPointInHandleTarget(point: Vector, target: LinearGradientHandleTarget, zoom: number) {
  const radius = GRADIENT_HANDLE_HIT_RADIUS / zoom
  const anchorDx = point.x - target.anchor.x
  const anchorDy = point.y - target.anchor.y
  if (anchorDx * anchorDx + anchorDy * anchorDy <= radius * radius) return true

  if (!target.swatch) return false

  const halfSize = GRADIENT_HANDLE_SWATCH_HALF_SIZE / zoom
  return (
    point.x >= target.swatch.x - halfSize &&
    point.x <= target.swatch.x + halfSize &&
    point.y >= target.swatch.y - halfSize &&
    point.y <= target.swatch.y + halfSize
  )
}

export function hitTestLinearGradientHandle(
  cx: number,
  cy: number,
  node: SceneNode,
  graph: SceneGraph,
  zoom = 1
): { fillIndex: number; handle: LinearGradientHandle } | null {
  const control = getLinearGradientWorldControl(node, graph)
  if (!control) return null

  const point = { x: cx, y: cy }
  for (const target of getLinearGradientHandleTargets(control, zoom)) {
    if (isPointInHandleTarget(point, target, zoom)) {
      return { fillIndex: control.fillIndex, handle: target.handle }
    }
  }

  return null
}

export function updateLinearGradientTransformFromWorldPoint(
  node: SceneNode,
  graph: SceneGraph,
  fillIndex: number,
  handle: LinearGradientHandle,
  point: Vector
): Fill | null {
  const fill = node.fills[fillIndex]
  if (!fill || !isEditableLinearGradient(fill) || !fill.gradientTransform) return null

  const world = getWorldMatrix(node, graph)
  const inverse = Matrix.invert(world)
  if (!inverse) return null

  const localPoint = Matrix.mapPoint(inverse, point)
  const endpoints = linearGradientEndpoints(node.width, node.height, fill.gradientTransform)
  const start = handle === 'start' ? localPoint : endpoints.start
  const end = handle === 'end' ? localPoint : endpoints.end
  if (handle === 'width') {
    const midpoint = {
      x: (endpoints.start.x + endpoints.end.x) / 2,
      y: (endpoints.start.y + endpoints.end.y) / 2
    }
    return {
      ...fill,
      gradientTransform: {
        ...fill.gradientTransform,
        m01: (localPoint.x - midpoint.x) / (node.width === 0 ? 1 : node.width),
        m11: (localPoint.y - midpoint.y) / (node.height === 0 ? 1 : node.height)
      }
    }
  }

  return {
    ...fill,
    gradientTransform: {
      ...linearGradientTransformFromEndpoints(node.width, node.height, start, end),
      m01: fill.gradientTransform.m01,
      m11: fill.gradientTransform.m11
    }
  }
}
