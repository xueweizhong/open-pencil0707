import { streamText } from 'ai'

import {
  aiHTTPRuntime,
  createLanguageModel,
  resolveLanguageModelID,
  type ModelConfig
} from '@/app/ai/chat/model'

export type ProviderConnectionTestResult =
  | { ok: true }
  | { ok: false; reason: ProviderConnectionTestFailureReason; detail: string }

export type ProviderConnectionTestFailureReason =
  | 'missing-api-key'
  | 'missing-base-url'
  | 'missing-model'
  | 'invalid-base-url'
  | 'auth'
  | 'model-not-found'
  | 'api-type'
  | 'browser-network'
  | 'network'
  | 'unknown'

function isCompatibleProvider(providerID: ModelConfig['providerID']): boolean {
  return providerID === 'openai-compatible' || providerID === 'anthropic-compatible'
}

function validateConfig(config: ModelConfig): ProviderConnectionTestFailureReason | null {
  if (!config.apiKey.trim()) return 'missing-api-key'
  if (isCompatibleProvider(config.providerID)) {
    if (!config.customBaseURL.trim()) return 'missing-base-url'
    try {
      const url = new URL(config.customBaseURL.trim())
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'invalid-base-url'
    } catch {
      return 'invalid-base-url'
    }
  }
  if (!resolveLanguageModelID(config).trim()) return 'missing-model'
  return null
}

type ProviderErrorShape = {
  statusCode?: unknown
  status?: unknown
  responseStatusCode?: unknown
  responseStatus?: unknown
  code?: unknown
  url?: unknown
  responseBody?: unknown
  data?: unknown
  response?: { status?: unknown }
}

function isProviderErrorShape(error: unknown): error is ProviderErrorShape {
  return typeof error === 'object' && error !== null
}

function statusNumber(value: unknown): number | null {
  if (typeof value === 'number') return value
  if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value)
  return null
}

function errorStatus(error: unknown): number | null {
  if (!isProviderErrorShape(error)) return null
  return (
    statusNumber(error.statusCode) ??
    statusNumber(error.status) ??
    statusNumber(error.responseStatusCode) ??
    statusNumber(error.responseStatus) ??
    statusNumber(error.code) ??
    statusNumber(error.response?.status)
  )
}

function errorText(error: unknown): string {
  if (error instanceof Error) {
    const extraText = isProviderErrorShape(error)
      ? [error.responseBody, error.data].map(errorValueText).filter(Boolean).join(' ')
      : ''
    return `${error.name}: ${error.message} ${extraText}`.trim()
  }
  return String(error)
}

function errorValueText(value: unknown): string {
  if (typeof value === 'string') return value
  if (!value || typeof value !== 'object') return ''
  try {
    return JSON.stringify(value)
  } catch {
    return ''
  }
}

function classifyStatus(
  status: number | null,
  text: string
): ProviderConnectionTestFailureReason | null {
  if (status === 401 || status === 403) return 'auth'
  if (status === 404) return 'model-not-found'
  if (status !== 400 && status !== 405) return null
  if (text.includes('model')) return 'model-not-found'
  if (text.includes('responses') || text.includes('chat') || text.includes('endpoint')) {
    return 'api-type'
  }
  return null
}

function classifyMessage(text: string): ProviderConnectionTestFailureReason | null {
  if (
    text.includes('api key') ||
    text.includes('authentication') ||
    text.includes('unauthorized')
  ) {
    return 'auth'
  }
  if (text.includes('model') && (text.includes('not found') || text.includes('does not exist'))) {
    return 'model-not-found'
  }
  if (
    text.includes('failed to fetch') ||
    text.includes('networkerror') ||
    text.includes('load failed')
  ) {
    return aiHTTPRuntime() === 'browser' ? 'browser-network' : 'network'
  }
  if (text.includes('connection') || text.includes('network') || text.includes('timeout')) {
    return 'network'
  }
  return null
}

export function classifyProviderConnectionError(error: unknown): ProviderConnectionTestFailureReason {
  const text = errorText(error).toLowerCase()
  return classifyStatus(errorStatus(error), text) ?? classifyMessage(text) ?? 'unknown'
}

function errorURL(error: unknown): string | null {
  if (!isProviderErrorShape(error) || typeof error.url !== 'string') return null
  return error.url
}

function truncate(value: string, maxLength = 500): string {
  if (value.length <= maxLength) return value
  return `${value.slice(0, maxLength)}…`
}

export function describeProviderConnectionError(error: unknown): string {
  const parts = [`runtime=${aiHTTPRuntime()}`]
  const url = errorURL(error)
  const status = errorStatus(error)
  const text = errorText(error)
  if (url) parts.push(`url=${url}`)
  if (status !== null) parts.push(`status=${status}`)
  if (text) parts.push(`error=${truncate(text.replace(/\s+/g, ' '))}`)
  return parts.join(' | ')
}

export async function testProviderConnection(
  config: ModelConfig
): Promise<ProviderConnectionTestResult> {
  const invalidReason = validateConfig(config)
  if (invalidReason) return { ok: false, reason: invalidReason, detail: `runtime=${aiHTTPRuntime()}` }

  try {
    const result = streamText({
      model: createLanguageModel(config),
      prompt: 'Reply with OK.',
      maxOutputTokens: 16,
      abortSignal: AbortSignal.timeout(15_000)
    })
    await result.text
    return { ok: true }
  } catch (error) {
    return {
      ok: false,
      reason: classifyProviderConnectionError(error),
      detail: describeProviderConnectionError(error)
    }
  }
}
