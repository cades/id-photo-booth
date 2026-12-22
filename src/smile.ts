import type { Measurement } from './checks'

export type Face = Pick<Measurement,
  'smile' | 'eyeSquint' | 'lipPress' | 'mouthStretch' | 'crookedSmile' | 'jawOpen' | 'blink' | 'gazeX' | 'gazeY' | 'frown' | 'raisedBrows'>

interface Flaw { error: number; tip: string }

export interface SmileVerdict {
  /** Worst flaw; 1 or less meets the standard. */
  worst: number
  /** For ranking; lower is better. */
  total: number
  tip: string
}

const RISE = { ideal: 0.5, tooLittle: 0.25, tooMuch: 0.35 }
const EYE_RISE = 0.06

/** Everyone's resting face differs, so a smile is judged by how it departs from that person's own relaxed face. */
export function judgeSmile(face: Face, relaxed: Face): SmileVerdict {
  const rise = face.smile - relaxed.smile - RISE.ideal
  const lopsided = face.crookedSmile - relaxed.crookedSmile
  const flaws: Flaw[] = [
    { error: -rise / RISE.tooLittle, tip: '笑得太客氣了，可以再多一點' },
    { error: rise / RISE.tooMuch, tip: '笑得有點用力，收一半就好' },
    { error: 1 + (EYE_RISE - (face.eyeSquint - relaxed.eyeSquint)) / EYE_RISE, tip: '嘴巴笑了，眼睛還沒。下一次先用眼睛笑，下眼皮輕輕往上' },
    { error: (face.lipPress - relaxed.lipPress) / 0.25, tip: '嘴唇抿太緊了。嘴唇合著，裡面的牙齒分開一點點' },
    { error: (face.mouthStretch - relaxed.mouthStretch) / 0.25, tip: '嘴角在往旁邊拉。想像臉頰往上推，不要往旁邊' },
    { error: lopsided / 0.15, tip: '左邊嘴角比較高，右邊也跟上來' },
    { error: -lopsided / 0.15, tip: '右邊嘴角比較高，左邊也跟上來' },
    { error: face.jawOpen / 0.1, tip: '嘴唇輕輕合上，牙齒先收起來' },
    { error: (face.frown - relaxed.frown) / 0.35, tip: '眉頭放鬆，不要用力' },
    { error: (face.raisedBrows - relaxed.raisedBrows) / 0.3, tip: '眉毛不要抬，額頭放鬆' },
    { error: face.blink / 0.45, tip: '眼睛再張開一點點' },
    { error: Math.max(Math.abs(face.gazeX - relaxed.gazeX), Math.abs(face.gazeY - relaxed.gazeY)) / 0.3, tip: '眼睛看鏡頭，不要看螢幕' },
  ]
  const worst = flaws.reduce((a, b) => (b.error > a.error ? b : a))
  return {
    worst: worst.error,
    total: flaws.reduce((sum, { error }) => sum + Math.max(0, error) ** 2, 0),
    tip: worst.tip,
  }
}

export function averageFace(faces: Face[]): Face {
  const average = (key: keyof Face) => faces.reduce((sum, face) => sum + face[key], 0) / faces.length
  return {
    smile: average('smile'), eyeSquint: average('eyeSquint'), lipPress: average('lipPress'),
    mouthStretch: average('mouthStretch'), crookedSmile: average('crookedSmile'), jawOpen: average('jawOpen'),
    blink: average('blink'), gazeX: average('gazeX'), gazeY: average('gazeY'),
    frown: average('frown'), raisedBrows: average('raisedBrows'),
  }
}
