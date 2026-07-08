import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import type { EditorStore } from '@/app/editor/active-store'

import {
  listLocalLogoAssets,
  logoMimeTypeFromPath,
  readLocalLogoAsset,
  readLogoImageMetrics,
  type LocalLogoAsset
} from './logo-library'
import { applyLogoImageToLinkedLogosWithUndo } from './logo-sync'
import { readLogoData } from './metadata'

const SCHOOL_FIELD_NAME_HINTS = ['学校名称', '院校名称', '学校', '院校']

function normalizeAssetKey(value: string): string {
  return value
    .trim()
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[\s_-]+/g, '')
    .toLowerCase()
}

function fileNameFromPath(path: string): string {
  return path.split('/').pop() || path
}

export function shouldUseTextNodeAsSchoolNameField(node: SceneNode): boolean {
  if (node.type !== 'TEXT') return false
  const name = String(node.name || '').trim()
  if (!name) return false
  return SCHOOL_FIELD_NAME_HINTS.some((hint) => name.includes(hint))
}

export function findSchoolNameTextValue(graph: SceneGraph): string {
  for (const node of graph.getAllNodes()) {
    if (!shouldUseTextNodeAsSchoolNameField(node)) continue
    const value = String(node.text || '').trim()
    if (value) return value
  }
  return ''
}

export function matchLogoAssetForSchoolName(
  schoolName: string,
  assets: LocalLogoAsset[]
): LocalLogoAsset | null {
  const target = normalizeAssetKey(schoolName)
  if (!target) return null

  for (const asset of assets) {
    const displayName = normalizeAssetKey(asset.displayName || '')
    const fileName = normalizeAssetKey(fileNameFromPath(asset.relativePath))
    if (displayName === target || fileName === target) return asset
  }
  return null
}

export async function autoMatchLinkedLogosFromTemplateSchoolField(
  store: EditorStore,
  options: { label?: string } = {}
): Promise<string[]> {
  const schoolName = findSchoolNameTextValue(store.graph)
  if (!schoolName) return []

  const hasLinkedLogo = [...store.graph.getAllNodes()].some((node) => readLogoData(node)?.linkedByName === true)
  if (!hasLinkedLogo) return []

  const assets = await listLocalLogoAssets()
  const matchedAsset = matchLogoAssetForSchoolName(schoolName, assets)
  if (!matchedAsset) return []

  const mimeType = logoMimeTypeFromPath(matchedAsset.relativePath)
  const bytes = new Uint8Array(await readLocalLogoAsset(matchedAsset.relativePath))
  const imageHash = store.storeImage(bytes)
  const metrics = await readLogoImageMetrics(bytes, mimeType)

  return applyLogoImageToLinkedLogosWithUndo(
    store,
    {
      fill: {
        type: 'IMAGE',
        imageHash,
        imageScaleMode: 'FIT',
        color: { r: 0, g: 0, b: 0, a: 0 },
        opacity: 1,
        visible: true
      },
      asset: {
        imageHash,
        name: matchedAsset.displayName || fileNameFromPath(matchedAsset.relativePath),
        width: metrics?.width,
        height: metrics?.height,
        alphaBounds: metrics?.alphaBounds,
        mimeType
      },
      librarySource: {
        kind: 'downloaded',
        relativePath: matchedAsset.relativePath,
        name: matchedAsset.displayName,
        width: metrics?.width,
        height: metrics?.height,
        mimeType
      }
    },
    options.label ?? 'Auto match logo'
  )
}

export function installGaotuyaLogoAutoMatching(store: EditorStore): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null
  let running = false

  const schedule = () => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      if (running) return
      running = true
      void autoMatchLinkedLogosFromTemplateSchoolField(store, {
        label: 'Auto match logo'
      }).finally(() => {
        running = false
      })
    }, 120)
  }

  const unbindUpdated = store.onEditorEvent('node:updated', (id, changes) => {
    if (!('text' in changes) && !('name' in changes)) return
    const node = store.graph.getNode(id)
    if (!node || !shouldUseTextNodeAsSchoolNameField(node)) return
    schedule()
  })

  const unbindCreated = store.onEditorEvent('node:created', (node) => {
    if (!shouldUseTextNodeAsSchoolNameField(node) && !readLogoData(node)?.linkedByName) return
    schedule()
  })

  return () => {
    if (timer) clearTimeout(timer)
    unbindUpdated()
    unbindCreated()
  }
}
