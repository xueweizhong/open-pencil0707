import { describe, expect, test } from 'bun:test'

import { parseCsvRows, parseWorkbook, serializeWorkbook } from '#plugins/smart-replacement/src/workbook'

describe('smart replacement workbook', () => {
  test('round-trips xlsx rows', () => {
    const rows = [
      ['页面名称', '模板', '学校名称'],
      ['第 1 行', '', '第一小学']
    ]

    expect(parseWorkbook(serializeWorkbook(rows))).toEqual(rows)
  })

  test('parses quoted csv cells', () => {
    expect(parseCsvRows('名称,内容\n学校,"第一,小学"\n')).toEqual([
      ['名称', '内容'],
      ['学校', '第一,小学']
    ])
  })
})
