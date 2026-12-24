import { describe, expect, it } from 'vitest'

import { attachedLevel, EFFECTS, HEARING_DISTANCE, PENDING_EFFECTS } from '../effects'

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
      MIRI: { file: 'FRANCO' },
      FUSL: { file: 'FUSIL' },
      MET0: { file: 'METRALL0' },
      MET1: { file: 'AMETRALL' },
      METL: { file: 'METRLANC' },
      ALTO: { file: 'ALTO' },
      ATAK: { file: 'ALTO' },
      DETE: { file: 'DETENIDO' },
      CAFU: { file: 'CARGAFUSI' },
      QIEN: { file: 'QUIENVA' },
      VMUE: { file: 'MUERTO' },
      ALRM: { file: 'VOZALARM' },
      SIRN: { file: 'SIRENA01' },
    })
  })

  it('keeps the rest of the table apart, so that no mission loads them', () => {
    const files = Object.fromEntries(
      Object.entries(PENDING_EFFECTS).map(([code, { file }]) => [code, file]),
    )
    expect(files).toEqual({
      MUER: 'MUERTO',
      DIS1: 'DISPARO1',
      ESPI: 'ESPIA',
      LADR: 'LADRIDO',
      PASO: 'PASOS',
      SOLD: 'SOLDAT',
      PASW: 'PASOSAGU',
      SBAL: 'SOLTARLA',
      ARGH: 'MUERTE',
      TELF: 'TELEFONO',
      ELEC: 'ELECTRO',
      PRES: 'AGUAPRES',
      APEL: 'APAGELEC',
      ELSH: 'ELECSHOK',
      ESCL: 'ESCLUSA',
      HANG: 'HANGAR',
      TREN: 'TREN',
      FTRN: 'FRENADA',
      SMIS: 'SUBMISIL',
      AUGI: 'AUTOGIR1',
      AUG2: 'AUTOGIRO',
      AVIO: 'AVION',
      CLXN: 'BOCINA',
      CLBA: 'BOCIBARC',
      CLTR: 'BOCITREN',
      METT: 'TANQMETR',
      XGRA: 'EXPLOSI',
      TNKS: 'DISPARO5',
      MXPL: 'MEGAEXPL',
      CHOR: 'CHORRO',
      GRIL: 'GRILLOS',
      BIRD: 'PAJARO0',
      MBIR: 'PAJARO1',
      WIND: 'VIENTO',
    })
    // The two tables are the 63 entries of the game's one, each once.
    expect(new Set([...Object.keys(EFFECTS), ...Object.keys(PENDING_EFFECTS)]).size).toBe(63)
    expect(Object.keys(EFFECTS).length + Object.keys(PENDING_EFFECTS).length).toBe(63)
  })

  it('keeps the volume of each pending sound as the original asks for it', () => {
    const { PASW, ...rest } = PENDING_EFFECTS
    expect(PASW?.volume).toBe(0.3)
    for (const { volume } of Object.values(rest)) expect([0.75, undefined]).toContain(volume)
  })

  it('fall linearly to nothing at 800, panned by the offset across', () => {
    expect(attachedLevel(0.75, 0, 0)).toEqual({ volume: 0.75, pan: 0 })
    expect(attachedLevel(0.75, 400, 0)).toEqual({ volume: 0.375, pan: 0.5 })
    expect(attachedLevel(0.75, -300, 400)).toEqual({ volume: 0.75 * (1 - 500 / 800), pan: -0.375 })
    expect(attachedLevel(0.75, HEARING_DISTANCE, 0)).toEqual({ volume: 0, pan: 0 })
  })
})
