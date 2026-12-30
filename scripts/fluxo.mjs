// Fluxo principal no app real: criar baralho e cartões, estudar com áudio, fechar e reabrir.
//   node scripts/fluxo.mjs [pasta para as fotos]     (precisa da voz Kristin já baixada)
import fs from 'node:fs'
import { openApp } from './app.mjs'

const voices = ['en_US-kristin-medium']
const step = (text) => console.log('·', text)
let app = await openApp({ voices })
const shot = (name) => process.argv[2] && app.shot(`${process.argv[2]}/${name}.png`)
const { dataDir } = app
try {
  await app.click('Inglês')
  await app.fill('Nome', 'Frases do dia')
  await shot('baralho')
  await app.click('Criar baralho')
  await app.click('Colar lista')
  await app.fill(
    'Frases, uma por linha',
    'I am on my way.; Estou a caminho.\nHow have you been?; Como você tem estado?',
  )

  await app.click('Vozes')
  await app.waitText('Sair sem salvar?')
  await shot('sair-sem-salvar')
  await app.click('Continuar editando')
  await app.click('Criar 2 cartões')
  await app.waitText('2 cartões criados')
  step('lista colada; o menu pergunta antes de perder o texto')

  await app.click('Baralhos')
  await app.click('Escolher um modo')
  await app.waitText('nada hoje')
  await shot('inicio-modos')
  await app.press('Escape')
  await app.click('Estudar agora')
  await app.waitText('I am on my way.')
  await app.press('r')
  await app.until(`document.querySelector('.hear')?.textContent === 'Parar'`, 20_000)
  await shot('estudo-frente')
  for (const [front, rating, back] of [
    ['I am on my way.', '3', 'Estou a caminho.'],
    ['How have you been?', '4', 'Como você tem estado?'],
  ]) {
    await app.waitText(front)
    await app.press(' ')
    await app.waitText(back)
    await app.press(rating)
  }
  // "Bom" num cartão novo volta na mesma sessão.
  await app.waitText('I am on my way.')
  await app.press(' ')
  await app.waitText('Estou a caminho.')
  await app.press('3')
  await app.waitText('Sessão concluída')
  await shot('fim')
  const audio = fs.readdirSync(`${dataDir}/audio`).filter((f) => f.endsWith('.wav'))
  if (!audio.length) throw new Error('Nenhum áudio foi gerado.')
  step(`estudo pelo teclado; ${audio.length} áudio(s) gerado(s)`)
  if (app.errors.length) throw new Error(app.errors.join('\n'))

  await app.close({ keep: true })
  app = await openApp({ dataDir })
  await app.waitText('Frases do dia')
  await app.waitText('Hoje você fez 2 de 20.')
  await shot('reaberto')
  step('fechou e reabriu com tudo salvo')
  if (app.errors.length) throw new Error(app.errors.join('\n'))
  console.log('ok')
} finally {
  await app.close()
  for (let i = 0; i < 20 && fs.existsSync(dataDir); i++) {
    try {
      fs.rmSync(dataDir, { recursive: true, force: true })
    } catch {
      await new Promise((r) => setTimeout(r, 250))
    }
  }
}
