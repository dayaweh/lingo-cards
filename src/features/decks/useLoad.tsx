import { useCallback, useEffect, useRef, useState } from 'react'
import { AppError, api, toAppError, type Deck } from '../../api'
import { useRouter } from '../../app/router'
import { LinkButton, Notice } from '../../ui'

/** Lê dados ao abrir a tela e quando `load` mudar. Só a resposta do último pedido vale. */
export function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState<AppError>()
  const turn = useRef(0)
  const reload = useCallback(async () => {
    const mine = ++turn.current
    try {
      const value = await load()
      if (mine !== turn.current) return
      setData(value)
      setError(undefined)
    } catch (e) {
      if (mine === turn.current) setError(toAppError(e))
    }
  }, [load])
  const discard = useCallback(() => void turn.current++, [])
  useEffect(() => {
    void reload()
    return discard
  }, [reload, discard])
  return { data, error, reload }
}

export async function findDeck(id: number): Promise<Deck> {
  const deck = (await api.listDecks()).find((d) => d.id === id)
  if (!deck) throw new AppError('not_found', 'Este baralho não existe mais.')
  return deck
}

export function LoadError({ error, retry }: { error: AppError; retry: () => void }) {
  const { go } = useRouter()
  const missing = error.code === 'not_found'
  return (
    <Notice
      bad
      title={missing ? 'Não encontrado' : 'Não foi possível carregar'}
      action={
        missing ? (
          <LinkButton onClick={() => go({ name: 'home' })}>Voltar aos baralhos</LinkButton>
        ) : (
          <LinkButton onClick={retry}>Tentar de novo</LinkButton>
        )
      }
    >
      {error.message}
    </Notice>
  )
}
