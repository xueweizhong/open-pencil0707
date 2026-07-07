import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'

export function serializeWorkbook(rows: string[][]): Uint8Array {
  return zipSync(
    {
      '[Content_Types].xml': strToU8(createContentTypesXml()),
      '_rels/.rels': strToU8(createRootRelationshipsXml()),
      'xl/workbook.xml': strToU8(createWorkbookXml()),
      'xl/_rels/workbook.xml.rels': strToU8(createWorkbookRelationshipsXml()),
      'xl/worksheets/sheet1.xml': strToU8(createWorksheetXml(rows))
    },
    { level: 6 }
  )
}

export function parseWorkbook(bytes: ArrayBuffer | Uint8Array): string[][] {
  const entries = unzipSync(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes))
  const worksheet = entries['xl/worksheets/sheet1.xml']
  if (!worksheet) throw new Error('Excel 文件缺少工作表。')
  const sharedStrings = parseSharedStrings(entries['xl/sharedStrings.xml'])
  return parseWorksheetRows(strFromU8(worksheet), sharedStrings)
}

export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = []
  let currentRow: string[] = []
  let currentCell = ''
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    const nextChar = text[index + 1]
    if (quoted) {
      if (char === '"' && nextChar === '"') {
        currentCell += '"'
        index += 1
      } else if (char === '"') {
        quoted = false
      } else {
        currentCell += char
      }
      continue
    }
    if (char === '"') quoted = true
    else if (char === ',') {
      currentRow.push(currentCell)
      currentCell = ''
    } else if (char === '\n') {
      currentRow.push(currentCell)
      rows.push(currentRow)
      currentRow = []
      currentCell = ''
    } else if (char !== '\r') {
      currentCell += char
    }
  }
  currentRow.push(currentCell)
  if (currentRow.length > 1 || currentRow[0]) rows.push(currentRow)
  return rows
}

function createContentTypesXml() {
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'
}

function createRootRelationshipsXml() {
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'
}

function createWorkbookXml() {
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="智能替换" sheetId="1" r:id="rId1"/></sheets></workbook>'
}

function createWorkbookRelationshipsXml() {
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'
}

function createWorksheetXml(rows: string[][]) {
  const body = rows
    .map((row, rowIndex) => {
      const rowNumber = rowIndex + 1
      const cells = row
        .map((value, columnIndex) => {
          const ref = `${columnName(columnIndex + 1)}${rowNumber}`
          return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(value)}</t></is></c>`
        })
        .join('')
      return `<row r="${rowNumber}">${cells}</row>`
    })
    .join('')
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`
}

function parseSharedStrings(entry: Uint8Array | undefined): string[] {
  if (!entry) return []
  const xml = strFromU8(entry)
  return [...xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((match) => readTextNodes(match[1] ?? ''))
}

function parseWorksheetRows(xml: string, sharedStrings: string[] = []): string[][] {
  return [...xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map((rowMatch) => {
    const values: string[] = []
    let maxIndex = -1
    for (const cellMatch of (rowMatch[1] ?? '').matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
      const attributes = cellMatch[1] ?? ''
      const column = attributes.match(/\br="([A-Z]+)\d+"/)?.[1]
      const index = column ? columnIndexFromName(column) - 1 : values.length
      values[index] = readCellText(attributes, cellMatch[2] ?? '', sharedStrings)
      maxIndex = Math.max(maxIndex, index)
    }
    return Array.from({ length: maxIndex + 1 }, (_, index) => values[index] || '')
  })
}

function readCellText(attributes: string, xml: string, sharedStrings: string[]): string {
  if (/\bt="s"/.test(attributes)) {
    const index = Number(xml.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? -1)
    return sharedStrings[index] || ''
  }
  const inline = readTextNodes(xml)
  if (inline) return inline
  return decodeXml(xml.match(/<v>([\s\S]*?)<\/v>/)?.[1] || '')
}

function readTextNodes(xml: string): string {
  return [...xml.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((match) => decodeXml(match[1] ?? '')).join('')
}

function columnName(index: number) {
  let current = index
  let name = ''
  while (current > 0) {
    current -= 1
    name = String.fromCharCode(65 + (current % 26)) + name
    current = Math.floor(current / 26)
  }
  return name
}

function columnIndexFromName(name: string) {
  return name.split('').reduce((value, char) => value * 26 + char.charCodeAt(0) - 64, 0)
}

function escapeXml(value: unknown) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function decodeXml(value: string) {
  return String(value || '')
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&')
}
