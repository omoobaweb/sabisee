export type ImageSource = Blob | HTMLCanvasElement | HTMLVideoElement

type Loaded = { drawable: CanvasImageSource; width: number; height: number; release: () => void }

async function loadDrawable(source: ImageSource): Promise<Loaded> {
  if (source instanceof HTMLVideoElement) {
    return { drawable: source, width: source.videoWidth, height: source.videoHeight, release: () => {} }
  }
  if (source instanceof HTMLCanvasElement) {
    return { drawable: source, width: source.width, height: source.height, release: () => {} }
  }
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(source)
    return { drawable: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() }
  }
  const url = URL.createObjectURL(source)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return { drawable: image, width: image.naturalWidth, height: image.naturalHeight, release: () => URL.revokeObjectURL(url) }
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }
}

/** Draws the source onto a canvas whose longest edge is at most maxEdge pixels. */
export async function drawScaled(source: ImageSource, maxEdge: number): Promise<HTMLCanvasElement> {
  const loaded = await loadDrawable(source)
  try {
    if (!loaded.width || !loaded.height) throw new Error('The image is empty or not ready.')
    const scale = Math.min(1, maxEdge / Math.max(loaded.width, loaded.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(loaded.width * scale))
    canvas.height = Math.max(1, Math.round(loaded.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Image processing is unavailable in this browser.')
    context.drawImage(loaded.drawable, 0, 0, canvas.width, canvas.height)
    return canvas
  } finally {
    loaded.release()
  }
}

/** JPEG data URL, lowering quality if needed to stay under the gateway's size limit. */
export function toJpegDataUrl(canvas: HTMLCanvasElement, quality = 0.8, maxChars = 4_500_000): string {
  let q = quality
  let url = canvas.toDataURL('image/jpeg', q)
  while (url.length > maxChars && q > 0.4) {
    q -= 0.15
    url = canvas.toDataURL('image/jpeg', q)
  }
  return url
}

/** Grayscale + percentile contrast stretch: a cheap clean-up that helps Tesseract on dim or washed-out photos. */
export function enhanceForOcr(canvas: HTMLCanvasElement): Promise<Blob> {
  const copy = document.createElement('canvas')
  copy.width = canvas.width
  copy.height = canvas.height
  const context = copy.getContext('2d', { willReadFrequently: true })
  if (!context) return Promise.reject(new Error('Image processing is unavailable in this browser.'))
  context.drawImage(canvas, 0, 0)
  const image = context.getImageData(0, 0, copy.width, copy.height)
  const data = image.data
  const histogram = new Uint32Array(256)
  for (let i = 0; i < data.length; i += 4) {
    const gray = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2])
    data[i] = data[i + 1] = data[i + 2] = gray
    histogram[gray]++
  }
  const total = copy.width * copy.height
  let low = 0, high = 255, seen = 0
  for (let v = 0; v < 256; v++) { seen += histogram[v]; if (seen >= total * 0.01) { low = v; break } }
  seen = 0
  for (let v = 255; v >= 0; v--) { seen += histogram[v]; if (seen >= total * 0.01) { high = v; break } }
  if (high - low >= 20) {
    const factor = 255 / (high - low)
    for (let i = 0; i < data.length; i += 4) {
      const stretched = Math.max(0, Math.min(255, (data[i] - low) * factor))
      data[i] = data[i + 1] = data[i + 2] = stretched
    }
  }
  context.putImageData(image, 0, 0)
  return new Promise((resolve, reject) => {
    copy.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not prepare the image.')), 'image/jpeg', 0.92)
  })
}
