import { computed, ref } from 'vue'

import type { Effect } from '@open-pencil/scene-graph'

import {
  createEffectOptions,
  createDefaultEffect,
  createEffectControlActions,
  createEffectEditActions,
  isShadow
} from '#vue/controls/effects/helpers'
import { useEditor } from '#vue/editor/context'
import { useI18n } from '#vue/i18n/useI18n'

/**
 * Returns effect-editing helpers for property panels.
 *
 * This composable manages default effect creation, expanded-row state,
 * scrub-preview behavior, and effect type/color updates.
 */
export function useEffectsControls() {
  const editor = useEditor()
  const { panels } = useI18n()

  const expandedIndex = ref<number | null>(null)
  const effectsBeforeScrub = ref<Effect[] | null>(null)
  const editActions = createEffectEditActions(editor, effectsBeforeScrub)
  const controlActions = createEffectControlActions(expandedIndex)
  const effectOptions = computed(() => createEffectOptions(panels.value))

  return {
    expandedIndex,
    effectOptions,
    createDefaultEffect,
    isShadow,
    ...editActions,
    ...controlActions
  }
}
