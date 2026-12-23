import { describe, expect, it } from 'vitest'

import { attachedLevel, EFFECTS, HEARING_DISTANCE } from '../effects'

describe('attached sounds', () => {
  it("the diver sounds BUZO, the decoy SEGNUELO, the vehicles CAMION, the raft REMADA, the barrel two, the bomb two, what burns four, the trap one, death two, the pistol one, the machine-gun nest one, the patrol boat's turret one, the soldiers' guns and voices, and the alarm its siren", () => {
    expect(EFFECTS).toEqual({
      BUCE: { file: 'BUZO' },
      DCOY: { file: 'SEGNUELO' },
      CAMN: { file: 'CAMION' },
      RABC: { file: 'ESFUERZO' },
      RABS: { file: 'BARRIL' },
      REMA: { file: 'REMADA' },
      TKTK: { file: 'TICTAC' },
      XPLO: { file: 'EXPLOSI' },
      SWCH: { file: 'SWITCH' },
      XCA0: { file: 'OLEAJE' },
      XCA1: { file: 'DERRUMBE' },
      XCA2: { file: 'MEGAEXPL' },
      YAMA: { file: 'LLAMAS' },
      CUCH: { file: 'CUCHI' },
      HERI: { file: 'HERIDO' },
      PIPA: { file: 'PISTOLA' },
      FUSL: { file: 'FUSIL' },
      MET0: { file: 'METRALL0' },
      MET1: { file: 'AMETRALL' },
      METL: { file: 'METRLANC' },
      ALTO: { file: 'ALTO' },
      ATAK: { file: 'ALTO' },
      CAFU: { file: 'CARGAFUSI' },
      QIEN: { file: 'QUIENVA' },
      VMUE: { file: 'MUERTO' },
      ALRM: { file: 'VOZALARM' },
      SIRN: { file: 'SIRENA01' },
    })
  })

  it('fall linearly to nothing at 800, panned by the offset across', () => {
    expect(attachedLevel(0.75, 0, 0)).toEqual({ volume: 0.75, pan: 0 })
    expect(attachedLevel(0.75, 400, 0)).toEqual({ volume: 0.375, pan: 0.5 })
    expect(attachedLevel(0.75, -300, 400)).toEqual({ volume: 0.75 * (1 - 500 / 800), pan: -0.375 })
    expect(attachedLevel(0.75, HEARING_DISTANCE, 0)).toEqual({ volume: 0, pan: 0 })
  })
})
