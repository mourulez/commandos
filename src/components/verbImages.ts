import { decodeImage } from './missionPreload'

const iconUrls = import.meta.glob<string>('@assets/ui/verbs/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
})

export const iconUrl = (file: string) =>
  Object.entries(iconUrls).find(([path]) => path.endsWith(`/${file}`))?.[1]

// Include verbs of unselected commandos and all srcset sizes (rotation, fullscreen).
export async function prepareVerbImages() {
  await Promise.all(Object.values(iconUrls).map(decodeImage))
}
