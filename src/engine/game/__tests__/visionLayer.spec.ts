import type { Renderer } from 'pixi.js'
import { expect, it, vi } from 'vitest'

import { gridSec } from '@/sim/nav/__tests__/fixtures'
import { buildNavMesh } from '@/sim/nav/navMesh'
import { createVision } from '@/sim/vision'
import type { Unit } from '@/sim/world'
import { VisionLayer } from '../visionLayer'

it('draws the cone of a still soldier again after WebGL recovery, until destroyed', () => {
  const canvas = document.createElement('canvas')
  const render = vi.fn<Renderer['render']>()
  const cells = Array.from({ length: 25 }, (_, i) => ({ c: i % 5, r: Math.floor(i / 5) }))
  const layer = new VisionLayer(
    { canvas, render } as unknown as Renderer,
    buildNavMesh(gridSec(cells, 5, 5)),
    { order: () => [], sprites: () => [] },
  )
  const vision = createVision({
    range: 200,
    aperture: 60,
    head: 0,
    height: 150,
    eyes: 29,
    turn: 90,
  })
  const soldier = { id: 'A', x: 150, y: 250, z: 0, angle: 0, sector: 11, vision } as unknown as Unit

  layer.update(soldier)
  layer.update(soldier)
  expect(render).toHaveBeenCalledTimes(1)
  canvas.dispatchEvent(new Event('webglcontextrestored'))
  layer.update(soldier)
  expect(render).toHaveBeenCalledTimes(2)

  const remove = vi.spyOn(canvas, 'removeEventListener')
  layer.destroy()
  expect(remove).toHaveBeenCalledWith('webglcontextrestored', expect.any(Function))
})
