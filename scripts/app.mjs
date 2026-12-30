// Abre o app compilado para teste e o controla pelo protocolo do DevTools.
// Usa pasta de dados própria e som mudo: nunca toca nos dados reais nem atrapalha outra cópia aberta.
//
//   npx tauri build --debug --no-bundle
//   import { openApp } from './scripts/app.mjs'
//   const app = await openApp({ voices: ['en_US-kristin-medium'] })
//   await app.click('Novo baralho'); await app.shot('tela.png'); await app.close()
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const freePort = () =>
  new Promise((resolve) => {
    const server = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })

/** `dataDir` reabre uma pasta anterior (para testar fechar e abrir). `voices` reaproveita vozes já baixadas. Com `exe` instalado, os dados usados são os reais. */
export async function openApp({ dataDir, voices = [], width = 1200, height = 760, exe } = {}) {
  const dir = dataDir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'lingo-'))
  const installed = path.join(process.env.LOCALAPPDATA, 'io.github.dayaweh.lingocards', 'voices')
  if (voices.length) {
    fs.mkdirSync(path.join(dir, 'voices'), { recursive: true })
    for (const file of fs.readdirSync(installed)) {
      const target = path.join(dir, 'voices', file)
      if (voices.some((v) => file.startsWith(v)) && !fs.existsSync(target))
        fs.copyFileSync(path.join(installed, file), target)
    }
  }
  const port = await freePort()
  const child = spawn(exe ?? path.join(root, 'src-tauri/target/debug/lingo-cards.exe'), {
    env: {
      ...process.env,
      LINGO_DATA_DIR: dir,
      WEBVIEW2_USER_DATA_FOLDER: path.join(dir, 'webview'),
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} --mute-audio`,
    },
    stdio: ['ignore', 'inherit', 'inherit'],
  })
  let page
  for (let i = 0; i < 80 && !page; i++) {
    await wait(250)
    page = await fetch(`http://127.0.0.1:${port}/json`)
      .then((r) => r.json())
      .then((l) => l.find((x) => x.type === 'page' && !x.url.startsWith('about:')))
      .catch(() => undefined)
  }
  if (!page) {
    child.kill()
    throw new Error('O app não abriu.')
  }
  const socket = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((r) => socket.addEventListener('open', r))
  let id = 0
  const pending = new Map()
  /** Erros do console e exceções não tratadas. Confira no fim do teste. */
  const errors = []
  socket.addEventListener('message', ({ data }) => {
    const m = JSON.parse(data)
    if (m.id) pending.get(m.id)?.(m)
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description)
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
      errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '))
  })
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      pending.set(++id, (m) => (m.error ? reject(new Error(m.error.message)) : resolve(m.result)))
      socket.send(JSON.stringify({ id, method, params }))
    })
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })

  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result.value
  }
  /** Espera uma expressão JS ficar verdadeira. */
  const until = async (expression, timeout = 10_000) => {
    for (const end = Date.now() + timeout; Date.now() < end; await wait(50)) {
      const value = await evaluate(expression)
      if (value) return value
    }
    throw new Error(`Não aconteceu em ${timeout} ms: ${expression}\nTela: ${await evaluate('document.body.innerText')}`)
  }
  /** Clica no botão pelo texto ou `aria-label`. */
  const click = (label) =>
    until(`(() => {
      const l = ${JSON.stringify(label)}
      const scope = document.querySelector('dialog[open]') ?? document
      const all = [...scope.querySelectorAll('button, label, [role=menuitem], a')].filter((b) => !b.disabled && b.offsetParent)
      const b = all.find((b) => b.getAttribute('aria-label') === l || b.textContent.trim() === l) ?? all.find((b) => b.textContent.includes(l))
      if (!b) return false
      b.focus(); b.click(); return true
    })()`)
  const named = { ' ': 'Space', Enter: 'Enter', Escape: 'Escape', Tab: 'Tab' }
  /** Tecla real, com `ctrl` opcional: press('3'), press(' '), press('Enter', { ctrl: true }). */
  const press = async (key, { ctrl = false } = {}) => {
    const code = named[key] ?? (/\d/.test(key) ? `Digit${key}` : `Key${key.toUpperCase()}`)
    const vk = { ' ': 32, Enter: 13, Escape: 27, Tab: 9 }[key] ?? key.toUpperCase().charCodeAt(0)
    const text = ctrl ? undefined : key === 'Enter' ? '\r' : key.length === 1 ? key : undefined
    const event = { key, code, windowsVirtualKeyCode: vk, modifiers: ctrl ? 2 : 0 }
    await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', text, ...event })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...event })
  }
  /** Preenche o campo com o rótulo dado, como se fosse digitado. */
  const fill = async (label, value) => {
    await until(`(() => {
      const l = [...document.querySelectorAll('label')].find((x) => x.textContent.trim() === ${JSON.stringify(label)})
      const f = (l && document.getElementById(l.htmlFor)) ?? document.querySelector('[aria-label=' + ${JSON.stringify(JSON.stringify(label))} + ']')
      if (!f) return false
      f.focus(); f.select?.(); return true
    })()`)
    await send('Input.insertText', { text: value })
  }
  return {
    dataDir: dir,
    errors,
    evaluate,
    until,
    click,
    press,
    fill,
    text: () => evaluate("document.body?.innerText ?? ''"),
    waitText: (t, timeout) => until(`!!document.body?.innerText.includes(${JSON.stringify(t)})`, timeout),
    shot: async (file) => fs.writeFileSync(file, Buffer.from((await send('Page.captureScreenshot')).data, 'base64')),
    /** Fecha o app. `keep` mantém a pasta de dados para reabrir. */
    close: async ({ keep = false } = {}) => {
      socket.close()
      const closed = new Promise((r) => child.once('exit', r))
      child.kill()
      await closed
      if (keep || dataDir) return
      for (let i = 0; i < 20; i++) {
        try {
          return fs.rmSync(dir, { recursive: true, force: true })
        } catch {
          await wait(250)
        }
      }
    },
  }
}
