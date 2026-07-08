import type { EditorStore } from '@/app/editor/session'
import {
  notifyHostAutosaveEnabledSetting,
  saveAutosaveEnabledSetting
} from '@/app/editor/session/autosave-storage'
import { toast } from '@/app/shell/ui'

type SaveStore = Pick<
  EditorStore,
  'getDocumentFilePath' | 'saveFigFile' | 'saveFigFileAs' | 'state'
>

export async function saveWithToast(store: SaveStore) {
  try {
    if (await store.saveFigFile()) {
      toast.info('已保存')
    }
  } catch (error) {
    toast.error(error instanceof Error ? `保存失败：${error.message}` : '保存失败')
  }
}

export async function saveAsWithToast(store: SaveStore) {
  try {
    if (await store.saveFigFileAs()) {
      toast.info('已保存副本')
    }
  } catch (error) {
    toast.error(error instanceof Error ? `另存为失败：${error.message}` : '另存为失败')
  }
}

export function setAutosaveWithToast(store: SaveStore, enabled: boolean) {
  store.state.autosaveEnabled = enabled
  saveAutosaveEnabledSetting(enabled)
  notifyHostAutosaveEnabledSetting(enabled)
  if (!enabled) {
    toast.info('自动保存已关闭')
    return
  }
  toast.info(
    store.getDocumentFilePath() ? '自动保存已开启' : '自动保存已开启，保存到本地文件后生效'
  )
}
