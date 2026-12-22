import type { Rect, Size } from './geometry'

export interface Measurement {
  frame: Size
  /** The looser general crop, so that every photo style fits in the frame. */
  crop: Rect
  yaw: number
  pitch: number
  roll: number
  shoulderTilt: number | null
  blink: number
  gazeX: number
  gazeY: number
  jawOpen: number
  smile: number
  /** Positive: the person's left mouth corner is pulled higher. */
  crookedSmile: number
  /** Real smiles reach the eyes; these three tell a real one from a forced one. */
  eyeSquint: number
  lipPress: number
  mouthStretch: number
  frown: number
  raisedBrows: number
  brightness: number
  /** Cheek brightness, person's left divided by right. */
  leftRightLight: number
  /** Share of the eyebrows hidden under hair, 0 to 1. */
  hiddenBrows: number
  /** Colour distance between clothes and wall; null when either is out of view. */
  clothesContrast: number | null
  backgroundProblem: string | null
}

export type CheckId =
  | 'distance' | 'horizontal' | 'vertical' | 'brightness' | 'evenLight' | 'background'
  | 'shouldersVisible' | 'clothes' | 'fringe' | 'shoulders' | 'roll' | 'yaw' | 'pitch' | 'mouth' | 'frown' | 'raisedBrows' | 'crookedSmile' | 'smile' | 'eyes' | 'gaze'

interface Rule {
  id: CheckId
  label: string
  /** 0 is perfect; beyond ±1 needs correcting. */
  error: (m: Measurement) => number
  advice: (error: number, m: Measurement) => string
}

/** Someone hovering at the limit would flip between pass and fail, so a passed check is allowed to drift further. */
const PASSED_LIMIT = 1.35
const CROP_TO_FRAME = { ideal: 0.82, tolerance: 0.1 }
const MIN_CLOTHES_CONTRAST = 45
/** How far the crop may drift before it is cut off. */
const slackAround = (length: number, frame: number) => Math.max((1 - length / frame) / 2, 0.02) / PASSED_LIMIT
const offCentre = (start: number, length: number, frame: number) => (start + length / 2) / frame - 0.5

/** Ordered: moving the body or the lamp undoes finer adjustments, so those come first. */
const RULES: Rule[] = [
  {
    id: 'distance', label: '距離',
    error: (m) => {
      const fill = Math.max(m.crop.height / m.frame.height, m.crop.width / m.frame.width)
      return (fill - CROP_TO_FRAME.ideal) / CROP_TO_FRAME.tolerance
    },
    advice: (e) => (e > 0 ? '往後退一點' : '靠近一點'),
  },
  {
    id: 'horizontal', label: '左右位置',
    error: (m) => offCentre(m.crop.x, m.crop.width, m.frame.width) / Math.min(0.1, slackAround(m.crop.width, m.frame.width)),
    advice: (e) => (e > 0 ? '往你的右邊移一點' : '往你的左邊移一點'),
  },
  {
    id: 'vertical', label: '高低位置',
    error: (m) => offCentre(m.crop.y, m.crop.height, m.frame.height) / slackAround(m.crop.height, m.frame.height),
    advice: (e) => (e > 0 ? '你太低了，坐高一點，或把鏡頭調低' : '你太高了，坐低一點，或把鏡頭調高'),
  },
  {
    id: 'brightness', label: '亮度',
    error: (m) => (m.brightness - 160) / 75,
    advice: (e) => (e > 0 ? '臉太亮了，離燈遠一點' : '臉太暗了，把燈開亮一點'),
  },
  {
    id: 'evenLight', label: '光線均勻',
    error: (m) => Math.log(m.leftRightLight) / Math.log(1.25),
    advice: (e) => (e > 0 ? '右臉太暗，讓光從正面照過來' : '左臉太暗，讓光從正面照過來'),
  },
  {
    id: 'background', label: '背景乾淨',
    error: (m) => (m.backgroundProblem === null ? 0 : 2),
    advice: (_, m) => m.backgroundProblem ?? '',
  },
  {
    id: 'shouldersVisible', label: '肩膀入鏡',
    error: (m) => (m.shoulderTilt === null ? 2 : 0),
    advice: () => '看不到肩膀，往後退一點',
  },
  {
    id: 'clothes', label: '衣服顏色',
    error: (m) => (m.clothesContrast === null ? 0 : MIN_CLOTHES_CONTRAST / Math.max(m.clothesContrast, 1)),
    advice: () => '衣服跟背景太像了，換深色的衣服',
  },
  {
    id: 'fringe', label: '露出眉毛',
    error: (m) => m.hiddenBrows / 0.1,
    advice: () => '瀏海撥開，露出眉毛',
  },
  {
    id: 'shoulders', label: '肩膀水平',
    error: (m) => (m.shoulderTilt ?? 0) / 2,
    advice: (e) => (e > 0 ? '右肩放低一點' : '左肩放低一點'),
  },
  {
    id: 'roll', label: '頭擺正',
    error: (m) => m.roll / 2,
    advice: (e) => (e > 0 ? '頭歪了，往右邊擺正' : '頭歪了，往左邊擺正'),
  },
  {
    id: 'yaw', label: '臉朝正面',
    error: (m) => m.yaw / 4,
    advice: (e) => (e > 0 ? '臉往右轉一點' : '臉往左轉一點'),
  },
  {
    id: 'pitch', label: '下巴',
    error: (m) => m.pitch / 6,
    advice: (e) => (e > 0 ? '下巴收一點' : '下巴抬高一點'),
  },
  {
    id: 'mouth', label: '嘴巴閉上',
    error: (m) => m.jawOpen / 0.1,
    advice: () => '嘴巴閉起來',
  },
  // Smiling also lowers the brows, so the smile has to be settled before judging a frown.
  {
    id: 'smile', label: '表情自然',
    error: (m) => m.smile / 0.6,
    advice: () => '笑容收一點，輕輕的就好',
  },
  {
    id: 'frown', label: '眉頭放鬆',
    error: (m) => m.frown / 0.55,
    advice: () => '眉頭放鬆，不要皺眉',
  },
  {
    id: 'raisedBrows', label: '眉毛放下',
    error: (m) => m.raisedBrows / 0.5,
    advice: () => '眉毛放下來，額頭放鬆',
  },
  {
    id: 'crookedSmile', label: '嘴角對稱',
    error: (m) => m.crookedSmile / 0.2,
    advice: (e) => (e > 0 ? '左邊嘴角放鬆一點' : '右邊嘴角放鬆一點'),
  },
  {
    id: 'eyes', label: '眼睛張開',
    error: (m) => m.blink / 0.4,
    advice: () => '眼睛張大一點',
  },
  {
    id: 'gaze', label: '看鏡頭',
    error: (m) => Math.max(Math.abs(m.gazeX), Math.abs(m.gazeY)) / 0.45,
    advice: () => '眼睛看鏡頭，不要看螢幕',
  },
]

/** Judged by the smile session against the person's own relaxed face instead of fixed limits. */
export const EXPRESSION_CHECKS: ReadonlySet<CheckId> =
  new Set<CheckId>(['mouth', 'smile', 'frown', 'raisedBrows', 'crookedSmile', 'eyes', 'gaze'])

export const CHECK_LABELS = RULES.map(({ id, label }) => ({ id, label }))

export interface CheckResult { id: CheckId; passed: boolean; advice: string }

export function runChecks(m: Measurement, previouslyPassed: ReadonlySet<CheckId>): CheckResult[] {
  return RULES.map(({ id, error, advice }) => {
    const e = error(m)
    return { id, passed: Math.abs(e) <= (previouslyPassed.has(id) ? PASSED_LIMIT : 1), advice: advice(e, m) }
  })
}

/** Lower is better. */
export function totalError(m: Measurement, ignored: ReadonlySet<CheckId> = new Set()): number {
  return RULES.filter((rule) => !ignored.has(rule.id)).reduce((sum, rule) => sum + Math.max(0, Math.abs(rule.error(m)) - 0.3), 0)
}
