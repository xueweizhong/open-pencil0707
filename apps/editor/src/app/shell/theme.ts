import { useLocalStorage, usePreferredDark } from '@vueuse/core'
import { computed, watch } from 'vue'

import type { RulerTheme } from '@open-pencil/core/canvas'
import { parseColor } from '@open-pencil/core/color'
import { IS_BROWSER } from '@open-pencil/core/constants'

import { getActiveEditorStoreOrNull } from '@/app/editor/active-store'

export type AppTheme = 'dark' | 'light' | 'auto'

const THEME_STORAGE_KEY = 'open-pencil:theme'
const HOST_THEME_STORAGE_KEY = 'gaotuya-template-designer-v2-theme-mode'
const HOST_THEME_MESSAGE_TYPE = 'gaotuya:set-theme'
const DEFAULT_THEME: AppTheme = 'dark'

function normalizeThemeSetting(value: unknown): AppTheme | null {
  if (value === 'light' || value === 'dark' || value === 'auto') return value
  return null
}

function normalizeResolvedTheme(value: unknown): 'dark' | 'light' | null {
  if (value === 'light' || value === 'dark') return value
  return null
}

function readHostThemeSettingFromUrl(): AppTheme | null {
  if (!IS_BROWSER || !('location' in globalThis)) return null
  const params = new URLSearchParams(globalThis.location.search)
  const themeMode = normalizeThemeSetting(params.get('gtwThemeMode'))
  if (themeMode) return themeMode
  return normalizeResolvedTheme(params.get('gtwResolvedTheme'))
}

function writeHostThemeSetting(value: AppTheme): void {
  hostTheme.value = value
}

const initialHostThemeSetting = readHostThemeSettingFromUrl()
const hostTheme = useLocalStorage<AppTheme>(
  HOST_THEME_STORAGE_KEY,
  initialHostThemeSetting ?? DEFAULT_THEME
)
const theme = useLocalStorage<AppTheme>(THEME_STORAGE_KEY, initialHostThemeSetting ?? DEFAULT_THEME)
if (initialHostThemeSetting) {
  writeHostThemeSetting(initialHostThemeSetting)
  theme.value = initialHostThemeSetting
}
const prefersDark = usePreferredDark()
const resolvedTheme = computed<'dark' | 'light'>(() => {
  if (theme.value === 'auto') return prefersDark.value ? 'dark' : 'light'
  return theme.value
})

function readRulerTheme(): RulerTheme | null {
  if (!IS_BROWSER || !('document' in globalThis)) return null
  const style = getComputedStyle(document.documentElement)
  return {
    background: parseColor(style.getPropertyValue('--color-ruler-bg')),
    border: parseColor(style.getPropertyValue('--color-ruler-border')),
    tick: parseColor(style.getPropertyValue('--color-ruler-tick')),
    text: parseColor(style.getPropertyValue('--color-ruler-text')),
    label: parseColor(style.getPropertyValue('--color-ruler-label'))
  }
}

function updateCanvasTheme(): void {
  if (!IS_BROWSER) return
  const store = getActiveEditorStoreOrNull()
  if (!store) return
  store.state.rulerTheme = readRulerTheme() ?? undefined
  store.requestRepaint()
}

function applyTheme(value: 'dark' | 'light', setting: AppTheme): void {
  if (!IS_BROWSER || !('document' in globalThis)) return
  document.documentElement.dataset.theme = value
  document.documentElement.dataset.themeSetting = setting
  document.documentElement.style.colorScheme = value
  updateCanvasTheme()
}

if (IS_BROWSER && 'addEventListener' in globalThis) {
  globalThis.addEventListener('message', (event: MessageEvent) => {
    const data = event.data as {
      type?: unknown
      themeMode?: unknown
      resolvedTheme?: unknown
    } | null
    if (!data || data.type !== HOST_THEME_MESSAGE_TYPE) return
    const nextTheme =
      normalizeThemeSetting(data.themeMode) ?? normalizeResolvedTheme(data.resolvedTheme)
    if (!nextTheme) return
    writeHostThemeSetting(nextTheme)
    theme.value = nextTheme
  })
}

export function useAppTheme() {
  watch([resolvedTheme, theme], ([value, setting]) => applyTheme(value, setting), {
    immediate: true
  })

  const isLight = computed(() => resolvedTheme.value === 'light')

  function setTheme(value: AppTheme): void {
    theme.value = value
  }

  function toggleTheme(): void {
    theme.value = isLight.value ? 'dark' : 'light'
  }

  return { theme, resolvedTheme, isLight, setTheme, toggleTheme }
}

applyTheme(resolvedTheme.value, theme.value)
