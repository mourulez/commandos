import { Container, type Renderer } from 'pixi.js'
import { describe, it, expect, vi } from 'vitest'

import { bakeLayer, chunkRects } from '../bakedLayer'

it('redraws each chunk from the current source on WebGL recovery until destroyed', () => {
  const canvas = document.createElement('canvas')
  const render = vi.fn<Renderer['render']>()
  const source = new Container()
  const layer = bakeLayer({ canvas, render } as unknown as Renderer, source, 1200, 500)
  expect(render).toHaveBeenCalledTimes(2)
  source.addChild(new Container())
  canvas.dispatchEvent(new Event('webglcontextrestored'))
  expect(render).toHaveBeenCalledTimes(4)
  expect(render).toHaveBeenLastCalledWith(expect.objectContaining({ container: source }))
  layer.destroy()
  canvas.dispatchEvent(new Event('webglcontextrestored'))
  expect(render).toHaveBeenCalledTimes(4)
  source.destroy({ children: true })
})

describe('chunkRects', () => {
  it('covers the area exactly with chunks of at most the given size', () => {
    const rects = chunkRects(1453, 2450, 1024)
    expect(rects).toHaveLength(6)
    expect(rects[0]).toEqual({ x: 0, y: 0, width: 1024, height: 1024 })
    expect(rects[1]).toEqual({ x: 1024, y: 0, width: 429, height: 1024 })
    expect(rects[5]).toEqual({ x: 1024, y: 2048, width: 429, height: 402 })
    expect(rects.reduce((area, r) => area + r.width * r.height, 0)).toBe(1453 * 2450)
  })

  it('returns a single chunk when the area fits', () => {
    expect(chunkRects(300, 200, 1024)).toEqual([{ x: 0, y: 0, width: 300, height: 200 }])
  })
})
