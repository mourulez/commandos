import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

import { bus, type VerbEntry } from '@/bridge/bus'
import { useVerbsStore } from '../verbs'

const entry = (id: string, armed = false): VerbEntry => ({
  id,
  icon: `IT_${id}`,
  count: null,
  armed,
  kind: 'target',
})

describe('verbs store', () => {
  const sent: string[] = []

  beforeEach(() => {
    setActivePinia(createPinia())
    sent.length = 0
    bus.on('*', (type, payload) => sent.push(`${String(type)} ${JSON.stringify(payload ?? null)}`))
  })

  afterEach(() => {
    bus.all.clear()
  })

  it('keeps the stack the engine reports, and forgets it when a new engine starts', () => {
    const verbs = useVerbsStore()
    const stack = [entry('AGACHARSE'), entry('PISTOLA', true)]
    bus.emit('engine:verbs', stack)
    expect(verbs.entries).toEqual(stack)
    bus.emit('engine:ready')
    expect(verbs.entries).toEqual([])
  })

  it('tells the engine which verb was touched', () => {
    useVerbsStore().press('CUCHILLO')
    expect(sent).toEqual(['ui:verb {"id":"CUCHILLO"}'])
  })
})
