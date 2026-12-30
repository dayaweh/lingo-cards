import { useEffect, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'

type Voice = { id: string; name: string; locale: string; label: string; license: string; installed: boolean; sizeBytes: number }
const samples: Record<string, string> = {
  en: 'Could you say that again, please?',
  es: '¿Podría repetirlo, por favor?',
  fr: 'Pouvez-vous répéter, s’il vous plaît ?',
}
const languages = [['en', 'Inglês'], ['es', 'Espanhol'], ['fr', 'Francês']] as const

export function VoiceProof() {
  const [voices, setVoices] = useState<Voice[]>([])
  const [language, setLanguage] = useState('en')
  const [texts, setTexts] = useState(samples)
  const [progress, setProgress] = useState<Record<string, number>>({})
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState('')
  const audio = useRef<HTMLAudioElement | null>(null)
  const refresh = () => invoke<Voice[]>('list_voices').then(setVoices).catch((e) => setMessage(String(e)))

  useEffect(() => {
    void refresh()
    const off = listen<{ id: string; percent: number }>('voice-progress', (e) =>
      setProgress((p) => ({ ...p, [e.payload.id]: e.payload.percent })))
    return () => { void off.then((f) => f()) }
  }, [])

  async function play(voice: Voice, slow: boolean) {
    audio.current?.pause()
    setMessage('')
    setBusy(voice.id + slow)
    try {
      const wav = await invoke<ArrayBuffer>('synthesize', { voiceId: voice.id, text: texts[language], slow })
      const url = URL.createObjectURL(new Blob([wav], { type: 'audio/wav' }))
      const player = new Audio(url)
      player.onended = () => URL.revokeObjectURL(url)
      audio.current = player
      await player.play()
    } catch (e) { setMessage(String(e)) } finally { setBusy('') }
  }

  async function download(voice: Voice) {
    setMessage('')
    setProgress((p) => ({ ...p, [voice.id]: 0 }))
    try { await invoke('download_voice', { voiceId: voice.id }) } catch (e) { setMessage(String(e)) }
    setProgress(({ [voice.id]: _done, ...rest }) => rest)
    await refresh()
  }

  async function testReminder() {
    try {
      await invoke('test_reminder')
      setMessage('Aviso marcado para daqui a 1 minuto. Pode fechar o app para testar.')
    } catch (e) { setMessage(String(e)) }
  }

  return (
    <main>
      <header>
        <h1>Qual voz soa melhor?</h1>
        <nav>{languages.map(([id, label]) => (
          <button key={id} className={id === language ? 'tab on' : 'tab'} onClick={() => setLanguage(id)}>{label}</button>
        ))}</nav>
        <label htmlFor="phrase">Frase para ouvir</label>
        <input id="phrase" value={texts[language]} maxLength={300} onChange={(e) => setTexts({ ...texts, [language]: e.target.value })} />
      </header>
      <ul>{voices.filter((v) => v.locale.startsWith(language)).map((voice) => (
        <li key={voice.id}>
          <div><strong>{voice.name}</strong><span>{voice.label}. {voice.license}</span></div>
          {voice.installed ? <>
            <button className="sun" disabled={!!busy} onClick={() => play(voice, false)}>{busy === voice.id + false ? 'Gerando' : 'Ouvir'}</button>
            <button className="ghost" disabled={!!busy} onClick={() => play(voice, true)}>{busy === voice.id + true ? 'Gerando' : 'Devagar'}</button>
          </> : progress[voice.id] !== undefined ? <progress max={100} value={progress[voice.id]} aria-label={`Baixando ${voice.name}`} />
            : <button className="ghost" onClick={() => download(voice)}>Baixar {Math.round(voice.sizeBytes / 1e6)} MB</button>}
        </li>
      ))}</ul>
      <footer><p role="status">{message}</p><button className="ghost" onClick={testReminder}>Testar lembrete</button></footer>
    </main>
  )
}
