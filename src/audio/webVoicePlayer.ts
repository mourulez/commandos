// Plays the voices with Web Audio. The browser keeps the AudioContext suspended until the user
// does something (autoplay policy): the first press or key resumes it.

import type { VoicePlayer } from './voices'

/** The WAV of every line (`pnpm convert:audio`), by its name (`GBMV01`…). */
const VOICE_URLS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('@assets/audio/voices/*.wav', {
      query: '?url',
      import: 'default',
      eager: true,
    }),
  ).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1, -'.wav'.length), url]),
)

/** The events that count as the user doing something, for the autoplay policy. */
const GESTURES = ['pointerdown', 'pointerup', 'keydown', 'touchend'] as const

export class WebVoicePlayer implements VoicePlayer {
  private readonly context: AudioContext | null
  private readonly buffers = new Map<string, AudioBuffer>()
  private readonly loading = new Map<string, Promise<void>>()
  private readonly sources = new Set<AudioBufferSourceNode>()
  private destroyed = false

  constructor() {
    this.context = typeof AudioContext === 'undefined' ? null : new AudioContext()
    for (const type of GESTURES) window.addEventListener(type, this.unlock, true)
  }

  /** Loads these lines in the background, so that they can be said at once. */
  preload(lines: readonly string[]) {
    for (const line of lines) void this.load(line)
  }

  play(line: string): { duration: number; stop(): void } | null {
    const context = this.context
    const buffer = this.buffers.get(line)
    if (!context || this.destroyed) return null
    if (!buffer) {
      void this.load(line)
      return null
    }
    if (context.state === 'suspended') void context.resume()
    const source = new AudioBufferSourceNode(context, { buffer })
    source.connect(context.destination)
    source.addEventListener('ended', () => this.sources.delete(source))
    this.sources.add(source)
    source.start()
    return {
      duration: buffer.duration * 1000,
      stop: () => {
        if (this.sources.delete(source)) source.stop()
      },
    }
  }

  destroy() {
    if (this.destroyed) return
    this.destroyed = true
    for (const type of GESTURES) window.removeEventListener(type, this.unlock, true)
    for (const source of this.sources) source.stop()
    this.sources.clear()
    void this.context?.close()
  }

  /** Resumes the context on a gesture; once it runs, gestures are no longer needed. */
  private readonly unlock = () => {
    const context = this.context
    if (!context || context.state !== 'suspended') return
    void context.resume().then(() => {
      if (context.state !== 'running') return
      for (const type of GESTURES) window.removeEventListener(type, this.unlock, true)
    })
  }

  private load(line: string): Promise<void> {
    const context = this.context
    const url = VOICE_URLS[line]
    if (!context || !url) return Promise.resolve()
    let loading = this.loading.get(line)
    if (!loading) {
      loading = fetch(url)
        .then((response) => {
          if (!response.ok) throw new Error(`${line}: HTTP ${response.status}`)
          return response.arrayBuffer()
        })
        .then((data) => context.decodeAudioData(data))
        .then((buffer) => {
          this.buffers.set(line, buffer)
        })
        .catch((error: unknown) => {
          // Not cached: the next time it is needed it is tried again.
          this.loading.delete(line)
          console.warn(`Voice ${line} could not be loaded`, error)
        })
      this.loading.set(line, loading)
    }
    return loading
  }
}
