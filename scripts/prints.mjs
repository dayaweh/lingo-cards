// Refaz as imagens dos READMEs com o app real e dados de demonstração.
//   npx tauri build --debug --no-bundle && node scripts/prints.mjs     (precisa do ffmpeg e da voz Kristin)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { openApp } from './app.mjs'

const out = path.resolve(import.meta.dirname, '../docs/imagens')
fs.mkdirSync(out, { recursive: true })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const size = { width: 1200, height: 760 }

let app = await openApp({ voices: ['en_US-kristin-medium'], ...size })
const { dataDir } = app
const invoke = (command, args) =>
  app.evaluate(`window.__TAURI_INTERNALS__.invoke(${JSON.stringify(command)}, ${JSON.stringify(args)})`)
const deck = (name, coverWord, coverColor, locale = null) => ({
  name,
  kind: locale ? 'language' : 'general',
  locale,
  voiceId: locale && 'es_MX-claude-high',
  coverWord,
  coverColor,
  autoplay: false,
  newPerDay: 10,
  modes: ['read'],
})
const card = (front, back) => ({ front, back, example: '', exampleTranslation: '', notes: '', tags: [] })

function history() {
  const db = new DatabaseSync(path.join(dataDir, 'lingo-cards.db'))
  const add = db.prepare(
    `INSERT INTO reviews (card_id, deck_id, mode, rating, reviewed_at, duration_ms, after) VALUES (?, 1, 'read', ?, ?, 6000, '{}')`,
  )
  const noon = new Date().setHours(12, 0, 0, 0)
  const perDay = [0, 22, 20, 14, 25, 20, 8, 21, 24, 20, 12, 20, 0, 18]
  // Cartões de números altos: o histórico não mexe na agenda dos cartões de verdade.
  perDay.forEach((count, ago) => {
    for (let i = 0; i < count; i++) add.run(1000 + i, i % 9 === 4 ? 1 : 3, noon - ago * 86_400_000 + i * 9000)
  })
  db.close()
}

async function theme(name) {
  await app.click('Baralhos')
  const settings = await invoke('get_settings', {})
  await invoke('save_settings', { settings: { ...settings, theme: name, dayStartHour: 0 } })
  await app.evaluate('location.reload()')
  await wait(1200)
  await app.waitText('Inglês do dia a dia')
}

let frames = []
/** Guarda a tela atual no GIF por `seconds`. */
async function frame(seconds) {
  const file = path.join(dataDir, `quadro-${frames.length}.png`)
  await app.shot(file)
  frames.push(`file '${file.replaceAll('\\', '/')}'\nduration ${seconds}`)
}

try {
  await app.click('Abrir o exemplo')
  await app.waitText('Colar lista')
  const spanish = await invoke('create_deck', { input: deck('Viagem ao México', 'hola', 'coral', 'es-MX') })
  await invoke('create_cards', {
    deckId: spanish.id,
    cards: [
      card('¿Me trae la cuenta, por favor?', 'Pode trazer a conta, por favor?'),
      card('Ando perdido.', 'Estou perdido.'),
    ],
  })
  const general = await invoke('create_deck', { input: deck('História do Brasil', '1822', 'mint') })
  await invoke('create_cards', {
    deckId: general.id,
    cards: [card('Em que ano foi a Independência do Brasil?', '1822')],
  })
  await app.close({ keep: true })
  history()
  app = await openApp({ dataDir, ...size })

  for (const name of ['light', 'dark']) {
    await theme(name)
    await app.waitText('Faltam')
    await wait(400)
    await app.shot(`${out}/inicio-${name}.png`)
    await app.click('Estatísticas')
    await app.waitText('Sequência').catch(() => {})
    await wait(600)
    await app.shot(`${out}/estatisticas-${name}.png`)
  }

  await app.click('Vozes')
  await wait(800)
  await app.shot(`${out}/vozes.png`)
  await app.click('Baralhos')
  await app.click('Inglês do dia a dia')
  await app.waitText('Colar lista')
  await wait(400)
  await app.shot(`${out}/baralho.png`)

  await theme('light')
  await app.click('Inglês do dia a dia')
  await app.click('Estudar 10')
  await app.until(`!!document.querySelector('.hear')`)
  await wait(500)
  await app.shot(`${out}/estudo-frente.png`)
  await frame(1.8)
  await app.press('r')
  await app.until(`document.querySelector('.hear')?.textContent === 'Parar'`, 30_000)
  await frame(1.4)
  await app.until(`document.querySelector('.hear')?.textContent !== 'Parar'`, 30_000)
  await frame(1.2)
  await app.press(' ')
  await wait(500)
  await app.shot(`${out}/estudo-verso.png`)
  await frame(2.6)
  await app.press('4')
  await wait(600)
  await frame(1.6)
  if (app.errors.length) throw new Error(app.errors.join('\n'))

  const list = path.join(dataDir, 'quadros.txt')
  // O ffmpeg ignora a duração do último quadro, por isso ele vai repetido.
  fs.writeFileSync(list, [...frames, frames.at(-1).split('\n')[0]].join('\n'))
  const filter = 'fps=10,scale=900:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse=dither=none'
  const args = ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-vf', filter, `${out}/estudo.gif`]
  execFileSync('ffmpeg', args, { stdio: 'inherit' })
  console.log('ok')
} finally {
  await app.close()
  fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 })
}
