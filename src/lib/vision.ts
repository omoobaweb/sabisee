import * as ort from 'onnxruntime-web'
import * as tf from '@tensorflow/tfjs-core'
import '@tensorflow/tfjs-backend-webgl'
import '@tensorflow/tfjs-backend-cpu'
import * as cocoSsd from '@tensorflow-models/coco-ssd'

export type DetectedObject = { class: string; score: number; bbox: [number, number, number, number] }

const ONNX_MODEL_URL = 'https://huggingface.co/onnxmodelzoo/ssd_mobilenet_v1_12-int8/resolve/main/ssd_mobilenet_v1_12-int8.onnx'
const MODEL_INPUT_SIZE = 300
const COCO_LABELS: Record<number, string> = {
  1: 'person', 2: 'bicycle', 3: 'car', 4: 'motorcycle', 5: 'airplane', 6: 'bus',
  7: 'train', 8: 'truck', 9: 'boat', 10: 'traffic light', 11: 'fire hydrant',
  13: 'stop sign', 14: 'parking meter', 15: 'bench', 16: 'bird', 17: 'cat',
  18: 'dog', 19: 'horse', 20: 'sheep', 21: 'cow', 22: 'elephant', 23: 'bear',
  24: 'zebra', 25: 'giraffe', 27: 'backpack', 28: 'umbrella', 31: 'handbag',
  32: 'tie', 33: 'suitcase', 34: 'frisbee', 35: 'skis', 36: 'snowboard',
  37: 'sports ball', 38: 'kite', 39: 'baseball bat', 40: 'baseball glove',
  41: 'skateboard', 42: 'surfboard', 43: 'tennis racket', 44: 'bottle',
  46: 'wine glass', 47: 'cup', 48: 'fork', 49: 'knife', 50: 'spoon',
  51: 'bowl', 52: 'banana', 53: 'apple', 54: 'sandwich', 55: 'orange',
  56: 'broccoli', 57: 'carrot', 58: 'hot dog', 59: 'pizza', 60: 'donut',
  61: 'cake', 62: 'chair', 63: 'couch', 64: 'potted plant', 65: 'bed',
  67: 'dining table', 70: 'toilet', 72: 'tv', 73: 'laptop', 74: 'mouse',
  75: 'remote', 76: 'keyboard', 77: 'cell phone', 78: 'microwave', 79: 'oven',
  80: 'toaster', 81: 'sink', 82: 'refrigerator', 84: 'book', 85: 'clock',
  86: 'vase', 87: 'scissors', 88: 'teddy bear', 89: 'hair drier', 90: 'toothbrush'
}

let onnxPromise: Promise<ort.InferenceSession> | null = null
let onnxUnavailable = false
let tfModelPromise: Promise<cocoSsd.ObjectDetection> | null = null

function getOnnxModel(onStatus?: (message: string) => void) {
  if (!onnxPromise) {
    onnxPromise = (async () => {
      if (typeof WebAssembly === 'undefined' || typeof document === 'undefined') {
        throw new Error('This browser does not support local ONNX inference.')
      }
      onStatus?.('Preparing the local ONNX vision engine…')
      ort.env.wasm.numThreads = 1
      ort.env.wasm.proxy = false
      onStatus?.('Loading the compact object model. The first download is about 10 MB and needs internet access.')
      return ort.InferenceSession.create(ONNX_MODEL_URL, {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all'
      })
    })().catch(error => {
      onnxPromise = null
      throw error
    })
  }
  return onnxPromise
}

async function detectWithOnnx(
  source: HTMLVideoElement | HTMLCanvasElement,
  onStatus?: (message: string) => void
): Promise<DetectedObject[]> {
  const session = await getOnnxModel(onStatus)
  const width = source instanceof HTMLVideoElement ? source.videoWidth : source.width
  const height = source instanceof HTMLVideoElement ? source.videoHeight : source.height
  if (!width || !height) throw new Error('The camera frame is not ready.')

  const canvas = document.createElement('canvas')
  canvas.width = MODEL_INPUT_SIZE
  canvas.height = MODEL_INPUT_SIZE
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Image processing is unavailable in this browser.')
  context.drawImage(source, 0, 0, MODEL_INPUT_SIZE, MODEL_INPUT_SIZE)
  const pixels = context.getImageData(0, 0, MODEL_INPUT_SIZE, MODEL_INPUT_SIZE).data
  const rgb = new Uint8Array(MODEL_INPUT_SIZE * MODEL_INPUT_SIZE * 3)
  for (let sourceIndex = 0, targetIndex = 0; sourceIndex < pixels.length; sourceIndex += 4) {
    rgb[targetIndex++] = pixels[sourceIndex]
    rgb[targetIndex++] = pixels[sourceIndex + 1]
    rgb[targetIndex++] = pixels[sourceIndex + 2]
  }

  const input = new ort.Tensor('uint8', rgb, [1, MODEL_INPUT_SIZE, MODEL_INPUT_SIZE, 3])
  const output = await session.run({ [session.inputNames[0]]: input })
  const outputValues = Object.values(output)
  const named = output as Record<string, ort.Tensor>
  const countTensor = named['num_detections:0'] ?? outputValues[0]
  const boxesTensor = named['detection_boxes:0'] ?? outputValues[1]
  const scoresTensor = named['detection_scores:0'] ?? outputValues[2]
  const classesTensor = named['detection_classes:0'] ?? outputValues[3]
  if (!countTensor || !boxesTensor || !scoresTensor || !classesTensor) {
    throw new Error('The ONNX model returned an unsupported output format.')
  }

  const count = Math.min(10, Number(countTensor.data[0] ?? 0))
  const boxes = boxesTensor.data
  const scores = scoresTensor.data
  const classes = classesTensor.data
  const detections: DetectedObject[] = []
  for (let index = 0; index < count; index += 1) {
    const score = Number(scores[index] ?? 0)
    const classId = Math.round(Number(classes[index] ?? 0))
    const label = COCO_LABELS[classId]
    if (!label || score < 0.4) continue
    const offset = index * 4
    const top = Number(boxes[offset] ?? 0)
    const left = Number(boxes[offset + 1] ?? 0)
    const bottom = Number(boxes[offset + 2] ?? 0)
    const right = Number(boxes[offset + 3] ?? 0)
    detections.push({
      class: label,
      score,
      bbox: [
        Math.max(0, left * width),
        Math.max(0, top * height),
        Math.max(0, (right - left) * width),
        Math.max(0, (bottom - top) * height)
      ]
    })
  }
  return detections
}

async function getTfModel(onStatus?: (message: string) => void) {
  if (!tfModelPromise) {
    tfModelPromise = (async () => {
      onStatus?.('Using the compatibility vision model…')
      try {
        const webglReady = await tf.setBackend('webgl')
        if (!webglReady) throw new Error('WebGL backend unavailable')
      } catch {
        onStatus?.('Using CPU compatibility fallback. Recognition may be slower on this device.')
        const cpuReady = await tf.setBackend('cpu')
        if (!cpuReady) throw new Error('No supported local inference backend is available.')
      }
      await tf.ready()
      return cocoSsd.load({ base: 'lite_mobilenet_v2' })
    })().catch(error => {
      tfModelPromise = null
      throw error
    })
  }
  return tfModelPromise
}

async function detectWithTf(
  source: HTMLVideoElement | HTMLCanvasElement,
  onStatus?: (message: string) => void
): Promise<DetectedObject[]> {
  const model = await getTfModel(onStatus)
  const predictions = await model.detect(source, 12, 0.45)
  return predictions.map(item => ({
    class: item.class,
    score: item.score,
    bbox: item.bbox as [number, number, number, number]
  }))
}

export async function detectObjects(
  source: HTMLVideoElement | HTMLCanvasElement,
  onStatus?: (message: string) => void
): Promise<DetectedObject[]> {
  if (!onnxUnavailable) {
    try {
      return await detectWithOnnx(source, onStatus)
    } catch (error) {
      onnxUnavailable = true
      onStatus?.('The ONNX model could not start here. Switching to the compatibility vision model.')
      if (import.meta.env.DEV) console.warn('SabiSee ONNX vision fallback:', error)
    }
  }
  return detectWithTf(source, onStatus)
}

export async function releaseVisionModel() {
  if (onnxPromise) {
    const session = await onnxPromise
    await session.release()
    onnxPromise = null
  }
  if (tfModelPromise) {
    const model = await tfModelPromise
    model.dispose()
    tfModelPromise = null
  }
  onnxUnavailable = false
}
