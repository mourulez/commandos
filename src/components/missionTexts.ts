// The texts of each mission (texts.json, docs/formatos/str.md), for the interface: the end
// screens, and later the map and objectives screen and the carousel. The engine does not use them.

import { shallowRef } from 'vue'

import type { MissionTexts } from '@/formats/str'
import { useMissionPreload } from './missionPreload'

const urls = import.meta.glob<string>('@assets/missions/*/texts.json', {
  eager: true,
  query: '?url',
  import: 'default',
})

/** The missions with texts, `0000` first. */
export const TEXT_MISSIONS = Object.keys(urls)
  .map((path) => path.replace(/^.*\/missions\/([^/]+)\/.*$/, '$1'))
  .sort()

export async function loadMissionTexts(id: string): Promise<MissionTexts> {
  const url = Object.entries(urls).find(([path]) =>
    path.endsWith(`/missions/${id}/texts.json`),
  )?.[1]
  if (!url) throw new Error(`mission ${id}: texts.json has not been generated`)
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Mission ${id} texts: HTTP ${response.status}`)
  return (await response.json()) as MissionTexts
}

/** The message of a code of the game: the mission's own, then the common one (FUN_00466870). */
export function missionMessage(texts: MissionTexts | undefined, code: string): string {
  return texts?.messages.own[code] ?? texts?.messages.common[code] ?? 'CADENA DESCONOCIDA'
}

/**
 * Has the texts loaded before the game starts, and gives those of a mission. The engine does not
 * say which mission it is preparing until it has loaded, so all of them are fetched: a few KB each.
 */
export function useMissionTexts(): (id: string | null) => MissionTexts | undefined {
  const loaded = shallowRef<ReadonlyMap<string, MissionTexts>>(new Map())
  useMissionPreload(async () => {
    const all = await Promise.all(
      TEXT_MISSIONS.map(async (id) => [id, await loadMissionTexts(id)] as const),
    )
    loaded.value = new Map(all)
  })
  return (id) => (id === null ? undefined : loaded.value.get(id))
}
