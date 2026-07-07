import { watchDebounced } from '@vueuse/core'

import type { EditorState } from '@open-pencil/core/editor'

type AutosaveState = EditorState & { autosaveEnabled: boolean }

type AutosaveOptions = {
  state: AutosaveState
  getSavedVersion: () => number
  hasWritableSource: () => boolean
  saveCurrentDocument: (version: number) => Promise<void>
}

export function createAutosave({
  state,
  getSavedVersion,
  hasWritableSource,
  saveCurrentDocument
}: AutosaveOptions) {
  let saving = false

  async function saveDirtyVersion(version: number): Promise<void> {
    if (saving) return
    if (version === getSavedVersion()) return
    if (!state.autosaveEnabled) return
    if (!hasWritableSource()) return

    saving = true
    try {
      await saveCurrentDocument(version)
    } catch (e) {
      console.warn('Autosave failed:', e)
      return
    } finally {
      saving = false
    }

    const nextVersion = state.sceneVersion
    if (nextVersion !== getSavedVersion()) {
      await saveDirtyVersion(nextVersion)
    }
  }

  const stop = watchDebounced(
    () => state.sceneVersion,
    async (version) => {
      await saveDirtyVersion(version)
    },
    { debounce: 3000 }
  )

  return { disposeAutosave: stop }
}
