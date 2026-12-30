/** plural(1, 'cartão', 'cartões') → "1 cartão" */
export const plural = (n: number, one: string, many: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? one : many}`

export const megabytes = (bytes: number) => `${Math.round(bytes / 1e6).toLocaleString('pt-BR')} MB`
