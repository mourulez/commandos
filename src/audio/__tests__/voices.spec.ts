import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import { LINE_ORDER, LinePicker, linesOf, VOICES, Voices, type VoicePlayer } from '../voices'

const ASSETS = resolve(__dirname, '../../../assets/audio/voices')

/** A player that starts every line, each `duration` ms long, and remembers them. */
function fakePlayer(duration = 1000) {
  const said: string[] = []
  const stopped: string[] = []
  const player: VoicePlayer = {
    play(line) {
      said.push(line)
      return { duration, stop: () => stopped.push(line) }
    },
  }
  return { player, said, stopped }
}

function clock() {
  const time = { now: 0 }
  return { time, now: () => time.now }
}

describe('the table of voices', () => {
  it('names the lines of the game table (0x76a4a8), filling the first slots', () => {
    expect(VOICES.COMANDO!.lines.MV).toEqual(['GBMV01', 'GBMV02', 'GBMV03', 'GBMV04'])
    expect(VOICES.COMANDO!.lines.SE).toEqual(['GBSE01', '', '', ''])
    expect(VOICES.LANCHERO!.lines.MV).toEqual(['MAMV01', 'MAMV02', 'MAMV03', ''])
    expect(VOICES.CONDUC!.lines.MV).toEqual(['DRMV01', 'DRMV02', 'DRMV03', 'DRMV04'])
    expect(VOICES.PRESO!.lines.NM).toEqual(['PRNM01', '', '', ''])
    expect(VOICES.PRESO!.index).toBe(7)
  })

  it('has 136 lines, all of them converted into assets/', () => {
    const all = Object.keys(VOICES).flatMap(linesOf)
    expect(all).toHaveLength(136)
    expect(all.filter((line) => !existsSync(join(ASSETS, `${line}.wav`)))).toEqual([])
  })

  it('gives no lines to a character without a voice', () => {
    expect(linesOf('BANPE')).toEqual([])
  })
})

describe('LinePicker', () => {
  const sequence = (picker: LinePicker, type: 'SE' | 'MV', n: number) =>
    Array.from({ length: n }, () => {
      const line = picker.line(type)
      picker.advance(type)
      return line
    })

  it('walks the slots in the order of 0x76a7e8, from the commando index', () => {
    // COMANDO is 0 and has four MV lines: the counter runs through LINE_ORDER as it is.
    const said = sequence(new LinePicker('COMANDO'), 'MV', 16)
    expect(said).toEqual(LINE_ORDER.map((s) => `GBMV0${s + 1}`))
  })

  it('skips the empty slots', () => {
    // LANCHERO is 2: counter 2 (slot 2), then 4, 6, 7, 9… (slot 3 is empty).
    expect(sequence(new LinePicker('LANCHERO'), 'MV', 6)).toEqual([
      'MAMV03',
      'MAMV02',
      'MAMV01',
      'MAMV03',
      'MAMV02',
      'MAMV03',
    ])
  })

  it('always says the only SE line', () => {
    expect(sequence(new LinePicker('CONDUC'), 'SE', 5)).toEqual(Array(5).fill('DRSE01'))
  })

  it('starts each commando where the game does: at its index, on a full slot', () => {
    // CONDUC is 4: LINE_ORDER[4] is slot 1.
    expect(new LinePicker('CONDUC').line('MV')).toBe('DRMV02')
    // FRANCOT is 1: slot 1.
    expect(new LinePicker('FRANCOT').line('MV')).toBe('SNMV02')
  })
})

describe('Voices', () => {
  it('lets only one commando talk at a time, until its line ends', () => {
    const { player, said } = fakePlayer(1000)
    const { time, now } = clock()
    const voices = new Voices(player, now)
    expect(voices.say('a', 'COMANDO', 'SE')).toBe(true)
    expect(voices.say('b', 'LANCHERO', 'MV')).toBe(false)
    expect(voices.say('a', 'COMANDO', 'MV')).toBe(false)
    time.now = 1000
    expect(voices.busy).toBe(true)
    time.now = 1001
    expect(voices.busy).toBe(false)
    expect(voices.say('b', 'LANCHERO', 'MV')).toBe(true)
    expect(said).toEqual(['GBSE01', 'MAMV03'])
  })

  it('keeps the counter of a line that was not said', () => {
    const { player, said } = fakePlayer(1000)
    const { time, now } = clock()
    const voices = new Voices(player, now)
    voices.say('a', 'COMANDO', 'SE')
    voices.say('b', 'LANCHERO', 'MV') // lost: the green beret is talking
    time.now = 2000
    voices.say('b', 'LANCHERO', 'MV')
    time.now = 4000
    voices.say('b', 'LANCHERO', 'MV')
    expect(said).toEqual(['GBSE01', 'MAMV03', 'MAMV02'])
  })

  it('lets DI cut its own line, not another one', () => {
    const { player, said, stopped } = fakePlayer(1000)
    const voices = new Voices(player, clock().now)
    voices.say('a', 'COMANDO', 'MV')
    expect(voices.say('b', 'LANCHERO', 'DI')).toBe(false)
    expect(voices.say('a', 'COMANDO', 'DI')).toBe(true)
    expect(stopped).toEqual(['GBMV01'])
    expect(said).toEqual(['GBMV01', 'GBDI01'])
  })

  it('gives the turn up when the player cannot start the line, as the game does', () => {
    const said: string[] = []
    const voices = new Voices(
      {
        play: (line) => {
          said.push(line)
          return null
        },
      },
      clock().now,
    )
    expect(voices.say('a', 'COMANDO', 'MV')).toBe(true)
    expect(voices.busy).toBe(false)
    voices.say('a', 'COMANDO', 'MV')
    expect(said).toEqual(['GBMV01', 'GBMV02'])
  })

  it('takes 500 ms for a line of unknown length', () => {
    const { time, now } = clock()
    const voices = new Voices(fakePlayer(0).player, now)
    voices.say('a', 'COMANDO', 'SE')
    time.now = 500
    expect(voices.busy).toBe(true)
    time.now = 501
    expect(voices.busy).toBe(false)
  })

  it('says nothing for a character without a voice', () => {
    const { player, said } = fakePlayer()
    const voices = new Voices(player, clock().now)
    expect(voices.say('x', 'BANPE', 'SE')).toBe(false)
    expect(said).toEqual([])
  })

  it('silences everyone', () => {
    const { player, stopped } = fakePlayer()
    const voices = new Voices(player, clock().now)
    voices.say('a', 'COMANDO', 'SE')
    voices.silence()
    expect(stopped).toEqual(['GBSE01'])
    expect(voices.busy).toBe(false)
  })
})
