// Plays the voices and the effects with Web Audio. The browser keeps the AudioContext suspended
// until the user does something (autoplay policy): the first press or key resumes it.

import type { VoicePlayer } from './voices'

/** The restored WAV of each line and effect (`pnpm convert:audio`), by name (`GBMV01`, `BUZO`…). */
const SOUND_URLS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries({
    ...import.meta.glob<string>('@assets/audio/voices/*.wav', {
      query: '?url',
      import: 'default',
      eager: true,
    }),
    ...import.meta.glob<string>('@assets/audio/effects/*.wav', {
      query: '?url',
      import: 'default',
      eager: true,
    }),
  }).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1, -'.wav'.length), url]),
)

/** A sound playing in a loop: its level can change while it plays. */
export interface Loop {
  /** Volume (0–1) and pan (−1 left, 1 right). */
  setLevel(volume: number, pan: number): void
  stop(): void
}

/** The events that count as the user doing something, for the autoplay policy. */
const GESTURES = ['pointerdown', 'pointerup', 'keydown', 'touchend'] as const

export class WebVoicePlayer implements VoicePlayer {
  private readonly context: AudioContext | null
  private readonly output: GainNode | null
  private readonly buffers = new Map<string, AudioBuffer>()
  private readonly loading = new Map<string, Promise<void>>()
  private readonly sources = new Set<AudioBufferSourceNode>()
  private destroyed = false
  private paused = false

  constructor() {
    this.context = typeof AudioContext === 'undefined' ? null : new AudioContext()
    this.output = this.context?.createGain() ?? null
    if (this.context) this.output?.connect(this.context.destination)
    for (const type of GESTURES) window.addEventListener(type, this.unlock, true)
  }

  /** Mute the mix without altering voice timing or the levels of positional sounds. */
  setEnabled(on: boolean) {
    if (this.output) this.output.gain.value = on ? 1 : 0
  }

  // Use the playback clock so a paused line still occupies its channel on resume.
  get timeMs() {
    return this.context ? this.context.currentTime * 1000 : performance.now()
  }

  setPaused(paused: boolean) {
    if (this.paused === paused || !this.context || this.destroyed) return
    this.paused = paused
    // Queue both operations even if the previous state change is still pending.
    if (paused) void this.context.suspend().catch(this.onStateError)
    else void this.context.resume().catch(this.onStateError)
  }

  /** Wait for decoding, independently of the gesture required to start playback. */
  async preload(lines: readonly string[]) {
    if (!this.context) return
    await Promise.all(lines.map((line) => this.load(line)))
    const missing = lines.find((line) => !this.buffers.has(line))
    if (missing) throw new Error(`Could not load sound ${missing}`)
  }

  play(line: string): { duration: number; stop(): void } | null {
    const context = this.context
    const buffer = this.buffers.get(line)
    if (!context || !this.output || this.destroyed) return null
    if (!buffer) {
      void this.load(line)
      return null
    }
    this.unlock()
    const source = new AudioBufferSourceNode(context, { buffer })
    source.connect(this.output)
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

  /**
   * Plays a sound once, at this volume and pan (−1 left, 1 right; 0 for a sound with no place,
   * FUN_005d6e70). Not loaded yet: it is loaded and this time it is not heard.
   */
  once(name: string, volume: number, pan = 0) {
    const context = this.context
    const buffer = this.buffers.get(name)
    if (!context || !this.output || this.destroyed) return
    if (!buffer) {
      void this.load(name)
      return
    }
    this.unlock()
    const source = new AudioBufferSourceNode(context, { buffer })
    source
      .connect(new GainNode(context, { gain: volume }))
      .connect(new StereoPannerNode(context, { pan: Math.max(-1, Math.min(1, pan)) }))
      .connect(this.output)
    source.addEventListener('ended', () => this.sources.delete(source))
    this.sources.add(source)
    source.start()
  }

  /**
   * Starts a sound in a loop (an attached sound of the game, FUN_005d8570), at this level. Null if
   * it could not start (not loaded yet, no audio): it is loading, so try again later.
   */
  loop(name: string, volume: number, pan: number): Loop | null {
    const context = this.context
    const buffer = this.buffers.get(name)
    if (!context || !this.output || this.destroyed) return null
    if (!buffer) {
      void this.load(name)
      return null
    }
    this.unlock()
    const source = new AudioBufferSourceNode(context, { buffer, loop: true })
    const gain = new GainNode(context, { gain: volume })
    const panner = new StereoPannerNode(context, { pan })
    source.connect(gain).connect(panner).connect(this.output)
    this.sources.add(source)
    source.start()
    return {
      setLevel: (v, p) => {
        gain.gain.value = v
        panner.pan.value = Math.max(-1, Math.min(1, p))
      },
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

  // Leaving the level closes the context and rejects pending autoplay requests.
  private readonly onStateError = (error: unknown) => {
    if (!this.destroyed) console.warn('Could not change audio playback state', error)
  }

  /** Resumes the context on a gesture; once it runs, gestures are no longer needed. */
  private readonly unlock = () => {
    const context = this.context
    if (this.paused || !context || context.state !== 'suspended') return
    void context
      .resume()
      .then(() => {
        if (context.state !== 'running') return
        for (const type of GESTURES) window.removeEventListener(type, this.unlock, true)
      })
      .catch(this.onStateError)
  }

  private load(line: string): Promise<void> {
    const context = this.context
    const url = SOUND_URLS[line]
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
          console.warn(`Sound ${line} could not be loaded`, error)
        })
      this.loading.set(line, loading)
    }
    return loading
  }
}
