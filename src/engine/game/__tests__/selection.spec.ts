import { describe, it, expect } from 'vitest'

import { nextSelection, squadOrder, withoutHeld } from '../selection'

describe('nextSelection', () => {
  it('selects only that one on a short press', () => {
    expect(nextSelection(['COMANDO', 'LANCHERO'], 'CONDUC', false)).toEqual(['CONDUC'])
    expect(nextSelection(['COMANDO', 'LANCHERO'], 'COMANDO', false)).toEqual(['COMANDO'])
  })

  it('adds it on a long press, last', () => {
    expect(nextSelection(['COMANDO'], 'CONDUC', true)).toEqual(['COMANDO', 'CONDUC'])
  })

  it('moves one already selected to the end on a long press', () => {
    expect(nextSelection(['COMANDO', 'CONDUC'], 'COMANDO', true)).toEqual(['CONDUC', 'COMANDO'])
  })
})

describe('withoutHeld', () => {
  const held =
    (...tokens: string[]) =>
    (token: string) =>
      tokens.includes(token)

  it('leaves the detained out of a group', () => {
    expect(withoutHeld(['COMANDO', 'LANCHERO', 'CONDUC'], held('LANCHERO'))).toEqual([
      'COMANDO',
      'CONDUC',
    ])
    expect(withoutHeld(['COMANDO', 'LANCHERO'], held())).toEqual(['COMANDO', 'LANCHERO'])
  })

  it('leaves one detained alone selected, and the last one if they all are', () => {
    expect(withoutHeld(['COMANDO'], held('COMANDO'))).toEqual(['COMANDO'])
    expect(withoutHeld(['COMANDO', 'CONDUC'], held('COMANDO', 'CONDUC'))).toEqual(['CONDUC'])
  })
})

describe('squadOrder', () => {
  const ORDER = ['COMANDO', 'FRANCOT', 'LANCHERO', 'ARTIFIC', 'CONDUC']

  it("follows the game's order, whatever the MIS order", () => {
    // MAPA0000 lists the marine, the driver and then the green beret.
    expect(squadOrder(['LANCHERO', 'CONDUC', 'COMANDO'], (n) => n, ORDER)).toEqual([
      'COMANDO',
      'LANCHERO',
      'CONDUC',
    ])
  })

  it('puts the ones not in the table last, as given', () => {
    expect(squadOrder(['X2', 'CONDUC', 'X1'], (n) => n, ORDER)).toEqual(['CONDUC', 'X2', 'X1'])
  })
})
