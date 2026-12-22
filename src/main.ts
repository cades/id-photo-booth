import { backgroundWarning } from './background'
import { CHECK_LABELS, EXPRESSION_CHECKS, runChecks, totalError, type CheckId, type Measurement } from './checks'
import { Coach, type Observation } from './coach'
import type { PhotoStyle, Rect } from './geometry'
import { Grooming } from './grooming'
import { cropPhoto, layoutSheet, toJpeg } from './print'
import { judgeSmile } from './smile'
import { SmileSession } from './smile-session'
import { smooth } from './smoothing'
import { Vision, type Analysis } from './vision'
import { isSpeaking, shutterSound, speak } from './voice'

const MAX_SHOTS = 6
const BURST_COUNT = 5
const BURST_INTERVAL_MS = 250
const BACKGROUND_INTERVAL_MS = 800

const STYLE_NAMES: Record<PhotoStyle, string> = { general: '一般', passport: '護照' }

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const video = byId<HTMLVideoElement>('video')
const overlay = byId<HTMLCanvasElement>('overlay')
const cameraSelect = byId<HTMLSelectElement>('camera')
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

type Mode = 'general' | 'smile'
interface Print { photo: HTMLCanvasElement; warning: string | null }
interface Shot { prints: Record<PhotoStyle, Print>; error: number; smileTip: string | null }
interface Candid { frame: HTMLCanvasElement; error: number }

let vision: Vision
let audio: AudioContext
let coach = new Coach()
let grooming: Grooming | null = null
let smileSession = new SmileSession()
let candids: Candid[] = []
let smoothed: Measurement | null = null
let passed = new Set<CheckId>()
const skipped = new Set<CheckId>()
let running = false
let lastVideoTime = -1
let lastBackgroundAt = 0
let shots: Shot[] = []
let selectedShot: Shot | null = null

const mode = () => document.querySelector<HTMLInputElement>('input[name=mode]:checked')!.value as Mode

const showScreen = (name: 'welcome' | 'studio' | 'result') => { document.body.dataset.screen = name }

const checkButtons = new Map(CHECK_LABELS.map(({ id, label }) => {
  const button = document.createElement('button')
  button.textContent = label
  button.dataset.state = 'waiting'
  button.onclick = () => {
    if (!skipped.delete(id)) skipped.add(id)
  }
  const item = document.createElement('li')
  item.append(button)
  byId('checks').append(item)
  return [id, button]
}))

async function openCamera(deviceId?: string) {
  const previous = video.srcObject as MediaStream | null
  previous?.getTracks().forEach((track) => track.stop())
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 3840 }, height: { ideal: 2160 }, ...(deviceId && { deviceId: { exact: deviceId } }) },
  })
  video.srcObject = stream
  await video.play()
  smoothed = null
}

async function listCameras() {
  const cameras = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput')
  const current = (video.srcObject as MediaStream).getVideoTracks()[0].getSettings().deviceId
  cameraSelect.replaceChildren(...cameras.map((c) => new Option(c.label, c.deviceId, false, c.deviceId === current)))
  return { cameras, current }
}

async function preferIphone() {
  const { cameras, current } = await listCameras()
  const iphone = cameras.find((c) => !/macbook|facetime|desk view|桌上|obs|virtual/i.test(c.label))
  if (!iphone || iphone.deviceId === current) return
  try {
    await openCamera(iphone.deviceId)
  } catch {
    await openCamera(current)
  }
  await listCameras()
}

function observe(analysis: Analysis): Observation {
  if (analysis.faceCount > 1) return { kind: 'crowd' }
  if (!analysis.measurement) {
    smoothed = null
    passed.clear()
    return { kind: 'nobody' }
  }
  smoothed = smooth(smoothed, analysis.measurement)
  const checks = runChecks(smoothed, passed)
  passed = new Set(checks.filter((c) => c.passed).map((c) => c.id))
  return { kind: 'person', checks }
}

function renderChecks(observation: Observation) {
  for (const [id, button] of checkButtons) {
    const check = observation.kind === 'person' ? observation.checks.find((c) => c.id === id) : undefined
    const judgedLater = mode() === 'smile' && EXPRESSION_CHECKS.has(id)
    button.dataset.state = skipped.has(id) ? 'skipped' : !check || judgedLater ? 'waiting' : check.passed ? 'passed' : 'failed'
  }
}

function drawOverlay(crop: Rect | undefined, shoulders: Analysis['shoulders']) {
  overlay.width = video.videoWidth
  overlay.height = video.videoHeight
  const context = overlay.getContext('2d')!
  context.lineWidth = overlay.height / 220
  if (crop) {
    context.strokeStyle = '#ee8468'
    context.strokeRect(crop.x, crop.y, crop.width, crop.height)
  }
  if (shoulders) {
    context.strokeStyle = passed.has('shoulders') ? '#74cf9b' : '#ee8468'
    context.beginPath()
    context.moveTo(shoulders.left.x, shoulders.left.y)
    context.lineTo(shoulders.right.x, shoulders.right.y)
    context.stroke()
  }
}

function updateBackground(now: number) {
  if (now - lastBackgroundAt < BACKGROUND_INTERVAL_MS) return
  lastBackgroundAt = now
  const inspected = vision.inspectHeadAndBackground(video)
  byId('background').textContent = inspected
    ? backgroundWarning(inspected.background) ?? '背景看起來可以'
    : ''
}

function tick() {
  if (!running) return
  requestAnimationFrame(tick)
  if (video.readyState < 2 || video.currentTime === lastVideoTime) return
  lastVideoTime = video.currentTime
  const now = performance.now()

  const analysis = vision.analyze(video)
  const observation = observe(analysis)
  updateBackground(now)
  renderChecks(observation)
  drawOverlay(smoothed?.crop, analysis.shoulders)

  if (grooming) {
    const reminder = grooming.update(now, observation.kind === 'person', isSpeaking())
    byId('message').textContent = reminder.message
    if (reminder.speak) speak(reminder.speak)
    if (!reminder.done) return
    endGrooming()
  }

  if (mode() === 'smile') {
    leadSmile(now, observation, analysis.measurement)
    return
  }

  const output = coach.update(now, observation, isSpeaking(), skipped)
  byId('message').textContent = output.message
  if (output.speak) speak(output.speak)
  if (output.shoot) void shootBurst()
}

function leadSmile(now: number, observation: Observation, face: Measurement | null) {
  const output = smileSession.update(now, observation, face, isSpeaking(), skipped)
  byId('message').textContent = output.message
  if (output.speak) speak(output.speak)
  if (output.capture && face) keepCandid(face)
  if (output.finished) void finishCandids()
}

function keepCandid(face: Measurement) {
  const { total } = judgeSmile(face, smileSession.relaxedFace!)
  if (candids.length === MAX_SHOTS && total >= candids[MAX_SHOTS - 1].error) return
  candids = [...candids, { frame: grabFrame(), error: total }].sort((a, b) => a.error - b.error).slice(0, MAX_SHOTS)
}

async function finishCandids() {
  running = false
  shutterSound(audio)
  await developAndShow(candids.map(({ frame }) => frame))
}

function beginGrooming() {
  grooming = new Grooming()
  byId('skip-grooming').hidden = false
}

function endGrooming() {
  grooming = null
  byId('skip-grooming').hidden = true
}

function startCoaching() {
  coach = new Coach()
  smileSession = new SmileSession()
  candids = []
  smoothed = null
  passed.clear()
  running = true
  showScreen('studio')
  requestAnimationFrame(tick)
}

function grabFrame(): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = video.videoWidth
  canvas.height = video.videoHeight
  canvas.getContext('2d')!.drawImage(video, 0, 0)
  return canvas
}

function develop(frame: HTMLCanvasElement): Shot | null {
  const inspected = vision.inspectHeadAndBackground(frame)
  const { measurement } = vision.analyze(frame)
  if (!inspected || !measurement) return null
  const { crops, background } = inspected
  const relaxedFace = mode() === 'smile' ? smileSession.relaxedFace : null
  const smile = relaxedFace && judgeSmile(measurement, relaxedFace)
  const print = (crop: Rect): Print => ({
    photo: cropPhoto(frame, crop),
    warning: isCutOff(crop, frame) ? '照片邊緣被切到了，建議重拍' : backgroundWarning(background),
  })
  return {
    prints: { general: print(crops.general), passport: print(crops.passport) },
    error: (smile ? totalError(measurement, EXPRESSION_CHECKS) + smile.total : totalError(measurement)) + (isCutOff(crops.general, frame) ? 100 : 0),
    smileTip: smile && smile.worst > 1 ? smile.tip : null,
  }
}

const isCutOff = (crop: Rect, frame: HTMLCanvasElement) =>
  crop.x < 0 || crop.y < 0 || crop.x + crop.width > frame.width || crop.y + crop.height > frame.height

async function shootBurst() {
  running = false
  endGrooming()
  const frames: HTMLCanvasElement[] = []
  for (let i = 0; i < BURST_COUNT; i++) {
    frames.push(grabFrame())
    shutterSound(audio)
    byId('flash').animate([{ opacity: 0.8 }, { opacity: 0 }], 180)
    await wait(BURST_INTERVAL_MS)
  }
  await developAndShow(frames)
}

async function developAndShow(frames: HTMLCanvasElement[]) {
  byId('message').textContent = '處理中'
  await wait(50)
  const developed = frames.map(develop).filter((shot) => shot !== null).sort((a, b) => a.error - b.error)
  if (developed.length === 0) {
    speak('沒拍到臉，再來一次')
    startCoaching()
    return
  }
  speak('拍好了，來挑一張')
  showShots(developed)
}

function showShots(newShots: Shot[]) {
  shots = newShots
  selectedShot = shots[0]
  renderShots()
  showScreen('result')
}

const selectedStyle = () => document.querySelector<HTMLInputElement>('input[name=style]:checked')!.value as PhotoStyle
const selectedPrint = () => selectedShot!.prints[selectedStyle()]

function renderShots() {
  byId('shots').replaceChildren(...shots.map((shot, index) => {
    const button = document.createElement('button')
    button.setAttribute('aria-label', `第 ${index + 1} 張`)
    button.setAttribute('aria-pressed', String(shot === selectedShot))
    button.append(shot.prints[selectedStyle()].photo)
    button.onclick = () => {
      selectedShot = shot
      renderShots()
    }
    return button
  }))
  const smileNote = selectedShot!.smileTip && `這張的笑還可以更好：${selectedShot!.smileTip}`
  byId('warning').textContent = selectedPrint().warning ?? smileNote ?? ''
}

async function download(canvas: HTMLCanvasElement, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(await toJpeg(canvas))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}

function describeError(error: unknown): string {
  if (error instanceof DOMException && error.name === 'NotAllowedError') return '瀏覽器沒有鏡頭權限。請按允許，再試一次。'
  if (error instanceof DOMException && error.name === 'NotFoundError') return '找不到鏡頭。'
  return `開不起來：${error instanceof Error ? error.message : String(error)}`
}

byId<HTMLButtonElement>('start').onclick = async (event) => {
  const button = event.currentTarget as HTMLButtonElement
  button.disabled = true
  button.textContent = '準備中…'
  byId('error').textContent = ''
  audio = new AudioContext()
  speak('歡迎光臨，請站到鏡頭前面')
  try {
    await openCamera()
    await preferIphone()
    vision ??= await Vision.load()
    navigator.wakeLock?.request('screen').catch(() => {})
    beginGrooming()
    startCoaching()
  } catch (error) {
    byId('error').textContent = describeError(error)
  } finally {
    button.disabled = false
    button.textContent = '開始'
  }
}
cameraSelect.onchange = () => openCamera(cameraSelect.value).catch((error) => {
  byId('message').textContent = describeError(error)
})
byId('shoot').onclick = () => { if (running) void shootBurst() }
byId('skip-grooming').onclick = () => grooming?.skip()
byId('retake').onclick = startCoaching
byId('change-mode').onclick = () => showScreen('welcome')
byId('save-photo').onclick = () => download(selectedPrint().photo, `證件照-${STYLE_NAMES[selectedStyle()]}-2吋.jpg`)
byId('save-sheet').onclick = () => download(layoutSheet(selectedPrint().photo), `證件照-${STYLE_NAMES[selectedStyle()]}-4x6排版.jpg`)
byId('styles').onchange = renderShots
video.classList.add('mirrored')
overlay.classList.add('mirrored')
speechSynthesis.getVoices()
