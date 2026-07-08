import { useLocalStorage } from '@vueuse/core'
import { ref, watch } from 'vue'

import {
  DEFAULT_WEB_FONT_PROVIDER_SETTINGS,
  WEB_FONT_PROVIDER_IDS,
  fontManager,
  styleToWeight,
  textNeededFallbackScripts,
  type FontFamilyOption,
  type LocalFontAccessState,
  type WebFontProviderId
} from '@open-pencil/core/text'
import { IS_BROWSER } from '@open-pencil/core/constants'
import type { SceneGraph } from '@open-pencil/scene-graph'
import { dialogMessages } from '@open-pencil/vue'

import { hasDesktopHostBridge, requestDesktopHost } from '@/app/desktop-host/bridge'
import { toast } from '@/app/shell/ui'
import { isTauri } from '@/app/tauri/env'

if (typeof navigator !== 'undefined') {
  fontManager.setFallbackUserAgent(navigator.userAgent)
}

export type FontProviderSettings = Record<WebFontProviderId, boolean>

const LOCAL_ONLY_FONT_PROVIDER_SETTINGS = Object.fromEntries(
  WEB_FONT_PROVIDER_IDS.map((provider) => [provider, false])
) as FontProviderSettings

export const onlineFontsEnabled = useLocalStorage('op-online-fonts-enabled', false)
export const fontProviderSettings = useLocalStorage<FontProviderSettings>(
  'op-font-providers',
  LOCAL_ONLY_FONT_PROVIDER_SETTINGS
)

onlineFontsEnabled.value = false
fontProviderSettings.value = {
  ...DEFAULT_WEB_FONT_PROVIDER_SETTINGS,
  ...LOCAL_ONLY_FONT_PROVIDER_SETTINGS
}

watch(
  [onlineFontsEnabled, fontProviderSettings],
  () => {
    fontManager.setOnlineFontProviders({})
  },
  { deep: true, immediate: true }
)

let tauriFontCacheConfigured = false
let webFontUnavailableToastShown = false
export const fontLibraryVersion = ref(0)

const HOST_FONT_LIBRARY_CHANGED_MESSAGE_TYPE = 'gaotuya:font-library-changed'
let hostFontLibraryRefreshListenerInstalled = false

export function refreshFontLibrary(): void {
  tauriFontsPromise = null
  fontFamiliesPromise = null
  fontFamiliesCache = null
  fontLibraryVersion.value += 1
}

export function installHostFontLibraryRefreshListener(): void {
  if (hostFontLibraryRefreshListenerInstalled || !IS_BROWSER) return
  hostFontLibraryRefreshListenerInstalled = true
  window.addEventListener('message', (event: MessageEvent) => {
    if (event.source !== window.parent) return
    if (event.data?.type !== HOST_FONT_LIBRARY_CHANGED_MESSAGE_TYPE) return
    refreshFontLibrary()
  })
}

function hasDesktopSystemFontRuntime(): boolean {
  return isTauri() || hasDesktopHostBridge()
}

function showWebFontUnavailableToast(): void {
  if (
    webFontUnavailableToastShown ||
    hasDesktopSystemFontRuntime() ||
    !onlineFontsEnabled.value
  )
    return
  if (!WEB_FONT_PROVIDER_IDS.some((provider) => fontProviderSettings.value[provider])) return
  webFontUnavailableToastShown = true
  toast.warning(dialogMessages.get().webFontProvidersRequireDesktopApp)
}

function configureTauriFontCache() {
  if (tauriFontCacheConfigured || !hasDesktopSystemFontRuntime()) return
  tauriFontCacheConfigured = true
  fontManager.setHostFallbackFontLoader(loadHostFallbackFont)
}

configureTauriFontCache()

interface TauriFontFamily {
  family: string
  displayName?: string
  styles: string[]
}

let tauriFontsPromise: Promise<TauriFontFamily[]> | null = null
let fontFamiliesPromise: Promise<FontFamilyOption[]> | null = null
let fontFamiliesCache: FontFamilyOption[] | null = null
const hostFontLoadPromises = new Map<string, Promise<ArrayBuffer | null>>()
let hostFontLoadQueue = Promise.resolve()

async function getTauriFonts(): Promise<TauriFontFamily[]> {
  if (!tauriFontsPromise) {
    tauriFontsPromise = listHostSystemFonts()
      .then((fonts) => {
        return fonts
      })
      .catch(() => {
        tauriFontsPromise = null
        return []
      })
  }
  return tauriFontsPromise
}

async function listHostSystemFonts(): Promise<TauriFontFamily[]> {
  if (isTauri()) {
    const { invoke } = await import('@tauri-apps/api/core')
    return invoke<TauriFontFamily[]>('list_system_fonts')
  }
  if (hasDesktopHostBridge()) return requestDesktopHost<TauriFontFamily[]>('listSystemFonts')
  return []
}

export function preloadFonts(): Promise<void> {
  configureTauriFontCache()
  if (!hasDesktopSystemFontRuntime()) return Promise.resolve()
  return listFamilies().then(() => undefined)
}

export function localFontAccessState(): LocalFontAccessState {
  return hasDesktopSystemFontRuntime() ? 'granted' : fontManager.localAccessState()
}

export async function requestLocalFontAccess(): Promise<FontFamilyOption[]> {
  if (hasDesktopSystemFontRuntime()) return listFamilies()
  await fontManager.requestLocalFontAccess()
  return listFamilies()
}

export async function listFamilies(): Promise<FontFamilyOption[]> {
  configureTauriFontCache()
  if (hasDesktopSystemFontRuntime()) {
    return getCachedDesktopFamilies()
  }
  showWebFontUnavailableToast()
  return fontManager.listFamilyOptions()
}

async function getCachedDesktopFamilies(): Promise<FontFamilyOption[]> {
  if (fontFamiliesCache) return fontFamiliesCache
  if (!fontFamiliesPromise) {
    fontFamiliesPromise = getTauriFonts()
      .then((systemFonts) => {
        const byFamily = new Map<string, FontFamilyOption>()
        for (const font of systemFonts)
          byFamily.set(font.family, {
            family: font.family,
            ...(font.displayName ? { displayName: font.displayName } : {}),
            source: 'local'
          })
        const families = [...byFamily.values()].sort((a, b) =>
          (a.displayName || a.family).localeCompare(b.displayName || b.family, 'zh-Hans-CN')
        )
        fontFamiliesCache = families
        return families
      })
      .catch((error) => {
        fontFamiliesPromise = null
        throw error
      })
  }
  return fontFamiliesPromise
}

export async function listFonts(): Promise<TauriFontFamily[]> {
  configureTauriFontCache()
  if (hasDesktopSystemFontRuntime()) {
    return getTauriFonts()
  }
  return []
}

export async function ensureGraphFonts(
  graph: SceneGraph,
  nodeIds: string[],
  onFontLoaded?: () => void
): Promise<boolean> {
  const fontKeys = fontManager.collectFontKeys(graph, nodeIds)
  const missing = fontKeys.filter(([family, style]) => !fontManager.isStyleLoaded(family, style))
  let loaded = false
  for (const [family, style] of missing) {
    const result = await loadFont(family, style)
    if (result) {
      loaded = true
      onFontLoaded?.()
    }
    await yieldToBrowser()
  }
  const fallbackScripts = neededFallbackScriptsForNodes(graph, nodeIds)
  if (fallbackScripts.length > 0) {
    const fallbacks = await fontManager.ensureFallbackPack(fallbackScripts)
    if (Object.values(fallbacks).some((families) => families.length > 0)) clearTextPictures(graph)
  } else if (loaded) {
    clearTextPictures(graph)
  }
  return loaded || fallbackScripts.length > 0
}

export interface CurrentPageFontTarget {
  graph: SceneGraph
  state: {
    currentPageId: string
  }
  requestRender: () => void
}

export async function ensureCurrentPageFonts(target: CurrentPageFontTarget): Promise<boolean> {
  const page = target.graph.getNode(target.state.currentPageId)
  if (!page) return false

  const changed = await ensureGraphFonts(target.graph, page.childIds, target.requestRender)
  if (changed) target.requestRender()
  return changed
}

function neededFallbackScriptsForNodes(graph: SceneGraph, nodeIds: string[]) {
  const scripts = new Set<ReturnType<typeof textNeededFallbackScripts>[number]>()
  const collect = (id: string) => {
    const node = graph.getNode(id)
    if (!node) return
    if (node.type === 'TEXT') {
      for (const script of textNeededFallbackScripts(node)) scripts.add(script)
    }
    for (const childId of node.childIds) collect(childId)
  }
  for (const id of nodeIds) collect(id)
  return [...scripts]
}

function clearTextPictures(graph: SceneGraph): void {
  for (const [, node] of graph.nodes) {
    if (node.type === 'TEXT') node.textPicture = null
  }
}

export async function loadFont(family: string, style = 'Regular'): Promise<ArrayBuffer | null> {
  configureTauriFontCache()
  if (hasDesktopSystemFontRuntime()) {
    const loaded = fontManager.loadedData(family, style)
    if (loaded) return loaded

    const key = `${family}\0${style}`
    const pending = hostFontLoadPromises.get(key)
    if (pending) return pending

    const promise = loadDesktopFontSerially(family, style).finally(() => {
      hostFontLoadPromises.delete(key)
    })
    hostFontLoadPromises.set(key, promise)
    const systemFont = await promise
    if (systemFont) return systemFont
    return null
  }

  const loaded = await fontManager.loadFont(family, style)
  if (!loaded) showWebFontUnavailableToast()
  return loaded
}

async function loadDesktopFontSerially(
  family: string,
  style: string
): Promise<ArrayBuffer | null> {
  const task = hostFontLoadQueue
    .catch(() => undefined)
    .then(async () => {
      try {
        const buffer = await loadHostSystemFont(family, style)
        fontManager.markLoaded(family, style, buffer)

        if (typeof FontFace !== 'undefined' && typeof document !== 'undefined') {
          const weight = styleToWeight(style)
          const italic = style.toLowerCase().includes('italic') ? 'italic' : 'normal'
          const face = new FontFace(family, buffer, { weight: String(weight), style: italic })
          await face.load()
          document.fonts.add(face)
        }

        return buffer
      } catch {
        return null
      }
    })
  hostFontLoadQueue = task.then(
    () => undefined,
    () => undefined
  )
  return task
}

function yieldToBrowser(): Promise<void> {
  if (typeof requestAnimationFrame === 'function') {
    return new Promise((resolve) => {
      requestAnimationFrame(() => resolve())
    })
  }
  return Promise.resolve()
}

async function loadHostFallbackFont(family: string, style: string): Promise<ArrayBuffer | null> {
  try {
    return await loadHostSystemFont(family, style)
  } catch {
    return null
  }
}

async function loadHostSystemFont(family: string, style: string): Promise<ArrayBuffer> {
  if (isTauri()) {
    const { invoke } = await import('@tauri-apps/api/core')
    const data = await invoke<number[]>('load_system_font', { family, style })
    return new Uint8Array(data).buffer
  }
  return requestDesktopHost<ArrayBuffer>('loadSystemFont', { family, style })
}
