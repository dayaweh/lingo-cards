// Prova do app instalado no Linux: abre, cria o baralho de exemplo, baixa uma voz, estuda com áudio e reabre com os dados.
// Usa o WebDriver oficial do WebKitGTK. Precisa de internet, `webkit2gtk-driver` e uma tela (ou `xvfb-run`).
//   HOME=$(mktemp -d) dbus-run-session xvfb-run -s '-screen 0 1200x800x24' node scripts/linux.mjs <programa> <pasta das fotos>
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const [program, shots = '.'] = process.argv.slice(2)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const port = 4711
// Sem estas variáveis, o app abre normalmente, mas não aceita ser controlado.
const env = { ...process.env, TAURI_AUTOMATION: 'true', TAURI_WEBVIEW_AUTOMATION: 'true' }
const driver = spawn('WebKitWebDriver', [`--port=${port}`], { stdio: 'inherit', env })
const call = async (method, url, body) => {
  const r = await fetch(`http://127.0.0.1:${port}${url}`, { method, body: body && JSON.stringify(body) })
  const { value } = await r.json()
  if (!r.ok) throw new Error(`${value.error}: ${value.message}`)
  return value
}

async function open() {
  const { sessionId } = await call('POST', '/session', {
    capabilities: { alwaysMatch: { 'webkitgtk:browserOptions': { binary: program, args: [] } } },
  })
  const at = `/session/${sessionId}`
  const evaluate = (code) => call('POST', `${at}/execute/sync`, { script: `return (${code})`, args: [] })
  const until = async (code, timeout = 10_000) => {
    for (const end = Date.now() + timeout; Date.now() < end; await wait(100)) if (await evaluate(code)) return
    await shot('falha')
    throw new Error(`Não aconteceu: ${code}\nTela: ${await evaluate('document.body.innerText')}`)
  }
  const shot = async (name) =>
    fs.writeFileSync(path.join(shots, `${name}.png`), Buffer.from(await call('GET', `${at}/screenshot`), 'base64'))
  return {
    evaluate,
    until,
    shot,
    waitText: (t, timeout) => until(`document.body.innerText.includes(${JSON.stringify(t)})`, timeout),
    click: (label) =>
      until(`(() => {
        const l = ${JSON.stringify(label)}
        const all = [...(document.querySelector('dialog[open]') ?? document).querySelectorAll('button, a, [role=menuitem]')]
        const b = all.find((x) => !x.disabled && (x.getAttribute('aria-label') === l || x.textContent.trim().startsWith(l)))
        b?.click()
        return !!b
      })()`),
    key: (key) =>
      call('POST', `${at}/actions`, {
        actions: [{ type: 'key', id: 'k', actions: [{ type: 'keyDown', value: key }, { type: 'keyUp', value: key }] }], // prettier-ignore
      }),
    close: async () => {
      await call('DELETE', at)
      // No AppImage, o driver encerra só o programa que extrai o app; o app continuaria aberto.
      spawnSync('pkill', ['-x', 'lingo-cards'])
      await wait(1000)
    },
  }
}

try {
  await wait(1000)
  let app = await open()
  await app.click('Abrir o exemplo')
  await app.waitText('Kristin')
  await app.shot('baralho')
  await app.click('Vozes')
  await app.click('Mais opções de Kristin')
  await app.shot('menu')
  await app.click('Usar como padrão')
  await app.waitText('Kristin agora é a voz', 90_000)
  await app.shot('vozes')
  await app.click('Voltar')
  await app.click('Estudar')
  await app.until(`!!document.querySelector('.hear')`)
  await app.click('Ouvir')
  await app.until(`document.querySelector('.hear').textContent === 'Parar'`, 20_000)
  await app.until(`document.querySelector('.hear').textContent !== 'Parar'`, 20_000)
  console.log('o áudio tocou até o fim')
  await app.shot('estudo')
  await app.key(' ')
  await app.shot('resposta')
  await app.key('3')
  await app.key('\uE00C')
  await app.waitText('Inglês do dia a dia')
  for (const tab of ['Ajustes', 'Estatísticas']) {
    await app.click(tab)
    await wait(400)
    await app.shot(tab)
  }
  await app.close()
  app = await open()
  await app.waitText('Inglês do dia a dia')
  await app.waitText('Faltam 19')
  console.log('reabriu com os dados')
  await app.shot('inicio')
  await app.close()
} finally {
  driver.kill()
}
