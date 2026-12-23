// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import type { MisList } from '../../src/formats/mis.ts'
import { resolveMissionGoals } from '../../src/formats/mission.ts'
import { parseStr, type MissionTexts } from '../../src/formats/str.ts'
import {
  COMMON_MESSAGES,
  missingText,
  missionObjectives,
  missionTexts,
  type ObjectivesFile,
} from '../missionTexts.ts'

describe('missionObjectives', () => {
  const entry = { objectives: { B: 'Haz b', A: 'Haz a' }, escape: 'Escapa' }

  it('lists the phrases in the order of the MIS', () => {
    expect(missionObjectives('0042', ['A', 'B'], entry)).toEqual({
      objectives: [
        { id: 'A', text: 'Haz a' },
        { id: 'B', text: 'Haz b' },
      ],
      escape: 'Escapa',
    })
  })

  it('fails and names the objective without a phrase, and the phrase without an objective', () => {
    expect(() => missionObjectives('0042', ['A', 'C'], entry)).toThrow(
      /0042: no phrase for C; not an \.OBJETIVO of the MIS: B/,
    )
    expect(() => missionObjectives('0042', ['A'], { escape: null })).toThrow(/no phrase for A/)
  })

  it('leaves the phrases null for a mission without an entry, and says what is missing', () => {
    expect(missionObjectives('0042', ['A', 'B'], undefined)).toEqual({
      objectives: [
        { id: 'A', text: null },
        { id: 'B', text: null },
      ],
      escape: null,
    })
    expect(missingText('0042', ['A', 'B'])).toMatch(/^MISSING TEXT: .*0042.*no phrase for A, B/)
    expect(missingText('0042', [])).toMatch(/^MISSING TEXT: .*no phrases; no escape/)
  })

  it('takes loose phrases only for a MIS without objectives', () => {
    const loose = { loose: ['Haz algo'], escape: null }
    expect(missionObjectives('0042', [], loose).objectives).toEqual([
      { id: null, text: 'Haz algo' },
    ])
    expect(() => missionObjectives('0042', ['A'], { ...entry, loose: ['x'] })).toThrow(/loose/)
  })

  it('asks for the escape to be said, even when there is none', () => {
    const silent = { objectives: { A: 'Haz a' } } as unknown as ObjectivesFile[string]
    expect(() => missionObjectives('0042', ['A'], silent)).toThrow(/escape/)
  })
})

describe('missionTexts', () => {
  const global = parseStr(COMMON_MESSAGES.map((code) => `${code} común`).join('\n'))
  const sources = {
    notes: parseStr('0000 - Pista\nDATE hoy\nPLAC aquí\nTITL Prueba'),
    own: parseStr('IOK2 propio'),
    global,
    objectives: [],
    entry: { escape: null },
  }

  it('keeps the own messages apart from the common ones', () => {
    const texts = missionTexts('0042', sources)
    expect(texts.messages.own).toEqual({ IOK2: 'propio' })
    expect(texts.messages.common.IOK2).toBe('común')
  })

  it('fails without the title or without a common message', () => {
    expect(() => missionTexts('0042', { ...sources, notes: [] })).toThrow(/TITL/)
    expect(() => missionTexts('0042', { ...sources, global: [] })).toThrow(/GLOBAL\.STR/)
  })
})

const json = <T>(path: string): T =>
  JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')) as T

describe('the converted texts of missions 1 and 2', () => {
  const written = json<ObjectivesFile>('tools/objectives-es.json')

  it.each([
    ['0000', 'Bautismo de Fuego', 'Sola, Stavanger'],
    ['0001', 'Voladura Silenciosa', 'Stamsund, Islas Lofoten'],
  ])('%s has title, date, place and its objectives', (id, title, place) => {
    const texts = json<MissionTexts>(`assets/missions/${id}/texts.json`)
    expect(texts).toMatchObject({ title, place })
    expect(texts.date).toMatch(/1941$/)
    // As the files are now, without converting again.
    const mis = json<MisList>(`assets/missions/${id}/mis.json`)
    const names = resolveMissionGoals(mis).objectives.map((o) => o.name)
    expect(names.length).toBeGreaterThan(0)
    const { objectives, escape } = missionObjectives(id, names, written[id])
    expect(texts.objectives).toEqual(objectives)
    expect(texts.escape).toBe(escape)
    expect(Object.keys(texts.messages.common)).toEqual(COMMON_MESSAGES)
  })

  it('keeps the accents', () => {
    const texts = json<MissionTexts>('assets/missions/0001/texts.json')
    expect(texts.objectives[0]!.text).toContain('depósito')
    expect(texts.messages.common.NOOB).toContain('MISIÓN')
  })
})
