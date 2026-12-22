import { describe, expect, it } from 'vitest'
import { runChecks, type CheckId, type Measurement } from './checks'
import { Coach, type Observation } from './coach'
import { headAngles, idPhotoCrop, shoulderTilt, type PhotoStyle } from './geometry'
import { Grooming } from './grooming'
import { setJpegDensity } from './print'

const perfect: Measurement = {
  frame: { width: 1920, height: 1080 },
  crop: { x: 616, y: 97, width: 689, height: 886 },
  yaw: 0, pitch: 0, roll: 0, shoulderTilt: 0, blink: 0.1, gazeX: 0, gazeY: 0,
  jawOpen: 0, smile: 0.2, crookedSmile: 0, frown: 0.1, raisedBrows: 0, brightness: 170, leftRightLight: 1,
  hiddenBrows: 0, clothesContrast: 200,
}
const adviceFor = (change: Partial<Measurement>, passed = new Set<CheckId>()) =>
  runChecks({ ...perfect, ...change }, passed).filter((c) => !c.passed).map((c) => c.advice)

describe('姿勢檢查', () => {
  it('完美姿勢沒有任何建議', () => expect(adviceFor({})).toEqual([]))
  it.each<[Partial<Measurement>, string]>([
    [{ pitch: 10 }, '下巴收一點'],
    [{ pitch: -10 }, '下巴抬高一點'],
    [{ yaw: 9 }, '臉往右轉一點'],
    [{ shoulderTilt: 4 }, '右肩放低一點'],
    [{ shoulderTilt: -4 }, '左肩放低一點'],
    [{ shoulderTilt: null }, '看不到肩膀，往後退一點'],
    [{ smile: 0 }, '嘴角微微往上，想一件開心的事'],
    [{ smile: 0.9 }, '笑容收一點，輕輕的就好'],
    [{ frown: 0.8 }, '眉頭放鬆，不要皺眉'],
    [{ crop: { x: 1100, y: 97, width: 689, height: 886 } }, '往你的右邊移一點'],
    [{ hiddenBrows: 0.5 }, '瀏海撥開，露出眉毛'],
    [{ clothesContrast: 20 }, '衣服跟背景太像了，換深色的衣服'],
    [{ leftRightLight: 1.8 }, '右臉太暗，讓光從正面照過來'],
  ])('%o', (change, advice) => expect(adviceFor(change)).toEqual([advice]))
  it('已經過關的項目允許多飄一點', () => {
    expect(adviceFor({ yaw: 6 })).toHaveLength(1)
    expect(adviceFor({ yaw: 6 }, new Set<CheckId>(['yaw']))).toEqual([])
  })
})

describe('幾何', () => {
  it('從臉部矩陣讀出抬下巴與轉頭方向', () => {
    const angles = headAngles([1, 0, 0, 0, 0.1, 1, 0, 0, 0.2, 0.3, 1, 0, 0, 0, -50, 1])
    expect(angles.yaw).toBeGreaterThan(0)
    expect(angles.pitch).toBeGreaterThan(0)
    expect(angles.roll).toBeGreaterThan(0)
  })
  it('左肩在畫面中較低時，代表右肩較高', () =>
    expect(shoulderTilt({ x: 900, y: 520 }, { x: 500, y: 480 })).toBeGreaterThan(0))
  it('裁切後頭部高度符合護照規定的 3.2 到 3.6 公分', () => {
    const crop = idPhotoCrop('passport', { x: 500, y: 300 }, { x: 500, y: 700 }, 500, 1.35)
    const headCm = (400 * 1.35 * 4.5) / crop.height
    expect(headCm).toBeGreaterThan(3.2)
    expect(headCm).toBeLessThan(3.6)
    expect(crop.width / crop.height).toBeCloseTo(3.5 / 4.5)
  })
})

it('一般照片在下巴下方留的空間比護照多，才看得到肩膀', () => {
  const chin = { x: 500, y: 700 }
  const spaceBelowChin = (style: PhotoStyle) => {
    const crop = idPhotoCrop(style, { x: 500, y: 300 }, chin, 500, 1.35)
    return ((crop.y + crop.height - chin.y) / crop.height) * 4.5
  }
  expect(spaceBelowChin('general')).toBeCloseTo(1.75)
  expect(spaceBelowChin('passport')).toBeCloseTo(0.9)
})

describe('攝影師節奏', () => {
  const person = (change: Partial<Measurement> = {}): Observation =>
    ({ kind: 'person', checks: runChecks({ ...perfect, ...change }, new Set()) })
  function play(coach: Coach, from: number, to: number, observation: Observation, skipped = new Set<CheckId>()) {
    const spoken: string[] = []
    let shots = 0
    for (let now = from; now < to; now += 50) {
      const output = coach.update(now, observation, false, skipped)
      if (output.speak) spoken.push(output.speak)
      if (output.shoot) { shots += 1; break }
    }
    return { spoken, shots }
  }

  it('姿勢對了就倒數並拍一次', () =>
    expect(play(new Coach(), 0, 8000, person())).toEqual({ spoken: ['很好，不要動', '三', '二', '一'], shots: 1 }))
  it('多個問題時一次只講最優先的一個，隔幾秒才重複', () =>
    expect(play(new Coach(), 0, 6000, person({ pitch: 10, shoulderTilt: 5 })))
      .toEqual({ spoken: ['右肩放低一點', '右肩放低一點'], shots: 0 }))
  it('略過的項目不會擋住拍照', () =>
    expect(play(new Coach(), 0, 8000, person({ pitch: 10 }), new Set<CheckId>(['pitch'])).shots).toBe(1))
  it('倒數時動了就取消，但眨一下眼不會', () => {
    const coach = new Coach()
    play(coach, 0, 2000, person())
    expect(play(coach, 2000, 2200, person({ blink: 0.9 })).spoken).toEqual([])
    expect(play(coach, 2200, 3200, person({ yaw: 15 })).spoken).toContain('動到了。臉往右轉一點')
  })
  it('沒有人時請人站過來', () =>
    expect(play(new Coach(), 0, 1000, { kind: 'nobody' }).spoken).toEqual(['看不到你的臉，請站到鏡頭前面']))
})

describe('整理服裝儀容', () => {
  it('有人出現才開始，每項只唸一次，唸完就結束', () => {
    const grooming = new Grooming()
    expect(grooming.update(0, false, false).speak).toBeNull()
    const spoken: string[] = []
    let now = 0
    for (; now < 60_000; now += 100) {
      const { done, speak } = grooming.update(now, true, false)
      if (done) break
      if (speak) spoken.push(speak)
    }
    expect(spoken).toHaveLength(5)
    expect(new Set(spoken).size).toBe(5)
    expect(now).toBeLessThan(25_000)
  })
  it('可以直接跳過', () => {
    const grooming = new Grooming()
    grooming.skip()
    expect(grooming.update(0, true, false).done).toBe(true)
  })
})

it('在 JPEG 檔頭寫入列印解析度', () => {
  const header = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0])
  expect([...setJpegDensity(header, 600).slice(13, 18)]).toEqual([1, 2, 88, 2, 88])
})
