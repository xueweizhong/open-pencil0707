import { computed, ref } from 'vue'

import { getActiveEditorStoreOrNull } from '@/app/editor/active-store'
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

type HostAppContextMessage = {
  type?: unknown
  profile?: {
    avatarDataUrl?: unknown
    fullName?: unknown
  }
  logo?: {
    bridgeLogoDataUrl?: unknown
  }
}

const hostProfile = ref<HostProfile>({
  avatarDataUrl: '',
  fullName: ''
})
const hostLogo = ref<HostLogo>({
  bridgeLogoDataUrl: ''
})
let initialized = false
let logoContextVersion = 0

function normalizeHostAppContext(data: unknown): { profile: HostProfile; logo: HostLogo } | null {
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
    }
  }
}

function ensureHostProfileListener() {
  if (initialized || !IS_BROWSER) return
  initialized = true
  window.addEventListener('message', (event: MessageEvent) => {
    const nextContext = normalizeHostAppContext(event.data)
    if (!nextContext) return
    hostProfile.value = nextContext.profile
    hostLogo.value = nextContext.logo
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
