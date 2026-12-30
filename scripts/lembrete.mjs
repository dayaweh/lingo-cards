// Prova o lembrete no Windows: agenda, fecha o app e espera o aviso chegar. Leva até 3 minutos.
//   node scripts/lembrete.mjs
// Usa um identificador só de teste e no fim apaga os avisos agendados e o registro dele.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { openApp } from './app.mjs'

process.env.LINGO_TEST_REMINDERS = '1'
const appId = 'io.github.dayaweh.lingocards.teste'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const windows = (script) =>
  execFileSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `[Console]::OutputEncoding = [Text.Encoding]::UTF8
       $m = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
       $id = '${appId}'
       ${script}`,
    ],
    { encoding: 'utf8' },
  ).trim()
const list = (script) => JSON.parse(windows(`ConvertTo-Json -Compress @(${script})`) || '[]')
const agenda = () =>
  list(`$m::CreateToastNotifier($id).GetScheduledToastNotifications() |
    ForEach-Object { @{ at = $_.DeliveryTime.ToUnixTimeMilliseconds(); text = $_.Content.InnerText } }`).toSorted(
    (a, b) => a.at - b.at,
  )
const history = () =>
  list(`$m::History.GetHistory($id) | ForEach-Object { @{ tag = $_.Tag; text = $_.Content.InnerText } }`)
const check = (ok, text, detail) => {
  if (!ok) throw new Error(`${text}\n${JSON.stringify(detail, null, 1)}`)
  console.log('·', text)
}
const clock = (at) => new Date(at).toTimeString().slice(0, 5)
const save = async (app, settings) => {
  await app.waitText('Ajustes')
  await app.evaluate(`window.__TAURI_INTERNALS__.invoke('save_settings', { settings: ${JSON.stringify(settings)} })`)
}
const settled = async (test, what) => {
  let found
  for (let i = 0; i < 20; i++) {
    found = agenda()
    if (test(found)) return check(true, what)
    await wait(250)
  }
  check(false, what, found)
}

let app = await openApp()
const { dataDir } = app
try {
  await settled((a) => a.length === 14 || a.length === 13, 'abrir o app agenda os próximos 14 dias')
  const before = agenda()
  await app.evaluate(`window.dispatchEvent(new Event('focus'))`)
  await wait(1500)
  check(JSON.stringify(agenda()) === JSON.stringify(before), 'sincronizar de novo não duplica nem muda nada', agenda())
  check(history().length === 0, 'o primeiro aviso, invisível, não fica na central', history())

  // O próximo minuto cheio que ainda dê tempo de fechar o app antes.
  const at = Math.ceil((Date.now() + 45_000) / 60_000) * 60_000
  await save(app, { reminderTime: clock(at), dayStartHour: 0 })
  await app.close({ keep: true })
  app = await openApp({ dataDir })
  await settled((a) => a.length === 14 && a[0].at === at, `horário novo troca a agenda; o primeiro é às ${clock(at)}`)
  await app.close({ keep: true })
  app = null
  check(Date.now() < at, 'o app fechou antes da hora')
  while (Date.now() < at + 60_000 && !history().length) await wait(2000)
  const [arrived] = history()
  check(arrived?.text.includes('Faltam 20 cartões para a meta de hoje.'), 'o aviso chegou com o app fechado', arrived)
  check(agenda().length === 13, 'os outros dias continuam agendados', agenda())

  app = await openApp({ dataDir })
  await save(app, { reminderOn: false })
  await app.close({ keep: true })
  app = await openApp({ dataDir })
  await settled((a) => a.length === 0, 'desligar o lembrete esvazia a agenda')
  console.log('ok')
} finally {
  await app?.close({ keep: true })
  windows(`$n = $m::CreateToastNotifier($id)
    $n.GetScheduledToastNotifications() | ForEach-Object { $n.RemoveFromSchedule($_) }
    $m::History.Clear($id)
    Remove-Item "HKCU:\\Software\\Classes\\AppUserModelId\\$id" -Recurse -ErrorAction SilentlyContinue; exit 0`)
  for (let i = 0; i < 20; i++) {
    try {
      fs.rmSync(dataDir, { recursive: true, force: true })
      break
    } catch {
      await wait(250)
    }
  }
}
