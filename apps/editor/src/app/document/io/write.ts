import type { EditorState } from '@open-pencil/core/editor'

import { hasDesktopHostBridge, requestDesktopHost } from '@/app/desktop-host/bridge'
import { isTauri } from '@/app/tauri/env'

type WriteDocumentState = EditorState

type DocumentWriterOptions = {
  state: WriteDocumentState
  getFilePath: () => string | null
  getFileHandle: () => FileSystemFileHandle | null
  setSavedVersion: (version: number) => void
  setLastWriteTime: (time: number) => void
}

export function createDocumentWriter({
  state,
  getFilePath,
  getFileHandle,
  setSavedVersion,
  setLastWriteTime
}: DocumentWriterOptions) {
  return async function writeFile(data: Uint8Array, savedVersion = state.sceneVersion) {
    setLastWriteTime(Date.now())
    const filePath = getFilePath()
    const fileHandle = getFileHandle()
    if (filePath && isTauri()) {
      const { writeFile: tauriWrite } = await import('@tauri-apps/plugin-fs')
      await tauriWrite(filePath, data)
      setSavedVersion(savedVersion)
      return
    }
    if (filePath && hasDesktopHostBridge()) {
      const bytes = new Uint8Array(data)
      await requestDesktopHost('writeAbsoluteFile', { path: filePath, bytes: bytes.buffer }, [
        bytes.buffer
      ])
      setSavedVersion(savedVersion)
      return
    }
    if (fileHandle) {
      const writable = await fileHandle.createWritable()
      await writable.write(new Uint8Array(data))
      await writable.close()
      setSavedVersion(savedVersion)
    }
  }
}
