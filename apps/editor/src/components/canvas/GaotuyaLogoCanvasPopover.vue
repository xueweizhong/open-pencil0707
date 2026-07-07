<script setup lang="ts">
import { computed, ref } from 'vue'
import { TRANSPARENT } from '@open-pencil/core/constants'
import type { Fill, PatternAlignment } from '@open-pencil/scene-graph'
import { useSelectionState } from '@open-pencil/vue'

import { useEditorStore } from '@/app/editor/active-store'
import {
  listLocalLogoAssets,
  logoMimeTypeFromPath,
  readLogoImageMetrics,
  readLocalLogoAsset,
  type LocalLogoAsset
} from '@/app/gaotuya-tools/logo-library'
import { applyLogoImageToNamedLinkedLogosWithUndo } from '@/app/gaotuya-tools/logo-sync'
import { GAOTUYA_LOGO_KEY, readLogoData, upsertGaotuyaPluginData } from '@/app/gaotuya-tools/metadata'
import IconAlignCenter from '~icons/lucide/align-center-vertical'
import IconAlignLeft from '~icons/lucide/align-start-vertical'
import IconAlignRight from '~icons/lucide/align-end-vertical'
import IconSearch from '~icons/lucide/search'

const store = useEditorStore()
const { selectedNode } = useSelectionState()
const data = computed(() => readLogoData(selectedNode.value))
const logoAssets = ref<LocalLogoAsset[]>([])
const loading = ref(false)
const error = ref('')
const loaded = ref(false)
const searchQuery = ref('')
const alignOptions = [
  { value: 'left', label: '左对齐', icon: IconAlignLeft },
  { value: 'center', label: '居中对齐', icon: IconAlignCenter },
  { value: 'right', label: '右对齐', icon: IconAlignRight }
] as const
const filteredLogoAssets = computed(() => {
  const query = searchQuery.value.trim().toLowerCase()
  if (!query) return logoAssets.value
  return logoAssets.value.filter((asset) => {
    const name = asset.displayName || fileNameFromPath(asset.relativePath)
    return `${name}\n${asset.relativePath}`.toLowerCase().includes(query)
  })
})

async function ensureLogoLibraryLoaded() {
  if (loaded.value || loading.value) return
  loading.value = true
  error.value = ''
  try {
    logoAssets.value = await listLocalLogoAssets()
    loaded.value = true
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err)
  } finally {
    loading.value = false
  }
}

void ensureLogoLibraryLoaded()

function fillAlignmentForLogoAlign(align: NonNullable<ReturnType<typeof readLogoData>>['align']): PatternAlignment {
  if (align === 'left') return 'START'
  if (align === 'right') return 'END'
  return 'CENTER'
}

function updateLogoAlign(align: NonNullable<ReturnType<typeof readLogoData>>['align']) {
  const current = data.value
  const target = selectedNode.value
  if (!current || !target) return
  const horizontalAlignment = fillAlignmentForLogoAlign(align)
  store.updateNodeWithUndo(
    target.id,
    {
      fills: target.fills.map((fill): Fill =>
        fill.type === 'IMAGE'
          ? {
              ...fill,
              imageScaleMode: 'FIT',
              horizontalAlignment,
              verticalAlignment: 'CENTER'
            }
          : fill
      ),
      pluginData: upsertGaotuyaPluginData(target.pluginData, GAOTUYA_LOGO_KEY, {
        ...current,
        fit: 'contain',
        align
      })
    },
    'Update logo alignment'
  )
}

async function applyLogoBytes(bytes: Uint8Array, source: { name: string; relativePath?: string; mimeType?: string }) {
  const current = data.value
  const target = selectedNode.value
  if (!current || !target) return
  const imageHash = store.storeImage(bytes)
  const metrics = await readLogoImageMetrics(bytes, source.mimeType)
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
        name: source.name,
        width: metrics?.width,
        height: metrics?.height,
        alphaBounds: metrics?.alphaBounds,
        mimeType: source.mimeType
      },
      librarySource: source.relativePath
        ? {
            kind: 'downloaded',
            relativePath: source.relativePath,
            name: source.name,
            mimeType: source.mimeType
          }
        : undefined
    },
    'Update logo image'
  )
}

async function chooseLogoAsset(asset: LocalLogoAsset) {
  error.value = ''
  try {
    const bytes = new Uint8Array(await readLocalLogoAsset(asset.relativePath))
    await applyLogoBytes(bytes, {
      name: asset.displayName,
      relativePath: asset.relativePath,
      mimeType: logoMimeTypeFromPath(asset.relativePath)
    })
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err)
  }
}

function fileNameFromPath(path: string) {
  return path.split('/').pop() || path
}

</script>

<template>
  <div class="w-80 rounded-md border border-border bg-panel p-2 text-xs text-surface shadow-xl">
    <div class="mb-2 flex items-center justify-between gap-2">
      <strong class="text-xs">Logo 库</strong>
      <button
        class="rounded border border-border bg-input px-2 py-1 text-[11px] text-muted hover:bg-hover hover:text-surface"
        type="button"
        @click="
          loaded = false;
          ensureLogoLibraryLoaded()
        "
      >
        刷新
      </button>
    </div>

    <div class="mb-2 grid grid-cols-3 rounded border border-border bg-input p-0.5">
      <button
        v-for="option in alignOptions"
        :key="option.value"
        class="flex h-7 items-center justify-center rounded-sm text-muted hover:bg-hover hover:text-surface"
        :class="data?.align === option.value ? 'bg-hover text-surface' : ''"
        type="button"
        :title="option.label"
        :aria-label="option.label"
        @click="updateLogoAlign(option.value)"
      >
        <component :is="option.icon" class="size-3.5" />
      </button>
    </div>

    <label class="mb-2 flex h-8 items-center gap-1.5 rounded border border-border bg-input px-2 text-muted focus-within:border-accent">
      <IconSearch class="size-3.5 shrink-0" />
      <input
        v-model="searchQuery"
        class="min-w-0 flex-1 bg-transparent text-xs text-surface outline-none placeholder:text-muted"
        type="search"
        placeholder="搜索 Logo"
      />
      <span class="text-[10px] tabular-nums">{{ filteredLogoAssets.length }}/{{ logoAssets.length }}</span>
    </label>

    <div v-if="loading" class="rounded bg-input px-2 py-3 text-[11px] text-muted">正在读取本地 Logo…</div>
    <div v-else-if="error" class="rounded bg-input px-2 py-3 text-[11px] text-danger">{{ error }}</div>
    <div v-else-if="logoAssets.length === 0" class="rounded bg-input px-2 py-3 text-[11px] text-muted">
      本地资源库还没有下载 Logo。
    </div>
    <div v-else-if="filteredLogoAssets.length === 0" class="rounded bg-input px-2 py-3 text-[11px] text-muted">
      没有匹配的 Logo。
    </div>
    <div v-else>
      <div class="grid max-h-60 gap-1 overflow-y-auto pr-1">
        <button
          v-for="asset in filteredLogoAssets"
          :key="asset.relativePath"
          class="min-h-11 rounded border border-border bg-input px-2 py-1.5 text-left text-[11px] hover:border-accent hover:bg-hover"
          type="button"
          :title="asset.displayName || asset.relativePath"
          @click="chooseLogoAsset(asset)"
        >
          <span class="block truncate">{{ asset.displayName || fileNameFromPath(asset.relativePath) }}</span>
          <span class="mt-0.5 block truncate text-[10px] text-muted">{{ fileNameFromPath(asset.relativePath) }}</span>
        </button>
      </div>
    </div>
  </div>
</template>
