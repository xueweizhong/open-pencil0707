import { GAOTUYA_PLUGIN_ID, upsertGaotuyaPluginData } from '@/app/gaotuya-tools/metadata'

import type { SceneNode } from '@open-pencil/scene-graph'
import type { ReplacementFieldBinding } from './types'

export const GAOTUYA_REPLACEMENT_BINDING_KEY = 'gaotuya/replacement-binding'

export function readReplacementBinding(node: SceneNode): ReplacementFieldBinding | null {
  const raw = node.pluginData.find(
    (entry) => entry.pluginId === GAOTUYA_PLUGIN_ID && entry.key === GAOTUYA_REPLACEMENT_BINDING_KEY
  )?.value
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<ReplacementFieldBinding>
    if (
      typeof value.fieldId !== 'string' ||
      (value.target !== 'text.characters' && value.target !== 'logo.asset' && value.target !== 'qrcode.value')
    ) {
      return null
    }
    return {
      fieldId: value.fieldId,
      target: value.target,
      name: typeof value.name === 'string' && value.name.trim() ? value.name : undefined,
      aliases: Array.isArray(value.aliases)
        ? value.aliases.filter((alias): alias is string => typeof alias === 'string' && alias.trim().length > 0)
        : undefined,
      required: typeof value.required === 'boolean' ? value.required : undefined
    }
  } catch {
    return null
  }
}

export function upsertReplacementBinding(
  pluginData: SceneNode['pluginData'],
  binding: ReplacementFieldBinding
): SceneNode['pluginData'] {
  return upsertGaotuyaPluginData(pluginData, GAOTUYA_REPLACEMENT_BINDING_KEY, binding)
}
