import { api, toAppError, type Voice } from '../../api'
import type { Toast } from '../../app/toast'

/** Baixa sem prender a tela: a pessoa segue criando cartões e só é avisada no fim. */
export async function downloadInBackground(voice: Voice, toast: (t: Toast) => void): Promise<void> {
  try {
    await api.downloadVoice(voice.id)
    toast({ title: `Voz ${voice.name} baixada`, text: 'Agora ela funciona sem internet.' })
  } catch (e) {
    const { code, message } = toAppError(e)
    if (code === 'cancelled') return
    toast({
      title: code === 'offline' ? 'Sem internet para baixar a voz' : 'A voz não foi baixada por completo',
      text: code === 'offline' ? 'Estudar sem áudio funciona normalmente.' : message,
      bad: true,
      action: { label: 'Baixar de novo', run: () => void downloadInBackground(voice, toast) },
    })
  }
}
