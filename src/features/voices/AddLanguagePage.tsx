import { useCallback, useEffect, useState } from 'react'
import { Search } from 'lucide-react'
import { api, toAppError, type AppError, type Voice } from '../../api'
import { useRouter } from '../../app/router'
import { TopBar } from '../../app/TopBar'
import { languageName, languageOf } from '../../domain/languages'
import { Button, LinkButton, Notice } from '../../ui'
import { groupVoices } from './voiceInfo'
import './voices.css'

type Language = { code: string; name: string; countries: string }

const byName = (a: string, b: string) => a.localeCompare(b, 'pt-BR')
const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()

function languagesOf(voices: Voice[]): Language[] {
  return [...groupVoices(voices, (v) => languageOf(v.locale))]
    .map(([code, list]) => ({
      code,
      name: languageName(code),
      countries: [...new Set(list.map((v) => v.label))].toSorted(byName).join(', '),
    }))
    .toSorted((a, b) => byName(a.name, b.name))
}

export default function AddLanguagePage() {
  const { go } = useRouter()
  const [languages, setLanguages] = useState<Language[] | null>(null)
  const [error, setError] = useState<AppError | null>(null)
  const [search, setSearch] = useState('')

  const load = useCallback(
    () =>
      api.listVoices().then(
        (voices) => {
          setLanguages(languagesOf(voices))
          setError(null)
        },
        (e) => setError(toAppError(e)),
      ),
    [],
  )
  useEffect(() => void load(), [load])

  const found = (languages ?? []).filter((l) => plain(`${l.name}, ${l.countries}`).includes(plain(search)))
  const half = Math.ceil(found.length / 2)

  return (
    <div className="page">
      <TopBar />
      <main className="page-body add-language">
        <h1>Adicionar idioma</h1>
        <div className="search">
          <Search size={20} aria-hidden />
          <input
            className="control"
            type="search"
            aria-label="Buscar idioma ou país"
            placeholder="Buscar idioma ou país"
            autoComplete="off"
            // A tela existe para buscar; não há nada antes do campo que se perca.
            // oxlint-disable-next-line jsx-a11y/no-autofocus
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {error && (
          <Notice
            bad
            title="Não foi possível listar os idiomas"
            action={<LinkButton onClick={() => void load()}>Tentar de novo</LinkButton>}
          >
            {error.message}
          </Notice>
        )}
        <output className={found.length || !languages ? 'sr-only' : 'empty'}>
          {languages && (found.length ? `${found.length} idiomas` : 'Nenhum idioma ou país com esse nome.')}
        </output>
        <div className="languages">
          {[found.slice(0, half), found.slice(half)].map(
            (column) =>
              column.length > 0 && (
                <ul key={column[0]!.code}>
                  {column.map((l) => (
                    <li key={l.code}>
                      <div>
                        <strong>{l.name}</strong>
                        <span>{l.countries}</span>
                      </div>
                      <Button
                        kind="ghost"
                        size="sm"
                        aria-label={`Ver vozes: ${l.name}`}
                        onClick={() => go({ name: 'voices', language: l.code })}
                      >
                        Ver vozes
                      </Button>
                    </li>
                  ))}
                </ul>
              ),
          )}
        </div>
        <p className="muted">Japonês e chinês precisam de dicionários extras e ainda não funcionam no app.</p>
      </main>
    </div>
  )
}
