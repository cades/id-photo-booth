import {
  FaceLandmarker, FilesetResolver, ImageSegmenter, PoseLandmarker,
  type FaceLandmarkerResult, type NormalizedLandmark,
} from '@mediapipe/tasks-vision'
import type { Models } from './assets'
import { backgroundWarning } from './background'
import type { Measurement } from './checks'
import { headAngles, idPhotoCrop, shoulderTilt, TYPICAL_CROWN_RATIO, type PhotoStyle, type Point, type Rect } from './geometry'

const FACE = { forehead: 10, chin: 152, rightCheek: 50, leftCheek: 280, rightEdge: 234, leftEdge: 454 }
const POSE = { leftShoulder: 11, rightShoulder: 12 }
const HEAD_CATEGORIES = new Set([1, 3])
const CATEGORY = { background: 0, hair: 1, clothes: 4 }
const EYEBROWS = [70, 63, 105, 66, 107, 300, 293, 334, 296, 336]
const SMALL_WIDTH = 480

export interface Background { brightness: number; unevenness: number; tint: number }

type Attire = Pick<Measurement, 'hiddenBrows' | 'clothesContrast' | 'backgroundProblem'>

export interface Analysis {
  faceCount: number
  measurement: Measurement | null
  shoulders: { left: Point; right: Point } | null
}

type Frame = HTMLVideoElement | HTMLCanvasElement

const sizeOf = (frame: Frame) =>
  frame instanceof HTMLVideoElement
    ? { width: frame.videoWidth, height: frame.videoHeight }
    : { width: frame.width, height: frame.height }

const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b

export class Vision {
  private crownRatio = TYPICAL_CROWN_RATIO
  private attire: Attire = { hiddenBrows: 0, clothesContrast: null, backgroundProblem: null }
  private lastTimestamp = 0
  private small = document.createElement('canvas')
  private smallContext = this.small.getContext('2d', { willReadFrequently: true })!

  private constructor(
    private face: FaceLandmarker,
    private pose: PoseLandmarker,
    private segmenter: ImageSegmenter,
  ) {}

  static async load(models: Models): Promise<Vision> {
    const fileset = await FilesetResolver.forVisionTasks(`${import.meta.env.BASE_URL}wasm`)
    const base = (modelAssetBuffer: Uint8Array) => ({ modelAssetBuffer, delegate: 'GPU' as const })
    const face = await FaceLandmarker.createFromOptions(fileset, {
      baseOptions: base(models.face), runningMode: 'VIDEO', numFaces: 2,
      outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true,
    })
    const pose = await PoseLandmarker.createFromOptions(fileset, {
      baseOptions: base(models.pose), runningMode: 'VIDEO', numPoses: 1,
    })
    const segmenter = await ImageSegmenter.createFromOptions(fileset, {
      baseOptions: base(models.segmenter), runningMode: 'VIDEO',
      outputCategoryMask: true, outputConfidenceMasks: true,
    })
    return new Vision(face, pose, segmenter)
  }

  analyze(frame: Frame): Analysis {
    const faces = this.face.detectForVideo(frame, this.nextTimestamp())
    const shoulders = this.findShoulders(frame)
    const measurement = faces.faceLandmarks.length === 1 ? this.measure(frame, faces, shoulders) : null
    return { faceCount: faces.faceLandmarks.length, measurement, shoulders }
  }

  /** Slower pass: finds the real top of the hair, which face landmarks do not cover, and inspects attire and wall. */
  inspectHeadAndBackground(frame: Frame): { crops: Record<PhotoStyle, Rect>; background: Background } | null {
    const landmarks = this.face.detectForVideo(frame, this.nextTimestamp()).faceLandmarks[0]
    if (!landmarks) return null
    const pixels = this.shrink(frame)
    const { width, height } = this.small

    let categories: Uint8Array | null = null
    this.segmenter.segmentForVideo(this.small, this.nextTimestamp(), (result) => {
      categories = result.categoryMask?.getAsUint8Array().slice() ?? null
    })
    if (!categories) return null

    const crownY = findCrown(categories, width, height, landmarks)
    if (crownY !== null) {
      const chinY = landmarks[FACE.chin].y
      this.crownRatio = (chinY - crownY / height) / (chinY - landmarks[FACE.forehead].y)
    }
    const crops = {
      general: this.cropFor('general', frame, landmarks),
      passport: this.cropFor('passport', frame, landmarks),
    }
    const scale = width / sizeOf(frame).width
    const background = measureBackground(pixels, categories, width, height, crops.general, scale)
    this.attire = {
      backgroundProblem: backgroundWarning(background),
      hiddenBrows: hiddenBrowShare(categories, width, height, landmarks),
      clothesContrast: clothesContrast(pixels, categories),
    }
    return { crops, background }
  }

  /** How likely each pixel belongs to the person, 0 to 1. */
  personMask(photo: HTMLCanvasElement): Float32Array | null {
    let mask: Float32Array | null = null
    this.segmenter.segmentForVideo(photo, this.nextTimestamp(), (result) => {
      mask = result.confidenceMasks?.[CATEGORY.background].getAsFloat32Array().map((background) => 1 - background) ?? null
    })
    return mask
  }

  private nextTimestamp(): number {
    this.lastTimestamp = Math.max(this.lastTimestamp + 1, performance.now())
    return this.lastTimestamp
  }

  private cropFor(style: PhotoStyle, frame: Frame, landmarks: NormalizedLandmark[]): Rect {
    const { width, height } = sizeOf(frame)
    const at = (index: number) => ({ x: landmarks[index].x * width, y: landmarks[index].y * height })
    const centerX = (at(FACE.leftEdge).x + at(FACE.rightEdge).x) / 2
    return idPhotoCrop(style, at(FACE.forehead), at(FACE.chin), centerX, this.crownRatio)
  }

  private findShoulders(frame: Frame) {
    const { width, height } = sizeOf(frame)
    const landmarks = this.pose.detectForVideo(frame, this.nextTimestamp()).landmarks[0]
    if (!landmarks) return null
    const [left, right] = [landmarks[POSE.leftShoulder], landmarks[POSE.rightShoulder]]
    const visible = [left, right].every((p) => p.visibility > 0.5 && p.y < 1 && p.x > 0 && p.x < 1)
    if (!visible) return null
    const toPixels = (p: NormalizedLandmark) => ({ x: p.x * width, y: p.y * height })
    return { left: toPixels(left), right: toPixels(right) }
  }

  private measure(frame: Frame, faces: FaceLandmarkerResult, shoulders: Analysis['shoulders']): Measurement {
    const landmarks = faces.faceLandmarks[0]
    const shapes = Object.fromEntries(
      faces.faceBlendshapes[0].categories.map(({ categoryName, score }) => [categoryName, score]),
    )
    const pixels = this.shrink(frame)
    const cheekLight = (index: number) => averageLuma(pixels, landmarks[index])
    const [left, right] = [cheekLight(FACE.leftCheek), cheekLight(FACE.rightCheek)]
    return {
      frame: sizeOf(frame),
      crop: this.cropFor('general', frame, landmarks),
      ...headAngles(faces.facialTransformationMatrixes[0].data),
      shoulderTilt: shoulders && shoulderTilt(shoulders.left, shoulders.right),
      blink: Math.max(shapes.eyeBlinkLeft, shapes.eyeBlinkRight),
      gazeX: (shapes.eyeLookOutLeft - shapes.eyeLookInLeft + shapes.eyeLookInRight - shapes.eyeLookOutRight) / 2,
      gazeY: (shapes.eyeLookUpLeft + shapes.eyeLookUpRight - shapes.eyeLookDownLeft - shapes.eyeLookDownRight) / 2,
      jawOpen: shapes.jawOpen,
      smile: (shapes.mouthSmileLeft + shapes.mouthSmileRight) / 2,
      crookedSmile: shapes.mouthSmileLeft - shapes.mouthSmileRight,
      eyeSquint: (shapes.eyeSquintLeft + shapes.eyeSquintRight) / 2,
      lipPress: (shapes.mouthPressLeft + shapes.mouthPressRight) / 2,
      mouthStretch: (shapes.mouthStretchLeft + shapes.mouthStretchRight) / 2,
      frown: (shapes.browDownLeft + shapes.browDownRight) / 2,
      raisedBrows: Math.max(shapes.browInnerUp, (shapes.browOuterUpLeft + shapes.browOuterUpRight) / 2),
      brightness: (left + right) / 2,
      leftRightLight: (left + 1) / (right + 1),
      ...this.attire,
    }
  }

  private shrink(frame: Frame): ImageData {
    const { width, height } = sizeOf(frame)
    const smallHeight = Math.round((SMALL_WIDTH * height) / width)
    if (this.small.width !== SMALL_WIDTH || this.small.height !== smallHeight) {
      this.small.width = SMALL_WIDTH
      this.small.height = smallHeight
    }
    this.smallContext.drawImage(frame, 0, 0, SMALL_WIDTH, smallHeight)
    return this.smallContext.getImageData(0, 0, SMALL_WIDTH, smallHeight)
  }
}

function averageLuma({ data, width, height }: ImageData, center: NormalizedLandmark): number {
  const radius = 4
  const [cx, cy] = [Math.round(center.x * width), Math.round(center.y * height)]
  let sum = 0
  let count = 0
  for (let y = Math.max(0, cy - radius); y <= Math.min(height - 1, cy + radius); y++) {
    for (let x = Math.max(0, cx - radius); x <= Math.min(width - 1, cx + radius); x++) {
      const i = (y * width + x) * 4
      sum += luma(data[i], data[i + 1], data[i + 2])
      count += 1
    }
  }
  return count ? sum / count : 0
}

function findCrown(categories: Uint8Array, width: number, height: number, landmarks: NormalizedLandmark[]): number | null {
  const fromX = Math.max(0, Math.round(landmarks[FACE.rightEdge].x * width))
  const toX = Math.min(width, Math.round(landmarks[FACE.leftEdge].x * width))
  const foreheadY = Math.min(height, Math.round(landmarks[FACE.forehead].y * height))
  const enoughPixels = Math.max(3, (toX - fromX) * 0.12)
  for (let y = 0; y < foreheadY; y++) {
    let headPixels = 0
    for (let x = fromX; x < toX; x++) if (HEAD_CATEGORIES.has(categories[y * width + x])) headPixels += 1
    if (headPixels >= enoughPixels) return y
  }
  return null
}

function hiddenBrowShare(categories: Uint8Array, width: number, height: number, landmarks: NormalizedLandmark[]): number {
  const hidden = EYEBROWS.filter((index) => {
    const { x, y } = landmarks[index]
    return categories[Math.round(y * height) * width + Math.round(x * width)] === CATEGORY.hair
  })
  return hidden.length / EYEBROWS.length
}

function clothesContrast({ data }: ImageData, categories: Uint8Array): number | null {
  const averageColor = (category: number) => {
    const sum = [0, 0, 0]
    let count = 0
    for (let pixel = 0; pixel < categories.length; pixel++) {
      if (categories[pixel] !== category) continue
      count += 1
      for (let channel = 0; channel < 3; channel++) sum[channel] += data[pixel * 4 + channel]
    }
    return count > categories.length * 0.005 ? sum.map((total) => total / count) : null
  }
  const [clothes, wall] = [averageColor(CATEGORY.clothes), averageColor(CATEGORY.background)]
  return clothes && wall && Math.hypot(...clothes.map((value, channel) => value - wall[channel]))
}

function measureBackground(
  { data }: ImageData, categories: Uint8Array, width: number, height: number, crop: Rect, scale: number,
): Background {
  const [x0, x1] = [Math.max(0, crop.x * scale), Math.min(width, (crop.x + crop.width) * scale)].map(Math.round)
  const [y0, y1] = [Math.max(0, crop.y * scale), Math.min(height, (crop.y + crop.height) * scale)].map(Math.round)
  let count = 0
  let sum = 0
  let sumOfSquares = 0
  let tint = 0
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      if (categories[y * width + x] !== CATEGORY.background) continue
      const i = (y * width + x) * 4
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]]
      const light = luma(r, g, b)
      count += 1
      sum += light
      sumOfSquares += light * light
      tint += Math.max(r, g, b) - Math.min(r, g, b)
    }
  }
  if (count === 0) return { brightness: 0, unevenness: 0, tint: 0 }
  const brightness = sum / count
  return { brightness, unevenness: Math.sqrt(Math.max(0, sumOfSquares / count - brightness ** 2)), tint: tint / count }
}
