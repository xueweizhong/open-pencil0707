import { ref } from 'vue'

import { IS_BROWSER } from '@open-pencil/core/constants'

const HOST_APP_CONTEXT_MESSAGE_TYPE = 'gaotuya:app-context'

type HostAppContextMessage = {
  type?: unknown
  appKey?: unknown
  active?: unknown
}

const hostActive = ref(true)
let listening = false

function ensureHostActivityListener() {
  if (listening || !IS_BROWSER) return
  listening = true
  window.addEventListener('message', (event: MessageEvent<HostAppContextMessage>) => {
    if (event.source !== window.parent) return
    const message = event.data
    if (message.type !== HOST_APP_CONTEXT_MESSAGE_TYPE) return
    if (message.appKey !== 'editor') return
    hostActive.value = message.active !== false
  })
}

export function isHostAppActive() {
  ensureHostActivityListener()
  return hostActive.value
}

export function useHostActivity() {
  ensureHostActivityListener()
  return { active: hostActive }
}
