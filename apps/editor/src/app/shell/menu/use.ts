import { tryOnScopeDispose } from '@vueuse/core'

import { useEditorCommands, useI18n } from '@open-pencil/vue'
import type { EditorCommandId } from '@open-pencil/vue'

import { hasDesktopHostBridge } from '@/app/desktop-host/bridge'
import { useEditorStore } from '@/app/editor/active-store'
import { pasteClipboardToReplace } from '@/app/editor/clipboard/paste-to-replace'
import { executeClipboardCommand } from '@/app/editor/clipboard/system'
import { isHostAppActive } from '@/app/shell/host-activity'
import { isInputElement } from '@/app/shell/keyboard/focus'
import { createSharedEditorMenuActions } from '@/app/shell/menu/editor-actions'
import { importFileDialog, openFileDialog } from '@/app/shell/menu/files'
import {
  saveAsWithToast,
  saveWithToast,
  setAutosaveWithToast
} from '@/app/shell/menu/save-feedback'
import { useAppTheme } from '@/app/shell/theme'
import { checkForAppUpdate } from '@/app/shell/updater'
import { createTab, closeTab, activeTab } from '@/app/tabs'
import { readTauriClipboardText } from '@/app/tauri/clipboard'
import { isTauri } from '@/app/tauri/env'

const store = useEditorStore()
const COMMAND_MENU_IDS = new Set<string>([
  'edit.undo',
  'edit.redo',
  'selection.selectAll',
  'selection.duplicate',
  'selection.delete',
  'selection.group',
  'selection.ungroup',
  'selection.createComponent',
  'selection.createComponentSet',
  'selection.detachInstance',
  'selection.wrapInAutoLayout',
  'selection.booleanUnion',
  'selection.booleanSubtract',
  'selection.booleanIntersect',
  'selection.booleanExclude',
  'selection.flatten',
  'selection.outlineText',
  'selection.outlineStroke',
  'selection.bringToFront',
  'selection.sendToBack',
  'view.zoom100',
  'view.zoomFit',
  'view.zoomSelection'
])

export { importFileDialog, openFileDialog }
export { openFileFromPath } from '@/app/shell/menu/files'

const DESKTOP_HOST_MENU_EVENT_TYPE = 'gtw-editor-menu-event'
const NATIVE_EDITABLE_MENU_IDS = new Map<string, string>([
  ['copy', 'copy'],
  ['cut', 'cut'],
  ['paste', 'paste'],
  ['selection.selectAll', 'selectAll'],
  ['edit.undo', 'undo'],
  ['edit.redo', 'redo']
])

function activeElementWantsNativeEditCommand() {
  const active = document.activeElement
  return (
    isInputElement(active) ||
    Boolean(active instanceof HTMLElement && active.closest("[contenteditable='true']"))
  )
}

function insertTextIntoEditable(active: Element, text: string) {
  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
    const start = active.selectionStart ?? active.value.length
    const end = active.selectionEnd ?? start
    active.setRangeText(text, start, end, 'end')
    active.dispatchEvent(
      new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text })
    )
    return true
  }
  if (active instanceof HTMLElement && active.closest("[contenteditable='true']")) {
    return document.execCommand('insertText', false, text)
  }
  return false
}

function pasteIntoActiveEditableFromTauriClipboard(active: Element) {
  void readTauriClipboardText().then((text) => {
    if (!text) return undefined
    insertTextIntoEditable(active, text)
    return undefined
  })
}

function runNativeEditableMenuCommand(eventId: string) {
  const command = NATIVE_EDITABLE_MENU_IDS.get(eventId)
  if (!command || !activeElementWantsNativeEditCommand()) return false
  const active = document.activeElement
  if (command === 'paste' && active instanceof Element && isTauri()) {
    pasteIntoActiveEditableFromTauriClipboard(active)
    return true
  }
  try {
    document.execCommand(command)
  } catch {
    return false
  }
  return true
}

export function useMenu() {
  const tauri = isTauri()
  const desktopHost = hasDesktopHostBridge()
  if (!tauri && !desktopHost) return

  let unlisten: (() => void) | undefined
  const { setTheme } = useAppTheme()
  const { dialogs } = useI18n()
  const { runCommand } = useEditorCommands()

  const actions: Partial<Record<string, () => void>> = {
    new: () => createTab(),
    open: () => void openFileDialog(),
    close: () => {
      if (activeTab.value) closeTab(activeTab.value.id)
    },
    save: () => void saveWithToast(store),
    'save-as': () => void saveAsWithToast(store),
    'export-selection': () => {
      if (store.state.selectedIds.size > 0) void store.exportSelection(1, 'png')
    },
    'export-png': () => {
      if (store.state.selectedIds.size > 0) void store.exportSelection(1, 'png')
    },
    'export-svg': () => {
      if (store.state.selectedIds.size > 0) void store.exportSelection(1, 'svg')
    },
    'export-fig': () => {
      if (store.state.selectedIds.size > 0) void store.exportSelection(1, 'fig')
    },
    autosave: () => {
      setAutosaveWithToast(store, !store.state.autosaveEnabled)
    },
    copy: () => void executeClipboardCommand(store, 'copy'),
    cut: () => void executeClipboardCommand(store, 'cut'),
    paste: () => void executeClipboardCommand(store, 'paste'),
    'paste-to-replace': () => void pasteClipboardToReplace(store),
    'check-updates': () => void checkForAppUpdate({ messages: dialogs }),
    ...createSharedEditorMenuActions(setTheme)
  }

  function handleMenuEvent(eventId: string) {
    if (runNativeEditableMenuCommand(eventId)) return
    if (activeElementWantsNativeEditCommand()) return
    if (COMMAND_MENU_IDS.has(eventId)) {
      runCommand(eventId as EditorCommandId)
      return
    }
    actions[eventId]?.()
  }

  if (tauri) {
    void import('@tauri-apps/api/event').then(({ listen }) => {
      return listen<string>('menu-event', (event) => {
        handleMenuEvent(event.payload)
      }).then((fn) => {
        unlisten = fn
        return undefined
      })
    })
  } else {
    const handleDesktopHostMenuEvent = (event: MessageEvent<{ type?: unknown; id?: unknown }>) => {
      if (event.source !== window.parent) return
      if (event.data.type !== DESKTOP_HOST_MENU_EVENT_TYPE || typeof event.data.id !== 'string')
        return
      if (!isHostAppActive()) return
      handleMenuEvent(event.data.id)
    }
    window.addEventListener('message', handleDesktopHostMenuEvent)
    unlisten = () => window.removeEventListener('message', handleDesktopHostMenuEvent)
  }

  tryOnScopeDispose(() => unlisten?.())
}
