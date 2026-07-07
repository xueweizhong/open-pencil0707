import type { EditorState } from '@open-pencil/core/editor'

import { hasDesktopHostBridge } from '@/app/desktop-host/bridge'
import { downloadBlob } from '@/app/document/io/browser'
import { documentNameFromFigPath } from '@/app/document/io/names'
import {
  chooseBrowserFigSaveHandle,
  chooseDesktopHostFigSavePath,
  chooseTauriFigSavePath
} from '@/app/document/io/save-targets'
import { createDocumentWriter } from '@/app/document/io/write'
import { IS_TAURI } from '@/constants'

type SaveDocumentState = EditorState & { documentName: string }

type SaveActionsOptions = {
  state: SaveDocumentState
  buildFigFile: () => Uint8Array | Promise<Uint8Array>
  getFilePath: () => string | null
  setFilePath: (path: string | null) => void
  getFileHandle: () => FileSystemFileHandle | null
  setFileHandle: (handle: FileSystemFileHandle | null) => void
  getDownloadName: () => string | null
  setDownloadName: (name: string | null) => void
  setSavedVersion: (version: number) => void
  setLastWriteTime: (time: number) => void
  startWatchingFile: () => void
}

export function createSaveActions({
  state,
  buildFigFile,
  getFilePath,
  setFilePath,
  getFileHandle,
  setFileHandle,
  getDownloadName,
  setDownloadName,
  setSavedVersion,
  setLastWriteTime,
  startWatchingFile
}: SaveActionsOptions) {
  const writeFile = createDocumentWriter({
    state,
    getFilePath,
    getFileHandle,
    setSavedVersion,
    setLastWriteTime
  })

  async function buildVersionedFigFile() {
    const version = state.sceneVersion
    const data = await buildFigFile()
    return { data, version }
  }

  async function saveFigFile() {
    const filePath = getFilePath()
    const fileHandle = getFileHandle()
    const downloadName = getDownloadName()
    if (filePath || fileHandle) {
      const { data, version } = await buildVersionedFigFile()
      await writeFile(data, version)
      return true
    } else if (downloadName) {
      downloadBlob(new Uint8Array(await buildFigFile()), downloadName, 'application/octet-stream')
      return true
    }
    return saveFigFileAs()
  }

  async function saveFigFileAs() {
    const { data, version } = await buildVersionedFigFile()

    if (IS_TAURI) {
      const path = await chooseTauriFigSavePath()
      if (!path) return false
      setFilePath(path)
      setFileHandle(null)
      state.documentName = documentNameFromFigPath(path)
      await writeFile(data, version)
      startWatchingFile()
      return true
    }

    if (hasDesktopHostBridge()) {
      const path = await chooseDesktopHostFigSavePath()
      if (!path) return false
      setFilePath(path)
      setFileHandle(null)
      state.documentName = documentNameFromFigPath(path)
      await writeFile(data, version)
      startWatchingFile()
      return true
    }

    if (window.showSaveFilePicker) {
      const handle = await chooseBrowserFigSaveHandle()
      if (!handle) return false
      setFileHandle(handle)
      setFilePath(null)
      state.documentName = documentNameFromFigPath(handle.name)
      await writeFile(data, version)
      startWatchingFile()
      return true
    }

    const filename = prompt('Save as:', getDownloadName() ?? 'Untitled.fig')
    if (!filename) return false
    setDownloadName(filename)
    state.documentName = documentNameFromFigPath(filename)
    downloadBlob(new Uint8Array(data), filename, 'application/octet-stream')
    return true
  }

  return { saveFigFile, saveFigFileAs, writeFile }
}
