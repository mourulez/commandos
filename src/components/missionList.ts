// The missions the menu offers: those of the campaign that have been imported (they have their
// texts and picture), in the campaign's order.

import score from '@assets/ui/score.json'
import { TEXT_MISSIONS } from './missionTexts'

const pictures = import.meta.glob<string>('@assets/missions/*/briefing.png', {
  eager: true,
  query: '?url',
  import: 'default',
})

export interface PlayableMission {
  /** `.NUMMISION`: its place in the campaign, and the level of `?nivel=`. */
  number: number
  id: string
  /** The URL of its picture: nothing is fetched until it is shown. */
  picture: string
}

export const PLAYABLE_MISSIONS: readonly PlayableMission[] = Object.entries(
  score.campaign as Readonly<Record<string, string>>,
)
  .flatMap(([number, id]) => {
    const picture = Object.entries(pictures).find(([path]) =>
      path.endsWith(`/missions/${id}/briefing.png`),
    )?.[1]
    return picture && TEXT_MISSIONS.includes(id) ? [{ number: Number(number), id, picture }] : []
  })
  .sort((a, b) => a.number - b.number)
