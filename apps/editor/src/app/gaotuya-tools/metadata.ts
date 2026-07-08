import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import type { ExtensionToolId } from '@open-pencil/core/editor'
import type { Rect } from '@open-pencil/scene-graph/primitives'

export const GAOTUYA_PLUGIN_ID = 'gaotuya'
export const GAOTUYA_LOGO_TOOL = 'gaotuya.logo' as ExtensionToolId
export const GAOTUYA_QRCODE_TOOL = 'gaotuya.qrcode' as ExtensionToolId
export const GAOTUYA_LOGO_KEY = 'gaotuya/logo'
export const GAOTUYA_QRCODE_KEY = 'gaotuya/qrcode'

export interface GaotuyaLogoNodeData {
  kind: 'logo'
  version: 1
  asset?: {
    imageHash?: string
    name?: string
    width?: number
    height?: number
    alphaBounds?: Rect
    mimeType?: string
  }
  librarySource?: {
    kind: 'downloaded'
    relativePath: string
    name?: string
    width?: number
    height?: number
    mimeType?: string
  }
  fit: 'contain' | 'fill'
  align: 'left' | 'center' | 'right'
  safePadding: number
  linkedByName?: boolean
  bridgeLogo: {
    visible: boolean
    scale: number
    offset: number
  }
}

export interface GaotuyaQRCodeNodeData {
  kind: 'qrcode'
  version: 1
  value: string
  sourceType: 'url' | 'text'
  errorCorrectionLevel: 'M'
  cornerRadius: number
  transparentBackground: boolean
}

export function defaultLogoData(): GaotuyaLogoNodeData {
  return {
    kind: 'logo',
    version: 1,
    fit: 'contain',
    align: 'center',
    safePadding: 12,
    bridgeLogo: {
      visible: true,
      scale: 0.8,
      offset: 40
    }
  }
}

export function defaultQRCodeData(): GaotuyaQRCodeNodeData {
  return {
    kind: 'qrcode',
    version: 1,
    value: 'https://gaotuya.com',
    sourceType: 'url',
    errorCorrectionLevel: 'M',
    cornerRadius: 0,
    transparentBackground: false
  }
}

export function readLogoData(node: SceneNode | null | undefined): GaotuyaLogoNodeData | null {
  return readGaotuyaData<GaotuyaLogoNodeData>(node, GAOTUYA_LOGO_KEY, 'logo')
}

export function readQRCodeData(node: SceneNode | null | undefined): GaotuyaQRCodeNodeData | null {
  const data = readGaotuyaData<Partial<GaotuyaQRCodeNodeData> & { kind: 'qrcode'; version: 1 }>(
    node,
    GAOTUYA_QRCODE_KEY,
    'qrcode'
  )
  if (!data) return null
  return {
    ...data,
    transparentBackground: data.transparentBackground === true
  } as GaotuyaQRCodeNodeData
}

export function writeLogoData(
  graph: SceneGraph,
  node: SceneNode,
  data: GaotuyaLogoNodeData
) {
  writeGaotuyaData(graph, node, GAOTUYA_LOGO_KEY, data)
}

export function writeQRCodeData(
  graph: SceneGraph,
  node: SceneNode,
  data: GaotuyaQRCodeNodeData
) {
  writeGaotuyaData(graph, node, GAOTUYA_QRCODE_KEY, data)
}

export function upsertGaotuyaPluginData(
  pluginData: SceneNode['pluginData'],
  key: string,
  value: unknown
): SceneNode['pluginData'] {
  const next = pluginData.filter(
    (entry) => !(entry.pluginId === GAOTUYA_PLUGIN_ID && entry.key === key)
  )
  next.push({ pluginId: GAOTUYA_PLUGIN_ID, key, value: JSON.stringify(value) })
  return next
}

function writeGaotuyaData(
  graph: SceneGraph,
  node: SceneNode,
  key: string,
  data: GaotuyaLogoNodeData | GaotuyaQRCodeNodeData
) {
  graph.updateNode(node.id, {
    pluginData: upsertGaotuyaPluginData(node.pluginData, key, data)
  })
}

function readGaotuyaData<T extends { kind: string; version: number }>(
  node: SceneNode | null | undefined,
  key: string,
  kind: T['kind']
): T | null {
  const raw = node?.pluginData.find(
    (entry) => entry.pluginId === GAOTUYA_PLUGIN_ID && entry.key === key
  )?.value
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<T>
    if (value.kind !== kind || value.version !== 1) return null
    return value as T
  } catch {
    return null
  }
}
