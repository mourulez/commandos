import ui from '@assets/ui/ui.json'
import barUrl from '@assets/ui/sangre.png'
import { decodeImage } from './missionPreload'
import { sharpFactor, upscaled } from './sharp'
import { CARD_SIZE } from './squad'
import { frameInterior } from './stackLayout'

const portraitUrls = import.meta.glob<string>('@assets/ui/portraits/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
})

export function portraitUrl(name: string) {
  const file = (ui.portraits.files as Record<string, string>)[name]
  return Object.entries(portraitUrls).find(([path]) => path.endsWith(`/${file}`))?.[1] ?? null
}

export const barHeight = CARD_SIZE - 4
export const portraitScale = (scale: number) => frameInterior(CARD_SIZE, scale) / ui.portraits.size
export const barScale = (scale: number) => frameInterior(barHeight, scale) / ui.bar.height

// Use the very same cached copies as useSharpImage, including its original-image fallback.
async function prepareImage(url: string, scale: number) {
  const factor = sharpFactor(scale, window.devicePixelRatio || 1)
  await decodeImage(await upscaled(url, factor).catch(() => url))
}

export async function preparePortraits(names: string[], scale: number) {
  const portraits = names.map((name) => {
    const url = portraitUrl(name)
    if (!url) throw new Error(`Missing portrait for ${name}`)
    return url
  })
  await Promise.all([
    prepareImage(barUrl, barScale(scale)),
    ...portraits.map((url) => prepareImage(url, portraitScale(scale))),
  ])
}
