import { readReplacementBinding, upsertReplacementBinding } from './metadata'
import { scanReplacementFields } from './scan'

import type { EditorStore } from '@/app/editor/session/create'
import type { ReplacementFieldScanResult } from './types'

export interface ReplacementFieldSettingsUpdate {
  fieldId: string
  name?: string
  aliases?: string[]
  required?: boolean
}

export function updateReplacementFieldSettings(
  store: EditorStore,
  update: ReplacementFieldSettingsUpdate
): ReplacementFieldScanResult {
  if (!update.fieldId.trim()) throw new Error('fieldId 不能为空。')
  const scan = scanReplacementFields(store.graph)
  const bindings = scan.bindings.filter((binding) => binding.fieldId === update.fieldId)
  if (bindings.length === 0) throw new Error(`未找到替换字段：${update.fieldId}`)

  for (const binding of bindings) {
    const node = store.graph.getNode(binding.nodeId)
    if (!node) continue
    const existing = readReplacementBinding(node)
    store.updateNodeWithUndo(
      node.id,
      {
        pluginData: upsertReplacementBinding(node.pluginData, {
          fieldId: update.fieldId,
          target: existing?.target ?? binding.target,
          name: update.name,
          aliases: update.aliases,
          required: update.required
        })
      },
      'Update replacement field settings'
    )
  }

  return scanReplacementFields(store.graph)
}
