let context: AudioContext | null = null

function notes(frequencies: number[]) {
  try {
    context ??= new AudioContext()
    const start = context.currentTime
    for (const [i, frequency] of frequencies.entries()) {
      const at = start + i * 0.09
      const tone = context.createOscillator()
      const volume = context.createGain()
      tone.frequency.value = frequency
      volume.gain.setValueAtTime(0, at)
      volume.gain.linearRampToValueAtTime(0.05, at + 0.01)
      volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.22)
      tone.connect(volume).connect(context.destination)
      tone.start(at)
      tone.stop(at + 0.24)
    }
  } catch {
    // Sem saída de som, o estudo segue igual.
  }
}

export const playCorrect = () => notes([660, 880])
export const playFinished = () => notes([523, 659, 784])
