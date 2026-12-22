import type { Background } from './vision'

export function backgroundWarning({ brightness, unevenness, tint }: Background): string | null {
  if (brightness < 150) return '背景太暗，不像白色。離牆一步，再把牆打亮'
  if (tint > 40) return '背景有顏色，換一面白牆比較保險'
  if (unevenness > 22) return '背景有影子或雜物，離牆遠一點'
  return null
}
