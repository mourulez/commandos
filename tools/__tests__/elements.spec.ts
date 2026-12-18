// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { missionPhase, resolveEntities } from '../../src/formats/entities.ts'
import { parseMis } from '../../src/formats/mis.ts'
import { extraAnims, extraSequences } from '../elements.ts'

const entities = (elements: string) =>
  resolveEntities(
    missionPhase(parseMis(`.FASE0000 [ .ELEMENTOS [ ${elements} ] ]`))!,
    () => undefined,
  ).entities

describe('extraAnims', () => {
  it('adds nothing for a mission with no bomb, no death and no AuGarfio', () => {
    expect(extraAnims(entities('[ .CLASS BICHO .TOKEN B .GRAPH [ .ANIM BARRIL ] ]'))).toEqual([])
  })

  it('adds the explosion, the hole and the flames for a bomb, the blood for anyone who dies', () => {
    expect(
      extraAnims(
        entities(
          '[ .CLASS BICHO .TOKEN B .ACCIONES [ [ acBomba [ ] ] ] ]' +
            ' [ .CLASS BICHO .TOKEN S .ACCIONES [ [ AcMuerte [ .CARISMA 999 ] ] ] ]',
        ),
      ),
    ).toEqual(['EXPLOS1', 'BOQUETET', 'EXPLCASA', 'SANGRE'])
  })

  it('adds the explosion, the hole and the flames of what it destroys for a barrel', () => {
    expect(
      extraAnims(entities('[ .CLASS BICHO .TOKEN B .ACCIONES [ [ acBarrilExpl [ ] ] ] ]')),
    ).toEqual(['EXPLOS1', 'BOQUETET', 'EXPLCASA'])
  })

  it('adds the body on the back of a commando with AuGarfio, by its graphic', () => {
    expect(
      extraAnims(
        entities(
          '[ .CLASS BICHOALIADO .TOKEN COMANDO .GRAPH [ .ANIM COMANDO ]' +
            ' .ACCIONES [ [ acMuerte [ ] ] [ AuGarfio [ ] ] ] ]' +
            ' [ .CLASS BICHOALIADO .TOKEN ESPIA .GRAPH [ .ANIM ESPIA ] .ACCIONES [ [ auGarfio [ ] ] ] ]' +
            ' [ .CLASS BICHOALIADO .TOKEN LANCHERO .GRAPH [ .ANIM LANCHIST ] .ACCIONES [ [ acMuerte [ ] ] ] ]',
        ),
      ),
    ).toEqual(['SANGRE', 'MUERTO-C', 'MUERTO', 'MUERT-ED'])
  })

  it("adds the muzzle flash and the dust (only the pistol's) for whoever fires the pistol", () => {
    const shooters = entities(
      '[ .CLASS BICHOALIADO .TOKEN COMANDO .GRAPH [ .ANIM COMANDO ]' +
        ' .ACCIONES [ [ auDisparar [ .ARMAS PISTOLA ] ] ] ]' +
        ' [ .CLASS BICHOALIADO .TOKEN CONDUC .ACCIONES [ [ auDisparar [ .ARMAS [ PISTOLA METRALLETA ] ] ] ] ]',
    )
    expect(extraAnims(shooters)).toEqual(['DISPARO', 'DISPFALL'])
    expect(extraSequences(shooters)).toEqual({ DISPARO: ['DISPAROPISTOLA'], DISPFALL: ['ANDAR'] })
    const others = entities('[ .CLASS BICHO .TOKEN F .ACCIONES [ [ auDisparar [ .ARMAS MIRILLA ] ] ] ]')
    expect(extraAnims(others)).toEqual([])
    expect(extraSequences(others)).toEqual({})
  })
})
