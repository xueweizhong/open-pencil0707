import { describe, expect, test } from 'bun:test'

import { applyHostAISettings, keyStorageKey } from '@/app/ai/chat/storage'

function createMemoryStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  const values = new Map<string, string>()
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => {
      values.delete(key)
    }
  }
}

describe('applyHostAISettings', () => {
  test('stores host API key in the target provider bucket after restart sync', () => {
    const storage = createMemoryStorage()
    storage.setItem(keyStorageKey('openrouter'), 'openrouter-key')

    applyHostAISettings(
      {
        providerID: 'openai-compatible',
        apiKey: 'compatible-key',
        modelID: 'anthropic/claude-sonnet-4.6',
        customBaseURL: 'https://aixj.vip',
        customModelID: 'gpt-5.4',
        customAPIType: 'responses',
        maxOutputTokens: 16384
      },
      storage
    )

    expect(storage.getItem(keyStorageKey('openrouter'))).toBe('openrouter-key')
    expect(storage.getItem(keyStorageKey('openai-compatible'))).toBe('compatible-key')
  })
})
