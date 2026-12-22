// pnpm audio:preview — a standalone listening test, independent of the game's asset pipeline.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  matchLevels,
  measureDelay,
  originalAudio,
  rate,
  readClip,
  root,
  runWithFFmpeg,
  type Group,
} from './audio-processing.ts'

const samples = [
  ['voices', 'GBMV03', 'Boina verde'],
  ['voices', 'MAMV03', 'Marine'],
  ['voices', 'DRMV03', 'Conductor'],
  ['effects', 'PISTOLA', 'Pistola'],
  ['effects', 'METRALL0', 'Metralleta'],
  ['effects', 'EXPLOSI', 'Explosión'],
  ['effects', 'CAMION', 'Camión'],
  ['effects', 'OLEAJE', 'Oleaje'],
  ['music', 'menu', 'Menú principal'],
  ['music', 'TENS01', 'Inicio de misión'],
] as const

// The three centre frequencies cover body, nasal mids and presence.
const profiles = {
  voices: { body: 220, mid: 1250, presence: 3300, attack: 6 },
  effects: { body: 110, mid: 900, presence: 3100, attack: 15 },
  music: { body: 100, mid: 1300, presence: 3500, attack: 12 },
} as const

function treatments(group: Group, restored: string, experimental: string) {
  const { body, mid, presence, attack } = profiles[group]

  // Half the EQ gain in each direction keeps the difference signal free of EQ phase shifts.
  function tone(low: number, middle: number, high: number) {
    const eq = [
      `equalizer=f=${body}:t=q:w=0.85:g=${low / 2}`,
      `equalizer=f=${mid}:t=q:w=1:g=${middle / 2}`,
      `equalizer=f=${presence}:t=q:w=1:g=${high / 2}`,
    ].join(',')
    return `${eq},areverse,${eq},areverse`
  }

  return [
    'anull',
    restored,
    [
      restored,
      tone(4, -4, 3),
      `acompressor=threshold=-19dB:ratio=3:attack=${attack}:release=100`,
    ].join(','),
    [experimental, tone(9, -9, 7), 'acompressor=threshold=-26dB:ratio=7:attack=2:release=60'].join(
      ',',
    ),
  ]
}

// A single monitor gain for both channels preserves the stereo image. Cap the boost at
// 12 dB and never make the residual louder than the reference or peak above 0.95.
export function differenceGain(
  reference: Float32Array,
  processed: Float32Array,
  a: number,
  b: number,
) {
  let energy = 0
  let residual = 0
  let peak = 0
  for (let i = 0; i < reference.length; i++) {
    const original = reference[i]! * a
    const delta = original - processed[i]! * b
    energy += original * original
    residual += delta * delta
    peak = Math.max(peak, Math.abs(delta))
  }
  if (!residual) return 1
  return Math.min(10 ** (12 / 20), Math.sqrt(energy / residual), 0.95 / peak)
}

function preview(
  [group, file, title]: (typeof samples)[number],
  delay: number,
  sources: ReturnType<typeof originalAudio>,
) {
  const { original, frames, channels, bits, restored, experimental, process } = readClip(
    group,
    sources.path(group, file),
    delay,
  )
  const filters = treatments(group, restored, experimental)
  const tracks = [original, ...filters.slice(1).map(process)]
  const gains = matchLevels(tracks)
  const monitor = tracks.map((track, i) => differenceGain(original, track, gains[0]!, gains[i]!))
  const audio = tracks.map((track) =>
    Buffer.from(track.buffer, track.byteOffset, track.byteLength).toString('base64'),
  )
  console.log(file, frames, 'muestras por canal')
  return { group, file, title, channels, bits, rate, frames, filters, gains, monitor, audio }
}

function main() {
  const sources = originalAudio()
  const delay = measureDelay()
  console.log('Retardo de afftdn:', delay, 'muestras')
  const clips = samples.map((sample) => preview(sample, delay, sources))
  const template = readFileSync(join(root, 'tools/audio-preview.html'), 'utf8')
  const font = readFileSync(join(root, 'assets/menus/SairaStencilOne-Regular.ttf'), 'base64')
  const output = join(root, 'audio-preview.local', 'index.html')
  mkdirSync(join(root, 'audio-preview.local'), { recursive: true })
  writeFileSync(
    output,
    template.replace('/*CLIPS*/', () => JSON.stringify(clips)).replace('FONT_DATA', font),
  )
  console.log('Abre en el navegador:', output)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  runWithFFmpeg(main)
