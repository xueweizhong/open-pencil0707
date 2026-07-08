import { describe, expect, test } from 'bun:test'

import {
  loadRulersVisibleSetting,
  saveRulersVisibleSetting
} from '@/app/editor/session/ruler-storage'

function createMemoryStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  const values = new Map<string, string>()
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value)
    },
    removeItem: (key) => {
      values.delete(key)
    }
  }
}

describe('ruler preference', () => {
  test('defaults to visible when no preference is stored', () => {
    expect(loadRulersVisibleSetting(createMemoryStorage())).toBe(true)
  })

  test('loads and saves ruler visibility', () => {
    const storage = createMemoryStorage()

    saveRulersVisibleSetting(false, storage)
    expect(loadRulersVisibleSetting(storage)).toBe(false)

    saveRulersVisibleSetting(true, storage)
    expect(loadRulersVisibleSetting(storage)).toBe(true)
  })
})
