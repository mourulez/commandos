// @vitest-environment node
import { describe, it, expect } from 'vitest'

import {
  carriesAcPisar,
  DEATH_CHARISMA,
  entityBrain,
  entityDeath,
  entityGun,
  entityVision,
  entityWake,
  entityWatch,
  missionPhase,
  parseRoute,
  patrolSoldierPosition,
  resolveEntities,
} from '../entities'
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

  it('splits a patrol into its corporal and NSOLDIERS soldiers in formation (FUN_0046aac0)', () => {
    expect(byToken('PAT#0')).toMatchObject({ position: [100, 200, 0], positionAssumed: false })
    expect(byToken('PAT#0').graphics[0]!.anim).toBe('CABO')
    // Two columns 40 apart, a row 30 along the angle (0): the code puts it towards +x.
    expect(byToken('PAT#1')).toMatchObject({ position: [130, 220, 0], positionAssumed: false })
    expect(byToken('PAT#2')).toMatchObject({ position: [130, 180, 0] })
    expect(byToken('PAT#2').graphics[0]!.anim).toBe('SOLD')
    expect(byToken('PAT#3')).toBeUndefined()
  })

  it('takes the game defaults for a patrol without keys: 4 soldiers, CABO, ALEGABAR, angle 0', () => {
    const { entities } = resolveEntities(
      missionPhase(parseMis('.FASE0000 [ .PATRULLAS [ [ .TOKEN P .XYZ [ 0 0 0 ] ] ] ]'))!,
      () => undefined,
    )
    expect(entities.map((e) => e.token)).toEqual(['P#0', 'P#1', 'P#2', 'P#3', 'P#4'])
    expect(entities[0]).toMatchObject({ angle: 0, angleSource: 'default' })
    expect(entities[0]!.graphics[0]!.anim).toBe('CABO')
    expect(entities[1]!.graphics[0]!.anim).toBe('ALEGABAR')
    // The second row: 60 along, the same two columns.
    expect(entities[3]!.position).toEqual([60, 20, 0])
  })

  it('reads how a patrol fights: the first of a repeated key, and its houses only if they exist', () => {
    const { entities } = resolveEntities(
      missionPhase(
        parseMis(
          '.FASE0000 [ .INTENDENCIAINFO [ .EXITPOINTS [ [ 275 -45 0 ] [ 1121 3855 7 ] ] ] ' +
            '.ELEMENTOS [ [ .TOKEN CARCEL .BICHO [ .CLASS BICHO ] ] ] .PATRULLAS [ ' +
            '[ .TOKEN P .NSOLDIERS 1 .DISPARARCABO PISTOLA .DISPARARCABO FUSIL ' +
            '.DISPARARSOLDADO METRALLETA .NSOLDIERSATTACK 2 .TOLERANCIA 40 .DISTANCIA 150 ' +
            '.TIEMPORECARGA 9 .NONSTOP 1 .NONSTOP 0 .JAIL CARCEL .HOME CARCEL ] ' +
            '[ .TOKEN Q .NSOLDIERS 1 .JAIL carcel .HOME CASA ] ] ]',
        ),
      )!,
      () => undefined,
    )
    const of = (token: string) => entities.find((e) => e.token === token)!
    expect(of('P#1').formation!.combat).toEqual({
      corporalWeapon: 'PISTOLA',
      soldierWeapon: 'METRALLETA',
      soldiersAttack: 2,
      tolerance: 40,
      distance: 150,
      reload: 9,
      nonstop: true,
      jail: 'CARCEL',
      home: 'CARCEL',
      exitPoints: [
        [275, -45, 0],
        [1121, 3855, 7],
      ],
    })
    expect(['P#0', 'P#1'].map((t) => entityGun(of(t)))).toEqual([
      { weapon: 2, reload: 9 },
      { weapon: 1, reload: 9 },
    ])
    // What the reader takes when the keys are missing (FUN_005bec90), and a jail with other case.
    expect(of('Q#0').formation!.combat).toMatchObject({
      corporalWeapon: 'FUSIL',
      soldierWeapon: 'FUSIL',
      soldiersAttack: 5,
      tolerance: 100,
      distance: 200,
      reload: 15,
      nonstop: false,
      jail: null,
      home: null,
    })
    expect(entityGun(of('Q#0'))).toEqual({ weapon: 0, reload: 15 })
  })

  it('names an element after its token and the patrol members TOKEN_0001… (FUN_00570b80)', () => {
    expect(byToken('HEROE').name).toBe('HEROE')
    expect(['PAT#0', 'PAT#1', 'PAT#2'].map((t) => byToken(t).name)).toEqual([
      'PAT_0001',
      'PAT_0002',
      'PAT_0003',
    ])
  })

  it('keeps counting a prefix across patrols, and names a patrol without token by its letter', () => {
    const { entities } = resolveEntities(
      missionPhase(
        parseMis(
          '.FASE0000 [ .PATRULLAS [ [ .TOKEN P .NSOLDIERS 1 ] [ .NSOLDIERS 1 ] ' +
            '[ .TOKEN P .NSOLDIERS 1 ] ] ]',
        ),
      )!,
      () => undefined,
    )
    expect(entities.map((e) => e.name)).toEqual([
      'P_0001',
      'P_0002',
      'PATRULLA(B)_0001',
      'PATRULLA(B)_0002',
      'P_0003',
      'P_0004',
    ])
  })

  it('keeps 31 characters of a name, as the game does', () => {
    const long = 'A'.repeat(40)
    const { entities } = resolveEntities(
      missionPhase(parseMis(`.FASE0000 [ .ELEMENTOS [ [ .CLASS BICHO .TOKEN ${long} ] ] ]`))!,
      () => undefined,
    )
    expect(entities[0]!.token).toBe(long)
    expect(entities[0]!.name).toBe('A'.repeat(31))
  })

  it('knows who carries AcPisar: an element if it says so, every patrol member', () => {
    const { entities } = resolveEntities(
      missionPhase(
        parseMis(
          '.FASE0000 [ .ELEMENTOS [ [ .CLASS BICHO .TOKEN S .ACCIONES [ [ acPisar [ .CARISMA 1 ] ] ] ]' +
            ' [ .CLASS BICHO .TOKEN G .ACCIONES [ [ acMetrallero [ ] ] ] ] ]' +
            ' .PATRULLAS [ [ .TOKEN P .NSOLDIERS 1 ] ] ]',
        ),
      )!,
      () => undefined,
    )
    expect(entities.map((e) => [e.token, carriesAcPisar(e)])).toEqual([
      ['S', true],
      ['G', false],
      ['P#0', true],
      ['P#1', true],
    ])
  })

  it('knows who carries acMuerte, with its .CARISMA: an element if it says so, every patrol member', () => {
    const { entities } = resolveEntities(
      missionPhase(
        parseMis(
          '.FASE0000 [ .ELEMENTOS [ [ .CLASS BICHO .TOKEN S .ACCIONES [ [ AcMuerte [ .CARISMA 600 ] ] ] ]' +
            ' [ .CLASS BICHO .TOKEN T .ACCIONES [ [ acMuerte [ ] ] ] ]' +
            ' [ .CLASS BICHO .TOKEN L .ACCIONES [ [ acLVigilar [ ] ] ] ] ]' +
            ' .PATRULLAS [ [ .TOKEN P .NSOLDIERS 1 ] ] ]',
        ),
      )!,
      () => undefined,
    )
    expect(entities.map((e) => [e.token, entityDeath(e)])).toEqual([
      ['S', { charisma: 600 }],
      ['T', { charisma: DEATH_CHARISMA }],
      ['L', null],
      ['P#0', { charisma: DEATH_CHARISMA }],
      ['P#1', { charisma: DEATH_CHARISMA }],
    ])
  })

  it("reads Vista01: twice .MOD as range, the game's defaults for missing keys", () => {
    const { entities } = resolveEntities(
      missionPhase(
        parseMis(
          '.FASE0000 [ .ELEMENTOS [' +
            ' [ .CLASS BICHO .TOKEN D .ORGANOS [ .VISTA [ Vista01 [ ] ] .OIDO [ Oido01 [ ] ] ] ]' +
            ' [ .CLASS BICHO .TOKEN A .ORGANOS [ .VISTA [ Vista01 [ .MOD 320 .ANG 40 .CABEZA 15 ] ] ] ]' +
            ' [ .CLASS BICHO .TOKEN M .ORGANOS [ .VISTA [ Vista01 [ .MOD $Vision .ANG 40 ] ] ] ]' +
            ' [ .CLASS BICHO .TOKEN T .ORGANOS [ .VISTA [ Vista02 [ ] ] ] ]' +
            ' [ .CLASS BICHOALIADO .TOKEN C .ORGANOS [ .MOTOR [ MotorAliado [ ] ] ] ] ]' +
            ' .PATRULLAS [ [ .TOKEN P .NSOLDIERS 1 ] ] ]',
        ),
      )!,
      () => undefined,
    )
    const vision = Object.fromEntries(entities.map((e) => [e.token, entityVision(e)]))
    const defaults = { organ: 'Vista01', range: 800, aperture: 70, head: 0, height: 150, step: 90 }
    expect(vision.D).toEqual(defaults)
    expect(vision.A).toEqual({ ...defaults, range: 640, aperture: 40, head: 15 })
    expect(vision.M).toEqual({ ...defaults, aperture: 40 })
    expect(vision.T).toBeNull()
    expect(vision.C).toBeNull()
    // FUN_004672f0 gives every patrol member a Vista01 with no keys.
    expect(vision['P#0']).toEqual(defaults)
    expect(vision['P#1']).toEqual(defaults)
  })

  it('reads AcVigilar: defaults for missing keys, 0 for an unfilled $Name, the patrol VIGILARDEF', () => {
    const { entities } = resolveEntities(
      missionPhase(
        parseMis(
          '.FASE0000 [ .ELEMENTOS [' +
            ' [ .CLASS BICHO .TOKEN S .ACCIONES [ [ AcVigilar [ .CARISMA 400 .ANGBARRIDO $AngBarrido ] ] ] ]' +
            ' [ .CLASS BICHO .TOKEN G .ACCIONES [ [ AcVigilar [ .CARISMA 300 .ANGBARRIDO 60 .VISTAELIPTICA 0 ] ] ] ]' +
            ' [ .CLASS BICHO .TOKEN N .ACCIONES [ [ AcBap2 [ ] ] ] ] ]' +
            ' .PATRULLAS [ [ .TOKEN P .NSOLDIERS 1 .VIGILARDEF [ .ANGBARRIDO 50 .DEMORA 50 ] ]' +
            ' [ .TOKEN Q .NSOLDIERS 0 ] ] ]',
        ),
      )!,
      () => undefined,
    )
    const watch = Object.fromEntries(entities.map((e) => [e.token, entityWatch(e)]))
    expect(watch.S).toEqual({ sweep: 0, period: 100, elliptic: true, charisma: 400 })
    expect(watch.G).toEqual({ sweep: 60, period: 100, elliptic: false, charisma: 300 })
    expect(watch.N).toBeNull()
    expect(watch['P#0']).toEqual({ sweep: 50, period: 50, elliptic: true, charisma: 400 })
    expect(watch['P#1']).toEqual({ sweep: 50, period: 50, elliptic: true, charisma: 400 })
    expect(watch['Q#0']).toEqual({ sweep: 50, period: 100, elliptic: true, charisma: 400 })
    // AcBap2 without `.CARISMA`: the macros' 600.
    const n = entities.find((e) => e.token === 'N')!
    expect(entityBrain(n)).toEqual({ kind: 'bap2', nerv: 1, charisma: 600 })
  })

  it("reads AcPSTail: decimals like 1.0, and the game's default text for missing keys", () => {
    const { entities } = resolveEntities(
      missionPhase(
        parseMis(
          '.FASE0000 [ .ELEMENTOS [' +
            ' [ .CLASS BICHO .TOKEN B .ACCIONES [ [ AcPSTail [ .NPARTICLES 800' +
            ' .FIXEDANGLES [ [ -15 15 40 ] [ 15 45 45.5 ] ]' +
            ' .MANGUERAS [ [ .POS [ -35 30 ] .WIDTH 3 .FORCEMOD 1.0 .FORCEANG -135.0' +
            ' .COLOR [ 0 127 127 ] ] ] .PARTICLELIFE 30 ] ] ] ]' +
            ' [ .CLASS BICHO .TOKEN D .ACCIONES [ [ AcPSTail [ .CARISMA 200 ] ] ] ]' +
            ' [ .CLASS BICHO .TOKEN N ] ] ]',
        ),
      )!,
      () => undefined,
    )
    const wake = Object.fromEntries(entities.map((e) => [e.token, entityWake(e)]))
    expect(wake.B).toEqual({
      particles: 800,
      life: 30,
      fixedAngles: [
        [-15, 15, 40],
        [15, 45, 45.5],
      ],
      hoses: [{ x: -35, y: 30, forceMod: 1, forceAngle: -135, color: [0, 127, 127] }],
    })
    expect(wake.D).toMatchObject({ particles: 1000, life: null })
    expect(wake.D!.fixedAngles).toHaveLength(24)
    expect(wake.D!.fixedAngles[0]).toEqual([-8, 7, 0])
    expect(wake.D!.hoses).toEqual([
      { x: -30, y: 3, forceMod: 1, forceAngle: 120, color: [0, 63, 63] },
      { x: -30, y: -3, forceMod: 1, forceAngle: -120, color: [0, 63, 63] },
      { x: 30, y: 0, forceMod: 1, forceAngle: 115, color: [0, 127, 127] },
    ])
    expect(wake.N).toBeNull()
  })

  it('turns the formation with the angle as the code does', () => {
    const [x, y] = patrolSoldierPosition([0, 0, 0], 90, 0, 2, 40, 30)
    expect(x).toBeCloseTo(20)
    expect(y).toBeCloseTo(-30)
  })
})

describe('parseRoute', () => {
  const route = (text: string) => parseRoute(parseMis(text) as never)

  it('reads the points with their wait, angle and leg speed', () => {
    const r = route(
      '.NOMBRE R1 .TIPORUTA PINGPONG .VEL 2 .RUTA [ [ .XYZ [ 1 2 0 ] ] ' +
        '[ .XYZ [ 3 4 0 ] .ESPERA 125 .ANGULO 30 .VELOCIDADTRAMO 1 ] ]',
    )
    expect(r).toEqual({
      name: 'R1',
      type: 'PINGPONG',
      speed: 2,
      points: [
        { position: [1, 2, 0], wait: 0, angle: 0, speed: 2 },
        { position: [3, 4, 0], wait: 125, angle: 30, speed: 1 },
      ],
    })
  })

  it('takes 1.5 for a missing or empty .VEL, and any unknown type as PINGPONG', () => {
    expect(route('.TIPORUTA LOOP .VEL [ ] .RUTA [ ]')).toMatchObject({ type: 'LOOP', speed: 1.5 })
    expect(route('.TIPORUTA IDA .RUTA [ ]')).toMatchObject({ type: 'PINGPONG', speed: 1.5 })
    expect(route('.TIPORUTA stopped .RUTA [ ]').type).toBe('STOPPED')
  })
})
