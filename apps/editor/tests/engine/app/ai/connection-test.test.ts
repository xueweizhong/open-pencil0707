import { describe, expect, test } from 'bun:test'

import { classifyProviderConnectionError } from '@/app/ai/chat/connection-test'

describe('classifyProviderConnectionError', () => {
  test('classifies OpenAI-compatible top-level invalid key errors as auth failures', () => {
    expect(
      classifyProviderConnectionError({
        name: 'AI_APICallError',
        message: 'Unauthorized',
        statusCode: 401,
        responseBody: '{"code":"INVALID_API_KEY","message":"Invalid API key"}'
      })
    ).toBe('auth')
  })
})
