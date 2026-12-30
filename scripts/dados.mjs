// Exemplo, CSV, backup e restauração no app real, só com o teclado.
//   node scripts/dados.mjs [pasta para as fotos] [largura] [altura]
// Precisa da aba "Seus dados" ligada em SettingsPage (parte D).
// As janelas de arquivo do Windows são respondidas por LINGO_PICK_DIR (só existe na compilação de teste).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { openApp } from './app.mjs'

const files = fs.mkdtempSync(path.join(os.tmpdir(), 'lingo-arquivos-'))
process.env.LINGO_PICK_DIR = files
const step = (text) => console.log('·', text)
const check = (ok, text) => {
  if (!ok) throw new Error(text)
}
const put = (name, content) => fs.writeFileSync(path.join(files, name), content)
const latin = (text) => Buffer.from(text, 'latin1')
const newest = (extension) => {
  const found = fs.readdirSync(files).filter((f) => f.endsWith(extension) && !f.startsWith('abrir'))
  check(found.length === 1, `Esperava um arquivo ${extension}: ${found}`)
  return path.join(files, found[0])
}

const [photos, width = 1200, height = 760] = process.argv.slice(2)
let app = await openApp({ width: Number(width), height: Number(height) })
const shot = (name) => photos && app.shot(path.join(photos, `${name}.png`))
/** Anda com Tab até o botão ou campo e, por padrão, aperta Enter. */
const use = async (label, { enter = true } = {}) => {
  const focused = `(() => {
    const e = document.activeElement
    const text = e.getAttribute('aria-label') ?? e.labels?.[0]?.textContent ?? e.textContent
    return text.trim() === ${JSON.stringify(label)}
  })()`
  await app.until(`[...document.querySelectorAll('button:enabled, select:enabled')].some((e) =>
    [e.getAttribute('aria-label'), e.labels?.[0]?.textContent, e.textContent.trim()].includes(${JSON.stringify(label)}))`)
  for (let i = 0; i < 60 && !(await app.evaluate(focused)); i++) await app.press('Tab')
  check(await app.evaluate(focused), `O teclado não chega em "${label}"`)
  if (enter) await app.press('Enter')
}
const invoke = (command, args = {}) =>
  app.evaluate(`window.__TAURI_INTERNALS__.invoke(${JSON.stringify(command)}, ${JSON.stringify(args)})`)
const content = async (deckId) =>
  (await invoke('list_cards', { deckId, search: '', tag: null }))
    .map(({ front, back, example, exampleTranslation, notes, tags }) => [
      front,
      back,
      example,
      exampleTranslation,
      notes,
      ...tags,
    ])
    .toReversed()
const both = async (name) => {
  for (const theme of ['light', 'dark']) {
    await app.evaluate(`document.documentElement.dataset.theme = '${theme}'`)
    await shot(`${name}-${theme}`)
  }
  await app.evaluate(`document.documentElement.dataset.theme = 'light'`)
}
const openData = async () => {
  await use('Ajustes')
  await use('Seus dados')
  await app.waitText('Fazer backup')
}

try {
  await app.waitText('Abrir o exemplo')
  await both('primeiro-uso')
  await app.evaluate(`(() => {
    const b = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Abrir o exemplo'))
    b.click(); b.click()
  })()`)
  await app.waitText('20 cartões')
  const decks = await invoke('list_decks')
  check(decks.length === 1 && decks[0].cardCount === 20, 'O exemplo não criou um baralho com 20 cartões.')
  const deckId = decks[0].id
  await both('exemplo')
  step('exemplo criado uma vez só, mesmo com dois cliques')

  await use('Importar CSV')
  await app.waitText('Novo cartão')
  step('cancelar a escolha volta ao baralho')

  put(
    'abrir.csv',
    latin(
      'frase;tradução;tema\r\nWhere is the bathroom?;Onde fica o banheiro?;viagem\r\nI need a doctor.;Preciso de um médico.;viagem\r\n;Quero um táxi.;\r\nis this SEAT taken?;Este lugar está ocupado?;viagem\r\nIs breakfast included?;"Começa com ""aspas""; e\r\ntem duas linhas";=hotel\r\n-ing;=1+1;\r\n',
    ),
  )
  await use('Importar CSV')
  await app.waitText('4 prontos, 1 com erro, 1 repetido')
  await app.waitText('Onde fica o banheiro?')
  await both('importar')
  check((await content(deckId)).length === 20, 'A prévia gravou cartões.')
  await use('Importar 4 cartões')
  await app.waitText('4 cartões importados')
  const before = await content(deckId)
  check(before.length === 24 && before.at(-1)[1] === '=1+1', 'O conteúdo importado não confere.')
  step('arquivo do Excel em Windows-1252 importado depois da prévia')

  await openData()
  await both('dados')
  await use('Exportar CSV')
  await app.waitText('24 cartões exportados')
  await shot('exportado')
  const csv = fs.readFileSync(newest('.csv'))
  check(csv.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf])), 'O CSV saiu sem BOM.')
  put('abrir.csv', csv)
  fs.rmSync(newest('.csv'))
  const copy = await invoke('create_deck', {
    input: { ...decks[0], name: 'Reimportado', coverColor: 'mint', coverWord: 'volta' },
  })
  await use('Baralhos')
  await app.click('Reimportado')
  await use('Importar CSV')
  await app.waitText('24 prontos')
  await both('reimportar')
  await use('Importar 24 cartões')
  await app.waitText('24 cartões importados')
  check(JSON.stringify(await content(copy.id)) === JSON.stringify(before), 'Reimportar mudou o conteúdo.')
  step('exportar e reimportar devolve o mesmo conteúdo')

  await invoke('save_settings', { settings: { dailyGoal: 33 } })
  await openData()
  await use('Salvar cópia')
  await app.waitText('Backup salvo')
  await both('backup-salvo')
  const backup = newest('.db')
  check(!fs.existsSync(`${backup}-wal`) && !fs.readdirSync(files).some((f) => f.endsWith('.part')), 'Sobrou arquivo.')

  await invoke('delete_deck', { id: deckId })
  await invoke('save_settings', { settings: { dailyGoal: 5 } })
  put('abrir.db', 'isto não é um banco')
  await openData()
  await use('Escolher arquivo')
  await app.waitText('Este arquivo não é um backup do Lingo Cards')
  await both('backup-recusado')
  check((await invoke('list_decks')).length === 1, 'Um arquivo recusado mudou os dados.')

  fs.copyFileSync(backup, path.join(files, 'abrir.db'))
  await use('Escolher outro')
  await app.waitText('com 2 baralhos e 48 cartões')
  await both('confirmar')
  await app.press('Escape')
  await app.until(`!document.querySelector('dialog')`)
  check((await invoke('list_decks')).length === 1, 'Cancelar mudou os dados.')
  await use('Escolher arquivo')
  await app.waitText('com 2 baralhos e 48 cartões')
  put('abrir.db', 'trocado depois de conferir')
  await use('Restaurar')
  await app.waitText('Backup restaurado')
  await app.waitText('A meta de hoje é 33.')
  await both('restaurado')
  check(JSON.stringify(await content(deckId)) === JSON.stringify(before), 'A restauração não devolveu os cartões.')
  const copies = fs.readdirSync(path.join(app.dataDir, 'copias'))
  check(copies.length === 1, `Esperava uma cópia do estado anterior: ${copies}`)
  step('backup, recusa, cancelamento e restauração')

  check(!app.errors.length, app.errors.join('\n'))
  await app.close({ keep: true })
  app = await openApp({ dataDir: app.dataDir })
  await app.waitText('Inglês do dia a dia')
  check(!app.errors.length, app.errors.join('\n'))
  step('fechou e reabriu com os dados restaurados')
  console.log('ok')
} finally {
  await app.close({ keep: true })
  for (let i = 0; i < 20; i++) {
    try {
      fs.rmSync(files, { recursive: true, force: true })
      fs.rmSync(app.dataDir, { recursive: true, force: true })
      break
    } catch {
      await new Promise((r) => setTimeout(r, 250))
    }
  }
}
