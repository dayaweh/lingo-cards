// Conferência rápida no app real: abre cada tela do menu nos dois temas e falha se houver erro.
import { openApp } from './app.mjs'

const app = await openApp()
try {
  for (const theme of ['light', 'dark']) {
    await app.evaluate(`document.documentElement.dataset.theme = '${theme}'`)
    for (const screen of ['Baralhos', 'Estatísticas', 'Vozes', 'Ajustes']) {
      await app.click(screen)
      await app.until(`document.querySelector('nav [aria-current]')?.textContent === '${screen}'`)
      await app.until(`!!document.querySelector('h1')`)
      if (process.argv[2]) await app.shot(`${process.argv[2]}/${theme}-${screen}.png`)
    }
  }
  if (app.errors.length) throw new Error(app.errors.join('\n'))
  console.log('ok')
} finally {
  await app.close()
}
