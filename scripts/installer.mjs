// Gera o instalador sem deixar no programa os caminhos deste computador (o Rust os grava nas mensagens de erro).
//   npm run installer
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const home = os.homedir()
const remap = [
  [home, 'home'],
  [root, 'lingo-cards'], // depois da pasta pessoal: vale o último que combinar
]
execSync('npx tauri build', {
  cwd: root,
  stdio: 'inherit',
  env: {
    ...process.env,
    // Separado por \x1f porque os caminhos podem ter espaços.
    CARGO_ENCODED_RUSTFLAGS: remap.map(([from, to]) => `--remap-path-prefix=${from}=${to}`).join('\x1f'),
  },
})

// Alguns compiladores gravam o nome curto da pasta (ALGUEM~1), então qualquer pasta de usuário reprova.
const leaked = (file) => /[a-z]:[\\/]+users[\\/]+[^\\/\0]/i.test(fs.readFileSync(file, 'latin1').replaceAll('\0', ''))
const engine = path.join(root, 'src-tauri/piper')
const files = [
  path.join(root, 'src-tauri/target/release/lingo-cards.exe'),
  ...fs
    .readdirSync(engine)
    .filter((f) => /\.(exe|dll)$/.test(f))
    .map((f) => path.join(engine, f)),
]
const bad = files.filter(leaked)
if (bad.length) throw new Error(`Ainda há caminhos deste computador em: ${bad.join(', ')}`)
console.log('Instalador pronto, sem caminhos deste computador.')
