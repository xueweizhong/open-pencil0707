import { IS_BROWSER } from '@open-pencil/core/constants'

const RULERS_VISIBLE_SETTING_KEY = 'open-pencil:rulers-visible'

type RulerStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function browserStorage(): RulerStorage | undefined {
  return IS_BROWSER ? window.localStorage : undefined
}

export function loadRulersVisibleSetting(storage = browserStorage()): boolean {
  const stored = storage?.getItem(RULERS_VISIBLE_SETTING_KEY)
  if (stored === 'false') return false
  if (stored === 'true') return true
  return true
}

export function saveRulersVisibleSetting(visible: boolean, storage = browserStorage()): void {
  if (!storage) return
  storage.setItem(RULERS_VISIBLE_SETTING_KEY, visible ? 'true' : 'false')
}

export function clearRulersVisibleSetting(storage = browserStorage()): void {
  storage?.removeItem(RULERS_VISIBLE_SETTING_KEY)
}
