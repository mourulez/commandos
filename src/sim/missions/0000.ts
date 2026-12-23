// Mission 1 (MAPA0000, ClassIntendencia00, docs/motor/mision.md §5).

import { announce, finished, type MissionScript } from '../mission'

/**
 * The end is decided when the radio blows up and told when its fire is over: the 1 and the 2 are
 * kept (FUN_0046b640), which turns the evaluation off, so nothing changes them, and come out once
 * the objectives are finished (FUN_0046b710).
 */
export const mission0000: MissionScript = {
  allows(m, code) {
    if (code > 2) return true
    m.held = code
    return false
  },
  tick(m) {
    if (m.held !== null && finished(m.objectives)) announce(m, m.held)
  },
}
