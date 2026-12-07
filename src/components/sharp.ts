// Sharp bilinear for the interface's pixel art (frames, portraits, energy bar), as the map does it:
// the image is blown up by a whole factor with nearest neighbour, the next one above the size it
// is shown at, and the browser shrinks it the rest of the way with linear filtering. Every pixel
// is an even, sharp block at any scale, fractional too, its edge smoothed by one device pixel at
// most. The copies are made at run time on a canvas and kept by URL and factor.

import { ref, watchEffect, type Ref } from 'vue'

/**
 * The whole factor to blow an image up by when each of its pixels is shown `scale` CSS px wide on
 * a screen of `pixelRatio`: the device pixels per pixel, rounded up. 1: the image as it is.
 */
export function sharpFactor(scale: number, pixelRatio: number): number {
  // A hair under a whole number is that number (3.0000001 device px is 3, not 4).
  return Math.max(1, Math.ceil(scale * pixelRatio - 1e-6))
}

const copies = new Map<string, Promise<string>>()

/** The image at `url` blown up `factor` times with nearest neighbour, as an object URL. */
export function upscaled(url: string, factor: number): Promise<string> {
  if (factor <= 1) return Promise.resolve(url)
  const key = `${factor}|${url}`
  let copy = copies.get(key)
  if (!copy) {
    copy = (async () => {
      const image = new Image()
      image.src = url
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth * factor
      canvas.height = image.naturalHeight * factor
      const context = canvas.getContext('2d')
      if (!context) throw new Error('no 2D canvas')
      context.imageSmoothingEnabled = false
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done))
      if (!blob) throw new Error('canvas.toBlob gave nothing')
      return URL.createObjectURL(blob)
    })()
    // A failed copy is forgotten, so it can be tried again.
    copy.catch(() => copies.delete(key))
    copies.set(key, copy)
  }
  return copy
}

/**
 * The URL to show `url` with, `scale` CSS px a pixel: its sharp copy once it is ready (`sharp`
 * true: draw it smoothed, `image-rendering: auto`), the image itself until then or if the copy
 * fails (`sharp` false: draw it `pixelated`).
 */
export function useSharpImage(
  url: () => string | null,
  scale: () => number,
): { src: Ref<string | null>; sharp: Ref<boolean> } {
  const src = ref<string | null>(null)
  const sharp = ref(false)
  watchEffect((onCleanup) => {
    const original = url()
    const factor = sharpFactor(scale(), window.devicePixelRatio || 1)
    src.value = original
    sharp.value = false
    if (!original || factor <= 1) return
    let stale = false
    onCleanup(() => (stale = true))
    upscaled(original, factor).then(
      (copy) => {
        if (stale) return
        src.value = copy
        sharp.value = true
      },
      () => {
        // Keep the image as it is, drawn pixelated.
      },
    )
  })
  return { src, sharp }
}
