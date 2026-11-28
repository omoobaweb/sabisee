import * as tf from '@tensorflow/tfjs-core'
import '@tensorflow/tfjs-backend-webgl'
import '@tensorflow/tfjs-backend-cpu'
import * as cocoSsd from '@tensorflow-models/coco-ssd'

export type DetectedObject = { class: string; score: number; bbox: [number, number, number, number] }

let modelPromise: Promise<cocoSsd.ObjectDetection> | null = null

async function getModel(onStatus?: (message: string) => void) {
  if (!modelPromise) {
    modelPromise = (async () => {
      onStatus?.('Preparing on-device vision model…')
      try {
        const webglReady = await tf.setBackend('webgl')
        if (!webglReady) throw new Error('WebGL backend unavailable')
      } catch {
        onStatus?.('Using CPU vision fallback. Recognition may be slower on this device.')
        const cpuReady = await tf.setBackend('cpu')
        if (!cpuReady) throw new Error('No supported local inference backend is available.')
      }
      await tf.ready()
      onStatus?.('Loading object recognition model. The first download may take a little while.')
      return cocoSsd.load({ base: 'lite_mobilenet_v2' })
    })().catch(error => {
      modelPromise = null
      throw error
    })
  }
  return modelPromise
}

export async function detectObjects(
  source: HTMLVideoElement | HTMLCanvasElement,
  onStatus?: (message: string) => void
): Promise<DetectedObject[]> {
  const model = await getModel(onStatus)
  const predictions = await model.detect(source, 12, 0.45)
  return predictions.map(item => ({
    class: item.class,
    score: item.score,
    bbox: item.bbox as [number, number, number, number]
  }))
}

export async function releaseVisionModel() {
  if (modelPromise) {
    const model = await modelPromise
    model.dispose()
    modelPromise = null
  }
}