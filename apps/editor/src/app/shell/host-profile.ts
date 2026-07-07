import { computed, ref } from 'vue'

export const HOST_APP_CONTEXT_MESSAGE_TYPE = 'gaotuya:app-context'
export const HOST_NAVIGATE_HOME_MESSAGE_TYPE = 'gaotuya:navigate-home'

type HostProfile = {
  avatarDataUrl: string
  fullName: string
}

type HostAppContextMessage = {
  type?: unknown
  profile?: {
    avatarDataUrl?: unknown
    fullName?: unknown
  }
}

const hostProfile = ref<HostProfile>({
  avatarDataUrl: '',
  fullName: ''
})
let initialized = false

function normalizeHostAppContext(data: unknown): HostProfile | null {
  const message = data as HostAppContextMessage | null
  if (!message || message.type !== HOST_APP_CONTEXT_MESSAGE_TYPE) return null
  const profile = message.profile
  if (!profile) return null

  return {
    avatarDataUrl: typeof profile.avatarDataUrl === 'string' ? profile.avatarDataUrl : '',
    fullName: typeof profile.fullName === 'string' ? profile.fullName : ''
  }
}

function ensureHostProfileListener() {
  if (initialized || typeof window === 'undefined') return
  initialized = true
  window.addEventListener('message', (event: MessageEvent) => {
    const nextProfile = normalizeHostAppContext(event.data)
    if (!nextProfile) return
    hostProfile.value = nextProfile
  })
}

export function useHostProfile() {
  ensureHostProfileListener()
  return {
    profile: hostProfile,
    hasAvatar: computed(() => Boolean(hostProfile.value.avatarDataUrl))
  }
}

export function navigateHostHome() {
  if (typeof window === 'undefined') return
  window.parent?.postMessage({ type: HOST_NAVIGATE_HOME_MESSAGE_TYPE }, '*')
}
