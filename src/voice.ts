function preferredVoice(): SpeechSynthesisVoice | undefined {
  const taiwanese = speechSynthesis.getVoices().filter((v) => v.lang.replace('_', '-') === 'zh-TW')
  const meijia = taiwanese.filter((v) => /meijia|美佳/i.test(v.name))
  return meijia.find((v) => /premium|高級|enhanced|增強/i.test(v.name)) ?? meijia[0] ?? taiwanese[0]
}

export function speak(text: string) {
  speechSynthesis.cancel()
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = 'zh-TW'
  utterance.voice = preferredVoice() ?? null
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
