import { cp, mkdir, stat, writeFile } from 'node:fs/promises'

const MODEL_HOST = 'https://storage.googleapis.com/mediapipe-models'
const MODELS = {
  'face_landmarker.task': 'face_landmarker/face_landmarker/float16/1/face_landmarker.task',
  'pose_landmarker_full.task': 'pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
  'selfie_multiclass.tflite': 'image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite',
}

await mkdir('public/models', { recursive: true })
await cp('node_modules/@mediapipe/tasks-vision/wasm', 'public/wasm', {
  recursive: true,
  filter: (path) => !/mask_tracker|_module_/.test(path),
})
await cp('node_modules/@mediapipe/tasks-vision/NOTICE', 'public/wasm/NOTICE.txt')

for (const [name, path] of Object.entries(MODELS)) {
  const target = `public/models/${name}`
  if (await stat(target).catch(() => null)) continue
  const response = await fetch(`${MODEL_HOST}/${path}`)
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`)
  await writeFile(target, Buffer.from(await response.arrayBuffer()))
  console.log(`downloaded ${name}`)
}
