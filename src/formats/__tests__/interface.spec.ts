// @vitest-environment node
import { describe, it, expect } from 'vitest'

import entitiesFile from '@assets/missions/0000/entities.json'
import mapa0000 from '@assets/missions/0000/interface.json'
import { parseActions, type EntitiesFile } from '../entities'
import { commandoLoadout, resolveInterface, type MissionInterface } from '../interface'
import { misGet, parseMis, type MisList } from '../mis'

/** The shapes of MAPA0002 (a multiple interface with verbs) and MAPA0004 (`.ACCION`). */
const MIS = `.FASE0004 [
  .INTERFACE [
    .SUBINTERFACES [
      [ SUBINTERFACEMULTIPLE [ .TOKEN MULTIPLE
          .ITEMS [ [ .TOKEN IT_PISTOLA .CURSOR IDC_PISTOLA ] [ .TOKEN IT_MANO .CURSOR IDC_MANO ] ]
          .ELEMUSABLES [ JUNKER TANQUE_AL ALBERGUE01 ] ] ]
      [ SUBINTERFACEALIADO [ .TOKEN ARTIFIC .CARETO CARA0000.RLE
          .ITEMS [ [ .TOKEN IT_PISTOLA ] [ .TOKEN IT_GRANADA ] [ .TOKEN IT_MANO ] ] ] ]
      [ SUBINTERFACEALIADO [ .TOKEN PILOTO .CARETO CARA0006.RLE
          .ITEMS [ [ .TOKEN IT_MANO ] [ .TOKEN IT_PISTOLA .ACCION AUQUIETO .DISPONIBLE NO ] ] ] ]
    ]
    .INFOCARAS [ [ CARA [ .TOKEN ARTIFIC ] ] [ CARA [ .TOKEN PILOTO ] ] ]
  ]
]`

/** The `.FASExxxx` block of a MIS text. */
const phase = (text: string) => (parseMis(text)[0] as { value: MisList }).value

describe('resolveInterface', () => {
  const iface = resolveInterface(phase(MIS))

  it('reads each ally interface: its verbs in the MIS order, with DISPONIBLE, ACCION and CURSOR', () => {
    expect(iface.allies.map((a) => a.token)).toEqual(['ARTIFIC', 'PILOTO'])
    expect(iface.allies[0]!.face).toBe('CARA0000.RLE')
    expect(iface.allies[0]!.items.map((i) => i.token)).toEqual([
      'IT_PISTOLA',
      'IT_GRANADA',
      'IT_MANO',
    ])
    expect(iface.allies[1]!.items).toEqual([
      { token: 'IT_MANO', available: true, action: null, cursor: null },
      { token: 'IT_PISTOLA', available: false, action: 'AUQUIETO', cursor: null },
    ])
  })

  it('reads the multiple interface: its verbs and the elements it acts on', () => {
    expect(iface.multiple).toEqual({
      items: [
        { token: 'IT_PISTOLA', available: true, action: null, cursor: 'IDC_PISTOLA' },
        { token: 'IT_MANO', available: true, action: null, cursor: 'IDC_MANO' },
      ],
      usable: ['JUNKER', 'TANQUE_AL', 'ALBERGUE01'],
    })
  })

  it('reads the order of the faces', () => {
    expect(iface.faces).toEqual(['ARTIFIC', 'PILOTO'])
  })

  it('is empty for a mission with no interface', () => {
    expect(resolveInterface(phase('.FASE0000 [ ]'))).toEqual({
      allies: [],
      multiple: null,
      faces: [],
    })
  })

  it("reads MAPA0000's: the three commandos, the hidden switches and raft", () => {
    const data = mapa0000 as MissionInterface
    expect(data.faces).toEqual(['COMANDO', 'LANCHERO', 'CONDUC'])
    const items = (token: string) =>
      data.allies
        .find((a) => a.token === token)!
        .items.map((i) => `${i.token.replace('IT_', '')}${i.available ? '' : ' (no)'}`)
    expect(items('COMANDO')).toEqual([
      'PISTOLA',
      'CUCHILLO',
      'MANO',
      'SEGNUELO',
      'ACTSENUELOOFF (no)',
      'ACTSENUELOON (no)',
      'CAMUFLARSE',
    ])
    expect(items('LANCHERO')).toEqual([
      'CUCHILLO',
      'PISTOLA',
      'BALSA (no)',
      'MANO',
      'TRAJEBUZO',
      'ARPON',
    ])
    expect(items('CONDUC')).toEqual(['PISTOLA', 'MANO', 'BOTIQUIN', 'METRALLETA'])
    expect(data.multiple).toEqual({
      items: [],
      usable: ['CAMION', 'BALSA', 'ALBERGUE01', 'ALBERGUE02', 'ALBERGUE03'],
    })
  })
})

describe('commandoLoadout', () => {
  const { entities } = entitiesFile as unknown as EntitiesFile
  const loadout = (token: string) =>
    commandoLoadout(
      entities.find((e) => e.token === token)!,
      entities,
    )

  it("reads the driver's weapons and its submachine gun's ammunition (MUNMETRA)", () => {
    const driver = loadout('CONDUC')
    expect(driver.weapons).toEqual(['PISTOLA', 'METRALLETA'])
    expect(driver.ammo).toEqual({ METRALLETA: 100 })
    expect(driver.actions.find((a) => a.name === 'acMuerte')?.charisma).toBe(999)
    expect(driver.actions.find((a) => a.name === 'AuBotiquin')?.charisma).toBe(200)
  })

  it('reads the decoy the green beret handles and carries', () => {
    const beret = loadout('COMANDO')
    expect(beret.weapons).toEqual(['PISTOLA'])
    expect(beret.handles).toEqual(['SEGNUELOUNO'])
    expect(beret.carried).toEqual([{ token: 'SEGNUELOUNO', macro: 'SEGNUELO' }])
  })

  it("reads the marine's harpoon", () => {
    expect(loadout('LANCHERO').weapons).toEqual(['PISTOLA', 'ARPON'])
  })

  it('reads the raft the marine deploys and folds (auManejaBalsa)', () => {
    expect(loadout('LANCHERO').item).toEqual({
      action: 'auManejaBalsa',
      object: 'BALSA',
      verb: 'IT_BALSA',
      release: 'LANZABARCA',
    })
    expect(loadout('COMANDO').item).toBeNull()
  })

  it('reads the trap, the bombs, the grenades and the uses of a commando', () => {
    const tree = parseMis(`.FASE0004 [ .ELEMENTOS [ [ .CLASS BICHOALIADO .TOKEN ARTIFIC
      .ACCIONES [
        [ auDisparar [ .CARISMA 200 .GRANADAS 4 .MUNFUSIL 10 .ARMAS [ PISTOLA GRANADA ] ] ]
        [ auManejaBomba [ .CARISMA 200 .OBJETOS [ [ .TOKEN BOMBA .ACTIVABLE NO ] [ .TOKEN CARGA .ACTIVABLE SI ] ] ] ]
        [ AuManejacepo [ .CARISMA 200 .TOKENCEPO CEPO ] ]
        [ auInsignia [ .CARISMA 200 .USOS 5 ] ]
      ] ] ] ]`)
    const element = (misGet(misGet(tree, 'FASE0004') as MisList, 'ELEMENTOS') as MisList)[0]
    const actions = parseActions(misGet(element as MisList, 'ACCIONES'))
    const commando = { ...entities.find((e) => e.token === 'CONDUC')!, token: 'ARTIFIC', actions }
    const sapper = commandoLoadout(commando, [])
    expect(sapper.weapons).toEqual(['PISTOLA', 'GRANADA'])
    // MUNFUSIL is read by nobody.
    expect(sapper.ammo).toEqual({ GRANADA: 4 })
    expect(sapper.handles).toEqual(['BOMBA', 'CARGA', 'CEPO'])
    // Only the charge waits for the detonator; the trap's token is the start of its name.
    expect(sapper.activable).toEqual(['CARGA'])
    expect(sapper.trap).toBe('CEPO')
    expect(sapper.uses).toBe(5)
  })
})
