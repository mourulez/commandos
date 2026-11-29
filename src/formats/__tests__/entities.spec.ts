// @vitest-environment node
import { describe, it, expect } from 'vitest'

import { missionPhase, PATROL_SPACING, resolveEntities } from '../entities'
import { parseMac } from '../mac'
import { parseMis } from '../mis'

const MIS = `.FASE0000 [
  .PATRULLAS [
    [ .NSOLDIERS 2 .TOKEN PAT .XYZ [ 100 200 0 ] .ANGULO 0 .ANIMCABO CABO .ANIMSOLDADO SOLD ]
  ]
  .ELEMENTOS [
    [ .CLASS BICHOALIADO .TOKEN HEROE .XYZ [ 1 2 0 ] .ANGULO 135
      .VOLCOLISION [ CILINDRO [ .R 12 .H 40 ] ]
      .GRAPH [ .ANIM COMANDO ]
      .ELEMENTOS [ [ .CLASS MACRO .MACRO SEGNUELO .TOKEN SEG ] ] ]
    [ .CLASS MACRO .MACRO NIDO .TOKEN NIDO1 .XYZ [ 80 596 0 ] .Angulo -60 ]
    [ .CLASS MACRO .MACRO NOEXISTE .TOKEN X ]
  ]
]`

const MACROS: Record<string, string> = {
  SEGNUELO: '.GRAPH [ .ANIM SEGNUELO ]',
  NIDO: `.VARIABLES [ CAngulo.0 ]
    .ANGULO $Angulo
    .VOLCOLISION [ POLY [ .H 41 .VERT [ [ 70 30 ] [ -90 30 ] ] ] ]
    .GRAPH [ .ANIM METRALLA ]
    .ACCIONES [ [ AcNidoMetralleta [ .CARISMA 100 ] ] ]
    .ELEMENTOS [ [ .CLASS BICHO .TOKEN ART .GRAPH [ .ANIM CABO ] ] ]`,
}

describe('resolveEntities', () => {
  const phase = missionPhase(parseMis(MIS))!
  const result = resolveEntities(phase, (name) =>
    MACROS[name] ? parseMac(MACROS[name]) : undefined,
  )
  const byToken = (t: string) => result.entities.find((e) => e.token === t)!

  it('reports missing macros', () => {
    expect(result.missingMacros).toEqual(['NOEXISTE'])
  })

  it('reads position, angle, collision and graphics', () => {
    expect(byToken('HEROE')).toMatchObject({
      class: 'BICHOALIADO',
      position: [1, 2, 0],
      angle: 135,
      collisionRadius: 12,
      graphics: [{ anim: 'COMANDO', pose: ['REPOSO'], sequence: null }],
    })
    expect(byToken('NIDO1')).toMatchObject({
      macro: 'NIDO',
      angle: -60,
      collision: {
        kind: 'poly',
        h: 41,
        vertices: [
          [70, 30],
          [-90, 30],
        ],
      },
      collisionRadius: 10,
    })
  })

  it('places children: carried inside characters, at the parent inside objects', () => {
    expect(byToken('SEG')).toMatchObject({ parent: 'HEROE', carried: true, position: null })
    expect(byToken('ART')).toMatchObject({
      parent: 'NIDO1',
      carried: false,
      position: [80, 596, 0],
      angle: -60,
      angleSource: 'parent',
      graphics: [{ anim: 'CABO', pose: ['CANONERO', 'REPOSO'] }],
    })
  })

  it('splits a patrol into a leader and soldiers in a row behind (assumed)', () => {
    expect(byToken('PAT#0')).toMatchObject({ position: [100, 200, 0], positionAssumed: false })
    expect(byToken('PAT#0').graphics[0]!.anim).toBe('CABO')
    expect(byToken('PAT#1')).toMatchObject({
      position: [100 - PATROL_SPACING, 200, 0],
      positionAssumed: true,
    })
    expect(byToken('PAT#1').graphics[0]!.anim).toBe('SOLD')
  })
})
