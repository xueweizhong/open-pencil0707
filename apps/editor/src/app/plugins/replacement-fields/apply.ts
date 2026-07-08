import { readLogoImageMetrics, logoMimeTypeFromPath, type LocalLogoAsset } from '@/app/gaotuya-tools/logo-library'
import { applyLogoImageToNamedLinkedLogos, applyLogoImageToNamedLinkedLogosWithUndo } from '@/app/gaotuya-tools/logo-sync'
import { GAOTUYA_QRCODE_KEY, readLogoData, readQRCodeData, upsertGaotuyaPluginData } from '@/app/gaotuya-tools/metadata'

import { scanReplacementFields } from './scan'

import type { EditorStore } from '@/app/editor/session/create'
import { TRANSPARENT } from '@open-pencil/core/constants'
import type { Fill, SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import type { ReplacementFieldScanResult } from './types'

export interface ApplyReplacementRowContext {
  store: EditorStore
  values: Record<string, string>
  logoLibrary?: LocalLogoAsset[]
  readLogoAsset?: (relativePath: string) => Promise<ArrayBuffer>
}

export interface ApplyReplacementValuesToGraphContext {
  graph: SceneGraph
  values: Record<string, string>
  logoLibrary?: LocalLogoAsset[]
  readLogoAsset?: (relativePath: string) => Promise<ArrayBuffer>
  storeImage?: (bytes: Uint8Array) => string
}

export type ReplacementPreviewSnapshot = Map<string, SceneNode>

export async function applyReplacementRow({
  store,
  values,
  logoLibrary = [],
  readLogoAsset
}: ApplyReplacementRowContext): Promise<ReplacementFieldScanResult> {
  const scan = scanReplacementFields(store.graph)
  for (const binding of scan.bindings) {
    const rawValue = values[binding.fieldId]
    if (rawValue === undefined || rawValue === '') continue
    const value = String(rawValue)
    const node = store.graph.getNode(binding.nodeId)
    if (!node || node.locked) continue

    if (binding.target === 'text.characters') {
      store.updateNodeWithUndo(node.id, { text: value }, 'Apply replacement text')
      continue
    }

    if (binding.target === 'qrcode.value') {
      const data = readQRCodeData(node)
      if (!data) continue
      store.updateNodeWithUndo(
        node.id,
        {
          pluginData: upsertGaotuyaPluginData(node.pluginData, GAOTUYA_QRCODE_KEY, {
            ...data,
            value,
            sourceType: looksLikeUrl(value) ? 'url' : 'text'
          })
        },
        'Apply replacement QR code'
      )
      continue
    }

    if (!readLogoAsset) throw new Error('当前宿主不支持读取 Logo 资源。')
    const data = readLogoData(node)
    if (!data) continue
    const asset = resolveLogoAsset(value, logoLibrary)
    if (!asset) throw new Error(`Logo 库未找到匹配项：${value}`)
    const bytes = new Uint8Array(await readLogoAsset(asset.relativePath))
    const imageHash = store.storeImage(bytes)
    const mimeType = logoMimeTypeFromPath(asset.relativePath)
    const metrics = await readLogoImageMetrics(bytes, mimeType)
    applyLogoImageToNamedLinkedLogosWithUndo(
      store,
      node.id,
      {
        fill: logoImageFill(imageHash, data.align),
        asset: {
          imageHash,
          name: asset.displayName,
          width: metrics?.width,
          height: metrics?.height,
          alphaBounds: metrics?.alphaBounds,
          mimeType
        },
        librarySource: {
          kind: 'downloaded',
          relativePath: asset.relativePath,
          name: asset.displayName,
          width: metrics?.width,
          height: metrics?.height,
          mimeType
        }
      },
      'Apply replacement logo'
    )
  }

  return scanReplacementFields(store.graph)
}

export async function applyReplacementValuesToGraph({
  graph,
  values,
  logoLibrary = [],
  readLogoAsset,
  storeImage
}: ApplyReplacementValuesToGraphContext): Promise<ReplacementPreviewSnapshot> {
  const scan = scanReplacementFields(graph)
  const snapshot: ReplacementPreviewSnapshot = new Map()
  const captureNode = (nodeId: string) => {
    if (snapshot.has(nodeId)) return
    const node = graph.getNode(nodeId)
    if (node) snapshot.set(nodeId, structuredClone(node))
  }

  for (const binding of scan.bindings) {
    const rawValue = values[binding.fieldId]
    if (rawValue === undefined || rawValue === '') continue
    const value = String(rawValue)
    const node = graph.getNode(binding.nodeId)
    if (!node || node.locked) continue

    if (binding.target === 'text.characters') {
      captureNode(node.id)
      graph.updateNode(node.id, { text: value })
      continue
    }

    if (binding.target === 'qrcode.value') {
      const data = readQRCodeData(node)
      if (!data) continue
      captureNode(node.id)
      graph.updateNode(node.id, {
        pluginData: upsertGaotuyaPluginData(node.pluginData, GAOTUYA_QRCODE_KEY, {
          ...data,
          value,
          sourceType: looksLikeUrl(value) ? 'url' : 'text'
        })
      })
      continue
    }

    if (!readLogoAsset) throw new Error('当前宿主不支持读取 Logo 资源。')
    const data = readLogoData(node)
    if (!data) continue
    const asset = resolveLogoAsset(value, logoLibrary)
    if (!asset) throw new Error(`Logo 库未找到匹配项：${value}`)
    const bytes = new Uint8Array(await readLogoAsset(asset.relativePath))
    const imageHash = storeImage ? storeImage(bytes) : `preview-logo:${asset.relativePath}`
    const mimeType = logoMimeTypeFromPath(asset.relativePath)
    const metrics = await readLogoImageMetrics(bytes, mimeType)
    for (const linkedNode of linkedLogoTargets(graph, node)) {
      captureNode(linkedNode.id)
    }
    const changedIds = applyLogoImageToNamedLinkedLogos(
      graph,
      node.id,
      {
        fill: logoImageFill(imageHash, data.align),
        asset: {
          imageHash,
          name: asset.displayName,
          width: metrics?.width,
          height: metrics?.height,
          alphaBounds: metrics?.alphaBounds,
          mimeType
        },
        librarySource: {
          kind: 'downloaded',
          relativePath: asset.relativePath,
          name: asset.displayName,
          width: metrics?.width,
          height: metrics?.height,
          mimeType
        }
      }
    )
    for (const changedId of changedIds) {
      const changed = graph.getNode(changedId)
      if (changed && !snapshot.has(changedId)) snapshot.set(changedId, structuredClone(changed))
    }
  }

  return snapshot
}

function linkedLogoTargets(graph: SceneGraph, source: SceneNode): SceneNode[] {
  const data = readLogoData(source)
  if (!data) return []
  const shouldSyncByName = data.linkedByName === true
  const targets: SceneNode[] = []
  for (const node of graph.getAllNodes()) {
    const nodeData = readLogoData(node)
    if (!nodeData) continue
    if (node.id === source.id || (shouldSyncByName && node.name === source.name)) {
      targets.push(node)
    }
  }
  return targets
}

export function restoreReplacementPreviewSnapshot(
  graph: SceneGraph,
  snapshot: ReplacementPreviewSnapshot
) {
  for (const [nodeId, nodeSnapshot] of snapshot) {
    const node = graph.getNode(nodeId)
    if (!node) continue
    graph.updateNode(nodeId, structuredClone(nodeSnapshot))
  }
}

function resolveLogoAsset(value: string, logoLibrary: LocalLogoAsset[]): LocalLogoAsset | null {
  const normalizedValue = normalizeLogoLookup(value)
  return (
    logoLibrary.find((asset) => asset.relativePath === value) ??
    logoLibrary.find((asset) => asset.hash === value) ??
    logoLibrary.find((asset) => normalizeLogoLookup(asset.displayName) === normalizedValue) ??
    logoLibrary.find((asset) => normalizeLogoLookup(fileNameFromPath(asset.relativePath)) === normalizedValue) ??
    null
  )
}

function logoImageFill(imageHash: string, align: NonNullable<ReturnType<typeof readLogoData>>['align']): Fill {
  return {
    type: 'IMAGE',
    imageHash,
    imageScaleMode: 'FIT',
    horizontalAlignment: horizontalAlignmentForLogoAlign(align),
    verticalAlignment: 'CENTER',
    color: TRANSPARENT,
    opacity: 1,
    visible: true
  }
}

function horizontalAlignmentForLogoAlign(
  align: NonNullable<ReturnType<typeof readLogoData>>['align']
): 'START' | 'CENTER' | 'END' {
  if (align === 'left') return 'START'
  if (align === 'right') return 'END'
  return 'CENTER'
}

function looksLikeUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

function normalizeLogoLookup(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '')
}

function fileNameFromPath(path: string): string {
  return path.split('/').pop() || path
}
