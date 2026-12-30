import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, toAppError, type AppError, type Deck, type PickedText } from '../../api'
import { useLeaveGuard } from '../../app/LeaveGuard'
import { useRouter } from '../../app/router'
import { useToast } from '../../app/toast'
import { TopBar } from '../../app/TopBar'
import { findDeck, LoadError, useLoad } from '../../app/useLoad'
import { readCsv, type CsvField, type CsvFile } from '../../domain/csv'
import { plural } from '../../domain/format'
import { Button, LinkButton, Notice, SelectField } from '../../ui'
import { frontKey } from '../cards/pasteList'
import { previewRows, type ImportRow } from './preview'
import './import.css'

export default function ImportCsvPage({ deckId }: { deckId: number }) {
  const { back } = useRouter()
  const load = useCallback(async () => {
    const [deck, cards] = await Promise.all([findDeck(deckId), api.listCards(deckId)])
    return { deck, existing: new Set(cards.map((c) => frontKey(c.front))) }
  }, [deckId])
  const { data, error, reload } = useLoad(load)
  const [picked, setPicked] = useState<PickedText>()
  const [failure, setFailure] = useState<AppError>()
  const picking = useRef(false)

  const pick = useCallback(async () => {
    if (picking.current) return
    picking.current = true
    try {
      const file = await api.pickCsv()
      if (!file) return back()
      setPicked(file)
      setFailure(undefined)
    } catch (e) {
      setFailure(toAppError(e))
    } finally {
      picking.current = false
    }
  }, [back])
  // Quem chega aqui já pediu para importar: a janela de escolha abre sozinha.
  useEffect(() => void pick(), [pick])

  const file = useMemo(() => picked && readCsv(picked.content), [picked])
  const other = <LinkButton onClick={pick}>Escolher outro</LinkButton>
  return (
    <div className="page">
      <TopBar />
      {data && file && file.rows.length > 0 && !failure ? (
        <Import {...data} file={file} name={picked!.name} />
      ) : (
        <main className="page-body import-page">
          <h1>Importar CSV</h1>
          {error && <LoadError error={error} retry={reload} />}
          {failure && (
            <Notice bad title="O arquivo não foi aberto" action={other}>
              {failure.message}
            </Notice>
          )}
          {file?.rows.length === 0 && !failure && (
            <Notice bad title="Não há cartões neste arquivo" action={other}>
              {picked!.name}
            </Notice>
          )}
        </main>
      )}
    </div>
  )
}

const mainFields: [CsvField, string][] = [
  ['front', 'Coluna da frente'],
  ['back', 'Coluna do verso'],
  ['example', 'Exemplo'],
  ['tags', 'Tags'],
]
const extraFields: [CsvField, string][] = [
  ['exampleTranslation', 'Tradução do exemplo'],
  ['notes', 'Notas'],
]
const pageSize = 100

function Import({ deck, existing, file, name }: { deck: Deck; existing: Set<string>; file: CsvFile; name: string }) {
  const { replace } = useRouter()
  const toast = useToast()
  const [columns, setColumns] = useState(file.columns)
  const { askToLeave, leaveDialog } = useLeaveGuard(
    columns !== file.columns,
    'As colunas que você escolheu serão perdidas.',
  )
  const [onlyProblems, setOnlyProblems] = useState(false)
  const [shown, setShown] = useState(pageSize)
  const [failure, setFailure] = useState<AppError>()
  const [saving, setSaving] = useState(false)
  const fields = useRef<HTMLDivElement>(null)
  useEffect(() => fields.current?.querySelector('select')?.focus(), [])

  const rows = useMemo(() => previewRows(file, columns, existing), [file, columns, existing])
  const ready = rows.filter((r) => r.status === 'new')
  const problems = rows.filter((r) => r.status !== 'new')
  const errors = problems.filter((r) => r.status === 'no-front' || r.status === 'broken').length
  const repeated = problems.length - errors
  const summary = [
    plural(ready.length, 'pronto', 'prontos'),
    errors && `${errors.toLocaleString('pt-BR')} com erro`,
    repeated && plural(repeated, 'repetido', 'repetidos'),
  ]
    .filter(Boolean)
    .join(', ')
  // Os dois campos a mais só aparecem quando o arquivo tem o que pôr neles.
  const visibleFields =
    file.width > mainFields.length || extraFields.some(([f]) => file.columns[f] !== null)
      ? [...mainFields, ...extraFields]
      : mainFields
  const options = Array.from({ length: file.width }, (_, i) => {
    const letter = String.fromCharCode(65 + i)
    return { value: String(i), label: file.header?.[i] ? `${letter}: ${file.header[i]}` : `Coluna ${letter}` }
  })
  const listed = onlyProblems && problems.length ? problems : rows

  async function create() {
    setSaving(true)
    setFailure(undefined)
    try {
      const { created } = await api.createCards(
        deck.id,
        ready.map((r) => r.card),
      )
      toast({ title: plural(created.length, 'cartão importado', 'cartões importados') })
      replace({ name: 'deck', deckId: deck.id })
    } catch (e) {
      setFailure(toAppError(e))
      setSaving(false)
    }
  }

  return (
    <>
      <main className="page-body import-page">
        <div className="title">
          <h1>Importar CSV</h1>
          <span title={name}>{name}</span>
        </div>
        <div className="import-fields" ref={fields}>
          {visibleFields.map(([field, label]) => (
            <SelectField
              key={field}
              label={label}
              value={columns[field] ?? ''}
              options={field === 'front' ? options : [{ value: '', label: 'Não usar' }, ...options]}
              onChange={(e) =>
                setColumns({ ...columns, [field]: e.target.value === '' ? null : Number(e.target.value) })
              }
            />
          ))}
        </div>
        {failure && (
          <Notice bad title="Os cartões não foram importados">
            {failure.message}
          </Notice>
        )}
        <Preview rows={listed.slice(0, shown)} />
        {(listed.length > shown || (rows.length > pageSize && problems.length > 0)) && (
          <div className="row import-more">
            {listed.length > shown && (
              <LinkButton onClick={() => setShown(shown + pageSize)}>Mostrar mais linhas</LinkButton>
            )}
            {rows.length > pageSize && problems.length > 0 && (
              <LinkButton
                onClick={() => {
                  setOnlyProblems(!onlyProblems)
                  setShown(pageSize)
                }}
              >
                {onlyProblems ? 'Ver todas as linhas' : 'Ver só as que não entram'}
              </LinkButton>
            )}
          </div>
        )}
      </main>
      <footer className="form-footer import-footer">
        <output>{summary}</output>
        <LinkButton className="push" onClick={askToLeave}>
          Cancelar
        </LinkButton>
        <Button disabled={!ready.length || saving} onClick={create}>
          {ready.length ? `Importar ${plural(ready.length, 'cartão', 'cartões')}` : 'Importar cartões'}
        </Button>
      </footer>
      {leaveDialog}
    </>
  )
}

const results: Record<ImportRow['status'], string> = {
  new: 'Será criado',
  'no-front': 'Falta a frente',
  broken: 'Aspas sem fechar',
  existing: 'Já existe no baralho',
  repeated: 'Repetido no arquivo',
}

function Preview({ rows }: { rows: ImportRow[] }) {
  return (
    <div className="import-table">
      <table>
        <thead>
          <tr>
            <th scope="col">Linha</th>
            <th scope="col">Frente</th>
            <th scope="col">Verso</th>
            <th scope="col">Resultado</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ line, card, status }) => (
            <tr key={line} className={status === 'new' ? undefined : 'bad'}>
              <td>{line}</td>
              <td title={card.front}>{card.front}</td>
              <td title={card.back}>{card.back}</td>
              <td>{results[status]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
