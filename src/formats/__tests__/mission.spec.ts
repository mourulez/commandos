import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { parseMis } from '../mis'
import { DEFAULT_PAR_TICKS, resolveMissionGoals } from '../mission'

const goals = (info: string) =>
  resolveMissionGoals(parseMis(`.FASE0007 [ .INTENDENCIA 7 ${info} ]`))
const silent = (name: string) => ({ name, sound: null, volume: 0, at: null })

describe('resolveMissionGoals', () => {
  it('without .INTENDENCIAINFO asks for nothing, and measures the time against 3000 ticks', () => {
    expect(goals('')).toEqual({
      script: 7,
      objectives: [],
      vehicles: [],
      exit: null,
      parTicks: DEFAULT_PAR_TICKS,
    })
    expect(DEFAULT_PAR_TICKS).toBe(3000)
  })

  it('reads the sound of an objective, its volume and its place', () => {
    const [a, b, c, d] = goals(`.INTENDENCIAINFO [ .OBJETIVOS [
      [ .OBJETIVO A .SOUNDID XPLO .VOLUMEN 0.5 .POSICION [ 10 20 0 ] ]
      [ .OBJETIVO B .SOUNDID TOOLONG .POSICION [ 0 0 0 ] ]
      [ .OBJETIVO C .POSICION [ 10 20 ] ]
      [ .VOLUMEN 1 ]
      [ .OBJETIVO D ] ] ]`).objectives
    expect(a).toEqual({ name: 'A', sound: 'XPLO', volume: 0.5, at: [10, 20, 0] })
    expect([b, c, d]).toEqual(['B', 'C', 'D'].map(silent))
  })

  it('takes one vehicle or a list, and only a whole point to escape through', () => {
    const one = goals('.INTENDENCIAINFO [ .VEHICULOHUIDA CAMION .PUNTOHUIDA [ 5 -6 ] ]')
    expect(one).toMatchObject({ vehicles: ['CAMION'], exit: [5, -6] })
    const more = goals('.INTENDENCIAINFO [ .VEHICULOHUIDA [ CAMION BALSA ] .PUNTOHUIDA [ 5 ] ]')
    expect(more).toMatchObject({ vehicles: ['CAMION', 'BALSA'], exit: null })
  })

  it('takes the first of two .INTENDENCIAINFO', () => {
    const { vehicles, parTicks } = goals(
      `.INTENDENCIAINFO [ .VEHICULOHUIDA KUBE .PUNTUACIONES [ .PAR_TICKS 20122 ] ]
       .INTENDENCIAINFO [ .EXITPOINTS [ [ 1 2 0 ] ] ]`,
    )
    expect([vehicles, parTicks]).toEqual([['KUBE'], 20122])
  })
})

/** docs/motor/mision.md §7: the objectives, the vehicle, the point and `PAR_TICKS` of each map. */
const CAMPAIGN: Record<string, [string, string, [number, number] | null, number]> = {
  '0000': ['RADIOEXP', '', null, 3100],
  '0001': ['DEPOSITO', 'CAMION', [1814, 1781], 6980],
  '0002': ['CUARTEL', 'LANCHA', null, 15100],
  '0003': ['', 'CAMIONHUIDA', null, 9103],
  '0004': ['STUKA01 STUKA02 CASA01', 'JUNKER', null, 10000],
  '0005': ['AGUJEROPROA DEPOSITOS', 'BALSA', [81, 4008], 22420],
  '0006': ['RADAR', 'AUTOGIRO', null, 5517],
  '0007': ['EXPL_LEOP1', 'VOLQUETE', null, 11200],
  '0008': [
    'PLATAIZQ PLATADER DEPAGUA BARR1 BARR2 BARR3 BARR4 BARR5 BARR6',
    'CAMIALI',
    null,
    23000,
  ],
  '0009': ['POL RADAR CASA04 ALMACEN CAN', 'CAMION_HUIDA', null, 5921],
  '0010': ['INGENIERO1 INGENIERO2 INGENIERO3 INGENIERO4', 'CAMION', null, 11000],
  '0011': ['BOQUETE_PUENTE BOQUETE1_PUENTE BOQUETE2_PUENTE', 'CAMION', [2969, 3313], 14600],
  '0012': ['', 'CAMIONALIADO', null, 27400],
  '0013': ['', 'KUBE', null, 20122],
  '0015': ['TORRE1 TORRE2 TORRE3 TORRE4', 'TANQUETA', [25, 980], 19200],
  '0016': ['GENERAL COMANDANCIA', 'CAMION_HUIDA', [377, 102], 24000],
  '0017': ['MISIL01 MISIL02 MISIL03', 'BARCA', [3000, -22], 22400],
  '0018': ['EXPL_SUB1 EXPL_SUB2', 'BALSA', [3113, 3952], 11715],
  '0019': ['CANON01 CANON02 CANON03 CANON04', 'BARCA', [2758, 4331], 31000],
  '0020': ['V2_A V2_B COMANDANCIA', 'TANQUE_ALIADO', [397, 3539], 25300],
}
const folder = join(process.env.COMMANDOS_ORIGINAL ?? '', 'DATOS', 'MISIONES')

describe.runIf(process.env.COMMANDOS_ORIGINAL && existsSync(folder))(
  "the original's missions",
  () => {
    it.each(Object.entries(CAMPAIGN))('MAPA%s', (id, [objectives, vehicles, exit, parTicks]) => {
      const tree = parseMis(readFileSync(join(folder, `MAPA${id}.MIS`), 'latin1'))
      const names = (list: string) => (list === '' ? [] : list.split(' '))
      expect(resolveMissionGoals(tree)).toEqual({
        script: Number(id),
        objectives: names(objectives).map(silent),
        vehicles: names(vehicles),
        exit,
        parTicks,
      })
    })
  },
)
