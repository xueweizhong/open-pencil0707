import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

import {
  APP_MENU_COMMAND_LABEL_KEYS,
  APP_MENU_GROUP_LABEL_KEYS,
  APP_MENU_ITEM_LABEL_KEYS,
  APP_MENU_SCHEMA
} from '@/app/shell/menu/schema'
import type { AppMenuEntry, AppMenuGroupSchema } from '@/app/shell/menu/schema'
import { appMenuAccelerator } from '@/app/shell/menu/shortcut'

const nativeLocale = 'zh-cn'
const menuMessages = JSON.parse(
  readFileSync(`packages/vue/src/i18n/locales/${nativeLocale}/menu.json`, 'utf8')
) as Record<string, string>
const commandMessages = JSON.parse(
  readFileSync(`packages/vue/src/i18n/locales/${nativeLocale}/commands.json`, 'utf8')
) as Record<string, string>

function isNativeVisible(entry: { target?: string }): boolean {
  return entry.target !== 'browser'
}

function translatedGroupLabel(group: AppMenuGroupSchema): string {
  const key = APP_MENU_GROUP_LABEL_KEYS[group.label as keyof typeof APP_MENU_GROUP_LABEL_KEYS]
  return key ? (menuMessages[key] ?? group.label) : group.label
}

function translatedEntryLabel(entry: AppMenuEntry): string {
  if (entry.type === 'separator') return ''
  if (entry.command) {
    const key = APP_MENU_COMMAND_LABEL_KEYS[entry.command]
    return key ? (commandMessages[key] ?? entry.label) : entry.label
  }
  const key = APP_MENU_ITEM_LABEL_KEYS[entry.id as keyof typeof APP_MENU_ITEM_LABEL_KEYS]
  return key ? (menuMessages[key] ?? entry.label) : entry.label
}

function nativeAccelerator(entry: AppMenuEntry): string | undefined {
  if (entry.type === 'separator') return undefined
  const accelerator = entry.accelerator ?? appMenuAccelerator(entry.id)
  if (!accelerator) return undefined
  return /(^|\+)(CmdOrCtrl|CommandOrControl|Ctrl|Control|Command|Cmd|Super|Meta|Alt)(\+|$)/.test(
    accelerator
  )
    ? accelerator
    : undefined
}

function cleanEntry(entry: AppMenuEntry): unknown | null {
  if (!isNativeVisible(entry)) return null
  if (entry.type === 'separator') return { type: 'separator' }
  return {
    id: entry.id,
    label: translatedEntryLabel(entry),
    accelerator: nativeAccelerator(entry),
    checkbox: entry.checkbox,
    sub: entry.sub?.map(cleanEntry).filter(Boolean)
  }
}

function cleanGroup(group: AppMenuGroupSchema): unknown | null {
  if (!isNativeVisible(group)) return null
  return {
    label: translatedGroupLabel(group),
    items: group.items.map(cleanEntry).filter(Boolean)
  }
}

const outputPath = 'desktop/generated/menu.json'
const menu = APP_MENU_SCHEMA.map(cleanGroup).filter(Boolean)
mkdirSync(dirname(outputPath), { recursive: true })
writeFileSync(outputPath, `${JSON.stringify(menu, null, 2)}\n`)
