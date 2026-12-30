import { AppError } from '../api'
import { deck, mockApi } from '../app/testing'
import { frontKey } from '../features/cards/pasteList'
import { createSampleDeck } from './sample'
import { sampleCards } from './sampleCards'

it('tem 20 frases diferentes e completas', () => {
  expect(new Set(sampleCards.map((c) => frontKey(c.front))).size).toBe(20)
  for (const { front, back, example, exampleTranslation } of sampleCards)
    for (const text of [front, back, example, exampleTranslation]) expect(text).toMatch(/^\S.*[.?]$/)
  expect(JSON.stringify(sampleCards)).not.toContain('!')
})

it('dois cliques criam um baralho só', async () => {
  const createDeck = vi.fn(async () => deck(5))
  const createCards = vi.fn(async () => ({ created: [], duplicates: [] }))
  mockApi({ createDeck, createCards })
  expect(await Promise.all([createSampleDeck(), createSampleDeck()])).toEqual([5, 5])
  expect(createDeck).toHaveBeenCalledTimes(1)
  expect(createDeck).toHaveBeenCalledWith(
    expect.objectContaining({ locale: 'en-US', voiceId: 'en_US-kristin-medium', modes: ['read'] }),
  )
  expect(createCards).toHaveBeenCalledWith(5, sampleCards)
})

it('sem os cartões, o baralho não fica', async () => {
  const deleteDeck = vi.fn(async () => {})
  const createCards = vi.fn(async () => Promise.reject(new AppError('internal', 'Falhou.')))
  mockApi({ createDeck: async () => deck(5), createCards, deleteDeck })
  await expect(createSampleDeck()).rejects.toThrow('Falhou.')
  expect(deleteDeck).toHaveBeenCalledWith(5)
  // Dá para tentar de novo.
  await expect(createSampleDeck()).rejects.toThrow('Falhou.')
  expect(createCards).toHaveBeenCalledTimes(2)
})
