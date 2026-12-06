import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

import { bus, type SquadMember } from '@/bridge/bus'
import { useSquadStore } from '../squad'

const member = (token: string, selected: boolean): SquadMember => ({
  token,
  name: token,
  energy: 200,
  maxEnergy: 200,
  selected,
  crouched: false,
})

describe('squad store', () => {
  const sent: string[] = []

  beforeEach(() => {
    setActivePinia(createPinia())
    sent.length = 0
    bus.on('*', (type, payload) => sent.push(`${String(type)} ${JSON.stringify(payload ?? null)}`))
  })

  afterEach(() => {
    bus.all.clear()
  })

  it('keeps the commandos the engine reports, and forgets them when a new engine starts', () => {
    const squad = useSquadStore()
    const members = [member('COMANDO', true), member('LANCHERO', false)]
    bus.emit('engine:squad', members)
    expect(squad.members).toEqual(members)
    bus.emit('engine:ready')
    expect(squad.members).toEqual([])
  })

  it('asks the engine to select only one, or to add one', () => {
    const squad = useSquadStore()
    squad.select('CONDUC', false)
    squad.select('LANCHERO', true)
    expect(sent).toEqual([
      'ui:select {"token":"CONDUC","add":false}',
      'ui:select {"token":"LANCHERO","add":true}',
    ])
  })
})
