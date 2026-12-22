// URLs of the generated files of each converted mission (pnpm convert:mission <id>), and which one
// to load. `?url` makes Vite serve them in dev and copy them (hashed) into dist/ on build.

export interface MissionAssetUrls {
  id: string
  /** Manifest: map size, `.WATER`… */
  mission: string
  atlasJson: string
  atlasPng: string
  vol: string
  choq: string
  sec: string
  entities: string
  /** `.INTERFACE`: the commandos' verbs and the order of their faces. */
  interface: string
  anims: string
  elemAtlasJson: string
  elemAtlasPng: string
  /** Title, date, place, hints, objectives and end messages (`MissionTexts`). */
  texts: string
}

/** The file each URL comes from, in `assets/missions/<id>/`. */
const FILES: Readonly<Record<Exclude<keyof MissionAssetUrls, 'id'>, string>> = {
  mission: 'mission.json',
  atlasJson: 'atlas.json',
  atlasPng: 'atlas.png',
  vol: 'vol.json',
  choq: 'choq.json',
  sec: 'sec.json',
  entities: 'entities.json',
  interface: 'interface.json',
  anims: 'anims.json',
  elemAtlasJson: 'elem-atlas.json',
  elemAtlasPng: 'elem-atlas.png',
  texts: 'texts.json',
}

// Only the files the viewer loads: a pattern that matched the rest (sprites/, mis.json…) would
// copy them into dist/ too.
const urls = import.meta.glob<string>(
  [
    '@assets/missions/*/mission.json',
    '@assets/missions/*/atlas.json',
    '@assets/missions/*/atlas.png',
    '@assets/missions/*/vol.json',
    '@assets/missions/*/choq.json',
    '@assets/missions/*/sec.json',
    '@assets/missions/*/entities.json',
    '@assets/missions/*/interface.json',
    '@assets/missions/*/anims.json',
    '@assets/missions/*/elem-atlas.json',
    '@assets/missions/*/elem-atlas.png',
    '@assets/missions/*/texts.json',
  ],
  { eager: true, query: '?url', import: 'default' },
)

/** The URLs of mission `id` (`0000`). Throws if one of its files has not been generated. */
export function missionAssets(id: string): MissionAssetUrls {
  const out = { id } as MissionAssetUrls
  for (const [key, file] of Object.entries(FILES) as [keyof typeof FILES, string][]) {
    const url = Object.entries(urls).find(([path]) => path.endsWith(`/missions/${id}/${file}`))
    if (!url) throw new Error(`mission ${id}: ${file} has not been generated`)
    out[key] = url[1]
  }
  return out
}

/**
 * The levels that can be played, by their number in the game (`.NUMMISION` in MISIONES.DAT), and
 * their mission: level 1 is MAPA0000, level 2 MAPA0001.
 */
export const LEVELS: ReadonlyMap<string, string> = new Map([
  ['1', '0000'],
  ['2', '0001'],
])
/** The level loaded when the URL asks for none, or for one that is not in LEVELS. */
export const DEFAULT_LEVEL = '1'

/**
 * TEMPORARY, until the game has a menu: the mission the page's query string asks for with
 * `?nivel=<n>` (`?nivel=2`). Without it, or with a value that is not a level of LEVELS, level 1.
 */
export function missionFromQuery(search: string): string {
  const level = new URLSearchParams(search).get('nivel')
  return LEVELS.get(level ?? DEFAULT_LEVEL) ?? LEVELS.get(DEFAULT_LEVEL)!
}
