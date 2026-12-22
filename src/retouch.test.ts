import { beforeAll, expect, it } from 'vitest'
import { whitenBackdrop } from './retouch'

beforeAll(() => {
  globalThis.ImageData ??= class {
    data: Uint8ClampedArray
    constructor(public width: number, public height: number) { this.data = new Uint8ClampedArray(width * height * 4) }
  } as unknown as typeof ImageData
})

/** A beige wall that darkens to the right, with a dark suit in the lower middle. */
function beigePortrait() {
  const [width, height] = [120, 150]
  const photo = new ImageData(width, height)
  const person = new Float32Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x
      const isSuit = y > 70 && x > 35 && x < 85
      const shade = 1 - (0.12 * x) / width
      photo.data.set(isSuit ? [30, 30, 34, 255] : [224 * shade, 215 * shade, 200 * shade, 255], p * 4)
      person[p] = isSuit ? 1 : 0
    }
  }
  const at = (image: ImageData, x: number, y: number) => [...image.data.slice((y * width + x) * 4, (y * width + x) * 4 + 3)]
  return { photo, person, at }
}

it('米色又明暗不均的牆變成純白', () => {
  const { photo, person, at } = beigePortrait()
  const result = whitenBackdrop(photo, person)
  for (const [x, y] of [[3, 3], [115, 3], [3, 145], [115, 145]]) {
    for (const channel of at(result, x, y)) expect(channel).toBeGreaterThanOrEqual(252)
  }
})

it('黑西裝保持黑色', () => {
  const { photo, person, at } = beigePortrait()
  for (const channel of at(whitenBackdrop(photo, person), 60, 120)) expect(channel).toBeLessThan(40)
})

it('整張都是人、找不到牆時原樣返回', () => {
  const { photo } = beigePortrait()
  const result = whitenBackdrop(photo, new Float32Array(photo.width * photo.height).fill(1))
  expect([...result.data.slice(0, 3)]).toEqual([...photo.data.slice(0, 3)])
})
