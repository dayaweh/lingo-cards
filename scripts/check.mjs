// Roda todas as conferências ao mesmo tempo e só mostra a saída das que falharem.
import { spawn } from 'node:child_process'

const jobs = {
  tipos: 'npx tsc --noEmit',
  lint: 'npx oxlint',
  formato: 'npx prettier --check .',
  interface: 'npx vitest run',
  rust: 'cargo test --quiet --manifest-path src-tauri/Cargo.toml --lib && cargo clippy --quiet --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings',
  'formato rust': 'cargo fmt --manifest-path src-tauri/Cargo.toml --check',
}

const run = ([name, command]) =>
  new Promise((resolve) => {
    let output = ''
    const child = spawn(command, { shell: true })
    child.stdout.on('data', (d) => (output += d))
    child.stderr.on('data', (d) => (output += d))
    child.on('close', (code) => {
      console.log(`${code ? 'FALHOU' : 'ok    '} ${name}`)
      resolve(code ? `\n--- ${name}\n${output}` : '')
    })
  })

const failures = (await Promise.all(Object.entries(jobs).map(run))).filter(Boolean)
console.log(failures.join('\n'))
process.exit(failures.length ? 1 : 0)
