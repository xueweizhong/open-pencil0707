<script setup lang="ts">
import { computed } from 'vue'
import { useSelectionState } from '@open-pencil/vue'

import { useEditorStore } from '@/app/editor/active-store'
import {
  GAOTUYA_QRCODE_KEY,
  readQRCodeData,
  upsertGaotuyaPluginData
} from '@/app/gaotuya-tools/metadata'
import PanelSection from '@/components/ui/PanelSection.vue'

const store = useEditorStore()
const { selectedNode: node } = useSelectionState()
const data = computed(() => readQRCodeData(node.value))

function updateValue(value: string) {
  const current = data.value
  const target = node.value
  if (!current || !target) return
  store.updateNodeWithUndo(
    target.id,
    {
      pluginData: upsertGaotuyaPluginData(target.pluginData, GAOTUYA_QRCODE_KEY, {
        ...current,
        value
      })
    },
    'Update QR code'
  )
}

function updateCornerRadius(value: string) {
  const next = Math.max(0, Number(value) || 0)
  const current = data.value
  const target = node.value
  if (!current || !target) return
  store.updateNodeWithUndo(
    target.id,
    {
      pluginData: upsertGaotuyaPluginData(target.pluginData, GAOTUYA_QRCODE_KEY, {
        ...current,
        cornerRadius: next
      })
    },
    'Update QR code radius'
  )
}

function onValueChange(event: Event) {
  updateValue((event.target as HTMLInputElement).value)
}

function onCornerRadiusChange(event: Event) {
  updateCornerRadius((event.target as HTMLInputElement).value)
}
</script>

<template>
  <PanelSection v-if="data" label="二维码" data-test-id="gaotuya-qrcode-section">
    <div class="space-y-1.5">
      <label class="block text-[10px] text-muted">
        内容
        <input
          class="mt-1 w-full rounded border border-border bg-input px-2 py-1 text-xs text-surface outline-none focus:border-accent"
          :value="data.value"
          @change="onValueChange"
        />
      </label>
      <label class="block text-[10px] text-muted">
        模块圆角
        <input
          class="mt-1 w-full rounded border border-border bg-input px-2 py-1 text-xs text-surface outline-none focus:border-accent"
          type="number"
          min="0"
          step="0.5"
          :value="data.cornerRadius"
          @change="onCornerRadiusChange"
        />
      </label>
    </div>
  </PanelSection>
</template>
