import { useLocalStorage } from '@vueuse/core'
import { computed, watch } from 'vue'

import {
  AI_PROVIDERS,
  DEFAULT_AI_MODEL,
  DEFAULT_AI_PROVIDER,
  IS_BROWSER,
  IS_TAURI
} from '@open-pencil/core/constants'
import type { AIProviderID } from '@open-pencil/core/constants'
import { setPexelsApiKey, setUnsplashAccessKey } from '@open-pencil/core/tools'

const STORAGE_PREFIX = 'open-pencil:'
const LEGACY_KEY_STORAGE = `${STORAGE_PREFIX}openrouter-api-key`

export function keyStorageKey(id: string) {
  return `${STORAGE_PREFIX}ai-key:${id}`
}

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function browserStorage(): KeyValueStorage | null {
  return IS_BROWSER ? window.localStorage : null
}

function migrateLegacyStorage() {
  const storage = browserStorage()
  if (!storage) return
  const legacyKey = storage.getItem(LEGACY_KEY_STORAGE)
  if (legacyKey) {
    storage.setItem(keyStorageKey('openrouter'), legacyKey)
    storage.removeItem(LEGACY_KEY_STORAGE)
    if (!storage.getItem(`${STORAGE_PREFIX}ai-provider`)) {
      storage.setItem(`${STORAGE_PREFIX}ai-provider`, 'openrouter')
    }
  }
}

if (IS_BROWSER) migrateLegacyStorage()

export const providerID = useLocalStorage<AIProviderID>(
  `${STORAGE_PREFIX}ai-provider`,
  DEFAULT_AI_PROVIDER
)
const apiKeyStorageKey = computed(() => keyStorageKey(providerID.value))
export const apiKey = useLocalStorage(apiKeyStorageKey, '')
export const modelID = useLocalStorage(`${STORAGE_PREFIX}ai-model`, DEFAULT_AI_MODEL)
export const customBaseURL = useLocalStorage(`${STORAGE_PREFIX}ai-base-url`, '')
export const customModelID = useLocalStorage(`${STORAGE_PREFIX}ai-custom-model`, '')
export const customAPIType = useLocalStorage<'completions' | 'responses'>(
  `${STORAGE_PREFIX}ai-api-type`,
  'completions'
)
export const maxOutputTokens = useLocalStorage(`${STORAGE_PREFIX}ai-max-output-tokens`, 16384)
export const pexelsApiKey = useLocalStorage(`${STORAGE_PREFIX}pexels-api-key`, '')
export const unsplashAccessKey = useLocalStorage(`${STORAGE_PREFIX}unsplash-access-key`, '')

export type AIChatSettingsSnapshot = {
  providerID: AIProviderID
  apiKey: string
  modelID: string
  customBaseURL: string
  customModelID: string
  customAPIType: 'completions' | 'responses'
  maxOutputTokens: number
}

const HOST_EDITOR_PREFERENCES_MESSAGE_TYPE = 'gaotuya:editor-preferences'
let skipNextProviderDefaultModel = false

function isProviderID(value: unknown): value is AIProviderID {
  return typeof value === 'string' && AI_PROVIDERS.some((provider) => provider.id === value)
}

function normalizeAISettingsSnapshot(value: unknown): AIChatSettingsSnapshot | null {
  const settings = value as Partial<AIChatSettingsSnapshot> | null
  if (!settings || typeof settings !== 'object') return null
  return {
    providerID: isProviderID(settings.providerID) ? settings.providerID : DEFAULT_AI_PROVIDER,
    apiKey: typeof settings.apiKey === 'string' ? settings.apiKey : '',
    modelID: typeof settings.modelID === 'string' ? settings.modelID : DEFAULT_AI_MODEL,
    customBaseURL: typeof settings.customBaseURL === 'string' ? settings.customBaseURL : '',
    customModelID: typeof settings.customModelID === 'string' ? settings.customModelID : '',
    customAPIType:
      settings.customAPIType === 'completions' || settings.customAPIType === 'responses'
        ? settings.customAPIType
        : 'completions',
    maxOutputTokens:
      typeof settings.maxOutputTokens === 'number' && Number.isFinite(settings.maxOutputTokens)
        ? Math.max(1024, Math.min(128000, Math.round(settings.maxOutputTokens)))
        : 16384
  }
}

export function getAISettingsSnapshot(): AIChatSettingsSnapshot {
  return {
    providerID: providerID.value,
    apiKey: apiKey.value,
    modelID: modelID.value,
    customBaseURL: customBaseURL.value,
    customModelID: customModelID.value,
    customAPIType: customAPIType.value,
    maxOutputTokens: maxOutputTokens.value
  }
}

export function hasUserAISettings(settings = getAISettingsSnapshot()): boolean {
  return (
    !!settings.apiKey ||
    !!settings.customBaseURL ||
    !!settings.customModelID ||
    settings.providerID !== DEFAULT_AI_PROVIDER ||
    settings.modelID !== DEFAULT_AI_MODEL ||
    settings.customAPIType !== 'completions' ||
    settings.maxOutputTokens !== 16384
  )
}

export function applyHostAISettings(
  value: unknown,
  storage: KeyValueStorage | null = browserStorage()
): boolean {
  const settings = normalizeAISettingsSnapshot(value)
  if (!settings) return false
  if (providerID.value !== settings.providerID) skipNextProviderDefaultModel = true
  providerID.value = settings.providerID
  modelID.value = settings.modelID
  customBaseURL.value = settings.customBaseURL
  customModelID.value = settings.customModelID
  customAPIType.value = settings.customAPIType
  maxOutputTokens.value = settings.maxOutputTokens
  setProviderAPIKey(settings.providerID, settings.apiKey, storage)
  return true
}

export function notifyHostAISettings(): void {
  if (!IS_BROWSER || window.parent === window) return
  window.parent.postMessage(
    {
      type: HOST_EDITOR_PREFERENCES_MESSAGE_TYPE,
      editor: {
        ai: getAISettingsSnapshot()
      }
    },
    '*'
  )
}

export const providerDef = computed(
  () => AI_PROVIDERS.find((p) => p.id === providerID.value) ?? AI_PROVIDERS[0]
)

export const isACPProvider = computed(() => providerID.value.startsWith('acp:'))

export const isConfigured = computed(() => {
  if (isACPProvider.value) return IS_TAURI
  if (!apiKey.value) return false
  const needsBaseURL =
    providerID.value === 'openai-compatible' || providerID.value === 'anthropic-compatible'
  if (needsBaseURL && !customBaseURL.value) return false
  return true
})

export function setAPIKey(key: string) {
  apiKey.value = key
}

export function setProviderAPIKey(
  id: AIProviderID,
  key: string,
  storage: KeyValueStorage | null = browserStorage()
) {
  if (providerID.value === id) apiKey.value = key
  if (storage) storage.setItem(keyStorageKey(id), key)
}

export function registerAIChatEffects(markTransportDirty: () => void) {
  watch(
    pexelsApiKey,
    (key) => {
      setPexelsApiKey(key || null)
    },
    { immediate: true }
  )

  watch(
    unsplashAccessKey,
    (key) => {
      setUnsplashAccessKey(key || null)
    },
    { immediate: true }
  )

  const markAISettingsDirty = () => {
    markTransportDirty()
    notifyHostAISettings()
  }

  watch(providerID, (id) => {
    const def = AI_PROVIDERS.find((p) => p.id === id)
    if (skipNextProviderDefaultModel) {
      skipNextProviderDefaultModel = false
    } else if (def?.defaultModel) {
      modelID.value = def.defaultModel
    }
    markAISettingsDirty()
  })

  watch(modelID, markAISettingsDirty)
  watch(customModelID, markAISettingsDirty)
  watch(customAPIType, markAISettingsDirty)
  watch(apiKey, markAISettingsDirty)
  watch(customBaseURL, markAISettingsDirty)
  watch(maxOutputTokens, markAISettingsDirty)
}
