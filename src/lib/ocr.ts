import { createWorker, type Worker } from 'tesseract.js'

let workerPromise: Promise<Worker> | null = null
// The worker's logger is bound once, so route progress through a module-level callback
// that each recogniseText call sets for itself.
let activeProgress: ((progress: number) => void) | undefined

function getWorker() {
  if (!workerPromise) {
    workerPromise = createWorker('eng', 1, {
      logger: message => {
        // Language download fills 0–15%, recognition fills 15–100%, so the bar never jumps backwards.
        if (message.status === 'loading language traineddata') activeProgress?.(message.progress * 0.15)
        if (message.status === 'recognizing text') activeProgress?.(0.15 + message.progress * 0.85)
      }
    }).catch(error => {
      workerPromise = null
      throw error
    })
  }
  return workerPromise
}

/** Start downloading and initialising the OCR engine in the background so the first scan is fast. */
export function warmUpOcr() {
  void getWorker().catch(() => { /* A failed warm-up is retried on first real use. */ })
}

export function cleanOcrText(raw: string) {
  return raw
    .replace(/\r/g, '')
    .replace(/(\w)-\n(?=[a-z])/g, '$1')
    .replace(/([^\n.!?:;])\n(?=[a-z0-9(])/g, '$1 ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export async function recogniseText(image: Blob, onProgress?: (progress: number) => void) {
  const worker = await getWorker()
  activeProgress = onProgress
  try {
    const result = await worker.recognize(image)
    return cleanOcrText(result.data.text)
  } finally {
    activeProgress = undefined
  }
}

export async function terminateOcrWorker() {
  if (workerPromise) {
    const worker = await workerPromise
    await worker.terminate()
    workerPromise = null
  }
}
