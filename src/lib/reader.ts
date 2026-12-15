import { recogniseText } from './ocr'
import { cloudReadImage, isCloudAvailable } from './cloud'
import { drawScaled, enhanceForOcr, type ImageSource } from './imageprep'

export type ReadSource = 'gemini' | 'local'
export type ReadResult = { text: string; source: ReadSource; fellBack: boolean }

/**
 * Reads the text in an image. Uses Gemini first when the user has opted in and the device is online;
 * otherwise, or if the cloud request fails or times out, reads on this device with Tesseract.
 */
export async function readImage(
  image: ImageSource,
  onStatus?: (message: string) => void,
  onProgress?: (progress: number) => void
): Promise<ReadResult> {
  let fellBack = false
  if (isCloudAvailable()) {
    try {
      const result = await cloudReadImage(image)
      return { text: result.text, source: 'gemini', fellBack: false }
    } catch {
      fellBack = true
      onStatus?.('Cloud reading was unavailable, so I am reading on this device instead.')
    }
  }
  const canvas = await drawScaled(image, 2000)
  const prepared = await enhanceForOcr(canvas)
  const text = await recogniseText(prepared, onProgress)
  return { text, source: 'local', fellBack }
}
