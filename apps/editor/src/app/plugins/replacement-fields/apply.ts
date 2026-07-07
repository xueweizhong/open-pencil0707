import { readLogoImageMetrics, logoMimeTypeFromPath, type LocalLogoAsset } from '@/app/gaotuya-tools/logo-library'
import { applyLogoImageToNamedLinkedLogosWithUndo } from '@/app/gaotuya-tools/logo-sync'
import { GAOTUYA_QRCODE_KEY, readLogoData, readQRCodeData, upsertGaotuyaPluginData } from '@/app/gaotuya-tools/metadata'

import { scanReplacementFields } from './scan'

import type { EditorStore } from '@/app/editor/session/create'
import { TRANSPARENT } from '@open-pencil/core/constants'
import type { Fill } from '@open-pencil/scene-graph'
import type { ReplacementFieldScanResult } from './types'

export interface ApplyReplacementRowContext {
  store: EditorStore
  values: Record<string, string>
  logoLibrary?: LocalLogoAsset[]
  readLogoAsset?: (relativePath: string) => Promise<ArrayBuffer>
}

export async function applyReplacementRow({
  store,
  values,
  logoLibrary = [],
  readLogoAsset
}: ApplyReplacementRowContext): Promise<ReplacementFieldScanResult> {
  const scan = scanReplacementFields(store.graph)
  for (const binding of scan.bindings) {
    const rawValue = values[binding.fieldId]
    if (rawValue === '') continue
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
