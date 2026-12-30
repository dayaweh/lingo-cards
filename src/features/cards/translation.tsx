import { Languages, WifiOff } from 'lucide-react'
import type { AppError } from '../../api'
import { Button, LinkButton, Notice } from '../../ui'

/** Aviso mostrado antes da primeira tradução. */
export function TranslationConsent({ onAccept, onDecline }: { onAccept: () => void; onDecline: () => void }) {
  return (
    <section className="consent" aria-label="Aviso sobre a tradução">
      <strong>A tradução usa o MyMemory, um serviço gratuito</strong>
      <p>
        A frase é enviada pela internet e o serviço pode guardá-la. Evite dados pessoais. O limite é de 5.000 caracteres
        por dia.
      </p>
      <div className="row">
        <Button size="sm" onClick={onAccept}>
          Entendi, traduzir
        </Button>
        <LinkButton onClick={onDecline}>Escrever eu mesmo</LinkButton>
      </div>
    </section>
  )
}

export function TranslationError({ error }: { error: AppError }) {
  switch (error.code) {
    case 'offline':
      return (
        <Notice icon={WifiOff} title="Sem internet">
          Traduzir e baixar vozes voltam quando a conexão voltar. Estudar funciona normalmente.
        </Notice>
      )
    case 'quota':
      return (
        <Notice bad icon={Languages} title="Limite de tradução de hoje atingido">
          São 5.000 caracteres por dia. Você ainda pode escrever a tradução.
        </Notice>
      )
    case 'too_long':
      return (
        <Notice bad icon={Languages} title="Frase longa demais para traduzir">
          O serviço aceita até 500 bytes, cerca de 80 palavras. Divida a frase em duas.
        </Notice>
      )
    default:
      return (
        <Notice bad icon={Languages} title="Não foi possível traduzir">
          {error.message}
        </Notice>
      )
  }
}
