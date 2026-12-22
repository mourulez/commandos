// The members of the World the tests look at by name.

import type { WorldObject } from '../objects'
import type { Puff, Vec3 } from '../shot'
import { makeDust } from './impacts/dust'
import type { Impact } from './impacts/impact'
import { impactRaft } from './impacts/objectImpacts'
import type { Sim } from './internals'

/**
 * Private members of the World that only the tests use (`w['lastMoves']`, `w['makeDust']`…): what
 * they name is in `WorldState` or in a module now, and these take them there. The rules do not go
 * through here.
 */
export abstract class WorldDoors {
  /** The World itself, with its `WorldState`. */
  protected abstract readonly self: Sim

  private get lastMoves(): Sim['moves'] {
    return this.self.moves
  }

  private makeDust(at: Vec3, puff: Puff | null): void {
    makeDust(this.self, at, puff)
  }

  private impactRaft(o: WorldObject, hit: Impact): void {
    impactRaft(this.self, o, hit)
  }
}
