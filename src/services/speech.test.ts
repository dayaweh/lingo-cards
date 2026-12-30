import { act, renderHook } from '@testing-library/react'
import { vi } from 'vitest'
import { api, AppError } from '../api'
import { playSpeech, stopSpeech, useSpeech } from './speech'

const players: FakeAudio[] = []
class FakeAudio extends EventTarget {
  src: string
  constructor(src: string) {
    super()
    this.src = src
    players.push(this)
  }
  play = () => Promise.resolve()
  pause = () => void this.dispatchEvent(new Event('pause'))
}

beforeEach(() => {
  players.length = 0
  vi.stubGlobal('Audio', FakeAudio)
  URL.createObjectURL = () => 'blob:x'
  URL.revokeObjectURL = () => {}
})
afterEach(() => {
  act(stopSpeech)
  vi.restoreAllMocks()
})

const a = { voiceId: 'v', text: 'a' }
const b = { voiceId: 'v', text: 'b' }

it('passa por gerando, tocando e parado', async () => {
  let deliver!: (wav: ArrayBuffer) => void
  vi.spyOn(api, 'synthesize').mockReturnValue(new Promise((r) => (deliver = r)))
  const { result } = renderHook(useSpeech)
  act(() => void playSpeech(a))
  expect(result.current.statusOf(a)).toBe('loading')
  expect(result.current.statusOf(b)).toBe('idle')
  await act(async () => deliver(new ArrayBuffer(0)))
  expect(result.current.statusOf(a)).toBe('playing')
  await act(async () => void players[0]!.dispatchEvent(new Event('ended')))
  expect(result.current.status).toBe('idle')
})

it('descarta a resposta atrasada quando outro áudio foi pedido', async () => {
  const deliver: Record<string, (wav: ArrayBuffer) => void> = {}
  vi.spyOn(api, 'synthesize').mockImplementation((_, text) => new Promise((r) => (deliver[text] = r)))
  const { result } = renderHook(useSpeech)
  act(() => void playSpeech(a))
  act(() => void playSpeech(b))
  await act(async () => deliver.b!(new ArrayBuffer(0)))
  await act(async () => deliver.a!(new ArrayBuffer(0)))
  expect(players).toHaveLength(1)
  expect(result.current.statusOf(b)).toBe('playing')
})

it('guarda o motivo da falha', async () => {
  vi.spyOn(api, 'synthesize').mockRejectedValue(new AppError('no_voice', 'sem voz'))
  const { result } = renderHook(useSpeech)
  await act(() => playSpeech(a))
  expect(result.current.statusOf(a)).toBe('error')
  expect(result.current.error?.code).toBe('no_voice')
})
