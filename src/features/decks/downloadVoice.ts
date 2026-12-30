import type { Voice } from '../../api'
import type { Toast } from '../../app/toast'
import { downloadVoice, voiceDownload } from '../../services/voiceDownloads'

/** Baixa sem prender a tela: a pessoa segue criando cartões e só é avisada no fim. */
export async function downloadInBackground(voice: Voice, toast: (t: Toast) => void): Promise<void> {
  if (await downloadVoice(voice)) {
    toast({ title: `Voz ${voice.name} baixada`, text: 'Agora ela funciona sem internet.' })
    return
  }
  const state = voiceDownload(voice.id)
  if (state?.status !== 'failed') return // cancelado pela pessoa
  const offline = state.error.code === 'offline'
  toast({
    title: offline ? 'Sem internet para baixar a voz' : 'A voz não foi baixada por completo',
    text: offline ? 'Estudar sem áudio funciona normalmente.' : state.error.message,
    bad: true,
    action: { label: 'Baixar de novo', run: () => void downloadInBackground(voice, toast) },
  })
}
