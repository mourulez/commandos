// A burst of bullets fanned out over an arc (the object at `ClassAUDisparar+0x108` and at
// `ClassAcTorreta+0xa8`, docs/motor/disparo.md «La ráfaga»): the commando's submachine gun and the
// patrol boat's turret arm it (FUN_005cfdf0, FUN_005d0250 at an element) and it lets out a bullet
// a tick (FUN_005d4100). Pure: who fires it resolves each bullet.

import { nextRandom } from './footprints'
import type { Vec3 } from './shot'

/**
 * How many bullets are left (`+0x20`) of how many (`+0x1c`), the vector from the shooter to the
 * next one's end (`+0x08`, `+0x0c`) and its height (`+0x10`), what it turns between bullets
 * (`+0x14`, `+0x18`: its sine and cosine, as degrees here), what the target moved in the last tick
 * (`+0x30`, `+0x34`) and the jitter's random numbers (`+4`).
 */
export interface Burst {
  left: number
  readonly rounds: number
  offset: [number, number]
  readonly z: number
  readonly step: number
  readonly velocity: readonly [number, number]
  seed: number
}

/**
 * Arms the burst (FUN_005cfdf0(point, spread, n, dz); FUN_005d0250 at an element adds what it
 * moved in its last tick, `moved`): `n & ~2 | 1` bullets (5 → 5, 10 → 9), the vector from the
 * shooter to the point in the plane turned by −spread/2, turning spread/(bullets − 1) after each
 * bullet (none with one), at the point's height. `seed`: its random numbers (the shooter's
 * generator, FUN_005c08f0, seeded with `bicho+0x14`).
 */
export function armBurst(
  from: { readonly x: number; readonly y: number },
  aim: Vec3,
  spread: number,
  n: number,
  moved: readonly [number, number],
  seed: number,
): Burst {
  const rounds = (n & ~2) | 1
  const a = (-spread / 2) * (Math.PI / 180)
  const dx = aim[0] - from.x
  const dy = aim[1] - from.y
  return {
    left: rounds,
    rounds,
    offset: [dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a)],
    z: aim[2],
    step: rounds > 1 ? spread / (rounds - 1) : 0,
    velocity: [moved[0], moved[1]],
    seed,
  }
}

/**
 * One tick of the burst (FUN_005d4100): the vector follows the target's move; one bullet (`+0x24`
 * = 0, every tick) to the shooter's place + the vector + a jitter of `(rand() & 7) − 4` in x and
 * then in y (none for the middle one, when `(n + 1) >> 1` are left), at the point's height; one
 * less, and the vector turns. Its end, and whether bullets are left after it (0 from FUN_005d4100:
 * the burst is over, its sound stops).
 */
export function burstBullet(
  b: Burst,
  from: { readonly x: number; readonly y: number },
): { end: Vec3; more: boolean } {
  b.offset[0] += b.velocity[0]
  b.offset[1] += b.velocity[1]
  let jx = 0
  let jy = 0
  if (b.left !== (b.rounds + 1) >> 1) {
    let r: number
    ;[r, b.seed] = nextRandom(b.seed)
    jx = (r & 7) - 4
    ;[r, b.seed] = nextRandom(b.seed)
    jy = (r & 7) - 4
  }
  const end: Vec3 = [from.x + b.offset[0] + jx, from.y + b.offset[1] + jy, b.z]
  b.left--
  const a = b.step * (Math.PI / 180)
  const [ox, oy] = b.offset
  b.offset = [ox * Math.cos(a) - oy * Math.sin(a), ox * Math.sin(a) + oy * Math.cos(a)]
  return { end, more: b.left > 0 }
}
