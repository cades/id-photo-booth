import { PHOTO_CM, type Rect } from './geometry'

const DPI = 600
const CM_PER_INCH = 2.54
const toPixels = (cm: number) => Math.round((cm / CM_PER_INCH) * DPI)

const SHEET = { width: 6 * DPI, height: 4 * DPI, columns: 4, rows: 2, gap: toPixels(0.1) }

function canvasOf(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')!
  context.imageSmoothingQuality = 'high'
  return { canvas, context }
}

export function cropPhoto(source: HTMLCanvasElement, crop: Rect): HTMLCanvasElement {
  const { canvas, context } = canvasOf(toPixels(PHOTO_CM.width), toPixels(PHOTO_CM.height))
  context.drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height)
  return canvas
}

export function layoutSheet(photo: HTMLCanvasElement): HTMLCanvasElement {
  const { canvas, context } = canvasOf(SHEET.width, SHEET.height)
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  const left = (SHEET.width - SHEET.columns * photo.width - (SHEET.columns - 1) * SHEET.gap) / 2
  const top = (SHEET.height - SHEET.rows * photo.height - (SHEET.rows - 1) * SHEET.gap) / 2
  context.strokeStyle = '#bbb'
  context.lineWidth = 2
  for (let row = 0; row < SHEET.rows; row++) {
    for (let column = 0; column < SHEET.columns; column++) {
      const x = Math.round(left + column * (photo.width + SHEET.gap))
      const y = Math.round(top + row * (photo.height + SHEET.gap))
      context.drawImage(photo, x, y)
      context.strokeRect(x - 1, y - 1, photo.width + 2, photo.height + 2)
    }
  }
  return canvas
}

/** Canvas JPEGs claim 72 dpi, which makes print software guess the size; write the real density into the JFIF header. */
export function setJpegDensity(jpeg: Uint8Array, dpi: number): Uint8Array {
  const isJfif = jpeg[2] === 0xff && jpeg[3] === 0xe0 && String.fromCharCode(...jpeg.slice(6, 10)) === 'JFIF'
  if (!isJfif) return jpeg
  const result = jpeg.slice()
  result.set([1, dpi >> 8, dpi & 0xff, dpi >> 8, dpi & 0xff], 13)
  return result
}

export async function toJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('無法產生 JPEG'))), 'image/jpeg', 0.95),
  )
  const bytes = setJpegDensity(new Uint8Array(await blob.arrayBuffer()), DPI)
  return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' })
}
