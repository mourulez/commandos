// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import { misPath, type MisList } from '../../../formats/mis'
import { resolveMissionGoals } from '../../../formats/mission'
import type { MissionTexts } from '../../../formats/str'
import { LEVELS } from '../missionAssets'

const json = <T>(id: string, file: string): T =>
  JSON.parse(
    readFileSync(new URL(`../../../../assets/missions/${id}/${file}`, import.meta.url), 'utf8'),
  ) as T

describe('the texts of the playable missions', () => {
  it.each([...LEVELS.values()])('%s has all of them', (id) => {
    const texts = json<MissionTexts>(id, 'texts.json')
    const mis = json<MisList>(id, 'mis.json')

    expect([texts.title, texts.date, texts.place].every(Boolean)).toBe(true)
    const names = resolveMissionGoals(mis).objectives.map((o) => o.name)
    // A MIS without .OBJETIVOS has loose phrases instead.
    const ids = names.length > 0 ? names : texts.objectives.map(() => null)
    expect(texts.objectives.map((o) => o.id)).toEqual(ids)
    expect(texts.objectives.length).toBeGreaterThan(0)
    expect(texts.objectives.filter((o) => !o.text)).toEqual([])

    const phase = mis.flatMap((item) =>
      typeof item === 'object' && !Array.isArray(item) && /^FASE\d+$/i.test(item.key)
        ? [item.value as MisList]
        : [],
    )[0]!
    const escapes = ['VEHICULOHUIDA', 'PUNTOHUIDA'].some(
      (key) => misPath(phase, ['INTENDENCIAINFO', key]) !== undefined,
    )
    expect(escapes && !texts.escape).toBe(false)
  })
})
