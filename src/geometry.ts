export interface Point { x: number; y: number }
export interface Rect { x: number; y: number; width: number; height: number }
export interface Size { width: number; height: number }

export const PHOTO_CM = { width: 3.5, height: 4.5 }

/** Passports require 3.2 to 3.6 cm from crown to chin, which leaves little room for shoulders; other uses do not. */
const FRAMING = {
  general: { headCm: 2.3, topMarginCm: 0.45 },
  passport: { headCm: 3.3, topMarginCm: 0.3 },
}
export type PhotoStyle = keyof typeof FRAMING

export const TYPICAL_CROWN_RATIO = 1.35

/** crownRatio: chin-to-crown distance divided by chin-to-forehead-landmark distance. */
export function idPhotoCrop(style: PhotoStyle, forehead: Point, chin: Point, centerX: number, crownRatio: number): Rect {
  const { headCm, topMarginCm } = FRAMING[style]
  const headHeight = (chin.y - forehead.y) * crownRatio
  const pixelsPerCm = headHeight / headCm
  const width = PHOTO_CM.width * pixelsPerCm
  return {
    x: centerX - width / 2,
    y: chin.y - headHeight - topMarginCm * pixelsPerCm,
    width,
    height: PHOTO_CM.height * pixelsPerCm,
  }
}

const degrees = (radians: number) => (radians * 180) / Math.PI

export interface HeadAngles { yaw: number; pitch: number; roll: number }

/**
 * matrix: MediaPipe's column-major facial transformation (x right in the image, y up, z towards the camera).
 * Its rotation already ignores where in the frame the face is, so it needs no correction for standing off-centre.
 * Positive yaw: turned to the person's left. Positive pitch: chin up. Positive roll: tilted to the person's left.
 */
export function headAngles(matrix: ArrayLike<number>): HeadAngles {
  const [upX, upY] = [matrix[4], matrix[5]]
  const [noseX, noseY, noseZ] = [matrix[8], matrix[9], matrix[10]]
  return {
    yaw: degrees(Math.atan2(noseX, noseZ)),
    pitch: degrees(Math.atan2(noseY, noseZ)),
    roll: degrees(Math.atan2(upX, upY)),
  }
}

/** Positive: the person's right shoulder is higher. */
export function shoulderTilt(left: Point, right: Point): number {
  return degrees(Math.atan2(left.y - right.y, left.x - right.x))
}
