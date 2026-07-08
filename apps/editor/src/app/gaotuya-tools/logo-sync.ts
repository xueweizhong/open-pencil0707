import type { Fill, SceneGraph } from '@open-pencil/scene-graph'
import type { EditorStore } from '@/app/editor/active-store'

import { GAOTUYA_LOGO_KEY, readLogoData, upsertGaotuyaPluginData, type GaotuyaLogoNodeData } from './metadata'

export interface LogoImageSyncPayload {
  fill: Fill
  asset: NonNullable<GaotuyaLogoNodeData['asset']>
  librarySource?: GaotuyaLogoNodeData['librarySource']
}

function fillAlignmentForLogoAlign(align: GaotuyaLogoNodeData['align']): Fill['horizontalAlignment'] {
  if (align === 'left') return 'START'
  if (align === 'right') return 'END'
  return 'CENTER'
}

function logoFillForNode(fill: Fill, data: GaotuyaLogoNodeData): Fill {
  return {
    ...fill,
    imageScaleMode: 'FIT',
    horizontalAlignment: fillAlignmentForLogoAlign(data.align),
    verticalAlignment: 'CENTER'
  }
}

export function applyLogoImageToNamedLinkedLogos(
  graph: SceneGraph,
  sourceNodeId: string,
  payload: LogoImageSyncPayload
): string[] {
  const source = graph.getNode(sourceNodeId)
  const sourceData = readLogoData(source)
  if (!source || !sourceData) return []

  const shouldSyncByName = sourceData.linkedByName === true
  const targetName = source.name
  const changedIds: string[] = []

  for (const node of graph.getAllNodes()) {
    const data = readLogoData(node)
    if (!data) continue
    if (node.id !== source.id) {
      if (!shouldSyncByName) continue
      if (node.name !== targetName) continue
    }

    graph.updateNode(node.id, {
      fills: [logoFillForNode(payload.fill, data)],
      pluginData: upsertGaotuyaPluginData(node.pluginData, GAOTUYA_LOGO_KEY, {
        ...data,
        fit: 'contain',
        asset: payload.asset,
        librarySource: payload.librarySource
      })
    })
    changedIds.push(node.id)
  }

  return changedIds
}

export function applyLogoImageToLinkedLogos(
  graph: SceneGraph,
  payload: LogoImageSyncPayload
): string[] {
  const changedIds: string[] = []

  for (const node of graph.getAllNodes()) {
    const data = readLogoData(node)
    if (!data?.linkedByName) continue

    graph.updateNode(node.id, {
      fills: [logoFillForNode(payload.fill, data)],
      pluginData: upsertGaotuyaPluginData(node.pluginData, GAOTUYA_LOGO_KEY, {
        ...data,
        fit: 'contain',
        asset: payload.asset,
        librarySource: payload.librarySource
      })
    })
    changedIds.push(node.id)
  }

  return changedIds
}

export function applyLogoImageToNamedLinkedLogosWithUndo(
  store: EditorStore,
  sourceNodeId: string,
  payload: LogoImageSyncPayload,
  label = 'Update logo image'
): string[] {
  const before = store.snapshotPage()
  const changedIds = applyLogoImageToNamedLinkedLogos(store.graph, sourceNodeId, payload)
  if (changedIds.length === 0) return changedIds
  const after = store.snapshotPage()
  store.pushUndoEntry({
    label,
    forward: () => store.restorePageFromSnapshot(after),
    inverse: () => store.restorePageFromSnapshot(before)
  })
  store.requestRender()
  return changedIds
}

export function applyLogoImageToLinkedLogosWithUndo(
  store: EditorStore,
  payload: LogoImageSyncPayload,
  label = 'Update logo image'
): string[] {
  const before = store.snapshotPage()
  const changedIds = applyLogoImageToLinkedLogos(store.graph, payload)
  if (changedIds.length === 0) return changedIds
  const after = store.snapshotPage()
  store.pushUndoEntry({
    label,
    forward: () => store.restorePageFromSnapshot(after),
    inverse: () => store.restorePageFromSnapshot(before)
  })
  store.requestRender()
  return changedIds
}
