import type { CardInput } from '../api/types'

/** `line` é a posição da linha na planilha, contando a partir de 1 e incluindo as vazias. */
export type CsvRow = { line: number; cells: string[]; /** Abriu aspas e não fechou. */ broken: boolean }
export type CsvField = keyof CardInput
/** Posição da coluna de cada campo, ou `null` se o campo não vem do arquivo. */
export type CsvColumns = Record<CsvField, number | null>
export type CsvFile = {
  header: string[] | null
  rows: CsvRow[]
  /** Quantidade de colunas. */
  width: number
  /** Colunas reconhecidas pelo cabeçalho ou, sem ele, pela ordem. */
  columns: CsvColumns
  /** Exportado pelo Lingo Cards: desfaz o que a exportação protegeu. */
  own: boolean
}

const maxColumns = 26
const ownHeader = ['Frente', 'Verso', 'Exemplo', 'Tradução do exemplo', 'Notas', 'Tags']
const ownFields: CsvField[] = ['front', 'back', 'example', 'exampleTranslation', 'notes', 'tags']

const headerNames: Record<CsvField, string> = {
  front:
    'frente|frase|palavra|termo|pergunta|expressao|texto|front|phrase|sentence|word|term|question|expression|text|ingles|espanhol|frances|alemao|italiano|english|spanish|french|german|italian',
  back: 'verso|traducao|resposta|significado|definicao|portugues|back|translation|answer|meaning|definition|portuguese',
  example: 'exemplo|exemplos|exemplo de uso|example|examples',
  exampleTranslation: 'traducao do exemplo|exemplo traduzido|example translation|translated example',
  notes: 'nota|notas|observacao|observacoes|obs|comentario|comentarios|note|notes|comment|comments',
  tags: 'tag|tags|etiqueta|etiquetas|tema|temas|assunto|categoria|topic|category|label|labels',
}
const fieldByName = new Map(
  ownFields.flatMap((field) => headerNames[field].split('|').map((name) => [name, field] as const)),
)
const headerField = (cell: string) =>
  fieldByName.get(
    cell
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/[\s_-]+/g, ' ')
      .trim()
      .toLowerCase(),
  )

function headerColumns(cells: string[]): CsvColumns | null {
  const columns = emptyColumns()
  cells.forEach((cell, i) => {
    const field = headerField(cell)
    if (field && columns[field] === null) columns[field] = i
  })
  const found = ownFields.filter((f) => columns[f] !== null).length
  // Um nome só não basta: "word;palavra" pode ser o primeiro cartão da lista.
  if (found >= 2) return columns
  return cells.length === 1 && /^\s*(frente|front)\s*$/i.test(cells[0]!) ? columns : null
}
const emptyColumns = (): CsvColumns => ({
  front: null,
  back: null,
  example: null,
  exampleTranslation: null,
  notes: null,
  tags: null,
})

type Line = { cells: string[]; next: number; broken: boolean }

function readLine(text: string, start: number, separator: string): Line {
  const cells: string[] = []
  let cell = ''
  let quoted = false
  for (let i = start; ;) {
    const c = text[i]
    if (c === undefined || c === '\n' || c === '\r') {
      cells.push(cell)
      return { cells, next: c === '\r' && text[i + 1] === '\n' ? i + 2 : i + 1, broken: false }
    }
    if (c === separator) {
      cells.push(cell)
      cell = ''
      quoted = false
      i++
    } else if (c === '"' && !quoted && !cell.trim()) {
      quoted = true
      cell = ''
      for (;;) {
        const close = text.indexOf('"', i + 1)
        if (close < 0) return brokenLine(text, start, separator)
        cell += text.slice(i + 1, close).replace(/\r\n?/g, '\n')
        i = close + 1
        if (text[i] !== '"') break
        cell += '"'
      }
      // Fechou linhas depois e no meio de um texto: a aspa era de outra célula, e esta nunca fechou.
      const rest = text.slice(i).match(/^ */)![0].length + i
      if (cell.includes('\n') && ![undefined, separator, '\n', '\r'].includes(text[rest])) {
        return brokenLine(text, start, separator)
      }
    } else {
      cell += c
      i++
    }
  }
}

/** Sem isto, uma aspa esquecida engoliria o resto do arquivo: só a linha dela vira erro. */
function brokenLine(text: string, start: number, separator: string): Line {
  const length = text.slice(start).search(/[\r\n]/)
  const end = length < 0 ? text.length : start + length
  const cells = separator ? text.slice(start, end).split(separator) : [text.slice(start, end)]
  return { cells, next: text.startsWith('\r\n', end) ? end + 2 : end + 1, broken: true }
}

function readRows(text: string, separator: string, limit = Infinity): CsvRow[] {
  const rows: CsvRow[] = []
  for (let at = 0, line = 1; at < text.length && rows.length < limit; line++) {
    const { cells, next, broken } = readLine(text, at, separator)
    if (cells.some((c) => c.trim())) rows.push({ line, cells: cells.slice(0, maxColumns), broken })
    at = next
  }
  return rows
}

/** Vazio quando o arquivo tem uma coluna só. */
function findSeparator(text: string): string {
  let best = { separator: '', share: 0 }
  for (const separator of ['\t', ';', ',']) {
    const rows = readRows(text, separator, 50)
    if (rows[0] && rows[0].cells.length > 1 && headerColumns(rows[0].cells)) return separator
    const widths = rows.map((r) => r.cells.length).filter((n) => n > 1)
    const same = Math.max(0, ...widths.map((n) => widths.filter((m) => m === n).length))
    const share = rows.length ? same / rows.length : 1
    // Vírgula em poucas linhas é pontuação da frase, não separador.
    if (share > best.share && (separator !== ',' || share > 0.5)) best = { separator, share }
  }
  return best.separator
}

export function readCsv(content: string): CsvFile {
  let text = content.replace(/^\ufeff/, '')
  // Linha que o Excel usa para dizer o separador.
  const told = /^sep=([^\r\n])(?:\r\n?|\n|$)/i.exec(text)
  if (told) text = text.slice(told[0].length)
  const all = readRows(text, told?.[1] ?? findSeparator(text))
  if (told) for (const row of all) row.line++

  const known = all[0] && !all[0].broken ? headerColumns(all[0].cells) : null
  const header = known ? all[0]!.cells.map((c) => c.trim()) : null
  const rows = known ? all.slice(1) : all
  const width = all.reduce((n, r) => Math.max(n, r.cells.length), 0)
  const columns = known ?? { ...emptyColumns(), front: 0, back: width > 1 ? 1 : null }
  if (columns.front === null) {
    const used = Object.values(columns)
    columns.front = header!.findIndex((_, i) => !used.includes(i))
    if (columns.front < 0) columns.front = 0
  }
  const own = !!header && ownHeader.every((name, i) => header[i] === name)
  return { header, rows, width, columns, own }
}

export function toCard({ cells }: CsvRow, columns: CsvColumns, own: boolean): CardInput {
  const get = (field: CsvField) => {
    const column = columns[field]
    const cell = (column === null ? '' : (cells[column] ?? '')).trim()
    return own ? unprotect(cell) : cell
  }
  return {
    front: get('front'),
    back: get('back'),
    example: get('example'),
    exampleTranslation: get('exampleTranslation'),
    notes: get('notes'),
    tags: get('tags')
      .split(own ? ',' : /[,;|\n]/)
      .map((t) => t.trim())
      .filter(Boolean),
  }
}

/**
 * Uma célula que começa com `=`, `+`, `-` ou `@` viraria fórmula no Excel. O apóstrofo na frente impede;
 * ele sai ao importar de volta. Quem já começava com apóstrofo ganha outro, para nada se perder.
 */
const protect = (cell: string) => (/^'*[=+\-@]/.test(cell) ? `'${cell}` : cell)
const unprotect = (cell: string) => (/^'+[=+\-@]/.test(cell) ? cell.slice(1) : cell)
const quote = (cell: string) => (/[";,\t\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell)

/** `;` porque é o separador do Excel em português; o BOM faz ele reconhecer os acentos. */
export function writeCsv(cards: CardInput[]): string {
  const rows = cards.map((card) => ownFields.map((f) => (f === 'tags' ? card.tags.join(', ') : card[f])))
  const lines = [ownHeader, ...rows.map((cells) => cells.map(protect))]
  return '\ufeff' + lines.map((cells) => cells.map(quote).join(';') + '\r\n').join('')
}
