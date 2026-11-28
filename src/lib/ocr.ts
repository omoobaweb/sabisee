import { createWorker, type Worker } from 'tesseract.js'

let workerPromise: Promise<Worker> | null = null

async function getWorker(onProgress?: (progress: number) => void) {
  if (!workerPromise) {
    workerPromise = createWorker('eng', 1, {
      logger: message => {
        if (message.status === 'recognizing text') onProgress?.(message.progress)
        if (message.status === 'loading language traineddata') onProgress?.(message.progress * 0.15)
      }
    })
  }
  return workerPromise
}

export async function recogniseText(image: Blob, onProgress?: (progress: number) => void) {
  const worker = await getWorker(onProgress)
  const result = await worker.recognize(image)
  return result.data.text.trim()
}

export async function terminateOcrWorker() {
  if (workerPromise) {
    const worker = await workerPromise
    await worker.terminate()
    workerPromise = null
  }
}