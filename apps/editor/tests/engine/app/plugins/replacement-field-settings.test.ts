import { describe, expect, test } from 'bun:test'

import { createEditorStore } from '@/app/editor/session'
import { scanReplacementFields } from '@/app/plugins/replacement-fields/scan'
import { updateReplacementFieldSettings } from '@/app/plugins/replacement-fields/settings'

describe('replacement field settings', () => {
  test('persists field name, aliases, and required flag through node binding metadata', () => {
    const store = createEditorStore()
    store.graph.createNode('TEXT', store.state.currentPageId, {
      name: '原始标题',
      text: '旧标题'
    })
    const field = scanReplacementFields(store.graph).fields[0]

    const scan = updateReplacementFieldSettings(store, {
      fieldId: field?.id ?? '',
      name: '活动主题',
      aliases: ['主题', '讲座标题'],
      required: true
    })

    expect(scan.fields[0]).toMatchObject({
      id: field?.id,
      name: '活动主题',
      replacement: {
        aliases: ['主题', '讲座标题'],
        required: true
      }
    })

    store.undo.undo()
    expect(scanReplacementFields(store.graph).fields[0]?.name).toBe('原始标题')
  })
})
