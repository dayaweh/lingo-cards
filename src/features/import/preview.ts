import type { CardInput } from '../../api/types'
import { toCard, type CsvColumns, type CsvFile } from '../../domain/csv'
import { frontKey } from '../cards/pasteList'

export type ImportRow = {
  line: number
  card: CardInput
  status: 'new' | 'no-front' | 'broken' | 'existing' | 'repeated'
}

/** O que acontece com cada linha do arquivo. `existing` são as chaves dos cartões que já estão no baralho. */
export function previewRows(file: CsvFile, columns: CsvColumns, existing: ReadonlySet<string>): ImportRow[] {
  const seen = new Set<string>()
  return file.rows.map((row) => {
    const card = toCard(row, columns, file.own)
    const key = frontKey(card.front)
    const status = row.broken
      ? 'broken'
      : !key
        ? 'no-front'
        : existing.has(key)
          ? 'existing'
          : seen.has(key)
            ? 'repeated'
            : 'new'
    if (status === 'new') seen.add(key)
    return { line: row.line, card, status }
  })
}
