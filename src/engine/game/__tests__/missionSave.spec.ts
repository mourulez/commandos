// A save in the middle of things, on both missions as the game session simulates them (no Pixi):
// the world restored from it goes on as the one that was saved, tick by tick, for 1000 ticks
// (docs/motor/guardado.md).

import { describe, expect, it } from 'vitest'

import type { AnmFile } from '@/formats/anm'
import type { EntitiesFile } from '@/formats/entities'
import type { MissionInterface } from '@/formats/interface'
import type { MissionHouseExplosions, MissionWater } from '@/formats/mis'
import type { SecFile } from '@/formats/sec'
import type { VolFile } from '@/formats/vol'
import { BRAIN_STATE } from '@/sim/brain'
import { RUIN } from '@/sim/destructible'
import { IMPACT } from '@/sim/explosion'
import { locate } from '@/sim/nav/navMesh'
import { impactBarrel } from '@/sim/objects'
import type { World } from '@/sim/world'
import { missionRuins } from '../missionRuins'
import { createMissionWorld, missionCast } from '../missionWorld'

/** What each world restored is followed for. */
const FOLLOWED = 1000

const files = import.meta.glob<unknown>(
  '@assets/missions/*/{entities,interface,anims,sec,vol,choq,mission}.json',
  { eager: true, import: 'default' },
)
function load<T>(id: string, name: string): T {
  const found = Object.entries(files).find(([path]) => path.endsWith(`/${id}/${name}.json`))
  if (!found) throw new Error(`${id}/${name}.json not found`)
  return found[1] as T
}

function mission(id: string): World {
  const entities = load<EntitiesFile>(id, 'entities').entities
  const anims = load<Record<string, AnmFile>>(id, 'anims')
  const cast = missionCast(entities, anims, load<MissionInterface>(id, 'interface'))
  const info = load<{ water?: MissionWater | null; houseExplosions: MissionHouseExplosions }>(
    id,
    'mission',
  )
  const polygons = load<VolFile>(id, 'vol').polys
  return createMissionWorld({
    sec: load<SecFile>(id, 'sec'),
    polygons,
    obstacles: load<VolFile>(id, 'choq').polys,
    anims,
    commandos: cast.commandos,
    kits: cast.kits,
    objects: cast.objects,
    houses: cast.houses,
    characters: cast.characters,
    water: info.water ?? undefined,
    destructibles: missionRuins(polygons, entities, info.houseExplosions),
  }).sim
}

/** The mission's data and what is only built when it is asked for: a world never changes them. */
const FIXED = new Set(['mesh', 'climbable', 'choq', 'sequences', 'faces', 'diveMesh'])

type Fields = Record<string, unknown>
const RING = ['x', 'y', 'dir', 'life']

/**
 * Where the first thing is that is not the same in both, whatever it is: every field of every
 * object, and nothing of the save's own code, which may have forgotten one. Null if there is none.
 */
function difference(a: unknown, b: unknown): string | null {
  if (Object.is(a, b)) return null
  if (typeof a === 'function' && typeof b === 'function') return null
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return `: ${a} / ${b}`
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return ' is of another class'
  if (Array.isArray(a) || ArrayBuffer.isView(a)) {
    const [one, other] = [a, b] as unknown as [ArrayLike<unknown>, ArrayLike<unknown>]
    if (one.length !== other.length) return `.length: ${one.length} / ${other.length}`
    for (let i = 0; i < one.length; i++) {
      const found = difference(one[i], other[i])
      if (found) return `[${i}]${found}`
    }
    return null
  }
  if (a instanceof Map || a instanceof Set) return difference([...a], [...(b as Set<unknown>)])
  const [one, other] = [a, b] as [Fields, Fields]
  const ring = 'tail' in a && 'capacity' in a
  if (ring) {
    // The rest of the marks' ring is never read before it is written.
    const { tail, head, capacity } = one as Record<string, number>
    for (const k of RING)
      for (let i = tail!; ; i = (i + 1) % capacity!) {
        const found = difference((one[k] as number[])[i], (other[k] as number[])[i])
        if (found) return `.${k}[${i}]${found}`
        if (i === head) break
      }
  }
  for (const k in other)
    if (other[k] !== undefined && one[k] === undefined) return `.${k} is only in the second`
  for (const k in one) {
    if (FIXED.has(k) || (ring && RING.includes(k))) continue
    const found = difference(one[k], other[k])
    if (found) return `.${k}${found}`
  }
  return null
}

const carried = (w: World, id: string, by: string) => (w.unit(id) ?? w.object(id))!.holder === by
const moving = (w: World, id: string) => {
  const it = w.object(id)!
  return it.x !== it.prevX || it.y !== it.prevY
}
const burning = (w: World, id: string) =>
  w.destructibles.some((d) => d.id === id && d.state === RUIN.burning) && w.debris.length > 0
const thinks = (w: World, id: string, state: keyof typeof BRAIN_STATE) =>
  w.unit(id)!.brain?.state === BRAIN_STATE[state]

/** The sounds of the last tick, that the engine has not taken yet. */
const unheard = (w: World) =>
  (w.dump().state as unknown as { world: { sounds: unknown[] } }).world.sounds.length

/** `unit` at `x`, `y`, or as near as there is ground from `from` away. */
function stand(w: World, unit: string, x: number, y: number, from = 0): void {
  for (let r = from; r < from + 100; r += 5)
    for (let a = 0; a < 16; a++) {
      const [px, py] = [x + r * Math.cos((a * Math.PI) / 8), y + r * Math.sin((a * Math.PI) / 8)]
      const sector = locate(w.mesh, px, py)
      if (!w.mesh.sectors[sector]?.walkable) continue
      Object.assign(w.unit(unit)!, { x: px, y: py, prevX: px, prevY: py, sector })
      return
    }
  throw new Error(`No ground for ${unit}`)
}
/** The commandos stand many shots. */
function strengthen(w: World): void {
  for (const u of w.units) if (u.kit) u.energy!.current = 1e6
}

interface Scene {
  id: string
  /** Before the first tick. */
  start: (w: World) => void
  /** What happens at each tick, to every world that has got there. */
  script: Record<number, (w: World) => void>
  /** When it is saved: the first tick all of it is so. */
  saves: Record<string, (w: World) => boolean>[]
}

const SCENES: Record<string, Scene> = {
  'level 1': {
    id: '0000',
    start: (w) => {
      strengthen(w)
      const [truck, raft] = [w.object('CAMION')!, w.object('BALSA')!]
      stand(w, 'CONDUC', truck.x - 75, truck.y + 75, 25)
      stand(w, 'LANCHERO', raft.x, raft.y, 25)
      Object.assign(w.unit('COMANDO')!, { x: 440, y: 2790, prevX: 440, prevY: 2790, sector: 65 })
    },
    script: {
      1: (w) => {
        w.command({ type: 'use', unit: 'CONDUC', object: 'CAMION' })
        w.command({ type: 'use', unit: 'LANCHERO', object: 'BALSA' })
      },
      60: (w) => {
        w.command({ type: 'climb', unit: 'COMANDO', ...w.wallAt('COMANDO', 437, 1762)! })
        w.command({ type: 'moveTo', unit: 'CONDUC', x: 800, y: 2800, run: false })
        w.command({ type: 'moveTo', unit: 'LANCHERO', x: 743, y: 949, run: false })
      },
      90: (w) => impactBarrel(w.object('BARRIL1')!, IMPACT.shot),
      180: (w) => w.command({ type: 'verb', unit: 'LANCHERO', verb: 'TRAJEBUZO' }),
    },
    saves: [
      {
        'the truck drives': (w) => moving(w, 'CAMION') && w.unit('CONDUC')!.aboard !== null,
        'the raft is rowed': (w) => moving(w, 'BALSA') && w.unit('LANCHERO')!.aboard !== null,
        'the green beret climbs': (w) => w.unit('COMANDO')!.climb!.state === 4,
        'a house burns and its debris flies': (w) => burning(w, 'CASA02A'),
        'a soldier shoots': (w) => thinks(w, 'VIGI_LANCH2', 'shooting'),
        'a sound waits to be played': (w) => unheard(w) > 0,
      },
      {
        'the marine dives': (w) => w.unit('LANCHERO')!.diving,
        'a soldier goes after him': (w) => thinks(w, 'VIGI_LANCH3', 'scanWalking'),
      },
    ],
  },
  'level 2': {
    id: '0001',
    start: (w) => {
      strengthen(w)
      const [beret, soldier] = [w.unit('COMANDO')!, w.unit('BAP2_INICIO_CENTRO')!]
      stand(w, 'CONDUC', soldier.x, soldier.y, 25)
      const [x, y] = [beret.x - 25, beret.y]
      const sector = locate(w.mesh, x, y)
      Object.assign(w.object('BARRIL2')!, { x, y, prevX: x, prevY: y, sector })
    },
    script: {
      1: (w) => {
        w.command({ type: 'use', unit: 'COMANDO', object: 'BARRIL2' })
        w.command({ type: 'verb', unit: 'ARTIFIC', verb: 'BOMBATIEMPO' })
      },
      60: (w) => impactBarrel(w.object('BARRIL1')!, IMPACT.shot),
      100: (w) => {
        w.command({ type: 'verb', unit: 'COMANDO', verb: 'AGACHARSE' })
        const shot = { type: IMPACT.shot, power: 500, from: null }
        w.impact(w.unit('BAP2_INICIO_CENTRO')!, shot)
      },
      150: (w) => {
        const { id, x, y } = w.unit('BAP2_INICIO_CENTRO')!
        stand(w, 'COMANDO', x, y, 25)
        w.command({ type: 'verb', unit: 'COMANDO', verb: 'MANO', target: { x, y, unit: id } })
      },
      190: (w) => w.command({ type: 'moveTo', unit: 'COMANDO', x: 470, y: 1930, run: false }),
    },
    saves: [
      {
        'the bomb counts down': (w) => {
          const bomb = w.object('BOMBA1')!
          return bomb.holder === null && bomb.state === 2 && !bomb.exploded
        },
        'the green beret carries a barrel': (w) => carried(w, 'BARRIL2', 'COMANDO'),
        'a house burns and its debris flies': (w) => burning(w, 'CASA04'),
        'a soldier shoots': (w) => thinks(w, 'BAP2_INICIO_CENTRO', 'shooting'),
      },
      {
        'the green beret carries a body': (w) => carried(w, 'BAP2_INICIO_CENTRO', 'COMANDO'),
        'the truck comes with its driver': (w) => moving(w, 'CAMION'),
        'a patrol walks its route': (w) =>
          w.units.some((u) => {
            const memory = u.behaviour?.memory
            return memory?.kind === 'corporal' && memory.marching && u.stepDistance > 0
          }),
      },
    ],
  },
}

describe('a save in the middle of a mission', () => {
  it.each(Object.entries(SCENES))(
    'goes on for 1000 ticks as if nobody had saved it: %s',
    (_, { id, start, script, saves }) => {
      const w = mission(id)
      start(w)
      const restored: { w: World; from: number }[] = []
      const left = [...saves]
      const LAST = 340 + FOLLOWED
      for (let t = 0; t < LAST && (left.length > 0 || restored.length > 0); t++) {
        for (const each of [w, ...restored.map((r) => r.w)]) {
          script[t]?.(each)
          each.step()
        }
        // Between the tick and the engine's taking what is to be heard: the save has that too.
        if (left[0] && Object.values(left[0]).every((now) => now(w))) {
          left.shift()
          const text = JSON.stringify(w.dump())
          const other = mission(id)
          other.restore(JSON.parse(text))
          if (JSON.stringify(other.dump()) !== text) throw new Error(`Restored another one at ${t}`)
          restored.push({ w: other, from: t })
        }
        const heard = JSON.stringify([w.takeSaid(), w.takeSounds()])
        for (const { w: other, from } of restored) {
          const same = JSON.stringify([other.takeSaid(), other.takeSounds()]) === heard
          // What is worked out again at each tick is not there until the first one.
          const differs = t > from ? difference(w, other) : null
          const found = same ? differs : ' is not heard the same'
          if (found) throw new Error(`Saved at ${from}, tick ${t}: the world${found}`)
        }
        if (restored[0] && t - restored[0].from >= FOLLOWED) restored.shift()
      }
      // All of it has been saved, and followed to the end.
      expect(left.map((save) => Object.keys(save))).toEqual([])
      expect(restored).toEqual([])
    },
    120_000,
  )
})
