import { EXPRESSION_CHECKS, type CheckId, type Measurement } from './checks'
import { Coach, type Observation } from './coach'
import { averageFace, judgeSmile, type Face } from './smile'

interface Line { text: string; pauseMs: number }

const WARM_UP: Line[] = [
  { text: '接下來拍笑容。先暖身，嘴巴嘟起來，再往兩邊咧開，做兩次', pauseMs: 4500 },
  { text: '肩膀聳到最高，用力，放掉', pauseMs: 2500 },
]
const RELAX: Line = { text: '吐一口氣，不要笑，臉全部放鬆，看鏡頭', pauseMs: 2500 }

/** Each round tries another way of causing a smile, because being told to smile is what makes it stiff. */
const ROUNDS: { prepare: Line; trigger: string }[] = [
  {
    prepare: { text: '眼睛閉起來，想一個你看到就會笑的人', pauseMs: 3500 },
    trigger: '張開眼睛，那個人走進來了',
  },
  {
    prepare: { text: '想一件很好笑，但是現在不能笑出來的事', pauseMs: 3500 },
    trigger: '看鏡頭，快忍不住了',
  },
  {
    prepare: { text: '這次先笑到最誇張，越醜越好', pauseMs: 2500 },
    trigger: '好，慢慢收，嘴巴合上，留三分笑在眼睛裡',
  },
  {
    prepare: { text: '眼睛閉起來，用鼻子吸一口氣，想一件你最近做得很好的事', pauseMs: 4000 },
    trigger: '張開眼睛，跟鏡頭說，還不錯吧',
  },
]

/** A held smile goes stiff within seconds, so each attempt is short. */
const CAPTURE_MS = 4000
const CAPTURE_EVERY_MS = 150
const RELAXED_SAMPLE_MS = 1000
const WORTH_KEEPING = 1.5
const ENOUGH_GOOD_FRAMES = 4

export interface SmileOutput { message: string; speak: string | null; capture: boolean; finished: boolean }
type Phase = 'warmUp' | 'relax' | 'settle' | 'prepare' | 'capture'

/** Leads the person into a real smile and says when to take silent pictures. */
export class SmileSession {
  relaxedFace: Face | null = null
  private phase: Phase = 'settle'
  private warmUpStep = 0
  private warmedUp = false
  private round = 0
  private line: { pauseMs: number; quietSince: number | null } | null = null
  private message = ''
  private relaxedSamples: { at: number; face: Face }[] = []
  private coach = new Coach()
  private captureStartedAt: number | null = null
  private lastCaptureAt = -Infinity
  private kept = 0
  private goodFrames = 0
  private goodFramesBeforeRound = 0
  private facesOfRound: Face[] = []

  update(
    now: number, observation: Observation, measurement: Measurement | null,
    speechBusy: boolean, skipped: ReadonlySet<CheckId>,
  ): SmileOutput {
    if (observation.kind !== 'person' || !measurement) {
      if (this.phase !== 'settle') this.enter('settle')
      return this.settle(now, observation, speechBusy, skipped)
    }
    switch (this.phase) {
      case 'settle': return this.settle(now, observation, speechBusy, skipped)
      case 'warmUp': return this.warmUp(now, speechBusy)
      case 'relax': return this.relax(now, measurement, speechBusy)
      case 'prepare': return this.prepare(now, speechBusy)
      case 'capture': return this.capture(now, observation, measurement, speechBusy, skipped)
    }
  }

  private settle(now: number, observation: Observation, speechBusy: boolean, skipped: ReadonlySet<CheckId>): SmileOutput {
    const { ready, message, speak } = this.coach.settle(now, observation, speechBusy, new Set([...skipped, ...EXPRESSION_CHECKS]))
    if (ready) this.enter(!this.warmedUp ? 'warmUp' : this.relaxedFace ? 'prepare' : 'relax')
    return this.say(message || '很好', speak)
  }

  private warmUp(now: number, speechBusy: boolean): SmileOutput {
    if (this.warmUpStep > 0 && !this.lineFinished(now, speechBusy)) return this.say()
    if (this.warmUpStep < WARM_UP.length) return this.startLine(WARM_UP[this.warmUpStep++])
    this.warmedUp = true
    this.enter('relax')
    return this.say()
  }

  private relax(now: number, face: Measurement, speechBusy: boolean): SmileOutput {
    if (!this.line) {
      this.relaxedSamples = []
      return this.startLine(RELAX)
    }
    if (face.blink < 0.5) this.relaxedSamples.push({ at: now, face })
    this.relaxedSamples = this.relaxedSamples.filter(({ at }) => now - at <= RELAXED_SAMPLE_MS)
    if (!this.lineFinished(now, speechBusy) || this.relaxedSamples.length === 0) return this.say()
    this.relaxedFace = averageFace(this.relaxedSamples.map((sample) => sample.face))
    this.enter('settle')
    return this.say()
  }

  private prepare(now: number, speechBusy: boolean): SmileOutput {
    const { prepare, trigger } = this.currentRound()
    if (!this.line) return this.startLine(prepare)
    if (!this.lineFinished(now, speechBusy)) return this.say()
    this.enter('capture')
    this.captureStartedAt = null
    this.facesOfRound = []
    this.goodFramesBeforeRound = this.goodFrames
    return this.say(trigger, trigger)
  }

  private capture(
    now: number, observation: Observation & { kind: 'person' }, face: Measurement,
    speechBusy: boolean, skipped: ReadonlySet<CheckId>,
  ): SmileOutput {
    if (this.captureStartedAt === null && !speechBusy) this.captureStartedAt = now
    if (this.captureStartedAt !== null && now - this.captureStartedAt >= CAPTURE_MS) return this.endRound()

    const verdict = judgeSmile(face, this.relaxedFace!)
    this.facesOfRound.push(face)
    const poseHolds = observation.checks.every((c) => c.passed || skipped.has(c.id) || EXPRESSION_CHECKS.has(c.id))
    const worthKeeping = poseHolds && verdict.worst <= WORTH_KEEPING && now - this.lastCaptureAt >= CAPTURE_EVERY_MS
    if (!worthKeeping) return this.say()
    this.lastCaptureAt = now
    this.kept += 1
    if (verdict.worst <= 1) this.goodFrames += 1
    return { ...this.say(), capture: true }
  }

  private endRound(): SmileOutput {
    this.round += 1
    const triedEverything = this.round >= ROUNDS.length && this.kept > 0
    if (this.goodFrames >= ENOUGH_GOOD_FRAMES || triedEverything) return { ...this.say(), finished: true }
    this.enter('relax')
    this.relaxedSamples = []
    const feedback = this.goodFrames > this.goodFramesBeforeRound ? '剛剛那個很好看，再來一次' : this.fullSmileTip()
    return this.startLine({ text: `${feedback}。先不要笑，臉放鬆，看鏡頭`, pauseMs: RELAX.pauseMs })
  }

  /** Judges the fully formed smile; frames where it is still building would wrongly read as too weak. */
  private fullSmileTip(): string {
    const strongestHalf = this.facesOfRound
      .toSorted((a, b) => b.smile - a.smile)
      .slice(0, Math.ceil(this.facesOfRound.length / 2))
    return judgeSmile(averageFace(strongestHalf), this.relaxedFace!).tip
  }

  private currentRound() {
    return ROUNDS[this.round % ROUNDS.length]
  }

  private enter(phase: Phase) {
    this.phase = phase
    this.line = null
    if (phase === 'settle') this.coach = new Coach()
  }

  private startLine({ text, pauseMs }: Line): SmileOutput {
    this.line = { pauseMs, quietSince: null }
    return this.say(text, text)
  }

  /** The pause gives time to act and only starts once the sentence has been spoken. */
  private lineFinished(now: number, speechBusy: boolean): boolean {
    if (!this.line) return true
    if (speechBusy) {
      this.line.quietSince = null
      return false
    }
    this.line.quietSince ??= now
    return now - this.line.quietSince >= this.line.pauseMs
  }

  private say(message = this.message, speak: string | null = null): SmileOutput {
    this.message = message
    return { message, speak, capture: false, finished: false }
  }
}
