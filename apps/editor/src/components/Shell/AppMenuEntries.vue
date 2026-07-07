<script setup lang="ts">
import type { MenuEntry } from '@open-pencil/vue'
import {
  MenubarCheckboxItem,
  MenubarItem,
  MenubarItemIndicator,
  MenubarPortal,
  MenubarSeparator,
  MenubarSub,
  MenubarSubContent,
  MenubarSubTrigger
} from 'reka-ui'

import IconChevronRight from '~icons/lucide/chevron-right'

import AppShortcutText from '@/components/ui/AppShortcutText.vue'
import { useMenuUI } from '@/components/ui/menu'
import {
  hasMenuSubItems,
  isMenuCheckbox,
  isMenuSeparator,
  menuChecked,
  menuDisabled,
  menuLabel,
  menuShortcut,
  menuSubItems,
  runMenuAction,
  updateMenuChecked
} from '@/app/shell/menu/entry'

const { items } = defineProps<{
  items: MenuEntry[]
}>()

const menuCls = useMenuUI()
const subMenuCls = useMenuUI({ content: 'min-w-44' })
</script>

<template>
  <template v-for="(item, i) in items" :key="i">
    <MenubarSeparator v-if="isMenuSeparator(item)" :class="menuCls.separator" />
    <MenubarSub v-else-if="hasMenuSubItems(item)">
      <MenubarSubTrigger :class="menuCls.item">
        <span class="flex-1 whitespace-nowrap">{{ menuLabel(item) }}</span>
        <IconChevronRight class="size-3 text-muted" />
      </MenubarSubTrigger>
      <MenubarPortal>
        <MenubarSubContent :side-offset="4" :class="subMenuCls.content">
          <AppMenuEntries :items="menuSubItems(item)" />
        </MenubarSubContent>
      </MenubarPortal>
    </MenubarSub>
    <MenubarCheckboxItem
      v-else-if="isMenuCheckbox(item)"
      :model-value="menuChecked(item)"
      :class="menuCls.item"
      @update:model-value="updateMenuChecked(item, $event as boolean)"
    >
      <span class="flex-1 whitespace-nowrap">{{ menuLabel(item) }}</span>
      <MenubarItemIndicator class="text-surface">
        <icon-lucide-check class="size-3.5" />
      </MenubarItemIndicator>
    </MenubarCheckboxItem>
    <MenubarItem
      v-else
      :class="menuCls.item"
      :disabled="menuDisabled(item)"
      @select="runMenuAction(item)"
    >
      <span class="flex-1 whitespace-nowrap">{{ menuLabel(item) }}</span>
      <AppShortcutText v-if="menuShortcut(item)">{{ menuShortcut(item) }}</AppShortcutText>
    </MenubarItem>
  </template>
</template>
