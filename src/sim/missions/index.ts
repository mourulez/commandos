// The missions' own rules, by their `.INTENDENCIA` (FUN_005ad030 makes a subclass of
// ClassIntendencia for each): only the ones that change something the game has. FLU-05.

import type { MissionScript } from '../mission'
import { mission0000 } from './0000'

export const MISSION_SCRIPTS: ReadonlyMap<number, MissionScript> = new Map([[0, mission0000]])
