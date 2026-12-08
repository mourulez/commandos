import { describe, expect, it } from 'vitest'

import { attachedLevel, EFFECTS, HEARING_DISTANCE } from '../effects'

describe('attached sounds', () => {
  it('the diver sounds BUZO at 0.75', () => {
    expect(EFFECTS.BUCE).toEqual({ file: 'BUZO', volume: 0.75 })
  })

  it('the decoy, while it is on, sounds SEGNUELO at 0.75', () => {
    expect(EFFECTS.DCOY).toEqual({ file: 'SEGNUELO', volume: 0.75 })
  })

  it('fall linearly to nothing at 800, panned by the offset across', () => {
    expect(attachedLevel(0.75, 0, 0)).toEqual({ volume: 0.75, pan: 0 })
    expect(attachedLevel(0.75, 400, 0)).toEqual({ volume: 0.375, pan: 0.5 })
    expect(attachedLevel(0.75, -300, 400)).toEqual({ volume: 0.75 * (1 - 500 / 800), pan: -0.375 })
    expect(attachedLevel(0.75, HEARING_DISTANCE, 0)).toEqual({ volume: 0, pan: 0 })
  })
})
