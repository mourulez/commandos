// Offline WAV processing shared by the listening test and the game asset generator.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const portable = join(root, 'node_modules/.cache/audio-preview/ffmpeg.exe')
export const ffmpeg = process.env.FFMPEG_PATH || (existsSync(portable) ? portable : 'ffmpeg')
/** The rate of the voices and effects; the failure music is twice this. */
export const rate = 11025
const rates = [rate, 2 * rate]

const floors = { voices: -35, effects: -35, music: -43 }
export type Group = keyof typeof floors

// Both offline tools must always start from the installation, never a previously filtered WAV.
export function originalAudio(
  original = process.env.COMMANDOS_ORIGINAL || join(root, 'source-data/original'),
) {
  const data = resolve(original, 'DATOS')
  if (!existsSync(data)) {
    throw new Error(`Falta ${data}. Indica la carpeta que contiene DATOS en COMMANDOS_ORIGINAL.`)
  }
  const wave = join(data, 'RECURSOS/SONIDO/WAVE')
  function index(dir: string) {
    return new Map(
      readdirSync(dir)
        .filter((name) => name.toLowerCase().endsWith('.wav'))
        .map((name) => [name.toUpperCase(), join(dir, name)]),
    )
  }
  const esa = index(join(wave, 'ESA'))
  const effects = index(wave)
  const music = index(join(data, 'MUSICA'))
  return {
    esa,
    path(group: Group, name: string) {
      const file = name.toUpperCase() + '.WAV'
      // The music is in DATOS/MUSICA (menu, failures) or among the voices (the intros).
      const files =
        group === 'effects' ? effects : group === 'music' && music.has(file) ? music : esa
      const path = files.get(file)
      if (!path) throw new Error(`Falta el original ${group}/${file} en ${data}`)
      return path
    },
  }
}

/** Throws unless `bytes` is a RIFF WAVE of uncompressed PCM. */
export function checkPcmWave(bytes: Uint8Array, name: string) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4))
  if (bytes.length < 36 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE' || tag(12) !== 'fmt ')
    throw new Error(`${name}: not a RIFF WAVE`)
  const format = view.getUint16(20, true)
  if (format !== 1) throw new Error(`${name}: format ${format}, expected PCM (1)`)
}

function denoise(
  reduction: number,
  noiseFloor: number,
  sampleRate: number,
  delay: number,
  frames: number,
) {
  return [
    'apad=pad_len=' + sampleRate,
    `afftdn=nr=${reduction}:nf=${noiseFloor}:gs=4`,
    `atrim=start_sample=${delay}:end_sample=${delay + frames}`,
  ].join(',')
}

function render(input: string[], filter: string, data?: Buffer) {
  const pcm = execFileSync(
    ffmpeg,
    ['-v', 'error', ...input, '-af', filter, '-f', 'f32le', 'pipe:1'],
    { input: data, windowsHide: true, maxBuffer: 64 * 1024 * 1024 },
  )
  return new Float32Array(pcm.buffer, pcm.byteOffset, pcm.byteLength / 4)
}

// Measure the filter delay on this FFmpeg build. Pad the tail BEFORE denoising so a short
// clip (e.g. METRALL0) doesn't lose its last attack when we remove the latency.
export function measureDelay(sampleRate = rate) {
  const impulse = new Float32Array(5000)
  impulse[2000] = 1
  const result = render(
    ['-f', 'f32le', '-ar', String(sampleRate), '-ac', '1', '-i', 'pipe:0'],
    'afftdn=nr=5:nf=-49:gs=3',
    Buffer.from(impulse.buffer),
  )
  const peak = Math.max(...result)
  const delay = result.indexOf(peak) - 2000
  if (!(peak > 0) || delay < 0 || delay >= sampleRate / 10)
    throw new Error('Retardo inesperado de afftdn')
  return delay
}

// Match RMS within a sample, never across different sounds. Leave peak headroom on all
// versions, including the reference. For the game, only the restored track is exported.
export function matchLevels(tracks: Float32Array[]) {
  const levels = tracks.map((track) => {
    if (track.length !== tracks[0]!.length) throw new Error('Duraciones distintas')
    let sum = 0
    let peak = 0
    for (const value of track) {
      sum += value * value
      peak = Math.max(peak, Math.abs(value))
    }
    const rms = Math.sqrt(sum / track.length)
    if (!Number.isFinite(rms) || rms === 0) throw new Error('Audio vacío o no válido')
    return { peak, rms }
  })
  const target = Math.min(levels[0]!.rms, ...levels.map(({ rms, peak }) => (0.95 * rms) / peak))
  return levels.map(({ rms }) => target / rms)
}

const delays = new Map<number, number>()

export function readClip(group: Group, path: string) {
  const wav = readFileSync(path)
  checkPcmWave(wav, path)
  const channels = wav.readUInt16LE(22)
  const bits = wav.readUInt16LE(34)
  const sampleRate = wav.readUInt32LE(24)
  if (!rates.includes(sampleRate) || ![1, 2].includes(channels)) {
    throw new Error('Formato inesperado en ' + path)
  }
  let delay = delays.get(sampleRate)
  if (delay === undefined) delays.set(sampleRate, (delay = measureDelay(sampleRate)))

  const input = ['-i', path]
  const original = render(input, 'anull')
  const frames = original.length / channels
  const floor = floors[group]
  const restored = denoise(21, floor, sampleRate, delay, frames)
  return {
    original,
    frames,
    channels,
    bits,
    rate: sampleRate,
    restored,
    experimental: denoise(34, floor + 6, sampleRate, delay, frames),
    process: (filter: string) => render(input, filter),
  }
}

export function runWithFFmpeg(main: () => void) {
  try {
    main()
  } catch (error) {
    if (
      (error as NodeJS.ErrnoException).code !== 'ENOENT' ||
      (error as NodeJS.ErrnoException).path !== ffmpeg
    )
      throw error
    console.error('No se encuentra FFmpeg. Añádelo al PATH o indica el ejecutable en FFMPEG_PATH.')
    process.exitCode = 1
  }
}
