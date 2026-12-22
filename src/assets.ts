const MODEL_FILES = {
  face: 'face_landmarker.task',
  pose: 'pose_landmarker_full.task',
  segmenter: 'selfie_multiclass.tflite',
}
/** Content-Length is missing when the server compresses, so progress is measured against the known total. */
const TOTAL_BYTES = 29_528_631

export type Models = Record<keyof typeof MODEL_FILES, Uint8Array>

export async function downloadModels(onProgress: (share: number) => void): Promise<Models> {
  let received = 0
  const cancellation = new AbortController()
  const download = async (file: string) => {
    const response = await fetch(`${import.meta.env.BASE_URL}models/${file}`, { signal: cancellation.signal })
    if (!response.ok || !response.body) throw new Error(`模型下載失敗（${response.status}）`)
    const chunks: Uint8Array<ArrayBuffer>[] = []
    const reader = response.body.getReader()
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      chunks.push(part.value)
      received += part.value.length
      onProgress(Math.min(1, received / TOTAL_BYTES))
    }
    return new Uint8Array(await new Blob(chunks).arrayBuffer())
  }
  try {
    const [face, pose, segmenter] = await Promise.all([
      download(MODEL_FILES.face), download(MODEL_FILES.pose), download(MODEL_FILES.segmenter),
    ])
    return { face, pose, segmenter }
  } catch (error) {
    cancellation.abort()
    throw error
  }
}
