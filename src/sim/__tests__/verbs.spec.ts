import { describe, it, expect } from 'vitest'

import entitiesFile from '@assets/missions/0000/entities.json'
import mapa0000 from '@assets/missions/0000/interface.json'
import type { EntitiesFile } from '@/formats/entities'
import { commandoLoadout, type MissionInterface } from '@/formats/interface'

import {
  applyDose,
  createKit,
  pickWeapon,
  refill,
  setAllowed,
  setPosture,
  spend,
  spendRounds,
  VERBS,
  verbCount,
  verbShown,
  verbStack,
  verbVisible,
  type Kit,
  type KitInput,
} from '../verbs'

/** A commando of MAPA0000's kit, from the generated interface and entities. */
function mapa0000Kit(token: string): Kit {
  const { entities } = entitiesFile as unknown as EntitiesFile
  const ally = (mapa0000 as MissionInterface).allies.find((a) => a.token === token)!
  const input: KitInput = {
    items: ally.items,
    ...commandoLoadout(
      entities.find((e) => e.token === token)!,
      entities,
    ),
  }
  return createKit(input)
}

const ids = (kit: Kit | Kit[]) => verbStack(Array.isArray(kit) ? kit : [kit]).map((e) => e.id)

describe('the catalog', () => {
  it('is sorted by rank, each verb once', () => {
    const ranks = VERBS.map((v) => v.rank)
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b))
    expect(new Set(VERBS.map((v) => v.id)).size).toBe(VERBS.length)
  })
})

describe('the uses', () => {
  it('the pistol, the rifle and the submachine gun are held: drawn when touched, the taps on the map their shots; the other weapons are armed', () => {
    for (const id of ['PISTOLA', 'MIRILLA', 'METRALLETA'])
      expect(VERBS.find((v) => v.id === id)!.use).toBe('held')
    for (const id of ['ARPON', 'GRANADA'])
      expect(VERBS.find((v) => v.id === id)!.use).toBe('target')
    expect(VERBS.filter((v) => v.use === 'held').map((v) => v.id)).toEqual([
      'PISTOLA',
      'MIRILLA',
      'METRALLETA',
    ])
  })
})

describe("MAPA0000's kits at the start", () => {
  const beret = mapa0000Kit('COMANDO')
  const marine = mapa0000Kit('LANCHERO')
  const driver = mapa0000Kit('CONDUC')

  it('the driver has the submachine gun at 100 (counter 20) and 6 doses', () => {
    expect(driver.ammo.METRALLETA).toBe(100)
    expect(verbCount(driver, 'METRALLETA')).toBe(20)
    expect(verbCount(driver, 'BOTIQUIN')).toBe(6)
  })

  it('spends the rounds of a burst; with 4 the verb shows at 0, below 1 it is no longer available', () => {
    const k = mapa0000Kit('CONDUC')
    spendRounds(k, 'METRALLETA', 4)
    expect(k.ammo.METRALLETA).toBe(96)
    expect(verbCount(k, 'METRALLETA')).toBe(19)
    spendRounds(k, 'METRALLETA', 92)
    expect(verbCount(k, 'METRALLETA')).toBe(0)
    expect(verbVisible(k, 'METRALLETA')).toBe(true)
    spendRounds(k, 'METRALLETA', 3)
    expect(verbVisible(k, 'METRALLETA')).toBe(true)
    spendRounds(k, 'METRALLETA', 1)
    expect(k.ammo.METRALLETA).toBe(0)
    expect(verbVisible(k, 'METRALLETA')).toBe(false)
  })

  it('the marine has the raft hidden, and a harpoon with no number', () => {
    expect(marine.verbs.find((v) => v.id === 'BALSA')?.available).toBe(false)
    expect(verbVisible(marine, 'BALSA')).toBe(false)
    expect(verbCount(marine, 'ARPON')).toBeNull()
  })

  it("the green beret has the decoy's switches hidden and 1 decoy", () => {
    expect(verbVisible(beret, 'ACTSENUELOOFF')).toBe(false)
    expect(verbVisible(beret, 'ACTSENUELOON')).toBe(false)
    expect(verbCount(beret, 'SEGNUELO')).toBe(1)
  })

  it('everyone has the posture, standing, though the MIS does not name it', () => {
    for (const kit of [beret, marine, driver]) {
      expect(verbVisible(kit, 'AGACHARSE')).toBe(true)
      expect(verbVisible(kit, 'LEVANTARSE')).toBe(false)
    }
  })

  it('stacks by rank, whatever the order of the MIS', () => {
    expect(ids(beret)).toEqual([
      'AGACHARSE',
      'PISTOLA',
      'MANO',
      'CUCHILLO',
      'SEGNUELO',
      'CAMUFLARSE',
    ])
    expect(ids(marine)).toEqual(['AGACHARSE', 'PISTOLA', 'MANO', 'CUCHILLO', 'ARPON', 'TRAJEBUZO'])
    expect(ids(driver)).toEqual(['AGACHARSE', 'PISTOLA', 'MANO', 'METRALLETA', 'BOTIQUIN'])
  })

  it('keeps the bottom three in place from one commando to another', () => {
    for (const kit of [beret, marine, driver])
      expect(ids(kit).slice(0, 3)).toEqual(['AGACHARSE', 'PISTOLA', 'MANO'])
  })

  it('gives each slot its counter and use', () => {
    expect(verbStack([driver]).find((e) => e.id === 'METRALLETA')).toEqual({
      id: 'METRALLETA',
      count: 20,
      use: 'held',
    })
    expect(verbStack([beret]).find((e) => e.id === 'SEGNUELO')).toEqual({
      id: 'SEGNUELO',
      count: 1,
      use: 'immediate',
    })
    expect(verbStack([beret])[0]).toEqual({ id: 'AGACHARSE', count: null, use: 'immediate' })
  })
})

describe('the stack', () => {
  it('with several selected: the posture of the last, then the pistol and the hand if all have them', () => {
    const beret = mapa0000Kit('COMANDO')
    const driver = mapa0000Kit('CONDUC')
    setPosture(driver, true)
    expect(ids([beret, driver])).toEqual(['LEVANTARSE', 'PISTOLA', 'MANO'])
    expect(ids([driver, beret])).toEqual(['AGACHARSE', 'PISTOLA', 'MANO'])
    const handless = createKit({ items: [{ token: 'IT_PISTOLA', available: true }] })
    expect(ids([beret, handless])).toEqual(['AGACHARSE', 'PISTOLA'])
  })

  it('shows a pair in one slot, with the one that is available', () => {
    const kit = mapa0000Kit('COMANDO')
    setPosture(kit, true)
    expect(ids(kit).filter((id) => id === 'AGACHARSE' || id === 'LEVANTARSE')).toEqual([
      'LEVANTARSE',
    ])
    kit.verbs.find((v) => v.id === 'ACTSENUELOOFF')!.available = true
    kit.verbs.find((v) => v.id === 'ACTSENUELOON')!.available = true
    expect(ids(kit).filter((id) => id.startsWith('ACTSENUELO'))).toEqual(['ACTSENUELOOFF'])
  })

  it('leaves out an unknown item and is empty with nobody selected', () => {
    const kit = createKit({ items: [{ token: 'IT_LLAVE', available: true }] })
    expect(kit.verbs.map((v) => v.id)).toEqual(['AGACHARSE', 'LEVANTARSE'])
    expect(verbStack([])).toEqual([])
  })
})

describe('counters', () => {
  const kit = () =>
    createKit({
      items: ['PISTOLA', 'ARPON', 'METRALLETA', 'MIRILLA', 'BOTIQUIN'].map((v) => ({
        token: `IT_${v}`,
        available: true,
      })),
      weapons: ['PISTOLA', 'ARPON', 'METRALLETA', 'MIRILLA'],
      ammo: { METRALLETA: 100, MIRILLA: 1 },
    })

  it('the pistol and the harpoon spend nothing', () => {
    const k = kit()
    spend(k, 'PISTOLA', 10)
    spend(k, 'ARPON', 10)
    expect(k.ammo.PISTOLA).toBe(1)
    expect(k.ammo.ARPON).toBe(1)
    expect(verbVisible(k, 'PISTOLA')).toBe(true)
  })

  it('a burst of the submachine gun takes 5, one off its counter', () => {
    const k = kit()
    spend(k, 'METRALLETA')
    expect(k.ammo.METRALLETA).toBe(95)
    expect(verbCount(k, 'METRALLETA')).toBe(19)
  })

  it('at 0 the verb is hidden, and a refill brings it back', () => {
    const k = kit()
    spend(k, 'MIRILLA')
    expect(verbVisible(k, 'MIRILLA')).toBe(false)
    expect(k.verbs.find((v) => v.id === 'MIRILLA')?.available).toBe(false)
    expect(refill(k, 'MIRILLA', 3)).toBe(true)
    expect(verbVisible(k, 'MIRILLA')).toBe(true)
    expect(verbCount(k, 'MIRILLA')).toBe(3)
  })

  it('a weapon it cannot fire takes no refill, but can be picked up', () => {
    const k = createKit({
      items: [{ token: 'IT_GRANADA', available: false }],
      weapons: ['PISTOLA'],
    })
    expect(refill(k, 'GRANADA', 2)).toBe(false)
    expect(pickWeapon(k, 'GRANADA', 2)).toBe(true)
    expect(verbVisible(k, 'GRANADA')).toBe(true)
    expect(verbCount(k, 'GRANADA')).toBe(2)
    expect(pickWeapon(k, 'GRANADA', 5)).toBe(false)
  })

  it('the first-aid kit spends nothing on full energy, and gives 34 without going over', () => {
    const k = kit()
    const full = { current: 130, max: 130 }
    expect(applyDose(k, full)).toBe(false)
    expect(k.doses).toBe(6)
    const hurt = { current: 50, max: 130 }
    expect(applyDose(k, hurt)).toBe(true)
    expect(hurt.current).toBe(84)
    expect(applyDose(k, hurt)).toBe(true)
    expect(applyDose(k, hurt)).toBe(true)
    expect(hurt.current).toBe(130)
    expect(k.doses).toBe(3)
  })

  it('with no doses left the first-aid kit is hidden', () => {
    const k = kit()
    for (let i = 0; i < 6; i++) applyDose(k, { current: 0, max: 200 })
    expect(k.doses).toBe(0)
    expect(verbVisible(k, 'BOTIQUIN')).toBe(false)
    expect(applyDose(k, { current: 0, max: 200 })).toBe(false)
  })
})

describe('the running verb and the live ones', () => {
  const kit = () =>
    createKit({
      items: ['PISTOLA', 'MANO', 'CAMUFLARSE', 'TRAJEBUZO'].map((v) => ({
        token: `IT_${v}`,
        available: true,
      })),
    })
  const ids = (k: Kit) => verbStack([k]).map((e) => e.id)

  it("flags the game's exclusive (+0x38 = 0) and live (+0x44) verbs", () => {
    const exclusive = VERBS.filter((v) => v.exclusive).map((v) => v.id)
    expect(exclusive).toEqual([
      'SEGNUELO',
      'BALSA',
      'BOMBATIEMPO',
      'CARTUCHO',
      'ACTIVADOR',
      'CEPO',
      'CAMUFLARSE',
      'TRAJEBUZO',
    ])
    const live = VERBS.filter((v) => v.live).map((v) => v.id)
    expect(live).toEqual(['BOMBATIEMPO', 'CARTUCHO', 'UNIFORME', 'ACTIVADOR', 'CEPO', 'TRAJEBUZO'])
  })

  it('while an exclusive verb runs, the stack is that verb alone', () => {
    const k = kit()
    k.running = 'CAMUFLARSE'
    expect(ids(k)).toEqual(['CAMUFLARSE'])
    expect(verbShown(k, 'PISTOLA')).toBe(false)
    // The posture is not exclusive: the others stay while it runs.
    k.running = 'AGACHARSE'
    expect(ids(k)).toEqual(['AGACHARSE', 'PISTOLA', 'MANO', 'CAMUFLARSE', 'TRAJEBUZO'])
  })

  it('a live verb shows only while its action allows it', () => {
    const k = kit()
    setAllowed(k, 'TRAJEBUZO', false)
    expect(ids(k)).not.toContain('TRAJEBUZO')
    expect(verbVisible(k, 'TRAJEBUZO')).toBe(true)
    k.running = 'TRAJEBUZO'
    expect(ids(k)).toEqual([])
  })
})
