import { describe, expect, it } from 'vitest'

import { createVision, setHead, setHeadRange, zoomIn } from '../vision'
import {
  createLookout,
  createWatch,
  fixLookout,
  fixWatch,
  footprintNews,
  LOOKOUT_STEP,
  lookoutOn,
  lookoutSaw,
  stepLookout,
  stepWatch,
  sweepRange,
  turnHead,
  watchSaw,
  type WatchParams,
} from '../watch'

const vision = () =>
  createVision({ range: 800, aperture: 70, head: 0, height: 150, eyes: 29, turn: 90 })

/** A watch with its clock at `clock`. */
const watchAt = (params: WatchParams, clock: number) => ({ ...createWatch(params, ''), clock })

/** A soldier at the origin's east, facing south (90°). */
const viewer = { x: 100, y: 0, z: 0, angle: 90 }

describe('createWatch', () => {
  it('starts the clock from the name: (T[sum & 15] + 20) · 5 (FUN_0053cb90)', () => {
    // "A" = 65 → 65 & 15 = 1 → T[1] = 4.
    expect(createWatch({ sweep: 50, period: 50, elliptic: true }, 'A').clock).toBe(120)
    // "" → T[0] = 0.
    expect(createWatch({ sweep: 50, period: 50, elliptic: true }, '').clock).toBe(100)
  })
})

describe('stepWatch', () => {
  it('aims the head at sin(2π · (clock mod period) / period) · sweep, one tick at a time', () => {
    const watch = watchAt({ sweep: 50, period: 40, elliptic: false }, 9)
    const v = vision()
    stepWatch(watch, v, viewer)
    expect(watch.clock).toBe(10)
    // A quarter of the period: the whole sweep to one side.
    expect(v.headTarget).toBeCloseTo(50, 4)
    for (let i = 0; i < 20; i++) stepWatch(watch, v, viewer)
    // Three quarters: the other side, as an angle in [0, 360).
    expect(v.headTarget).toBeCloseTo(310, 4)
    expect(v.range).toBe(800)
  })

  it('does nothing to the head without a sweep or a period', () => {
    for (const params of [
      { sweep: 0, period: 50 },
      { sweep: 50, period: 0 },
    ]) {
      const v = vision()
      stepWatch(watchAt({ ...params, elliptic: true }, 9), v, viewer)
      expect([v.headTarget, v.range]).toEqual([0, 800])
    }
  })

  it('sweeps from the base range, also zoomed in (MSGA_GETOBJVISTAAMPLITUDQUESITOS)', () => {
    const v = vision()
    zoomIn(v)
    expect(v.range).toBe(1600)
    stepWatch(watchAt({ sweep: 50, period: 40, elliptic: true }, 39), v, viewer)
    // The clock at 40: the head ahead, with the base range.
    expect([v.headTarget, v.range]).toEqual([0, 800])
  })

  it('fixed, looks at the element where it saw it and zooms to it every 10 ticks', () => {
    const watch = createWatch({ sweep: 50, period: 40, elliptic: false }, '')
    const v = vision()
    fixWatch(watch, 'C', [100, 300, 0])
    stepWatch(watch, v, viewer)
    // Straight south of it: the head ahead; the vision zoomed to 300 + 40.
    expect(watch.head).toBe(0)
    expect(v.range).toBe(800)
    expect(v.zoomed).toBe(true)
    expect(watch.point).toEqual([0, 0, 0])
    expect(watch.lastPoint).toEqual([100, 300, 0])
    // Seen to the east of it: the head 90° to the left (from -180 to 180).
    watchSaw(watch, 'C', [500, 0, 0])
    watchSaw(watch, 'X', [100, 300, 0])
    stepWatch(watch, v, viewer)
    expect(watch.head).toBe(-90)
    expect(v.headTarget).toBe(270)
  })

  it('fixed and not seen, looks at (0, 0, 0) for three ticks and lets go on the fourth', () => {
    const watch = createWatch({ sweep: 50, period: 40, elliptic: false }, '')
    const v = vision()
    fixWatch(watch, 'C', [100, 300, 0])
    stepWatch(watch, v, viewer)
    for (let i = 1; i <= 3; i++) {
      stepWatch(watch, v, viewer)
      expect(watch.fixed).toBe(true)
      // The origin is west of it (180°): 90° from its facing.
      expect(watch.head).toBe(90)
    }
    stepWatch(watch, v, viewer)
    expect(watch.fixed).toBe(false)
  })
})

describe("footprintNews (AcVigilar's table, FUN_0050e230)", () => {
  const print = (owner: string, n: number) => ({ owner, n, life: 100, angle: 0 })

  it("lets a footprint through only if it is newer than the entry after its owner's", () => {
    const watch = createWatch({ sweep: 0, period: 0, elliptic: false }, '')
    expect(footprintNews(watch, print('A', 5))).toBe(true)
    // The next entry (empty, 0) is compared and written: the count stays at 1.
    expect(footprintNews(watch, print('A', 3))).toBe(true)
    expect(watch.printCount).toBe(1)
    expect(watch.prints[1]!.n).toBe(3)
    expect(footprintNews(watch, print('A', 3))).toBe(false)
    expect(footprintNews(watch, print('A', 4))).toBe(true)
    // Another owner takes the second entry, over A's last one.
    expect(footprintNews(watch, print('B', 1))).toBe(true)
    expect(watch.printCount).toBe(2)
    expect(footprintNews(watch, print('A', 2))).toBe(true)
    expect(watch.prints[1]).toMatchObject({ owner: 'A', n: 2 })
  })

  it('takes no more owners than its 15 entries', () => {
    const watch = createWatch({ sweep: 0, period: 0, elliptic: false }, '')
    for (let i = 0; i < 15; i++) expect(footprintNews(watch, print(`O${i}`, 1))).toBe(true)
    expect(footprintNews(watch, print('X', 1))).toBe(false)
  })
})

describe('Vista01 (FUN_005b7730)', () => {
  it('heeds the head only from an equal or higher charisma until its tick', () => {
    const v = vision()
    setHead(v, 30, 600)
    setHeadRange(v, 50, 400.0019, 400)
    expect(v.headTarget).toBe(30)
    // CHANGEMOD gives its range anyway, in thousandths.
    expect(v.range).toBe(400.001)
    turnHead(v)
    setHeadRange(v, 50, 800, 400)
    expect(v.headTarget).toBe(50)
  })

  it('zooms in to a range kept between the base one and twice it', () => {
    const v = vision()
    zoomIn(v, 1000)
    expect(v.range).toBe(1000)
    expect(v.aperture).toBeCloseTo((70 * 1000) / 800.1, 4)
    zoomIn(v, 100)
    expect(v.range).toBe(800)
    zoomIn(v, 5000)
    expect(v.range).toBe(1600)
    // Without a range, nothing more once zoomed.
    zoomIn(v)
    expect(v.range).toBe(1600)
  })
})

describe('sweepRange', () => {
  it('keeps the range ahead and shrinks it to a third to the sides (FUN_0053cd60)', () => {
    expect(sweepRange(800, 0, true)).toBeCloseTo(800, 3)
    expect(sweepRange(800, 90, true)).toBeCloseTo(800 / 3, 3)
    expect(sweepRange(800, 50, true)).toBeCloseTo(335.24, 2)
    expect(sweepRange(800, 50, false)).toBe(800)
  })

  it('is never elliptic with skill 2, and a quarter shorter with skill 0', () => {
    expect(sweepRange(800, 50, true, 2)).toBe(800)
    expect(sweepRange(800, 0, true, 0)).toBeCloseTo(600, 3)
  })
})

describe('turnHead', () => {
  it('turns the head the short way round, PASO degrees a tick at most (FUN_005b5b80)', () => {
    const v = { ...vision(), turn: 20 }
    v.headTarget = 330
    turnHead(v)
    expect(v.head).toBe(340)
    turnHead(v)
    expect(v.head).toBe(330)
    v.headTarget = 30
    turnHead(v)
    expect(v.head).toBe(350)
  })
})

describe('stepLookout (acLVigilar, the patrol boat)', () => {
  it('turns the head 15° a tick from 0, a whole turn every 24 ticks, with the base range', () => {
    const v = vision()
    v.range = 300
    const lookout = createLookout()
    const heads: number[] = []
    for (let t = 0; t < 25; t++) {
      stepLookout(lookout, v)
      turnHead(v)
      heads.push(v.head)
    }
    expect(LOOKOUT_STEP).toBe(15)
    expect(heads.slice(0, 3)).toEqual([15, 30, 45])
    expect(heads[23]).toBe(0)
    expect(heads[24]).toBe(15)
    expect(v.range).toBe(800)
  })

  /** The boat at the origin, facing south (90°), and what it is told. */
  const boatHost = () => {
    const lost: [string, number[]][] = []
    return { x: 0, y: 0, angle: 90, lost: (id: string, last: number[]) => lost.push([id, last]), lost$: lost }
  }

  it('fixed on an element (MSGA_FIJAR_VISTA): the head turns to it while it is seen', () => {
    const v = vision()
    const lookout = createLookout()
    const host = boatHost()
    fixLookout(lookout, 'COMANDO', [100, 0, 40])
    lookoutSaw(lookout, 'OTRO', [0, 100, 0])
    lookoutSaw(lookout, 'COMANDO', [0, -100, 40])
    v.range = 300
    stepLookout(lookout, v, host)
    // North, from a body facing south: −180, within [−180, 180).
    expect(lookout.angle).toBe(-180)
    expect(v.headTarget).toBe(180)
    expect(v.range).toBe(800)
    expect(lookout.fixed).toMatchObject({ id: 'COMANDO', at: null, last: [0, -100, 40] })
    expect(host.lost$).toEqual([])
  })

  it('not seen in a tick: MSGA_ENEMIGO_PERDIDODEVISTA where it was last, and calm again', () => {
    const v = vision()
    const lookout = createLookout()
    const host = boatHost()
    fixLookout(lookout, 'COMANDO', [100, 0, 40])
    lookoutSaw(lookout, 'COMANDO', [100, 100, 40])
    stepLookout(lookout, v, host)
    expect(lookout.angle).toBe(-45)
    stepLookout(lookout, v, host)
    expect(host.lost$).toEqual([['COMANDO', [100, 100, 40]]])
    expect(lookout.fixed).toBeNull()
    // From where the head was.
    stepLookout(lookout, v, host)
    expect(lookout.angle).toBe(-45 + LOOKOUT_STEP + 360)
  })

  it('MSGA_VIGILAR_ON: calm again, with no loss told', () => {
    const lookout = createLookout()
    const host = boatHost()
    fixLookout(lookout, 'COMANDO', [100, 0, 40])
    lookoutOn(lookout)
    stepLookout(lookout, vision(), host)
    expect(lookout.fixed).toBeNull()
    expect(host.lost$).toEqual([])
  })
})
