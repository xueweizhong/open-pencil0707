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

type DocumentWriteTargetInput = {
  hasFilePath: boolean
  hasFileHandle: boolean
  hasDesktopHostBridge: boolean
  isTauri: boolean
}

export function selectDocumentWriteTarget({
  hasFilePath,
  hasFileHandle,
  hasDesktopHostBridge,
  isTauri
}: DocumentWriteTargetInput): 'desktop-host' | 'tauri' | 'file-handle' | null {
  if (hasFilePath && hasDesktopHostBridge) return 'desktop-host'
  if (hasFilePath && isTauri) return 'tauri'
  if (hasFileHandle) return 'file-handle'
  return null
}

function assertFigFileBytes(data: Uint8Array): Uint8Array {
  if (!(data instanceof Uint8Array)) {
    throw new TypeError('设计文件保存失败：导出结果不是二进制数据。')
  }
  if (data.byteLength < 4 || data[0] !== 0x50 || data[1] !== 0x4b) {
    throw new Error('设计文件保存失败：导出结果不是有效 .fig 数据。')
  }
  return data
}

export function createDocumentWriter({
  state,
  getFilePath,
  getFileHandle,
  setSavedVersion,
  setLastWriteTime
}: DocumentWriterOptions) {
  return async function writeFile(data: Uint8Array, savedVersion = state.sceneVersion) {
    const figData = assertFigFileBytes(data)
    setLastWriteTime(Date.now())
    const filePath = getFilePath()
    const fileHandle = getFileHandle()
    const target = selectDocumentWriteTarget({
      hasFilePath: !!filePath,
      hasFileHandle: !!fileHandle,
      hasDesktopHostBridge: hasDesktopHostBridge(),
      isTauri: isTauri()
    })
    if (target === 'desktop-host' && filePath) {
      const bytes = new Uint8Array(figData)
      await requestDesktopHost('writeAbsoluteFile', { path: filePath, bytes: bytes.buffer }, [
        bytes.buffer
      ])
      setSavedVersion(savedVersion)
      return
    }
    if (target === 'tauri' && filePath) {
      const { writeFile: tauriWrite } = await import('@tauri-apps/plugin-fs')
      await tauriWrite(filePath, figData)
      setSavedVersion(savedVersion)
      return
    }
    if (target === 'file-handle' && fileHandle) {
      const writable = await fileHandle.createWritable()
      await writable.write(new Uint8Array(figData))
      await writable.close()
      setSavedVersion(savedVersion)
    }
  }
}
