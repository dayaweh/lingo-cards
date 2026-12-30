/** Duas frentes com a mesma chave são o mesmo cartão. Espelha `front_key` em `src-tauri/src/db/cards.rs`. */
export const frontKey = (front: string) => front.trim().replace(/\s+/g, ' ').toLowerCase()

export type PastedLine = { front: string; back: string; status: 'new' | 'repeated' | 'no-front' | 'blank' }

/** Uma frase por linha; o primeiro `;` separa a tradução. Devolve um item por linha, inclusive as vazias. */
export function parseList(text: string, existing: ReadonlySet<string> = new Set()): PastedLine[] {
  const seen = new Set(existing)
  return text.split(/\r?\n/).map((line) => {
    const cut = line.indexOf(';')
    const front = (cut < 0 ? line : line.slice(0, cut)).trim()
    const back = cut < 0 ? '' : line.slice(cut + 1).trim()
    if (!front) return { front, back, status: back ? 'no-front' : 'blank' }
    const key = frontKey(front)
    if (seen.has(key)) return { front, back, status: 'repeated' }
    seen.add(key)
    return { front, back, status: 'new' }
  })
}
