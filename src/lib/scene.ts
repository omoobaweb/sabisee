export function estimateCentralColour(source: HTMLVideoElement | HTMLCanvasElement): string | null {
  const width = source instanceof HTMLVideoElement ? source.videoWidth : source.width
  const height = source instanceof HTMLVideoElement ? source.videoHeight : source.height
  if (!width || !height) return null
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 24
    canvas.height = 24
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) return null
    const side = Math.min(width, height) * 0.55
    context.drawImage(source, (width - side) / 2, (height - side) / 2, side, side, 0, 0, 24, 24)
    const pixels = context.getImageData(0, 0, 24, 24).data
    let red = 0, green = 0, blue = 0, samples = 0
    for (let index = 0; index < pixels.length; index += 16) {
      red += pixels[index]
      green += pixels[index + 1]
      blue += pixels[index + 2]
      samples += 1
    }
    if (!samples) return null
    red /= samples
    green /= samples
    blue /= samples
    const max = Math.max(red, green, blue)
    const min = Math.min(red, green, blue)
    const delta = max - min
    const saturation = max === 0 ? 0 : delta / max
    if (max < 48) return 'dark or black'
    if (max > 220 && saturation < 0.18) return 'white or very light'
    if (saturation < 0.16) return 'grey'
    let hue = 0
    if (max === red) hue = ((green - blue) / delta + (green < blue ? 6 : 0)) * 60
    else if (max === green) hue = ((blue - red) / delta + 2) * 60
    else hue = ((red - green) / delta + 4) * 60
    if (hue < 15 || hue >= 345) return 'red'
    if (hue < 42) return 'orange or brown'
    if (hue < 68) return 'yellow'
    if (hue < 165) return 'green'
    if (hue < 195) return 'cyan'
    if (hue < 255) return 'blue'
    if (hue < 290) return 'purple'
    return 'pink'
  } catch {
    return null
  }
}
