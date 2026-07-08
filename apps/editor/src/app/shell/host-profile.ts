import { computed, ref } from 'vue'

import { getActiveEditorStoreOrNull } from '@/app/editor/active-store'
import {
  applyHostAISettings,
  hasUserAISettings,
  notifyHostAISettings
} from '@/app/ai/chat/storage'
import { saveAutosaveEnabledSetting } from '@/app/editor/session/autosave-storage'
import {
  prepareGaotuyaBridgeLogoDataUrl,
  setGaotuyaBridgeLogoDataUrl
} from '@/app/gaotuya-tools/render'

import { IS_BROWSER } from '@open-pencil/core/constants'

export const HOST_APP_CONTEXT_MESSAGE_TYPE = 'gaotuya:app-context'
export const HOST_APP_CONTEXT_REQUEST_MESSAGE_TYPE = 'gaotuya:request-app-context'
export const HOST_NAVIGATE_HOME_MESSAGE_TYPE = 'gaotuya:navigate-home'

type HostProfile = {
  avatarDataUrl: string
  fullName: string
}

type HostLogo = {
  bridgeLogoDataUrl: string
}

type HostEditorPreferences = {
  autosaveEnabled: boolean | null
  ai: unknown
}

type AutosavePreferenceTarget = {
  state: {
    autosaveEnabled: boolean
  }
}

type HostAppContextMessage = {
  type?: unknown
  profile?: {
    avatarDataUrl?: unknown
    fullName?: unknown
  }
  logo?: {
    bridgeLogoDataUrl?: unknown
  }
  editor?: {
    autosaveEnabled?: unknown
    ai?: unknown
  }
}

const hostProfile = ref<HostProfile>({
  avatarDataUrl: '',
  fullName: ''
})
const hostLogo = ref<HostLogo>({
  bridgeLogoDataUrl: ''
})
const hostEditorPreferences = ref<HostEditorPreferences>({
  autosaveEnabled: null,
  ai: undefined
})
let initialized = false
let logoContextVersion = 0

function normalizeHostAppContext(
  data: unknown
): { profile: HostProfile; logo: HostLogo; editor: HostEditorPreferences } | null {
  const message = data as HostAppContextMessage | null
  if (!message || message.type !== HOST_APP_CONTEXT_MESSAGE_TYPE) return null
  const profile = message.profile
  if (!profile) return null

  return {
    profile: {
      avatarDataUrl: typeof profile.avatarDataUrl === 'string' ? profile.avatarDataUrl : '',
      fullName: typeof profile.fullName === 'string' ? profile.fullName : ''
    },
    logo: {
      bridgeLogoDataUrl:
        typeof message.logo?.bridgeLogoDataUrl === 'string' ? message.logo.bridgeLogoDataUrl : ''
    },
    editor: {
      autosaveEnabled:
        typeof message.editor?.autosaveEnabled === 'boolean'
          ? message.editor.autosaveEnabled
          : null,
      ai: message.editor?.ai
    }
  }
}

function applyHostEditorPreferences(preferences: HostEditorPreferences): void {
  if (preferences.autosaveEnabled === null) return
  saveAutosaveEnabledSetting(preferences.autosaveEnabled)
  const store = getActiveEditorStoreOrNull()
  if (!store) return
  store.state.autosaveEnabled = preferences.autosaveEnabled
}

function hasHostAISettings(value: unknown): boolean {
  const settings = value as
    | {
        providerID?: unknown
        apiKey?: unknown
        modelID?: unknown
        customBaseURL?: unknown
        customModelID?: unknown
        customAPIType?: unknown
        maxOutputTokens?: unknown
      }
    | null
  if (!settings || typeof settings !== 'object') return false
  return (
    (typeof settings.apiKey === 'string' && settings.apiKey.length > 0) ||
    (typeof settings.customBaseURL === 'string' && settings.customBaseURL.length > 0) ||
    (typeof settings.customModelID === 'string' && settings.customModelID.length > 0) ||
    (typeof settings.providerID === 'string' && settings.providerID !== 'openrouter') ||
    (typeof settings.modelID === 'string' && settings.modelID !== 'anthropic/claude-sonnet-4.6') ||
    settings.customAPIType === 'responses' ||
    (typeof settings.maxOutputTokens === 'number' &&
      Number.isFinite(settings.maxOutputTokens) &&
      settings.maxOutputTokens !== 16384)
  )
}

function syncHostAISettings(preferences: HostEditorPreferences): void {
  if (hasHostAISettings(preferences.ai)) {
    applyHostAISettings(preferences.ai)
    return
  }
  if (hasUserAISettings()) notifyHostAISettings()
}

export function syncHostEditorPreferencesToStore(store: AutosavePreferenceTarget): void {
  const autosaveEnabled = hostEditorPreferences.value.autosaveEnabled
  if (autosaveEnabled === null) return
  store.state.autosaveEnabled = autosaveEnabled
}

function ensureHostProfileListener() {
  if (initialized || !IS_BROWSER) return
  initialized = true
  window.addEventListener('message', (event: MessageEvent) => {
    const nextContext = normalizeHostAppContext(event.data)
    if (!nextContext) return
    hostProfile.value = nextContext.profile
    hostLogo.value = nextContext.logo
    hostEditorPreferences.value = nextContext.editor
    applyHostEditorPreferences(nextContext.editor)
    syncHostAISettings(nextContext.editor)
    const version = ++logoContextVersion
    void prepareGaotuyaBridgeLogoDataUrl(nextContext.logo.bridgeLogoDataUrl)
      .then((preparedDataUrl) => {
        if (version !== logoContextVersion) return undefined
        setGaotuyaBridgeLogoDataUrl(preparedDataUrl)
        getActiveEditorStoreOrNull()?.requestRender()
        return undefined
      })
      .catch(() => {
        if (version !== logoContextVersion) return
        setGaotuyaBridgeLogoDataUrl(nextContext.logo.bridgeLogoDataUrl)
        getActiveEditorStoreOrNull()?.requestRender()
      })
  })
  window.parent.postMessage({ type: HOST_APP_CONTEXT_REQUEST_MESSAGE_TYPE, appKey: 'editor' }, '*')
}

export function installHostAppContextListener() {
  ensureHostProfileListener()
}

export function useHostProfile() {
  ensureHostProfileListener()
  return {
    profile: hostProfile,
    hasAvatar: computed(() => Boolean(hostProfile.value.avatarDataUrl))
  }
}

export function useHostLogo() {
  ensureHostProfileListener()
  return {
    logo: hostLogo,
    hasBridgeLogo: computed(() => Boolean(hostLogo.value.bridgeLogoDataUrl))
  }
}

export function navigateHostHome() {
  if (!IS_BROWSER) return
  window.parent.postMessage({ type: HOST_NAVIGATE_HOME_MESSAGE_TYPE }, '*')
}
