import { computed, ref } from 'vue'

import type { FontFamilyOption, LocalFontAccessState } from '@open-pencil/core/text'
import { useI18n } from '@open-pencil/vue'

import { localFontAccessState, requestLocalFontAccess } from '@/app/editor/fonts'

export interface FontSettingsActions {
  localFontAccessState: () => LocalFontAccessState
  requestLocalFontAccess: () => Promise<string[] | FontFamilyOption[]>
}

export type FontSettingsBusyAction = 'access' | 'clear' | 'refresh'

const defaultActions: FontSettingsActions = {
  localFontAccessState,
  requestLocalFontAccess
}

export function useFontSettings(actions: FontSettingsActions = defaultActions) {
  const { dialogs } = useI18n()
  const accessState = ref(actions.localFontAccessState())
  const busyAction = ref<FontSettingsBusyAction | null>(null)
  const status = ref('')

  const accessStateLabel = computed(() => {
    if (accessState.value === 'granted') return dialogs.value.enabled
    if (accessState.value === 'denied') return dialogs.value.denied
    if (accessState.value === 'unsupported') return dialogs.value.unavailable
    return dialogs.value.notRequested
  })

  const canRequestLocalFonts = computed(
    () => accessState.value === 'prompt' || accessState.value === 'denied'
  )

  async function refreshState() {
    busyAction.value = busyAction.value ?? 'refresh'
    try {
      accessState.value = actions.localFontAccessState()
    } finally {
      if (busyAction.value === 'refresh') busyAction.value = null
    }
  }

  async function requestAccess() {
    busyAction.value = 'access'
    status.value = ''
    try {
      await actions.requestLocalFontAccess()
      accessState.value = actions.localFontAccessState()
      status.value = dialogs.value.localFontAccessEnabled
    } catch {
      accessState.value = actions.localFontAccessState()
      status.value = dialogs.value.localFontAccessNotGranted
    } finally {
      busyAction.value = null
    }
  }

  return {
    accessState,
    accessStateLabel,
    busyAction,
    canRequestLocalFonts,
    status,
    refreshState,
    requestAccess
  }
}
