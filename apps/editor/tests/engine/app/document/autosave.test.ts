import { afterEach, describe, expect, test } from 'bun:test'
import { shallowReactive } from 'vue'

import { createAutosave } from '@/app/document/autosave'

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

describe('document autosave', () => {
  let dispose: (() => void) | undefined

  afterEach(() => {
    dispose?.()
    dispose = undefined
  })

  test('saves again when the document changes during an in-flight save', async () => {
    const state = shallowReactive({
      sceneVersion: 0,
      autosaveEnabled: true
    }) as Parameters<typeof createAutosave>[0]['state']
    let savedVersion = 0
    const saveRequests: number[] = []
    let firstSaveStarted: (() => void) | undefined
    const firstSaveStartedPromise = new Promise<void>((resolve) => {
      firstSaveStarted = resolve
    })
    let finishFirstSave: (() => void) | undefined

    const autosave = createAutosave({
      state,
      getSavedVersion: () => savedVersion,
      hasWritableSource: () => true,
      saveCurrentDocument: async (version) => {
        saveRequests.push(version)
        if (version === 1) {
          firstSaveStarted?.()
          await new Promise<void>((resolve) => {
            finishFirstSave = resolve
          })
        }
        savedVersion = version
      }
    })
    dispose = autosave.disposeAutosave

    state.sceneVersion = 1
    await firstSaveStartedPromise

    state.sceneVersion = 2
    finishFirstSave?.()
    await delay(50)

    expect(saveRequests).toEqual([1, 2])
    expect(savedVersion).toBe(2)
  })
})
