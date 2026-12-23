import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { expect, it } from 'vitest'

import { checkPcmWave, originalAudio, rate, root } from '../audio-processing.ts'
import { audioNames } from '../convert-audio.ts'

const groups = ['voices', 'effects', 'music'] as const

// Some original WAVs include a fact chunk before the samples and cue points after them.
function dataLength(wav: Buffer) {
  for (let i = 12; i + 8 <= wav.length;) {
    const size = wav.readUInt32LE(i + 4)
    if (wav.toString('ascii', i, i + 4) === 'data') return size
    i += 8 + size + (size % 2)
  }
  throw new Error('Missing data chunk')
}

it.each(groups)('ships exactly the restored %s WAVs as 16-bit PCM', (group) => {
  const outputs = join(root, 'assets/audio', group)
  const names = audioNames[group]
  expect(readdirSync(outputs).sort()).toEqual(names.map((name) => name + '.wav').sort())
  for (const name of names) {
    const result = readFileSync(join(outputs, name + '.wav'))
    checkPcmWave(result, name)
    const channels = result.readUInt16LE(22)
    expect([1, 2]).toContain(channels)
    // Each keeps the rate of its original: the music of the ends is at twice the rest.
    expect(result.readUInt32LE(24)).toBe(/^(FRACASO|FELIZ)/.test(name) ? 2 * rate : rate)
    expect(result.readUInt16LE(32)).toBe(channels * 2)
    expect(result.readUInt16LE(34)).toBe(16)
    expect(dataLength(result)).toBeGreaterThan(0)
    expect(result.length).toBe(44 + dataLength(result))
  }
})

// CI needs only the shipped assets. Offline conversion can also check timing against the originals.
it.runIf(process.env.COMMANDOS_ORIGINAL).each(groups)(
  'preserves the original channels and sample count for %s',
  (group) => {
    const originals = originalAudio()
    for (const name of audioNames[group]) {
      const source = readFileSync(originals.path(group, name))
      const result = readFileSync(join(root, 'assets/audio', group, name + '.wav'))
      expect(result.readUInt16LE(22)).toBe(source.readUInt16LE(22))
      expect(result.readUInt32LE(24)).toBe(source.readUInt32LE(24))
      expect(dataLength(result) / result.readUInt16LE(32)).toBe(
        dataLength(source) / source.readUInt16LE(32),
      )
    }
  },
)
