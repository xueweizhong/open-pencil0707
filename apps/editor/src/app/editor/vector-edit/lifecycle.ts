import type { Editor } from '@open-pencil/core/editor'
import { geometryBlobToSVGPath } from '@open-pencil/core/io/formats/svg'
import { computeAccurateBounds } from '@open-pencil/core/vector'
import { cloneVectorNetwork } from '@open-pencil/scene-graph'
import { parseSVGPath } from '@open-pencil/scene-graph/parse-path'
import type { SceneNode, VectorNetwork } from '@open-pencil/scene-graph'

import { getLiveNetwork } from './network'
import type { VectorEditState } from './types'

function recoverVectorNetworkFromGeometry(node: SceneNode): VectorNetwork | null {
  if (node.type !== 'VECTOR') return null

  const parts: string[] = []
  const geometries = node.fillGeometry.length > 0 ? node.fillGeometry : node.strokeGeometry
  const windingRule = geometries[0]?.windingRule ?? 'NONZERO'
  for (const geometry of geometries) {
    const path = geometryBlobToSVGPath(geometry.commandsBlob)
    if (path) parts.push(path)
  }
  if (parts.length === 0) return null

  const network = parseSVGPath(parts.join(''), windingRule)
  return network.vertices.length > 0 && network.segments.length > 0 ? network : null
}

export function createVectorEditLifecycle(
  editor: Editor,
  state: VectorEditState
) {
  function getNodeEditState() {
    return state.nodeEditState
  }

  function applyNodeEditToNode(es: NonNullable<typeof state.nodeEditState>) {
    const graph = editor.graph
    const node = graph.getNode(es.nodeId)
    if (node?.type !== 'VECTOR') return

    const live = getLiveNetwork(es)
    const bounds = computeAccurateBounds(live)
    const relativeNetwork: VectorNetwork = {
      vertices: live.vertices.map((v) => ({
        ...v,
        x: v.x - bounds.x,
        y: v.y - bounds.y
      })),
      segments: live.segments,
      regions: live.regions
    }

    graph.updateNode(node.id, {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      vectorNetwork: relativeNetwork
    })
    editor.requestRender()
  }

  function enterNodeEditMode(nodeId: string) {
    const graph = editor.graph
    const node = graph.getNode(nodeId)
    if (node?.type !== 'VECTOR') return

    let vectorNetwork = node.vectorNetwork
    if (!vectorNetwork) {
      vectorNetwork = recoverVectorNetworkFromGeometry(node)
      if (!vectorNetwork) return
      graph.updateNode(node.id, {
        vectorNetwork,
        fillGeometry: [],
        strokeGeometry: []
      })
    }

    const absVertices = vectorNetwork.vertices.map((v) => ({
      ...v,
      x: v.x + node.x,
      y: v.y + node.y
    }))

    state.nodeEditState = {
      nodeId,
      origNetwork: cloneVectorNetwork(vectorNetwork),
      origBounds: { x: node.x, y: node.y, width: node.width, height: node.height },
      vertices: absVertices,
      segments: vectorNetwork.segments.map((s) => ({
        ...s,
        tangentStart: { ...s.tangentStart },
        tangentEnd: { ...s.tangentEnd }
      })),
      regions: vectorNetwork.regions.map((r) => ({
        windingRule: r.windingRule,
        loops: r.loops.map((l) => [...l])
      })),
      selectedVertexIndices: new Set(),
      draggedHandleInfo: null,
      selectedHandles: new Set(),
      hoveredHandleInfo: null
    }

    editor.select([nodeId])
    editor.requestRender()
  }

  function exitNodeEditMode(commit: boolean) {
    const es = getNodeEditState()
    if (!es) return

    const graph = editor.graph
    const node = graph.getNode(es.nodeId)
    if (node?.type !== 'VECTOR') {
      state.nodeEditState = null
      editor.requestRender()
      return
    }

    if (commit) {
      applyNodeEditToNode(es)
    } else {
      graph.updateNode(es.nodeId, {
        x: es.origBounds.x,
        y: es.origBounds.y,
        width: es.origBounds.width,
        height: es.origBounds.height,
        vectorNetwork: cloneVectorNetwork(es.origNetwork)
      })
      editor.requestRender()
    }

    state.nodeEditState = null
  }

  return { getNodeEditState, applyNodeEditToNode, enterNodeEditMode, exitNodeEditMode }
}
