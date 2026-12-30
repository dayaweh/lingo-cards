import { correct } from './dictation'

const show = (typed: string, phrase: string) =>
  correct(typed, phrase)
    .parts.map((p) => ({ equal: '', extra: 'x ', missing: '+ ' })[p.kind] + p.text)
    .join(' | ')

it('exemplo da tela', () => {
  const c = correct('Could you say that agen', 'Could you say that again, please?')
  expect(c.differences).toBe(2)
  expect(c.suggested).toBe(2)
  expect(show('Could you say that agen', 'Could you say that again, please?')).toBe(
    'Could you say that | x agen | + again | + please',
  )
})

it.each([
  ["  im LOST  i can't ", 'Im lost. I can’t!'],
  ['donde esta', '¿Donde esta?'],
  ['hola que tal', '¡Hola! ¿Que tal?'],
  ['pouvez vous répéter', 'Pouvez-vous répéter ?'],
  ["l'ete elle a dit bonjour", 'L’ete, elle a dit : « Bonjour »'],
  ['at 5 pm in the US', 'At 5 p.m. in the U.S.'],
  ['cafe\u0301', 'café'],
])('aceita %j', (typed, phrase) => {
  expect(correct(typed, phrase)).toMatchObject({ differences: 0, suggested: 3 })
})

it('acentos contam', () => {
  expect(show('como estas', '¿Cómo estás?')).toBe('x como | + Cómo | x estas | + estás')
  expect(correct('ano', 'año').differences).toBe(1)
})

it('usa o menor alinhamento', () => {
  expect(show('the cat is on mat', 'the cat is on the mat')).toBe('the cat is on | + the | mat')
  expect(show('I really want to go', 'I want to go')).toBe('I | x really | want to go')
  expect(correct('b c d', 'a b c d').differences).toBe(1)
})

it('sugere errei quando mais da metade está diferente ou nada foi escrito', () => {
  expect(correct('', 'one two three')).toMatchObject({ differences: 3, suggested: 1 })
  expect(correct('one x y', 'one two three').suggested).toBe(1)
  expect(correct('one x three', 'one two three').suggested).toBe(2)
})
