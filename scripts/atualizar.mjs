// Prova, na automação do Windows, que atualizar por cima da 0.1.0 mantém os dados e que desinstalar não os apaga.
// Mexe na instalação e nos dados de verdade, então só roda em máquina descartável.
//   node scripts/atualizar.mjs <instalador antigo> <instalador novo>
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

if (!process.env.CI) throw new Error('Este teste mexe no app instalado e só roda na automação.')
const [before, after] = process.argv.slice(2)
const local = process.env.LOCALAPPDATA
const program = path.join(local, 'Lingo Cards', 'lingo-cards.exe')
const database = path.join(local, 'io.github.dayaweh.lingocards', 'lingo-cards.db')
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const until = async (ok, what) => {
  for (let i = 0; i < 60; i++, await wait(500)) if (ok()) return
  throw new Error(`Não aconteceu: ${what}`)
}
const version = () =>
  execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Item '${program}').VersionInfo.ProductVersion`], {
    encoding: 'utf8',
  }).trim()
const openApp = async () => {
  const child = spawn(program, { stdio: 'inherit' })
  await until(() => fs.existsSync(database), 'criar o banco')
  await wait(5000)
  if (child.exitCode !== null) throw new Error('O app fechou sozinho.')
  child.kill()
  await wait(1000)
}

execFileSync(before, ['/S'])
console.log('instalou', version())
await openApp()
let db = new DatabaseSync(database)
db.exec(`INSERT INTO settings (key, value) VALUES ('teste', '"continua aqui"')`)
db.close()

execFileSync(after, ['/S'])
console.log('atualizou para', version())
await openApp()
db = new DatabaseSync(database)
const kept = () => db.prepare(`SELECT value FROM settings WHERE key = 'teste'`).get()?.value
if (kept() !== '"continua aqui"') throw new Error('Os dados não continuaram.')
db.close()

execFileSync(path.join(local, 'Lingo Cards', 'uninstall.exe'), ['/S'])
await until(() => !fs.existsSync(program), 'desinstalar')
if (!fs.existsSync(database)) throw new Error('Desinstalar apagou os dados.')
console.log('os dados continuaram depois de atualizar e de desinstalar')
