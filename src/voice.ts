/** Online voices would send every spoken line to the browser vendor. */
const localChineseVoices = () =>
  speechSynthesis.getVoices().filter((voice) => voice.localService && /^(zh|cmn)\b/i.test(voice.lang))

/** Browsers load the voice list late, so an empty list only counts after waiting. */
export async function hasChineseVoice(): Promise<boolean> {
  for (let attempt = 0; attempt < 10 && speechSynthesis.getVoices().length === 0; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  return localChineseVoices().length > 0
}

function preferredVoice(): SpeechSynthesisVoice | undefined {
  const taiwanese = localChineseVoices().filter((v) => v.lang.replace('_', '-') === 'zh-TW')
  const meijia = taiwanese.filter((v) => /meijia|美佳/i.test(v.name))
  return meijia.find((v) => /premium|高級|enhanced|增強/i.test(v.name)) ?? meijia[0] ?? taiwanese[0] ?? localChineseVoices()[0]
}

export function speak(text: string) {
  const voice = preferredVoice()
  if (!voice) return
  speechSynthesis.cancel()
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = voice.lang
  utterance.voice = voice
  utterance.rate = 1.1
  speechSynthesis.speak(utterance)
}

export const isSpeaking = () => speechSynthesis.speaking || speechSynthesis.pending

export function shutterSound(audio: AudioContext) {
  const oscillator = audio.createOscillator()
  const gain = audio.createGain()
  oscillator.frequency.value = 1400
  gain.gain.setValueAtTime(0.25, audio.currentTime)
  gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.09)
  oscillator.connect(gain).connect(audio.destination)
  oscillator.start()
  oscillator.stop(audio.currentTime + 0.1)
}
