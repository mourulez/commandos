// @vitest-environment node
import { describe, it, expect } from 'vitest'

import { expandMacro, parseMac, parseMacVariable } from '../mac'
import { misGet, parseMis } from '../mis'

// Shaped like NIDOMET.MAC and BAP2.MAC.
const TEMPLATE = `# comment
.VARIABLES [ CAngulo.0 TTokenArtillero Ggrafico.CABO AAcPatrulla XAccionSecundaria ]
.CLASS BICHO
.BANDO ALEMAN
.ANGULO $Angulo
.GRAPH [ .ANIM $Grafico ]
.ACCIONES [
  [ AcMuerte [ .CARISMA 999 ] ]
  [ $AccionSecundaria [ .CARISMA 600 ] ]
  [ $AcPatrulla [ .CARISMA 200 ] ]
]
.ENTRADA $XYZ
.ELEMENTOS [ [ .TOKEN $TokenArtillero ] ]
`

describe('parseMacVariable', () => {
  it('splits type letter, name and default', () => {
    expect(parseMacVariable('GGrafico.ALEMAN2')).toEqual({
      raw: 'GGrafico.ALEMAN2',
      type: 'G',
      name: 'Grafico',
      defaultValue: 'ALEMAN2',
    })
    expect(parseMacVariable('CAngulo.0').defaultValue).toBe(0)
    expect(parseMacVariable('TTokenArtillero').defaultValue).toBeNull()
  })
})

describe('parseMac', () => {
  it('takes .VARIABLES out of the body', () => {
    const mac = parseMac(TEMPLATE)
    expect(mac.variables.map((v) => v.name)).toEqual([
      'Angulo',
      'TokenArtillero',
      'grafico',
      'AcPatrulla',
      'AccionSecundaria',
    ])
    expect(misGet(mac.body, 'VARIABLES')).toBeUndefined()
    expect(misGet(mac.body, 'BANDO')).toBe('ALEMAN')
  })
})

describe('expandMacro', () => {
  const mac = parseMac(TEMPLATE)

  it('fills variables from the entry (any case) and falls back to defaults', () => {
    const entry = parseMis(
      '.CLASS MACRO .MACRO X .TOKEN NIDO .XYZ [ 80 596 0 ] .angulo -60 .TokenArtillero ART',
    )
    const { tree, unresolved } = expandMacro(mac, entry)
    expect(misGet(tree, 'ANGULO')).toBe(-60)
    // `Ggrafico` is declared lower case and used as `$Grafico`: names do not distinguish case.
    expect(misGet(tree, 'GRAPH')).toEqual([{ key: 'ANIM', value: 'CABO' }])
    // `$XYZ` is not declared: it comes straight from the entry's key.
    expect(misGet(tree, 'ENTRADA')).toEqual([80, 596, 0])
    expect(misGet(tree, 'ELEMENTOS')).toEqual([[{ key: 'TOKEN', value: 'ART' }]])
    expect(unresolved).toEqual(['$AcPatrulla', '$AccionSecundaria'])
  })

  it('merges the entry: same key replaces, new keys are added, variable keys are consumed', () => {
    const entry = parseMis('.CLASS MACRO .MACRO X .TOKEN T .BANDO NEUTRAL .Angulo 30 .MASA 5')
    const { tree } = expandMacro(mac, entry)
    expect(misGet(tree, 'BANDO')).toBe('NEUTRAL')
    expect(misGet(tree, 'MASA')).toBe(5)
    expect(misGet(tree, 'TOKEN')).toBe('T')
    // The template's class is kept; MACRO only marks the entry as a macro.
    expect(misGet(tree, 'CLASS')).toBe('BICHO')
    // `.Angulo` filled `$Angulo` and is not added again as a key of its own.
    expect(tree.filter((i) => typeof i === 'object' && 'key' in i && i.key === 'Angulo')).toEqual(
      [],
    )
  })

  it('splices an action given as a list into the list that holds the placeholder', () => {
    const entry = parseMis(
      '.CLASS MACRO .AcPatrulla [ acPatrulla [ .VEL 2 ] ] .AccionSecundaria AcHuir',
    )
    const actions = misGet(expandMacro(mac, entry).tree, 'ACCIONES') as unknown[]
    expect(actions[1]).toEqual(['AcHuir', [{ key: 'CARISMA', value: 600 }]])
    expect(actions[2]).toEqual([
      'acPatrulla',
      [{ key: 'VEL', value: 2 }],
      [{ key: 'CARISMA', value: 200 }],
    ])
  })
})
