import { describe, expect, it } from 'vitest'

import {
  actionStatus,
  actionsWithStatus,
  actionWarnings,
  MODELLED_ACTIONS,
  UNMODELLED_ACTIONS,
} from '../actions'
import type { MissionEntity } from '../entities'

const entity = (token: string, ...actions: string[]) =>
  ({ token, actions: actions.map((name) => ({ name, params: [] })) }) as unknown as MissionEntity

describe('actions', () => {
  it('lists each name once, in one of the two lists', () => {
    const names = [...Object.keys(MODELLED_ACTIONS), ...Object.keys(UNMODELLED_ACTIONS)]
    expect(new Set(names.map((n) => n.toUpperCase())).size).toBe(names.length)
  })

  it('tells the status of a name, without case', () => {
    expect(actionStatus('ACLVIGILAR')).toBe('modelled')
    expect(actionStatus('accasa')).toBe('partial')
    expect(actionStatus('acbunker')).toBe('unmodelled')
    expect(actionStatus('acNoSuchThing')).toBe('unknown')
  })

  it('gathers the entities of each name, each once, and leaves out the macro holes', () => {
    const entities = [
      entity('A', 'acBunker', 'AcBunker', '$AccionSecundaria'),
      entity('B', 'ACBUNKER'),
    ]
    expect(actionsWithStatus(entities, 'unmodelled')).toEqual([
      { name: 'acBunker', tokens: ['A', 'B'] },
    ])
    expect(actionsWithStatus(entities, 'unknown')).toEqual([])
  })

  it('warns about the unmodelled actions and, apart, the unknown ones', () => {
    expect(actionWarnings([entity('A', 'acLVigilar', 'acCasa')])).toEqual([])
    const lines = actionWarnings([entity('A', 'acBunker', 'acNoSuchThing')])
    expect(lines[0]).toContain('not modelled: acBunker (1 entity)')
    expect(lines[1]).toContain('UNKNOWN')
    expect(lines[2]).toContain('acNoSuchThing in 1 entity: A')
  })
})
