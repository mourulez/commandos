// What a verb does: the methods of its action that the running of the verbs calls (running.ts).
// Only types.

import type { VerbAction, VerbTarget } from '../../verbAction'
import type { Sim } from '../internals'
import type { Unit } from '../unit'

/**
 * A verb with something of its own to do. Its module exports it, next to its rules, and running.ts
 * has the table of which verb is whose (`MECHANICS`): a new verb is a new module and its line
 * there.
 */
export interface VerbMechanic {
  /**
   * The action starts (method 12), aimed at `action.target` if it is at anything. It may end there
   * and then (`endVerbAction`): then the verb never runs.
   */
  start(w: Sim, u: Unit, action: VerbAction): void
  /** One tick of it (method 3). Returns whether it is over. */
  step(w: Sim, u: Unit, action: VerbAction): boolean
  /** Whether it lets itself be cancelled now (method 10). Without it, always. */
  cancellable?(action: VerbAction): boolean
  /**
   * What it leaves undone or puts away when it is cancelled (method 13), before it ends. Without
   * it, nothing cancels it: it is left alone, and goes on.
   */
  cancel?(w: Sim, u: Unit, action: VerbAction): void
  /** The verb again, aimed, while it runs (its method 4). Without it, it is as any other verb. */
  aim?(w: Sim, u: Unit, action: VerbAction, target: VerbTarget): void
  /** Aimed at `target`, it was over as soon as it started: what the tap does instead. */
  missed?(w: Sim, u: Unit, target: VerbTarget): void
}
