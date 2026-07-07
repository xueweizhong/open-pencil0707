import { useLocalStorage } from '@vueuse/core'

import { IS_BROWSER } from '@open-pencil/core/constants'

const AUTOSAVE_SETTING_KEY = 'open-pencil:autosave-enabled'
const autosaveSetting = useLocalStorage(AUTOSAVE_SETTING_KEY, false)

export function loadAutosaveEnabledSetting(): boolean {
  if (!IS_BROWSER) return false
  return autosaveSetting.value
}

export function saveAutosaveEnabledSetting(enabled: boolean): void {
  if (!IS_BROWSER) return
  autosaveSetting.value = enabled
}
