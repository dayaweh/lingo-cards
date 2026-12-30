import { frontKey, parseList } from './pasteList'

it('separa frente e verso no primeiro ponto e vírgula', () => {
  expect(parseList(' How much is it? ; Quanto custa?; ou \r\nI am lost.')).toEqual([
    { front: 'How much is it?', back: 'Quanto custa?; ou', status: 'new' },
    { front: 'I am lost.', back: '', status: 'new' },
  ])
})

it('marca repetidas na lista e no baralho, sem ligar para maiúsculas e espaços', () => {
  const existing = new Set([frontKey('École')])
  expect(parseList('Can I  pay?\ncan i pay?\nÉCOLE', existing).map((l) => l.status)).toEqual([
    'new',
    'repeated',
    'repeated',
  ])
})

it('devolve uma posição por linha, inclusive vazias e sem frente', () => {
  expect(parseList('a\n\n;só o verso\n ; ').map((l) => l.status)).toEqual(['new', 'blank', 'no-front', 'blank'])
  expect(parseList('')).toHaveLength(1)
})
