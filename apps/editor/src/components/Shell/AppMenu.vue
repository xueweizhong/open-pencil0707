<script setup lang="ts">
import { watch } from 'vue'
import { templateRef } from '@vueuse/core'

import {
  MenubarContent,
  MenubarMenu,
  MenubarPortal,
  MenubarRoot,
  MenubarSub,
  MenubarSubContent,
  MenubarSubTrigger,
  MenubarTrigger
} from 'reka-ui'

import IconChevronRight from '~icons/lucide/chevron-right'

import { useI18n } from '@open-pencil/vue'
import { useMenuUI } from '@/components/ui/menu'
import { useAppMenu } from '@/app/shell/menu/app-menu'
import { useDocumentNameRename } from '@/app/shell/menu/document-name'
import { navigateHostHome } from '@/app/shell/host-profile'
import { appMenuShortcutLabel } from '@/app/shell/menu/shortcut'
import { useEditorStore } from '@/app/editor/active-store'
import AppMenuEntries from '@/components/Shell/AppMenuEntries.vue'

const store = useEditorStore()

const { rename, editingName, startRename, commitRename } = useDocumentNameRename(store)
const nameInput = templateRef<HTMLInputElement>('nameInput')

watch(nameInput, (input) => {
  if (input) void rename.focusInput(input)
})

const { menu: t } = useI18n()

const { topMenus } = useAppMenu()
const menuCls = useMenuUI()
const mainMenuCls = useMenuUI({ content: 'min-w-52' })
const subMenuCls = useMenuUI({ content: 'min-w-44' })
</script>

<template>
  <div class="shrink-0 border-b border-border">
    <div class="flex items-center gap-2 px-2 py-1.5">
      <Tip label="工作台首页">
        <button
          data-test-id="app-home-button"
          class="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted transition-colors hover:bg-hover hover:text-surface"
          aria-label="工作台首页"
          @click="navigateHostHome"
        >
          <icon-lucide-house class="size-3.5" />
        </button>
      </Tip>
      <div class="flex min-w-0 flex-1 items-center">
        <input
          v-if="editingName"
          ref="nameInput"
          data-test-id="app-document-name-input"
          class="min-w-0 flex-1 rounded border border-accent bg-input px-1 py-0.5 text-xs text-surface outline-none"
          :value="store.state.documentName"
          @blur="commitRename($event)"
          @keydown="rename.onKeydown"
        />
        <span
          v-else
          data-test-id="app-document-name"
          class="min-w-0 cursor-default truncate rounded-l px-1.5 py-1 text-xs font-medium text-surface hover:bg-hover"
          @dblclick="startRename"
          >{{ store.state.documentName }}</span
        >
        <MenubarRoot v-if="!editingName">
          <MenubarMenu>
            <Tip label="文件菜单">
              <MenubarTrigger
                data-test-id="app-document-menu-trigger"
                class="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-r text-muted transition-colors select-none hover:bg-hover hover:text-surface data-[state=open]:bg-hover data-[state=open]:text-surface"
                aria-label="文件菜单"
              >
                <icon-lucide-chevron-down class="size-3.5" />
              </MenubarTrigger>
            </Tip>

            <MenubarPortal>
              <MenubarContent :side-offset="6" align="start" :class="mainMenuCls.content">
                <template v-for="menu in topMenus" :key="menu.label">
                  <MenubarSub>
                    <MenubarSubTrigger :class="menuCls.item">
                      <span class="flex-1 whitespace-nowrap">{{ menu.label }}</span>
                      <IconChevronRight class="size-3 text-muted" />
                    </MenubarSubTrigger>
                    <MenubarPortal>
                      <MenubarSubContent :side-offset="4" :class="subMenuCls.content">
                        <AppMenuEntries :items="menu.items" />
                      </MenubarSubContent>
                    </MenubarPortal>
                  </MenubarSub>
                </template>
              </MenubarContent>
            </MenubarPortal>
          </MenubarMenu>
        </MenubarRoot>
      </div>
      <Tip :label="`${t.toggleUI} (${appMenuShortcutLabel('toggle-ui')})`">
        <button
          data-test-id="app-toggle-ui"
          class="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted transition-colors hover:bg-hover hover:text-surface"
          @click="store.state.showUI = !store.state.showUI"
        >
          <icon-lucide-sidebar class="size-3.5" />
        </button>
      </Tip>
    </div>
  </div>
</template>
