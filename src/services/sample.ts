import { api } from '../api'
import { sampleCards } from './sampleCards'

async function create(voiceId: string): Promise<number> {
  const { id } = await api.createDeck({
    name: 'Inglês do dia a dia',
    kind: 'language',
    locale: 'en-US',
    voiceId,
    coverWord: 'hello',
    coverColor: 'blue',
    autoplay: false,
    newPerDay: 10,
    modes: ['read'],
  })
  try {
    await api.createCards(id, sampleCards)
    return id
  } catch (e) {
    // O erro que importa é o dos cartões, mesmo que apagar o baralho também falhe.
    await api.deleteDeck(id).catch(() => {})
    throw e
  }
}

let creating: Promise<number> | undefined

/** Cria o baralho de exemplo e devolve o id. Pedidos ao mesmo tempo recebem o mesmo baralho. */
export function createSampleDeck(voiceId = 'en_US-kristin-medium'): Promise<number> {
  creating ??= create(voiceId).finally(() => (creating = undefined))
  return creating
}
