import { describe, expect, it } from 'vitest'

import { checkPcmWave } from '../audio-processing.ts'
import { VOICE_FILE } from '../convert-audio.ts'

/** A RIFF WAVE header with this format tag. */
function wave(format: number): Uint8Array {
  const bytes = new Uint8Array(44)
  const view = new DataView(bytes.buffer)
  bytes.set(new TextEncoder().encode('RIFF'), 0)
  bytes.set(new TextEncoder().encode('WAVEfmt '), 8)
  view.setUint16(20, format, true)
  return bytes
}

describe('convert-audio', () => {
  it('takes the commandos lines and leaves the rest of ESA out', () => {
    expect(VOICE_FILE.test('GBMV01.WAV')).toBe(true)
    expect(VOICE_FILE.test('prdi04.wav')).toBe(true)
    expect(VOICE_FILE.test('TENS01.WAV')).toBe(false)
    expect(VOICE_FILE.test('GBXX01.WAV')).toBe(false)
  })

  it('accepts only uncompressed PCM', () => {
    expect(() => checkPcmWave(wave(1), 'a')).not.toThrow()
    expect(() => checkPcmWave(wave(2), 'a')).toThrow(/PCM/)
    expect(() => checkPcmWave(new Uint8Array(44), 'a')).toThrow(/RIFF/)
  })
})
