import { useCallback, useState } from 'react'
import { Database } from 'lucide-react'
import { api, toAppError, type AppError, type BackupInfo, type Deck } from '../../api'
import { useRouter } from '../../app/router'
import { useSettings } from '../../app/settings'
import { useToast } from '../../app/toast'
import { useLoad } from '../../app/useLoad'
import { writeCsv } from '../../domain/csv'
import { megabytes, plural } from '../../domain/format'
import { describePath, showInFolder } from '../../services/savedFile'
import { Button, Dialog, LinkButton, Notice, SelectField, SettingRow } from '../../ui'

export function DataTab() {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [backup, setBackup] = useState<BackupInfo>()
  const [pickError, setPickError] = useState<AppError>()
  const [exporting, setExporting] = useState(false)
  const { data: decks } = useLoad(useCallback(async () => (await api.listDecks()).filter((d) => d.cardCount), []))
  const { data: cacheSize, reload: reloadCache } = useLoad(api.audioCacheSize)

  /** Uma ação por vez: duas janelas de arquivo abertas confundem. */
  async function run(failure: string, action: () => Promise<void>) {
    setBusy(true)
    try {
      await action()
    } catch (e) {
      toast({ title: failure, text: toAppError(e).message, bad: true })
    } finally {
      setBusy(false)
    }
  }

  function saved(title: string, path: string) {
    toast({
      title,
      text: describePath(path),
      action: {
        label: 'Abrir pasta',
        run: () =>
          void showInFolder(path).catch(() =>
            toast({ title: 'A pasta não foi aberta', text: describePath(path), bad: true }),
          ),
      },
    })
  }

  const save = () =>
    run('O backup não foi salvo', async () => {
      const path = await api.createBackup()
      if (path) saved('Backup salvo', path)
    })

  const pick = () =>
    run('', async () => {
      setPickError(undefined)
      try {
        const info = await api.pickBackup()
        if (info) setBackup(info)
      } catch (e) {
        setPickError(toAppError(e))
      }
    })

  const exportDeck = (deck: Deck) =>
    run('Os cartões não foram exportados', async () => {
      // Na ordem de criação, para reimportar na mesma ordem.
      const cards = (await api.listCards(deck.id)).toReversed()
      const path = await api.saveCsv(`${deck.name}.csv`, writeCsv(cards))
      if (path) saved(plural(cards.length, 'cartão exportado', 'cartões exportados'), path)
    })

  const clearCache = () =>
    run('Os áudios não foram apagados', async () => {
      try {
        await api.clearAudioCache()
        toast({ title: 'Áudios apagados' })
      } finally {
        await reloadCache()
      }
    })

  const corrupt = pickError?.code === 'corrupt'
  return (
    <>
      <div>
        <SettingRow title="Fazer backup" detail="Baralhos, cartões, histórico e ajustes em um arquivo">
          <Button kind="ghost" size="sm" disabled={busy} onClick={save}>
            Salvar cópia
          </Button>
        </SettingRow>
        <SettingRow title="Restaurar backup" detail="Substitui o que está no app. Uma cópia do atual é guardada antes">
          <Button kind="ghost" size="sm" disabled={busy} onClick={pick}>
            Escolher arquivo
          </Button>
        </SettingRow>
        {pickError && (
          <div style={{ margin: '16px 0 6px' }}>
            <Notice
              bad
              icon={Database}
              title={corrupt ? pickError.message.replace(/\.$/, '') : 'Este backup não pode ser restaurado'}
              action={
                <LinkButton disabled={busy} onClick={pick}>
                  Escolher outro
                </LinkButton>
              }
            >
              {corrupt ? 'Nada foi alterado.' : `${pickError.message} Nada foi alterado.`}
            </Notice>
          </div>
        )}
        <SettingRow title="Exportar cartões" detail="Um CSV por baralho, que abre no Excel">
          <Button
            kind="ghost"
            size="sm"
            disabled={busy || !decks?.length}
            onClick={() => (decks!.length === 1 ? exportDeck(decks![0]!) : setExporting(true))}
          >
            Exportar CSV
          </Button>
        </SettingRow>
        <SettingRow
          title="Áudios guardados"
          detail={cacheSize === undefined ? 'No máximo 200 MB' : `${megabytes(cacheSize)} de no máximo 200 MB`}
        >
          <Button kind="ghost" size="sm" disabled={busy || !cacheSize} onClick={clearCache}>
            Limpar
          </Button>
        </SettingRow>
      </div>
      {backup && <RestoreDialog backup={backup} onClose={() => setBackup(undefined)} />}
      {exporting && (
        <ExportDialog
          decks={decks!}
          onClose={() => setExporting(false)}
          onExport={(deck) => {
            setExporting(false)
            void exportDeck(deck)
          }}
        />
      )}
    </>
  )
}

function RestoreDialog({ backup, onClose }: { backup: BackupInfo; onClose: () => void }) {
  const { forget } = useRouter()
  const { reload } = useSettings()
  const toast = useToast()
  const [restoring, setRestoring] = useState(false)

  async function restore() {
    setRestoring(true)
    try {
      await api.restoreBackup(backup.token)
    } catch (e) {
      toast({
        title: 'O backup não foi restaurado',
        text: `${toAppError(e).message} Seus dados continuam como estavam.`,
        bad: true,
      })
      onClose()
      return
    }
    await reload()
    // As telas de antes apontam para baralhos que podem não existir no backup.
    forget(() => true)
    toast({ title: 'Backup restaurado' })
  }

  const date = new Date(backup.savedAt).toLocaleDateString('pt-BR')
  return (
    <Dialog
      title="Restaurar este backup?"
      risky
      onClose={() => !restoring && onClose()}
      actions={
        <>
          <LinkButton disabled={restoring} onClick={onClose}>
            Cancelar
          </LinkButton>
          <Button disabled={restoring} onClick={restore}>
            {restoring ? 'Restaurando' : 'Restaurar'}
          </Button>
        </>
      }
    >
      <p className="muted">
        De {date}, com {plural(backup.decks, 'baralho', 'baralhos')} e {plural(backup.cards, 'cartão', 'cartões')}. Ele
        substitui tudo o que está no app agora.
      </p>
      <p style={{ marginTop: 14, fontWeight: 700 }}>Uma cópia do estado atual será guardada antes.</p>
    </Dialog>
  )
}

function ExportDialog({
  decks,
  onClose,
  onExport,
}: {
  decks: Deck[]
  onClose: () => void
  onExport: (deck: Deck) => void
}) {
  const [id, setId] = useState(decks[0]!.id)
  return (
    <Dialog
      title="Exportar qual baralho?"
      onClose={onClose}
      actions={
        <>
          <LinkButton onClick={onClose}>Cancelar</LinkButton>
          <Button onClick={() => onExport(decks.find((d) => d.id === id)!)}>Exportar</Button>
        </>
      }
    >
      <SelectField
        label="Baralho"
        value={id}
        options={decks.map((d) => ({ value: String(d.id), label: d.name }))}
        onChange={(e) => setId(Number(e.target.value))}
      />
    </Dialog>
  )
}
