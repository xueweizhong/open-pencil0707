import { useFileDialog } from '@vueuse/core'

import { setOpenPencilOpenFileHandler } from '@/app/browser-bridge'
import { hasDesktopHostBridge, requestDesktopHost } from '@/app/desktop-host/bridge'
import type { EditorStore } from '@/app/editor/session'
import { getActiveStore, openFileInNewTab } from '@/app/tabs'
import { isTauri } from '@/app/tauri/env'
import { IS_BROWSER } from '@/constants'

const fileDialog = useFileDialog({
  accept: '.fig,.pen,.html,.htm,.xhtml',
  multiple: false,
  reset: true
})

fileDialog.onChange((files) => {
  const file = files?.[0]
  if (file) void openFileInNewTab(file)
})

if (IS_BROWSER && 'window' in globalThis) {
  setOpenPencilOpenFileHandler(async (path: string) => {
    const response = await fetch(path)
    const blob = await response.blob()
    const name = path.split('/').pop() ?? 'file.fig'
    const file = new File([blob], name, { type: 'application/octet-stream' })
    await openFileInNewTab(file, undefined, path)
  })

  window.addEventListener('message', (event: MessageEvent) => {
    if (event.data?.type !== 'gaotuya:open-design-file' || typeof event.data.path !== 'string')
      return
    void openFileFromPath(event.data.path)
  })

  window.addEventListener('message', (event: MessageEvent) => {
    if (
      event.data?.type !== 'gaotuya:create-blank-design-file' ||
      typeof event.data.path !== 'string'
    ) {
      return
    }
    void (async () => {
      try {
        await createBlankDesignFileAtPath(getActiveStore(), event.data.path)
        event.source?.postMessage(
          { type: 'gaotuya:blank-design-file-created', path: event.data.path },
          { targetOrigin: event.origin }
        )
      } catch (error) {
        event.source?.postMessage(
          {
            type: 'gaotuya:blank-design-file-created',
            path: event.data.path,
            error: error instanceof Error ? error.message : String(error)
          },
          { targetOrigin: event.origin }
        )
      }
    })()
  })
}

type BlankDesignFileStore = Pick<
  EditorStore,
  'setPlannedFilePath' | 'saveFigFile' | 'startWatchingCurrentFile'
>

export async function createBlankDesignFileAtPath(
  store: BlankDesignFileStore,
  path: string
): Promise<void> {
  store.setPlannedFilePath(path)
  await store.saveFigFile()
  store.startWatchingCurrentFile()
}

export async function readTauriDesignFile(path: string): Promise<File> {
  const { readFile } = await import('@tauri-apps/plugin-fs')
  const bytes = await readFile(path)
  return new File([bytes], path.split('/').pop() ?? 'file.fig')
}

export async function readDesktopHostDesignFile(path: string): Promise<File> {
  const bytes = await requestDesktopHost<ArrayBuffer>('readAbsoluteFile', { path })
  return new File([bytes], path.split('/').pop() ?? 'file.fig')
}

export function selectDesignFileReadTarget({
  hasDesktopHostBridge,
  isTauri
}: {
  hasDesktopHostBridge: boolean
  isTauri: boolean
}): 'desktop-host' | 'tauri' | null {
  if (hasDesktopHostBridge) return 'desktop-host'
  if (isTauri) return 'tauri'
  return null
}

export async function chooseTauriOpenPath(): Promise<string | null> {
  const { open } = await import('@tauri-apps/plugin-dialog')
  const path = await open({
    filters: [{ name: 'Design file', extensions: ['fig', 'pen', 'html', 'htm', 'xhtml'] }],
    multiple: false
  })
  return typeof path === 'string' ? path : null
}

export async function chooseDesktopHostOpenPath(): Promise<string | null> {
  if (!hasDesktopHostBridge()) return null
  return (await requestDesktopHost<string | undefined>('chooseDesignOpenPath')) ?? null
}

export async function openFileFromPath(path: string) {
  const target = selectDesignFileReadTarget({
    hasDesktopHostBridge: hasDesktopHostBridge(),
    isTauri: isTauri()
  })
  if (!target) return
  const file =
    target === 'desktop-host' ? await readDesktopHostDesignFile(path) : await readTauriDesignFile(path)
  await openFileInNewTab(file, undefined, path)
}

export async function openFileDialog() {
  if (isTauri()) {
    const path = await chooseTauriOpenPath()
    if (!path) return
    await openFileFromPath(path)
    return
  }

  if (hasDesktopHostBridge()) {
    const path = await chooseDesktopHostOpenPath()
    if (!path) return
    await openFileFromPath(path)
    return
  }

  if (window.showOpenFilePicker) {
    try {
      const [handle] = await window.showOpenFilePicker({
        types: [
          {
            description: 'Design file',
            accept: {
              'application/octet-stream': ['.fig'],
              'application/json': ['.pen'],
              'text/html': ['.html', '.htm'],
              'application/xhtml+xml': ['.xhtml'],
              'text/plain': ['.pen']
            }
          }
        ]
      })
      const file = await handle.getFile()
      await openFileInNewTab(file, handle)
      return
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
    }
  }

  fileDialog.open()
}

export async function importFileDialog() {
  await openFileDialog()
}
