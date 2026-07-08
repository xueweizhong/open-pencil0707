<script setup lang="ts">
import { computed, ref } from 'vue'
import { TRANSPARENT } from '@open-pencil/core/constants'
import type { PatternAlignment } from '@open-pencil/scene-graph'
import { useSelectionState } from '@open-pencil/vue'

import { useEditorStore } from '@/app/editor/active-store'
import {
  listLocalLogoAssets,
  logoMimeTypeFromPath,
  readLogoImageMetrics,
  readLocalLogoAsset,
  type LocalLogoAsset
} from '@/app/gaotuya-tools/logo-library'
import { autoMatchLinkedLogosFromTemplateSchoolField } from '@/app/gaotuya-tools/logo-auto-match'
import { applyLogoImageToNamedLinkedLogosWithUndo } from '@/app/gaotuya-tools/logo-sync'
import { GAOTUYA_LOGO_KEY, readLogoData, upsertGaotuyaPluginData } from '@/app/gaotuya-tools/metadata'
import { useHostLogo } from '@/app/shell/host-profile'
import PanelSection from '@/components/ui/PanelSection.vue'

const store = useEditorStore()
const { selectedNode: node } = useSelectionState()
const data = computed(() => readLogoData(node.value))
const { hasBridgeLogo } = useHostLogo()
const fileInputRef = ref<HTMLInputElement | null>(null)
const libraryOpen = ref(false)
const libraryLoading = ref(false)
const libraryError = ref('')
const logoAssets = ref<LocalLogoAsset[]>([])

function updateLogoData(patch: Record<string, unknown>) {
  const current = data.value
  const target = node.value
  if (!current || !target) return
  store.updateNodeWithUndo(
    target.id,
    {
      pluginData: upsertGaotuyaPluginData(target.pluginData, GAOTUYA_LOGO_KEY, {
        ...current,
        ...patch
      })
    },
    'Update logo'
  )
}

function updateBridgeLogo(patch: Partial<NonNullable<ReturnType<typeof readLogoData>>['bridgeLogo']>) {
  const current = data.value
  if (!current) return
  updateLogoData({
    bridgeLogo: {
      ...current.bridgeLogo,
      ...patch
    }
  })
}

function onBridgeVisibleChange(event: Event) {
  updateBridgeLogo({ visible: (event.target as HTMLInputElement).checked })
}

function onBridgeScaleChange(event: Event) {
  updateBridgeLogo({ scale: Number((event.target as HTMLInputElement).value) || 0.8 })
}

function onBridgeOffsetChange(event: Event) {
  updateBridgeLogo({ offset: Math.max(0, Number((event.target as HTMLInputElement).value) || 0) })
}

function onSafePaddingChange(event: Event) {
  updateLogoData({ safePadding: Math.max(0, Number((event.target as HTMLInputElement).value) || 0) })
}

function onLinkedByNameChange(event: Event) {
  const linkedByName = (event.target as HTMLInputElement).checked
  updateLogoData({ linkedByName })
  if (linkedByName) {
    void autoMatchLinkedLogosFromTemplateSchoolField(store, {
      label: 'Auto match logo'
    })
  }
}

function fillAlignmentForLogoAlign(align: NonNullable<ReturnType<typeof readLogoData>>['align']): PatternAlignment {
  if (align === 'left') return 'START'
  if (align === 'right') return 'END'
  return 'CENTER'
}

async function onLogoFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  const current = data.value
  const target = node.value
  if (!file || !current || !target) return
  const bytes = new Uint8Array(await file.arrayBuffer())
  const imageHash = store.storeImage(bytes)
  const metrics = await readLogoImageMetrics(bytes, file.type || undefined)
  applyLogoImageToNamedLinkedLogosWithUndo(
    store,
    target.id,
    {
      fill: {
        type: 'IMAGE',
        imageHash,
        imageScaleMode: 'FIT',
        horizontalAlignment: fillAlignmentForLogoAlign(current.align),
        verticalAlignment: 'CENTER',
        color: TRANSPARENT,
        opacity: 1,
        visible: true
      },
      asset: {
        imageHash,
        name: file.name,
        width: metrics?.width,
        height: metrics?.height,
        alphaBounds: metrics?.alphaBounds,
        mimeType: file.type || undefined
      }
    },
    'Update logo image'
  )
}

async function toggleLogoLibrary() {
  libraryOpen.value = !libraryOpen.value
  if (libraryOpen.value && logoAssets.value.length === 0) await loadLogoLibrary()
}

async function loadLogoLibrary() {
  libraryLoading.value = true
  libraryError.value = ''
  try {
    logoAssets.value = await listLocalLogoAssets()
  } catch (error) {
    libraryError.value = error instanceof Error ? error.message : String(error)
  } finally {
    libraryLoading.value = false
  }
}

async function chooseLogoAsset(asset: LocalLogoAsset) {
  const current = data.value
  const target = node.value
  if (!current || !target) return
  libraryError.value = ''
  try {
    const bytes = new Uint8Array(await readLocalLogoAsset(asset.relativePath))
    const imageHash = store.storeImage(bytes)
    const mimeType = logoMimeTypeFromPath(asset.relativePath)
    const metrics = await readLogoImageMetrics(bytes, mimeType)
    applyLogoImageToNamedLinkedLogosWithUndo(
      store,
      target.id,
      {
        fill: {
          type: 'IMAGE',
          imageHash,
          imageScaleMode: 'FIT',
          horizontalAlignment: fillAlignmentForLogoAlign(current.align),
          verticalAlignment: 'CENTER',
          color: TRANSPARENT,
          opacity: 1,
          visible: true
        },
        asset: {
          imageHash,
          name: asset.displayName,
          width: metrics?.width,
          height: metrics?.height,
          alphaBounds: metrics?.alphaBounds,
          mimeType
        },
        librarySource: {
          kind: 'downloaded',
          relativePath: asset.relativePath,
          name: asset.displayName,
          width: metrics?.width,
          height: metrics?.height,
          mimeType
        }
      },
      'Update logo image'
    )
    libraryOpen.value = false
  } catch (error) {
    libraryError.value = error instanceof Error ? error.message : String(error)
  }
}

function fileNameFromPath(path: string) {
  return path.split('/').pop() || path
}
</script>

<template>
  <PanelSection v-if="data" label="Logo" data-test-id="gaotuya-logo-section">
    <div class="space-y-1.5">
      <button
        class="w-full rounded border border-border bg-input px-2 py-1 text-left text-xs text-surface hover:bg-hover"
        type="button"
        @click="toggleLogoLibrary"
      >
        从本地资源库选择
      </button>
      <div v-if="libraryOpen" class="rounded border border-border bg-panel p-1.5 shadow-lg">
        <div class="mb-1 flex items-center justify-between gap-2">
          <span class="text-[10px] text-muted">本地 Logo 资源</span>
          <button class="text-[10px] text-muted hover:text-surface" type="button" @click="loadLogoLibrary">
            刷新
          </button>
        </div>
        <div v-if="libraryLoading" class="rounded bg-input px-2 py-2 text-[11px] text-muted">
          正在读取资源库…
        </div>
        <div v-else-if="libraryError" class="rounded bg-input px-2 py-2 text-[11px] text-danger">
          {{ libraryError }}
        </div>
        <div v-else-if="logoAssets.length === 0" class="rounded bg-input px-2 py-2 text-[11px] text-muted">
          本地资源库还没有下载 Logo。
        </div>
        <div v-else class="grid max-h-52 grid-cols-2 gap-1 overflow-y-auto pr-0.5">
          <button
            v-for="asset in logoAssets"
            :key="asset.relativePath"
            class="min-h-14 rounded border border-border bg-input px-1.5 py-1 text-left text-[10px] text-surface hover:border-accent hover:bg-hover"
            type="button"
            :title="asset.displayName || asset.relativePath"
            @click="chooseLogoAsset(asset)"
          >
            <span class="block truncate">{{ asset.displayName || fileNameFromPath(asset.relativePath) }}</span>
            <span class="mt-0.5 block truncate text-[9px] text-muted">{{ fileNameFromPath(asset.relativePath) }}</span>
          </button>
        </div>
      </div>
      <button
        class="w-full rounded border border-border bg-input px-2 py-1 text-left text-xs text-surface hover:bg-hover"
        type="button"
        @click="fileInputRef?.click()"
      >
        {{ data.asset?.imageHash ? '替换主 Logo' : '上传主 Logo' }}
      </button>
      <input ref="fileInputRef" type="file" accept="image/*" hidden @change="onLogoFileChange" />
      <label class="flex items-center justify-between gap-2 text-[11px] text-muted">
        同名联动
        <input
          type="checkbox"
          :checked="data.linkedByName === true"
          @change="onLinkedByNameChange"
        />
      </label>
      <label class="flex items-center justify-between gap-2 text-[11px] text-muted">
        品牌 Logo
        <input
          type="checkbox"
          :checked="data.bridgeLogo.visible"
          @change="onBridgeVisibleChange"
        />
      </label>
      <div class="rounded bg-input px-2 py-1.5 text-[10px] text-muted">
        全局品牌：{{ hasBridgeLogo ? '已连接' : '未连接' }}
      </div>
      <label class="block text-[10px] text-muted">
        品牌比例
        <input
          class="mt-1 w-full rounded border border-border bg-input px-2 py-1 text-xs text-surface outline-none focus:border-accent"
          type="number"
          min="0.1"
          step="0.1"
          :value="data.bridgeLogo.scale"
          @change="onBridgeScaleChange"
        />
      </label>
      <label class="block text-[10px] text-muted">
        品牌间距
        <input
          class="mt-1 w-full rounded border border-border bg-input px-2 py-1 text-xs text-surface outline-none focus:border-accent"
          type="number"
          min="0"
          step="1"
          :value="data.bridgeLogo.offset"
          @change="onBridgeOffsetChange"
        />
      </label>
      <label class="block text-[10px] text-muted">
        安全边距
        <input
          class="mt-1 w-full rounded border border-border bg-input px-2 py-1 text-xs text-surface outline-none focus:border-accent"
          type="number"
          min="0"
          step="1"
          :value="data.safePadding"
          @change="onSafePaddingChange"
        />
      </label>
    </div>
  </PanelSection>
</template>
