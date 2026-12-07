// Who drives a character's motor among its actions. In the game every action has a priority (its
// `.CARISMA`), and an action only takes the motor if its priority is at least that of the action
// that has it (FUN_0041cf70, FUN_0041e1c0). See docs/motor/verbos.md.

/** The priorities the MIS gives the commandos' actions (`.CARISMA`). */
export const CHARISMA = {
  /** `acMuerte`. */
  death: 999,
  /** `acUsaHab`: vehicles. */
  vehicle: 300,
  /** The player's verbs, `au*`. */
  player: 200,
  /** `AcDetenido`. */
  detained: 100,
  /** `acPisar`, `acDejarRastro`. */
  footprints: 1,
} as const

/** An action that asks for the motor. Compared by identity. */
export interface MotorClaim {
  readonly name: string
  readonly priority: number
}

/**
 * The motor's owner and the actions waiting for it. A claim of equal or higher priority takes the
 * motor at once; the one it takes it from waits. A lower one waits. When the owner lets go, the
 * highest waiting one takes it (the first to wait among equals). ASSUMPTION: the game's action that
 * loses the motor asks for it again later; here it waits in the queue.
 */
export class MotorArbiter {
  owner: MotorClaim | null = null
  private readonly waiting: MotorClaim[] = []

  /** Asks for the motor. True if `claim` has it now; otherwise it waits. */
  claim(claim: MotorClaim): boolean {
    if (this.owner === claim) return true
    this.dequeue(claim)
    if (this.owner === null || claim.priority >= this.owner.priority) {
      if (this.owner) this.waiting.unshift(this.owner)
      this.owner = claim
      return true
    }
    this.waiting.push(claim)
    return false
  }

  /** The action is over: it lets go of the motor or stops waiting for it. */
  release(claim: MotorClaim): void {
    this.dequeue(claim)
    if (this.owner !== claim) return
    this.owner = null
    let best = -1
    this.waiting.forEach((c, i) => {
      if (best < 0 || c.priority > this.waiting[best]!.priority) best = i
    })
    if (best >= 0) this.owner = this.waiting.splice(best, 1)[0]!
  }

  /** Whether the action is waiting for the motor. */
  isWaiting(claim: MotorClaim): boolean {
    return this.waiting.includes(claim)
  }

  private dequeue(claim: MotorClaim): void {
    const i = this.waiting.indexOf(claim)
    if (i >= 0) this.waiting.splice(i, 1)
  }
}
