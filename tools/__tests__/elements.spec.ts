// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { missionPhase, resolveEntities } from '../../src/formats/entities.ts'
import { parseMis } from '../../src/formats/mis.ts'
import { extraAnims } from '../elements.ts'

const entities = (elements: string) =>
  resolveEntities(
    missionPhase(parseMis(`.FASE0000 [ .ELEMENTOS [ ${elements} ] ]`))!,
    () => undefined,
  ).entities

describe('extraAnims', () => {
  it('adds nothing for a mission with no bomb, no death and no AuGarfio', () => {
    expect(extraAnims(entities('[ .CLASS BICHO .TOKEN B .GRAPH [ .ANIM BARRIL ] ]'))).toEqual([])
  })

  it("adds the explosion and the hole for a bomb, the blood for anyone who dies", () => {
    expect(
      extraAnims(
        entities(
          '[ .CLASS BICHO .TOKEN B .ACCIONES [ [ acBomba [ ] ] ] ]' +
            ' [ .CLASS BICHO .TOKEN S .ACCIONES [ [ AcMuerte [ .CARISMA 999 ] ] ] ]',
        ),
      ),
    ).toEqual(['EXPLOS1', 'BOQUETET', 'SANGRE'])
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
})
