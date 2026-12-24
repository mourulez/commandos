import { beforeEach, describe, expect, it } from 'vitest'
import {
  type Follow,
  freshWalk,
  takeNews,
  tickWalk,
  WALK_MODE,
  walkFailed,
  walkFollow,
  walkGo,
  type WalkHost,
  walkInherited,
  type WalkMemory,
  walkPause,
  walkResume,
  walkStop,
} from '../walkOrder'
import type { Unit } from '../world'

/** Where it goes, and a unit to walk behind. */
const FAR: [number, number, number] = [300, 0, 0]
const BEHIND: Follow = { ref: 'C', across: 0, along: 30, angle: 0, file: false }

describe("AcpAndar's orders and its ways out of a jam", () => {
  let u: Unit
  let ref: Unit
  let w: WalkMemory
  let log: string[]
  /** The straight way is free; how long the route found is, null for none. */
  let free: boolean
  let route: number | null
  let host: WalkHost

  const unit = (id: string, x: number, y: number) =>
    ({ id, x, y, z: 0, radius: 10, angle: 0, heading: 0, path: [], route: null }) as unknown as Unit
  const tick = (ticks = 1) => {
    log.length = 0
    for (let t = 0; t < ticks; t++) tickWalk(w, u, host)
    return log
  }
  /** The end of its route: there, or left on the way. */
  const routeEnds = (x: number, y: number) => {
    Object.assign(u, { x, y, path: [] })
  }

  beforeEach(() => {
    u = unit('S', 0, 0)
    ref = unit('C', 330, 0)
    w = freshWalk()
    log = []
    free = true
    route = 400
    host = {
      unit: (id) => (id === 'C' ? ref : undefined),
      clear: () => free,
      search: (of, [x, y], speed) => {
        log.push(`search ${x},${y} at ${speed}`)
        if (route === null) return null
        Object.assign(of, { path: [[x, y]], route: { goal: [x, y] } })
        return route
      },
      goTo: (of, [x, y], speed) => {
        log.push(`goTo ${x},${y} at ${speed}`)
        Object.assign(of, { path: [[x, y]], route: null })
      },
      pace: (_, speed) => log.push(`pace ${speed}`),
      stop: (of) => {
        log.push('stop')
        of.path = []
      },
      face: (of, angle) => (of.angle = angle),
    }
  })

  describe('to a point (MSGA_ANDAR_IRA)', () => {
    it('with the way free, straight, at twice its speed, and it tells when it is there', () => {
      walkGo(w, u, FAR, false, host)
      expect(w.mode).toBe(WALK_MODE.go)
      expect(tick()).toEqual(['goTo 300,0 at 5'])
      Object.assign(u, { x: 289 })
      tick()
      expect(takeNews(w)).toBeNull()
      Object.assign(u, { x: 291 })
      expect(tick()).toEqual([])
      expect([w.mode, takeNews(w), takeNews(w)]).toEqual([WALK_MODE.still, 'arrived', null])
    })

    it('with something in the way, along a route', () => {
      free = false
      walkGo(w, u, FAR, false, host)
      expect(log).toEqual(['search 300,0 at 5'])
      expect(w.mode).toBe(WALK_MODE.goRoute)
      expect(tick(2)).toEqual(['pace 5', 'pace 5'])
      // The same order again changes nothing.
      walkGo(w, u, FAR, false, host)
      expect(log).toEqual(['pace 5', 'pace 5'])
      routeEnds(295, 0)
      tick()
      expect([w.mode, takeNews(w)]).toEqual([WALK_MODE.still, 'arrived'])
    })

    it('told to go straight, or with no route, straight all the same', () => {
      free = false
      walkGo(w, u, FAR, true, host)
      expect([w.mode, log]).toEqual([WALK_MODE.go, []])
      w = freshWalk()
      route = null
      walkGo(w, u, FAR, false, host)
      expect([w.mode, log]).toEqual([WALK_MODE.go, ['search 300,0 at 5']])
      expect(tick()).toEqual(['goTo 300,0 at 5'])
    })

    it('a route more than ten times as long as the straight way is too far, and it tells it', () => {
      free = false
      route = 3000
      walkGo(w, u, FAR, false, host)
      expect(takeNews(w)).toBeNull()
      w = freshWalk()
      route = 3001
      walkGo(w, u, FAR, false, host)
      expect([w.mode, takeNews(w)]).toEqual([WALK_MODE.goRoute, 'far'])
    })
  })

  describe('a crisis', () => {
    beforeEach(() => {
      walkGo(w, u, FAR, false, host)
      tick()
    })

    it("only the motor's MSGA_MOTOR_CRISIS brings it on, and only going straight", () => {
      walkFailed(w, 'unreachable')
      expect(w.mode).toBe(WALK_MODE.go)
      walkFailed(w, 'crisis')
      expect(w).toMatchObject({ mode: WALK_MODE.crisis, before: WALK_MODE.go })
      free = false
      w = freshWalk()
      walkGo(w, u, FAR, false, host)
      walkFailed(w, 'crisis')
      expect(w.mode).toBe(WALK_MODE.goRoute)
    })

    it('finds a route, walks it, and at its end goes straight again: there, it tells', () => {
      walkFailed(w, 'crisis')
      expect(tick()).toEqual(['search 300,0 at 5'])
      expect(w).toMatchObject({ mode: WALK_MODE.crisis, searching: true })
      tick(5)
      expect(w.mode).toBe(WALK_MODE.crisis)
      routeEnds(295, 0)
      tick()
      expect(takeNews(w) ?? (tick(), takeNews(w))).toBe('arrived')
      expect(w.mode).toBe(WALK_MODE.still)
    })

    it('with none, MSGA_ANDAR_CRISIS, and it tries again every 10 ticks', () => {
      walkFailed(w, 'crisis')
      route = null
      free = false
      tick()
      expect(takeNews(w)).toBe('crisis')
      expect(tick(9).filter((l) => l.startsWith('search'))).toEqual([])
      expect(tick(3).filter((l) => l.startsWith('search'))).toHaveLength(1)
      expect(w.mode).toBe(WALK_MODE.crisis)
    })

    it('with none and the way free, straight again', () => {
      walkFailed(w, 'crisis')
      route = null
      tick()
      expect([w.mode, takeNews(w)]).toEqual([WALK_MODE.go, null])
    })

    it('an order to the same point does not take it out of it; another does', () => {
      walkFailed(w, 'crisis')
      tick()
      walkGo(w, u, FAR, false, host)
      expect(w.mode).toBe(WALK_MODE.crisis)
      walkGo(w, u, [0, 300, 0], false, host)
      expect(w.mode).toBe(WALK_MODE.go)
    })

    it('its route left on the way, it is in one still, and looks for another', () => {
      walkFailed(w, 'crisis')
      tick()
      routeEnds(100, 0)
      tick()
      expect(w).toMatchObject({ mode: WALK_MODE.crisis, before: WALK_MODE.go })
      expect(tick(12).filter((l) => l.startsWith('search'))).toHaveLength(1)
    })
  })

  it('a route left on the way to a point is a crisis too', () => {
    free = false
    walkGo(w, u, FAR, false, host)
    routeEnds(100, 0)
    tick()
    expect(w).toMatchObject({ mode: WALK_MODE.crisis, before: WALK_MODE.goRoute })
  })

  describe('behind another (MSGA_ANDAR_FOLLOW)', () => {
    it('with the way free, straight; the speed of the order is for its next ticks', () => {
      walkFollow(w, u, { ...BEHIND }, 1.75, host)
      expect(w).toMatchObject({ mode: WALK_MODE.follow, speed: 1.75, point: [300, 0, 0] })
      expect(tick()).toEqual(['goTo 300,0 at 3.5'])
    })

    it('hurries with how far its place is, up to twice its speed (detencion.md, example D)', () => {
      const from = (d: number) => {
        w = freshWalk()
        Object.assign(u, { x: 300 - d, path: [] })
        walkFollow(w, u, { ...BEHIND }, 2.5, host)
        return [...tick()]
      }
      expect(from(20)).toEqual(['goTo 300,0 at 5'])
      expect(from(8)).toEqual(['goTo 300,0 at 3.7'])
      expect(from(3)).toEqual(['goTo 300,0 at 2.7'])
      expect(from(2.6)).toEqual([])
    })

    it('with a wall in the way, along a route; every 64 ticks it looks, and straight on if free', () => {
      free = false
      walkFollow(w, u, { ...BEHIND }, 1.75, host)
      expect(w.mode).toBe(WALK_MODE.followRoute)
      tick(63)
      free = true
      expect(w.mode).toBe(WALK_MODE.followRoute)
      tick()
      expect(w.mode).toBe(WALK_MODE.follow)
    })

    it('at the end of the route, it looks how to follow from there', () => {
      free = false
      walkFollow(w, u, { ...BEHIND }, 1.75, host)
      routeEnds(300, 0)
      free = true
      tick()
      expect([w.mode, takeNews(w)]).toEqual([WALK_MODE.follow, null])
    })

    it('with no route to its place it tries the one to who it follows; with neither, a crisis', () => {
      free = false
      route = null
      walkFollow(w, u, { ...BEHIND }, 1.75, host)
      expect(log.map((l) => l.split(' at')[0])).toEqual(['search 300,0', 'search 330,0'])
      expect(w).toMatchObject({ mode: WALK_MODE.crisis, before: WALK_MODE.follow })
    })
  })

  it('paused it leaves the motor alone; told to stand, it stops it', () => {
    walkGo(w, u, FAR, false, host)
    walkPause(w, u, host)
    expect(tick(3)).toEqual([])
    walkResume(w)
    walkStop(w, u, host)
    expect([w.mode, u.path]).toEqual([WALK_MODE.still, []])
  })

  it('who inherits it looks for the route again from where he is (MSGA_TRANSMIGRATE)', () => {
    free = false
    walkGo(w, u, FAR, false, host)
    const heir = unit('H', 50, 50)
    log.length = 0
    walkInherited(w, heir, host)
    expect(log).toEqual(['stop', 'search 300,0 at 5'])
    u = heir
    expect(tick()).toEqual(['pace 5'])
  })
})
