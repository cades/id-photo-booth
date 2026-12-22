import type { CheckId, CheckResult } from './checks'

export type Observation =
  | { kind: 'nobody' }
  | { kind: 'crowd' }
  | { kind: 'person'; checks: CheckResult[] }

export interface CoachOutput { message: string; speak: string | null; shoot: boolean }

const IGNORE_BLIPS_MS = 400
const REPEAT_ADVICE_MS = 4500
const HOLD_STILL_MS = 900
const COUNTDOWN: [atMs: number, text: string][] = [[0, '很好，不要動'], [1700, '三'], [2500, '二'], [3300, '一']]
const SHOOT_AT_MS = 4000

/** Decides what a studio photographer would say next. Knows nothing about cameras or speech engines. */
export class Coach {
  private failingSince = new Map<string, number>()
  private lastSpoken = { text: '', at: -Infinity }
  private goodSince: number | null = null
  private countdown: { startedAt: number; step: number } | null = null

  update(now: number, observation: Observation, speechBusy: boolean, skipped: ReadonlySet<CheckId>): CoachOutput {
    const problem = this.currentProblem(now, observation, skipped)
    if (this.countdown) return this.continueCountdown(now, problem)
    if (problem) {
      this.goodSince = null
      return this.advise(now, problem, speechBusy)
    }
    if (this.failingSince.size > 0) return { message: '', speak: null, shoot: false }

    this.goodSince ??= now
    if (now - this.goodSince < HOLD_STILL_MS || speechBusy) return { message: '很好', speak: null, shoot: false }
    this.countdown = { startedAt: now, step: 0 }
    return this.continueCountdown(now, null)
  }

  /** Corrects problems without starting the countdown. */
  settle(now: number, observation: Observation, speechBusy: boolean, skipped: ReadonlySet<CheckId>) {
    const problem = this.currentProblem(now, observation, skipped)
    if (problem) return { ready: false, ...this.advise(now, problem, speechBusy) }
    return { ready: this.failingSince.size === 0 && !speechBusy, message: '', speak: null, shoot: false }
  }

  private currentProblem(now: number, observation: Observation, skipped: ReadonlySet<CheckId>): string | null {
    const failing = new Map<string, string>()
    if (observation.kind === 'nobody') failing.set('nobody', '看不到你的臉，請站到鏡頭前面')
    else if (observation.kind === 'crowd') failing.set('crowd', '畫面裡只能有你一個人')
    else for (const check of observation.checks) {
      if (!check.passed && !skipped.has(check.id)) failing.set(check.id, check.advice)
    }

    for (const id of this.failingSince.keys()) if (!failing.has(id)) this.failingSince.delete(id)
    for (const id of failing.keys()) if (!this.failingSince.has(id)) this.failingSince.set(id, now)

    for (const [id, advice] of failing) {
      if (now - this.failingSince.get(id)! >= IGNORE_BLIPS_MS) return advice
    }
    return null
  }

  private advise(now: number, text: string, speechBusy: boolean): CoachOutput {
    const isRepeat = text === this.lastSpoken.text && now - this.lastSpoken.at < REPEAT_ADVICE_MS
    if (speechBusy || isRepeat) return { message: text, speak: null, shoot: false }
    this.lastSpoken = { text, at: now }
    return { message: text, speak: text, shoot: false }
  }

  private continueCountdown(now: number, problem: string | null): CoachOutput {
    const countdown = this.countdown!
    if (problem) {
      this.countdown = null
      this.goodSince = null
      this.lastSpoken = { text: problem, at: now }
      return { message: problem, speak: `動到了。${problem}`, shoot: false }
    }
    const elapsed = now - countdown.startedAt
    if (elapsed >= SHOOT_AT_MS) {
      this.countdown = null
      this.goodSince = null
      return { message: '拍照', speak: null, shoot: true }
    }
    const next = COUNTDOWN[countdown.step]
    if (next && elapsed >= next[0]) {
      countdown.step += 1
      return { message: next[1], speak: next[1], shoot: false }
    }
    return { message: COUNTDOWN[countdown.step - 1][1], speak: null, shoot: false }
  }
}
