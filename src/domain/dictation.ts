import type { Rating } from '../api/types'

/** `equal` igual, `extra` a pessoa escreveu e não era, `missing` faltou ou era assim. */
export type DiffPart = { kind: 'equal' | 'extra' | 'missing'; text: string }
export type Correction = { parts: DiffPart[]; differences: number; suggested: Rating }

/** Palavras sem pontuação. Acentos e apóstrofos no meio ficam: "l’été" → "l'été". */
function words(text: string): string[] {
  return (
    text
      .normalize('NFC')
      .replace(/[’‘ʼʹ´`′＇]/g, "'")
      // "p.m." e "U.S." são uma palavra só.
      .replace(/(?<![\p{L}\p{N}])(?:\p{L}\.)+\p{L}(?![\p{L}\p{N}])/gu, (s) => s.replaceAll('.', ''))
      .match(/[\p{L}\p{M}\p{N}]+(?:'[\p{L}\p{M}\p{N}]+)*/gu) ?? []
  )
}

export function correct(typed: string, phrase: string): Correction {
  const a = words(typed)
  const b = words(phrase)
  const equal = (i: number, j: number) => a[i]!.toLowerCase() === b[j]!.toLowerCase()

  // cost[i][j]: menor número de diferenças entre o que resta de `a` a partir de i e de `b` a partir de j.
  const cost = Array.from({ length: a.length + 1 }, () => Array.from({ length: b.length + 1 }, () => 0))
  for (let i = a.length; i >= 0; i--) {
    for (let j = b.length; j >= 0; j--) {
      if (i === a.length) cost[i]![j] = b.length - j
      else if (j === b.length) cost[i]![j] = a.length - i
      else if (equal(i, j)) cost[i]![j] = cost[i + 1]![j + 1]!
      else cost[i]![j] = 1 + Math.min(cost[i + 1]![j + 1]!, cost[i + 1]![j]!, cost[i]![j + 1]!)
    }
  }

  const parts: DiffPart[] = []
  const add = (kind: DiffPart['kind'], text: string) => {
    const last = parts.at(-1)
    if (kind === 'equal' && last?.kind === 'equal') last.text += ` ${text}`
    else parts.push({ kind, text })
  }
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    const both = i < a.length && j < b.length
    if (both && equal(i, j)) {
      add('equal', b[j]!)
      i++
      j++
    } else if (both && cost[i]![j] === 1 + cost[i + 1]![j + 1]!) {
      add('extra', a[i++]!)
      add('missing', b[j++]!)
    } else if (i < a.length && cost[i]![j] === 1 + cost[i + 1]![j]!) {
      add('extra', a[i++]!)
    } else {
      add('missing', b[j++]!)
    }
  }

  const differences = cost[0]![0]!
  const suggested = differences === 0 ? 3 : differences * 2 <= b.length ? 2 : 1
  return { parts, differences, suggested }
}
