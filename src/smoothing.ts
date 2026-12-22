import type { Measurement } from './checks'

const NEW_SAMPLE_WEIGHT = 0.35
const mix = (previous: number, next: number) => previous + (next - previous) * NEW_SAMPLE_WEIGHT

export function smooth(previous: Measurement | null, next: Measurement): Measurement {
  if (!previous || previous.frame.width !== next.frame.width || previous.frame.height !== next.frame.height) return next
  const tilt = next.shoulderTilt === null || previous.shoulderTilt === null
    ? next.shoulderTilt
    : mix(previous.shoulderTilt, next.shoulderTilt)
  return {
    frame: next.frame,
    hiddenBrows: next.hiddenBrows,
    clothesContrast: next.clothesContrast,
    crop: {
      x: mix(previous.crop.x, next.crop.x),
      y: mix(previous.crop.y, next.crop.y),
      width: mix(previous.crop.width, next.crop.width),
      height: mix(previous.crop.height, next.crop.height),
    },
    shoulderTilt: tilt,
    yaw: mix(previous.yaw, next.yaw),
    pitch: mix(previous.pitch, next.pitch),
    roll: mix(previous.roll, next.roll),
    blink: mix(previous.blink, next.blink),
    gazeX: mix(previous.gazeX, next.gazeX),
    gazeY: mix(previous.gazeY, next.gazeY),
    jawOpen: mix(previous.jawOpen, next.jawOpen),
    smile: mix(previous.smile, next.smile),
    crookedSmile: mix(previous.crookedSmile, next.crookedSmile),
    frown: mix(previous.frown, next.frown),
    raisedBrows: mix(previous.raisedBrows, next.raisedBrows),
    brightness: mix(previous.brightness, next.brightness),
    leftRightLight: mix(previous.leftRightLight, next.leftRightLight),
  }
}
