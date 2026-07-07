import { randomHex } from '@open-pencil/core/random'
import { IS_BROWSER } from '@open-pencil/core/constants'

type HostAiTaskKind =
  | 'image.generate'
  | 'image.edit'
  | 'video.generate'
  | 'audio.generate'
  | 'image.removeBackground'

type HostAiTaskResponse<T> =
  | { type?: unknown; id?: unknown; ok: true; result: T }
  | { type?: unknown; id?: unknown; ok: false; error?: string }

const REQUEST_TYPE = 'gtw-ai-task-request'
const RESPONSE_TYPE = 'gtw-ai-task-response'
const timeoutMs = 10 * 60 * 1000

export function canUseHostAiTasks() {
  return IS_BROWSER && window.parent !== window
}

export function requestHostAiTask<T>(
  kind: HostAiTaskKind,
  payload?: unknown,
  transfers: Transferable[] = []
): Promise<T> {
  if (!canUseHostAiTasks()) {
    return Promise.reject(new Error('当前环境没有搞图鸭 AI 任务宿主。'))
  }

  return new Promise((resolve, reject) => {
    const id = createRequestId()
    const timeout = window.setTimeout(() => {
      cleanup()
      reject(new Error('搞图鸭 AI 任务响应超时。'))
    }, timeoutMs)
    const cleanup = () => {
      window.clearTimeout(timeout)
      window.removeEventListener('message', handleMessage)
    }
    const handleMessage = (event: MessageEvent<HostAiTaskResponse<T>>) => {
      if (event.source !== window.parent) return
      if (event.data.type !== RESPONSE_TYPE || event.data.id !== id) return
      cleanup()
      if (event.data.ok) {
        resolve(event.data.result)
      } else {
        reject(new Error(event.data.error || '搞图鸭 AI 任务失败。'))
      }
    }
    window.addEventListener('message', handleMessage)
    window.parent.postMessage({ type: REQUEST_TYPE, id, kind, payload }, '*', transfers)
  })
}

function createRequestId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `gtw-ai-task-${Date.now().toString(36)}-${randomHex(8)}`
}
