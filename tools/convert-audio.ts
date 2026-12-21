// Copies voices, effects and mission music into assets/audio/.
// Usage: pnpm convert:audio
//
// Input:
//   source-data/original/DATOS/RECURSOS/SONIDO/WAVE/ESA/<VOICE><TYPE><NN>.WAV
//     VOICE: GB SN MA SA DR SP PI PR, one per commando, in the order of the game's table (0x76a7a8)
//     TYPE:  SE MV NM IM SD DI, the six kinds of line (docs/motor/voces.md)
//   Only the lines of the game's table (src/audio/voices.ts): SNMV04 is in the folder but not in
//   the table, so the sniper never says it; TENS*.WAV are not voices of the commandos.
//   source-data/original/DATOS/RECURSOS/SONIDO/WAVE/<FILE>.WAV
//     the effects the port plays (src/audio/effects.ts): BUZO, SEGNUELO, CAMION, ESFUERZO, BARRIL,
//     TICTAC, EXPLOSI, SWITCH, CUCHI, HERIDO, PISTOLA, FUSIL, METRALL0, ALTO, CARGAFUSI, QUIENVA,
//     MUERTO, VOZALARM
//
// Output:
//   voices/<VOICE><TYPE><NN>.wav   the same WAV, untouched (PCM mono at 11 025 Hz, 8 or 16 bits):
//                                  the browser decodes it as it is
//   effects/<FILE>.wav             likewise
//   music/TENS<NN>.wav             the five mission intros from ESA/, also unchanged

import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { EFFECTS } from '../src/audio/effects.ts'
import { linesOf, VOICES } from '../src/audio/voices.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const WAVE = join(ROOT, 'source-data', 'original', 'DATOS', 'RECURSOS', 'SONIDO', 'WAVE')
const ESA = join(WAVE, 'ESA')
const OUT = join(ROOT, 'assets', 'audio', 'voices')
const EFFECTS_OUT = join(ROOT, 'assets', 'audio', 'effects')
const MUSIC_OUT = join(ROOT, 'assets', 'audio', 'music')

/** A line of a commando: its voice, its kind and its number. */
export const VOICE_FILE = /^(GB|SN|MA|SA|DR|SP|PI|PR)(SE|MV|NM|IM|SD|DI)(\d\d)\.WAV$/i

/** Throws unless `bytes` is a RIFF WAVE of uncompressed PCM. */
export function checkPcmWave(bytes: Uint8Array, name: string) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4))
  if (bytes.length < 36 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE' || tag(12) !== 'fmt ')
    throw new Error(`${name}: not a RIFF WAVE`)
  const format = view.getUint16(20, true)
  if (format !== 1) throw new Error(`${name}: format ${format}, expected PCM (1)`)
}

function main() {
  const onDisk = new Map(
    readdirSync(ESA)
      .filter((f) => VOICE_FILE.test(f))
      .map((f) => [f.slice(0, -4).toUpperCase(), f]),
  )
  const lines = Object.keys(VOICES).flatMap(linesOf)
  const missing = lines.filter((line) => !onDisk.has(line))
  if (missing.length > 0) throw new Error(`missing in ${relative(ROOT, ESA)}: ${missing.join(' ')}`)
  const unused = [...onDisk.keys()].filter((name) => !lines.includes(name))

  rmSync(OUT, { recursive: true, force: true })
  mkdirSync(OUT, { recursive: true })
  for (const line of lines) {
    const file = onDisk.get(line)!
    const source = join(ESA, file)
    checkPcmWave(readFileSync(source), file)
    copyFileSync(source, join(OUT, `${line}.wav`))
  }
  console.log(`Voices → ${relative(ROOT, OUT)}: ${lines.length} WAV`)
  if (unused.length > 0) console.log(`Not in the game's table, left out: ${unused.join(' ')}`)

  // The effects: WAVE/<FILE>.WAV, whatever the case on disk.
  const waves = new Map(readdirSync(WAVE).map((f) => [f.toUpperCase(), f]))
  rmSync(EFFECTS_OUT, { recursive: true, force: true })
  mkdirSync(EFFECTS_OUT, { recursive: true })
  const files = [...new Set(Object.values(EFFECTS).map((e) => e.file))]
  for (const file of files) {
    const found = waves.get(`${file}.WAV`)
    if (!found) throw new Error(`missing in ${relative(ROOT, WAVE)}: ${file}.WAV`)
    const source = join(WAVE, found)
    checkPcmWave(readFileSync(source), found)
    copyFileSync(source, join(EFFECTS_OUT, `${file}.wav`))
  }
  console.log(`Effects → ${relative(ROOT, EFFECTS_OUT)}: ${files.join(' ')}`)

  // The intro cues live alongside the voices. Keep the title music already in this folder.
  mkdirSync(MUSIC_OUT, { recursive: true })
  for (const name of ['TENS01', 'TENS02', 'TENS03', 'TENS04', 'TENS05']) {
    const source = join(ESA, `${name}.WAV`)
    checkPcmWave(readFileSync(source), name)
    copyFileSync(source, join(MUSIC_OUT, `${name}.wav`))
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
