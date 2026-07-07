import type { Canvas } from 'canvaskit-wasm'

import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'

import type { SkiaRenderer, RenderOverlays } from '#core/canvas/renderer'

export type CustomNodeRenderer = (context: {
  renderer: SkiaRenderer
  canvas: Canvas
  graph: SceneGraph
  node: SceneNode
  nodeId: string
  overlays: RenderOverlays
}) => boolean

const customNodeRenderers = new Set<CustomNodeRenderer>()

export function registerCustomNodeRenderer(renderer: CustomNodeRenderer) {
  customNodeRenderers.add(renderer)
  return () => customNodeRenderers.delete(renderer)
}

export function renderCustomNode(context: Parameters<CustomNodeRenderer>[0]): boolean {
  for (const renderer of customNodeRenderers) {
    if (renderer(context)) return true
  }
  return false
}
