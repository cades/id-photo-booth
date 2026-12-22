type Triple = [number, number, number]

const SRGB_TO_LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
  const v = i / 255
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
})
const LINEAR_STEPS = 4096
const LINEAR_TO_SRGB = Uint8ClampedArray.from({ length: LINEAR_STEPS + 1 }, (_, i) => {
  const v = i / LINEAR_STEPS
  return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055))
})
const toSrgb = (linear: number) => LINEAR_TO_SRGB[Math.round(Math.min(1, Math.max(0, linear)) * LINEAR_STEPS)]
const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

const EDGE_RADIUS = 10
const EDGE_SENSITIVITY = 1e-4
/** Pushes faint marks on the wall past white. */
const WALL_GAIN = 1.12
const FACE_LIFT = 0.36

/**
 * Turns an uneven, tinted wall white and brightens the person slightly.
 * The wall is divided by its own estimated colour rather than replaced, so stray hairs keep their natural edges.
 * Returns null when too little wall is visible to judge its colour.
 * person: how likely each pixel belongs to the person, 0 to 1.
 */
export function whitenBackdrop({ data, width, height }: ImageData, person: Float32Array): ImageData | null {
  const luminance = new Float32Array(width * height)
  for (let p = 0; p < luminance.length; p++) {
    luminance[p] = 0.2126 * SRGB_TO_LINEAR[data[p * 4]] + 0.7152 * SRGB_TO_LINEAR[data[p * 4 + 1]] + 0.0722 * SRGB_TO_LINEAR[data[p * 4 + 2]]
  }
  const matte = snapToEdges(luminance, person, width, height)
  const wall = fitWall(data, matte, width, height)
  if (!wall) return null
  const result = new ImageData(width, height)

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x
      const wallColor = wall(x, y)
      const light = luminance[p]
      const midtone = clamp01((light - 0.03) / 0.12)
      const lift = 1 + FACE_LIFT * (1 - light) * midtone * midtone * (3 - 2 * midtone)
      for (let c = 0; c < 3; c++) {
        const linear = SRGB_TO_LINEAR[data[p * 4 + c]]
        const whitened = Math.min(1, (WALL_GAIN * linear) / wallColor[c])
        result.data[p * 4 + c] = toSrgb(linear * lift * matte[p] + whitened * (1 - matte[p]))
      }
      result.data[p * 4 + 3] = 255
    }
  }
  return result
}

/** Guided filter: the segmentation model is coarse, so pull its outline onto the edges visible in the photo. */
function snapToEdges(guide: Float32Array, coarse: Float32Array, width: number, height: number): Float32Array {
  const blur = (values: Float32Array) => boxBlur(values, width, height, EDGE_RADIUS)
  const product = (a: Float32Array, b: Float32Array) => a.map((v, i) => v * b[i])
  const meanGuide = blur(guide)
  const meanCoarse = blur(coarse)
  const correlation = blur(product(guide, coarse))
  const guideSquared = blur(product(guide, guide))
  const slope = correlation.map((v, i) =>
    (v - meanGuide[i] * meanCoarse[i]) / (guideSquared[i] - meanGuide[i] ** 2 + EDGE_SENSITIVITY))
  const offset = meanCoarse.map((v, i) => v - slope[i] * meanGuide[i])
  const meanSlope = blur(slope)
  const meanOffset = blur(offset)
  return guide.map((v, i) => clamp01((meanSlope[i] * v + meanOffset[i] - 0.08) / 0.84))
}

function boxBlur(values: Float32Array, width: number, height: number, radius: number): Float32Array {
  const pass = (source: Float32Array, length: number, lines: number, step: number, lineStep: number) => {
    const target = new Float32Array(source.length)
    for (let line = 0; line < lines; line++) {
      const at = (i: number) => source[line * lineStep + Math.min(length - 1, Math.max(0, i)) * step]
      let sum = 0
      for (let i = -radius; i <= radius; i++) sum += at(i)
      for (let i = 0; i < length; i++) {
        target[line * lineStep + i * step] = sum / (2 * radius + 1)
        sum += at(i + radius + 1) - at(i - radius)
      }
    }
    return target
  }
  return pass(pass(values, width, height, 1, width), height, width, width, 1)
}

const TERMS = 10
/** Cubic in x and y: enough for light falling off across a wall, too stiff to follow a person's outline. */
function wallTerms(x: number, y: number): number[] {
  return [1, x, y, x * x, x * y, y * y, x * x * x, x * x * y, x * y * y, y * y * y]
}

function fitWall(data: Uint8ClampedArray, matte: Float32Array, width: number, height: number) {
  const normal = Array.from({ length: TERMS }, () => new Array<number>(TERMS + 3).fill(0))
  const darkest: Triple = [1, 1, 1]
  const brightest: Triple = [0, 0, 0]
  const nearPerson = boxBlur(matte, width, height, EDGE_RADIUS)
  let samples = 0
  for (let y = 0; y < height; y += 3) {
    for (let x = 0; x < width; x += 3) {
      const p = y * width + x
      if (nearPerson[p] > 0.02) continue
      samples += 1
      const terms = wallTerms((2 * x) / width - 1, (2 * y) / height - 1)
      const color = [0, 1, 2].map((c) => SRGB_TO_LINEAR[data[p * 4 + c]])
      for (let c = 0; c < 3; c++) {
        darkest[c] = Math.min(darkest[c], color[c])
        brightest[c] = Math.max(brightest[c], color[c])
      }
      for (let i = 0; i < TERMS; i++) {
        for (let j = 0; j < TERMS; j++) normal[i][j] += terms[i] * terms[j]
        for (let c = 0; c < 3; c++) normal[i][TERMS + c] += terms[i] * color[c]
      }
    }
  }
  if (samples < 200) return null

  for (let i = 0; i < TERMS; i++) normal[i][i] += samples * 1e-5
  const solution = solve(normal)
  return (x: number, y: number): Triple => {
    const terms = wallTerms((2 * x) / width - 1, (2 * y) / height - 1)
    const channel = (c: number) => {
      const fitted = terms.reduce((sum, term, i) => sum + term * solution[i][c], 0)
      return Math.max(0.02, Math.min(brightest[c], Math.max(darkest[c], fitted)))
    }
    return [channel(0), channel(1), channel(2)]
  }
}

/** Gauss-Jordan elimination on [matrix | three right-hand sides]. */
function solve(rows: number[][]): number[][] {
  const size = rows.length
  for (let column = 0; column < size; column++) {
    let pivot = column
    for (let row = column + 1; row < size; row++) {
      if (Math.abs(rows[row][column]) > Math.abs(rows[pivot][column])) pivot = row
    }
    ;[rows[column], rows[pivot]] = [rows[pivot], rows[column]]
    const scale = rows[column][column]
    rows[column] = rows[column].map((v) => v / scale)
    for (let row = 0; row < size; row++) {
      if (row === column) continue
      const factor = rows[row][column]
      rows[row] = rows[row].map((v, i) => v - factor * rows[column][i])
    }
  }
  return rows.map((row) => row.slice(size))
}
