// URLs of the generated files for mission 0000 (pnpm convert:mission 0000).
// `?url` makes Vite serve them in dev and copy them (hashed) into dist/ on build.

import atlasJsonUrl from '@assets/missions/0000/atlas.json?url'
import atlasPngUrl from '@assets/missions/0000/atlas.png?url'
import animsUrl from '@assets/missions/0000/anims.json?url'
import choqUrl from '@assets/missions/0000/choq.json?url'
import elemAtlasJsonUrl from '@assets/missions/0000/elem-atlas.json?url'
import elemAtlasPngUrl from '@assets/missions/0000/elem-atlas.png?url'
import entitiesUrl from '@assets/missions/0000/entities.json?url'
import interfaceUrl from '@assets/missions/0000/interface.json?url'
import missionUrl from '@assets/missions/0000/mission.json?url'
import secUrl from '@assets/missions/0000/sec.json?url'
import volUrl from '@assets/missions/0000/vol.json?url'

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
}

export const MISSION_0000: MissionAssetUrls = {
  id: '0000',
  mission: missionUrl,
  atlasJson: atlasJsonUrl,
  atlasPng: atlasPngUrl,
  vol: volUrl,
  choq: choqUrl,
  sec: secUrl,
  entities: entitiesUrl,
  interface: interfaceUrl,
  anims: animsUrl,
  elemAtlasJson: elemAtlasJsonUrl,
  elemAtlasPng: elemAtlasPngUrl,
}
