// Gera os instaladores deste sistema em `instaladores/`, sem deixar neles os caminhos deste computador
// (o Rust os grava nas mensagens de erro).
//   npm run installer
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const home = os.homedir()
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const release = path.join(root, 'src-tauri/target/release')
const bundles = path.join(release, 'bundle')
const out = path.join(root, 'instaladores')
fs.rmSync(bundles, { recursive: true, force: true })
fs.rmSync(out, { recursive: true, force: true })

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

// Na automação a pasta de usuário é a da máquina do GitHub, igual para todo mundo.
if (!process.env.CI) {
  // No Windows, alguns compiladores gravam o nome curto da pasta (ALGUEM~1): qualquer pasta de usuário reprova.
  const leaked = (file) => {
    const text = fs.readFileSync(file, 'latin1').replaceAll('\0', '')
    return process.platform === 'win32'
      ? /[a-z]:[\\/]+users[\\/]+[^\\/\0]/i.test(text)
      : text.includes(Buffer.from(`${home}/`).toString('latin1'))
  }
  const engine = path.join(root, 'src-tauri/piper')
  const files = [
    path.join(release, process.platform === 'win32' ? 'lingo-cards.exe' : 'lingo-cards'),
    ...fs
      .readdirSync(engine)
      .filter((f) => /\.(exe|dll|dylib)$|\.so|^piper_exe$/.test(f))
      .map((f) => path.join(engine, f)),
  ]
  const bad = files.filter(leaked)
  if (bad.length) throw new Error(`Ainda há caminhos deste computador em: ${bad.join(', ')}`)
}

// Nomes que dizem para qual computador é cada arquivo, sem espaços.
const names = {
  win32: { '.exe': 'Windows-x64-setup.exe' },
  linux: { '.AppImage': 'Linux-x64.AppImage', '.deb': 'Linux-x64.deb' },
  darwin: { '.dmg': os.arch() === 'arm64' ? 'Mac-AppleSilicon.dmg' : 'Mac-Intel.dmg' },
}[process.platform]
fs.mkdirSync(out)
for (const [extension, name] of Object.entries(names)) {
  // Só o segundo nível: mais fundo ficam as ferramentas de montagem.
  const found = fs
    .readdirSync(bundles)
    .flatMap((dir) => fs.readdirSync(path.join(bundles, dir)).map((f) => path.join(dir, f)))
    .filter((f) => f.endsWith(extension) && !path.basename(f).startsWith('rw.'))
  if (found.length !== 1) throw new Error(`Esperava um arquivo ${extension}, achei ${found.length}: ${found}`)
  const target = path.join(out, `Lingo-Cards_${version}_${name}`)
  fs.copyFileSync(path.join(bundles, found[0]), target)
  console.log(`${path.relative(root, target)} (${(fs.statSync(target).size / 1e6).toFixed(1)} MB)`)
}
