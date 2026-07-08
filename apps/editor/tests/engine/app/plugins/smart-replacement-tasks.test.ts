import { describe, expect, test } from 'bun:test'

import {
  buildGenerationTasksFromRows,
  exportPathForImage,
  parsePastedGenerationTask,
  preflightGenerationTask,
  type GenerationTask,
  type ReplacementFieldPreview,
  type ReplacementFieldDefinition,
  type ReplacementOutputBoard
} from '#plugins/smart-replacement/src/tasks'

const boards: ReplacementOutputBoard[] = [
  {
    id: 'board-1',
    pageId: 'page-1',
    name: '主画板',
    selected: true,
    bounds: { x: 0, y: 0, width: 800, height: 600 }
  }
]

const fields: ReplacementFieldDefinition[] = [
  {
    id: 'field-name',
    name: '姓名',
    type: 'text',
    replacement: { enabled: true, aliases: ['学生姓名'], required: true }
  },
  {
    id: 'field-logo',
    name: '学校 Logo',
    type: 'logo',
    replacement: { enabled: true, aliases: ['学校'], required: true }
  },
  {
    id: 'field-code',
    name: '二维码',
    type: 'qrcode',
    replacement: { enabled: true, aliases: ['链接'], required: true, qrcodeKind: 'url' }
  }
]

const previews: ReplacementFieldPreview[] = [
  {
    fieldId: 'field-name',
    nodeId: 'text-1',
    pageName: '页面 1',
    nodeName: '姓名',
    bounds: { x: 0, y: 0, width: 40, height: 18 }
  }
]

describe('smart replacement generation tasks', () => {
  test('keeps unmatched imported table columns for preflight', () => {
    const tasks = buildGenerationTasksFromRows({
      rows: [
        ['任务名', '模板', '学生姓名', '未定义列'],
        ['任务 A', '', '张三', '额外值']
      ],
      fields,
      selectedBoardIds: ['board-1']
    })

    expect(tasks).toHaveLength(1)
    expect(tasks[0]?.values['field-name']).toBe('张三')
    expect(tasks[0]?.unmatchedInputs).toEqual(['未定义列'])
  })

  test('parses strict pasted key value text with continuation lines and unmatched entries', () => {
    const task = parsePastedGenerationTask({
      text: '学生姓名：李四\n链接：https://example.com/a\n老师介绍：第一行\n第二行',
      fields,
      selectedBoardIds: ['board-1'],
      index: 3
    })

    expect(task.name).toBe('任务 3')
    expect(task.values['field-name']).toBe('李四')
    expect(task.values['field-code']).toBe('https://example.com/a')
    expect(task.unmatchedInputs).toEqual(['老师介绍', '第二行'])
  })

  test('blocks export when required logo is not matched or URL qrcode is invalid', () => {
    const task: GenerationTask = {
      id: 'task-1',
      name: '任务 1',
      template: '',
      boardIds: ['board-1'],
      values: {
        'field-name': '王五',
        'field-logo': '不存在的学校',
        'field-code': 'not a url'
      },
      unmatchedInputs: ['未定义列']
    }

    const result = preflightGenerationTask({
      task,
      fields,
      boards,
      logos: [{ relativePath: 'logos/第一小学.png', displayName: '第一小学' }]
    })

    expect(result.blockingError).toContain('Logo 未匹配')
    expect(result.errors).toContain('二维码格式异常：二维码')
    expect(result.warnings).toContain('未匹配内容：未定义列')
  })

  test('warns when text is obviously longer than the original text box can hold', () => {
    const task: GenerationTask = {
      id: 'task-1',
      name: '任务 1',
      template: '',
      boardIds: ['board-1'],
      values: {
        'field-name': '这是一段明显超过窄文本框容量的长文字内容',
        'field-logo': '第一小学',
        'field-code': 'https://example.com'
      },
      unmatchedInputs: []
    }

    const result = preflightGenerationTask({
      task,
      fields,
      boards,
      previews,
      logos: [{ relativePath: 'logos/第一小学.png', displayName: '第一小学' }]
    })

    expect(result.blockingError).toBeNull()
    expect(result.warnings).toContain('文本可能溢出：姓名')
  })

  test('can organize exported image names inside task folders', () => {
    expect(exportPathForImage({
      fileName: '任务 1-主画板.png',
      taskName: '任务 1',
      organizeByTask: true
    })).toBe('任务 1/任务 1-主画板.png')

    expect(exportPathForImage({
      fileName: '任务 1-主画板.png',
      taskName: '任务 1',
      organizeByTask: false
    })).toBe('任务 1-主画板.png')
  })
})
