// pnpm convert:audio — restore the game's audio directly from the original installation.
import { mkdirSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { EFFECTS, PENDING_EFFECTS } from '../src/audio/effects.ts'
import { linesOf, VOICES } from '../src/audio/voices.ts'
import { matchLevels, originalAudio, readClip, root, runWithFFmpeg } from './audio-processing.ts'

/** A line of a commando: its voice, its kind and its number. */
export const VOICE_FILE = /^(GB|SN|MA|SA|DR|SP|PI|PR)(SE|MV|NM|IM|SD|DI)(\d\d)\.WAV$/i

export const audioNames = {
  voices: Object.keys(VOICES).flatMap(linesOf),
  effects: [...new Set(Object.values({ ...EFFECTS, ...PENDING_EFFECTS }).map((e) => e.file))],
  music: [
    'menu',
    'TENS01',
    'TENS02',
    'TENS03',
    'TENS04',
    'TENS05',
    'FRACASO1',
    'FRACASO2',
    'FRACASO3',
    'FELIZ1',
    'FELIZ2',
    'FELIZ3',
  ],
}

// Interleaved float PCM from FFmpeg, with the same gain applied to both channels.
function pcm16(samples: Float32Array, rate: number, channels: number, gain: number) {
  const size = samples.length * 2
  const wav = Buffer.alloc(44 + size)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(36 + size, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(channels, 22)
  wav.writeUInt32LE(rate, 24)
  wav.writeUInt32LE(rate * channels * 2, 28)
  wav.writeUInt16LE(channels * 2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(size, 40)
  for (let i = 0; i < samples.length; i++) {
    wav.writeInt16LE(Math.round(samples[i]! * gain * 32768), 44 + 2 * i)
  }
  return wav
}

function main() {
  const sources = originalAudio()
  const unused = [...sources.esa.keys()].filter(
    (file) => VOICE_FILE.test(file) && !audioNames.voices.includes(file.slice(0, -4)),
  )
  if (unused.length) console.log('Fuera de la tabla de voces:', unused.join(' '))

  const output = join(root, 'assets/audio')
  const groups = ['voices', 'effects', 'music'] as const
  // Finish all filtering and validation before writing any assets.
  const files = new Map<string, Buffer>()
  for (const group of groups) {
    for (const name of audioNames[group]) {
      const clip = readClip(group, sources.path(group, name))
      const restored = clip.process(clip.restored)
      const gain = matchLevels([clip.original, restored])[1]!
      files.set(join(group, name + '.wav'), pcm16(restored, clip.rate, clip.channels, gain))
    }
    console.log(group, audioNames[group].length)
  }
  for (const group of groups) mkdirSync(join(output, group), { recursive: true })
  for (const [file, bytes] of files) writeFileSync(join(output, file), bytes)
  // Vite includes every WAV in the voices and effects folders, including obsolete entries.
  for (const group of groups) {
    for (const name of readdirSync(join(output, group))) {
      if (name.endsWith('.wav') && !files.has(join(group, name)))
        unlinkSync(join(output, group, name))
    }
  }
  console.log(files.size, 'WAV restaurados en', output)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  runWithFFmpeg(main)
