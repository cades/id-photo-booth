const REMINDERS = [
  '先看著畫面，整理一下',
  '頭髮順一順，兩邊對稱，露出眉毛',
  '領子翻好，左右拉平',
  '衣服拉平，肩膀不要皺，拿掉線頭',
  '帽子、有色眼鏡、大耳環先拿下來',
]
const PAUSE_MS = 4500

/** Things the camera cannot judge reliably, so they are only read out once before coaching starts. */
export class Grooming {
  private next = 0
  private lastAt = -Infinity
  private skipped = false

  update(now: number, someoneIsHere: boolean, speechBusy: boolean): { done: boolean; message: string; speak: string | null } {
    const due = now - this.lastAt >= PAUSE_MS && !speechBusy
    if (this.skipped || (this.next === REMINDERS.length && due)) return { done: true, message: '', speak: null }
    if (this.next === 0 && !someoneIsHere) return { done: false, message: '請站到鏡頭前面', speak: null }
    if (!due) return { done: false, message: REMINDERS[this.next - 1], speak: null }
    const reminder = REMINDERS[this.next]
    this.next += 1
    this.lastAt = now
    return { done: false, message: reminder, speak: reminder }
  }

  skip() {
    this.skipped = true
  }
}
