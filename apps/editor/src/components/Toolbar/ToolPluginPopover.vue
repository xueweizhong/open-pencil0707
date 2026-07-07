<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'

import IconBadge from '~icons/lucide/badge'
import IconBox from '~icons/lucide/box'
import IconFolderOpen from '~icons/lucide/folder-open'
import IconPackageSearch from '~icons/lucide/package-search'
import IconQrCode from '~icons/lucide/qr-code'
import IconRefreshCw from '~icons/lucide/refresh-cw'

import ToolButton from '@/components/Toolbar/ToolButton.vue'
import { useButtonUI } from '@/components/ui/button'
import { useInputUI } from '@/components/ui/input'
import { usePopoverUI } from '@/components/ui/popover'
import { useEditorStore } from '@/app/editor/active-store'
import { GAOTUYA_LOGO_TOOL, GAOTUYA_QRCODE_TOOL } from '@/app/gaotuya-tools/metadata'
import { openLocalPlugin } from '@/app/plugins/plugin-host'
import {
  listLocalPlugins,
  revealLocalPluginDirectory
} from '@/app/plugins/local-plugin-runtime'

import type { Tool } from '@open-pencil/core/editor'
import type { LocalPluginScanResult, LocalPluginSummary } from '@/app/plugins/local-plugin-types'

const { reference } = defineProps<{
  reference?: HTMLElement
}>()

const emit = defineEmits<{
  setTool: [tool: Tool]
}>()

type Tab = 'all' | 'tools' | 'plugins'

const tabs: Array<{ key: Tab; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'tools', label: '工具' },
  { key: 'plugins', label: '插件' }
]

const store = useEditorStore()
const open = ref(false)
const tab = ref<Tab>('all')
const query = ref('')
const loading = ref(false)
const scan = ref<LocalPluginScanResult>({ plugins: [], errors: [] })
const runtimeError = ref<string | null>(null)

const popoverCls = usePopoverUI({ content: 'w-[30rem] max-w-[calc(100vw-2rem)] p-2' })
const inputCls = useInputUI({ size: 'sm' })
const ghostButton = useButtonUI({ tone: 'ghost', size: 'iconSm' })

const tools = [
  {
    id: GAOTUYA_LOGO_TOOL,
    label: '添加 Logo',
    description: 'Logo',
    icon: IconBadge
  },
  {
    id: GAOTUYA_QRCODE_TOOL,
    label: '添加二维码',
    description: 'QRCode',
    icon: IconQrCode
  }
]

const filteredTools = computed(() => {
  const value = query.value.trim().toLowerCase()
  if (tab.value === 'plugins') return []
  if (!value) return tools
  return tools.filter((tool) => `${tool.label} ${tool.description}`.toLowerCase().includes(value))
})

const filteredPlugins = computed(() => {
  const value = query.value.trim().toLowerCase()
  if (tab.value === 'tools') return []
  if (!value) return scan.value.plugins
  return scan.value.plugins.filter((plugin) =>
    `${plugin.name} ${plugin.id} ${plugin.description ?? ''}`.toLowerCase().includes(value)
  )
})

onMounted(() => {
  void refreshPlugins()
})

async function refreshPlugins() {
  loading.value = true
  runtimeError.value = null
  try {
    scan.value = await listLocalPlugins()
  } catch (error) {
    scan.value = { plugins: [], errors: [] }
    runtimeError.value = error instanceof Error ? error.message : String(error)
  } finally {
    loading.value = false
  }
}

function selectTool(tool: Tool) {
  emit('setTool', tool)
  open.value = false
}

async function openPlugin(plugin: LocalPluginSummary) {
  runtimeError.value = null
  try {
    await openLocalPlugin(plugin, store)
    open.value = false
  } catch (error) {
    runtimeError.value = error instanceof Error ? error.message : String(error)
  }
}

async function revealPlugins() {
  runtimeError.value = null
  try {
    await revealLocalPluginDirectory()
  } catch (error) {
    runtimeError.value = error instanceof Error ? error.message : String(error)
  }
}
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger as-child>
      <ToolButton :icon="IconPackageSearch" :active="open" data-test-id="tool-plugin-popover-trigger" />
    </PopoverTrigger>

    <PopoverPortal>
      <PopoverContent
        :reference="reference"
        side="top"
        align="center"
        :side-offset="10"
        :collision-padding="16"
        :class="popoverCls.content"
        data-test-id="tool-plugin-popover-content"
      >
        <div class="flex items-center gap-1.5">
          <input
            v-model="query"
            :class="inputCls.base"
            type="search"
            placeholder="搜索工具或插件"
          />
          <button :class="ghostButton.base" :disabled="loading" @click="refreshPlugins">
            <IconRefreshCw class="size-3.5" :class="loading ? 'animate-spin' : ''" />
          </button>
          <button :class="ghostButton.base" @click="revealPlugins">
            <IconFolderOpen class="size-3.5" />
          </button>
        </div>

        <div class="mt-2 grid grid-cols-3 gap-1 rounded-md bg-input p-1 text-[11px]">
          <button
            v-for="item in tabs"
            :key="item.key"
            class="rounded px-2 py-1"
            :class="tab === item.key ? 'bg-panel text-surface shadow-sm' : 'text-muted hover:text-surface'"
            @click="tab = item.key"
          >
            {{ item.label }}
          </button>
        </div>

        <div class="mt-2 max-h-80 overflow-y-auto">
          <div v-if="filteredTools.length" class="mb-2">
            <div class="px-1 pb-1 text-[10px] font-medium text-muted">工具</div>
            <button
              v-for="tool in filteredTools"
              :key="tool.id"
              class="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs text-surface hover:bg-hover"
              @click="selectTool(tool.id)"
            >
              <component :is="tool.icon" class="size-4 text-muted" />
              <span class="flex-1">{{ tool.label }}</span>
            </button>
          </div>

          <div v-if="filteredPlugins.length">
            <div class="px-1 pb-1 text-[10px] font-medium text-muted">本地插件</div>
            <button
              v-for="plugin in filteredPlugins"
              :key="plugin.id"
              class="flex w-full items-start gap-2 rounded-md px-2 py-2 text-left hover:bg-hover"
              @click="openPlugin(plugin)"
            >
              <IconBox class="mt-0.5 size-4 text-muted" />
              <span class="min-w-0 flex-1">
                <span class="block truncate text-xs text-surface">{{ plugin.name }}</span>
                <span class="block truncate text-[10px] text-muted">{{ plugin.version }}</span>
              </span>
            </button>
          </div>

          <div
            v-if="runtimeError || scan.errors.length"
            class="mt-2 space-y-1 rounded-md border border-border bg-input p-2 text-[11px] text-muted"
          >
            <div v-if="runtimeError">{{ runtimeError }}</div>
            <div v-for="error in scan.errors" :key="error.folderName">
              {{ error.folderName }}：{{ error.message }}
            </div>
          </div>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
