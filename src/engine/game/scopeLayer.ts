// Draws the sniper's lens (scope.ts, docs/motor/mirilla.md §1.3) over the screen: what the map
// shows under its centre, magnified as the game's fisheye does (FUN_0059f2d0); dark red where it
// cannot shoot (FUN_0059f050); and the reticle on top.
//
// The small square of the map that the lens takes is drawn again at 1:1 into a texture, on every
// frame, and a quad's shader bends it. So the lens shows the world with everything that moves in
// it and nothing of the interface, its cost does not depend on the screen, and the map's pixels
// are sharp in it at any zoom: the shader takes each one whole, at the canvas' own resolution.
// Nothing is drawn while the rifle is away. The texture needs no care when the WebGL context comes
// back: the next frame draws it.

import {
  Assets,
  Container,
  Matrix,
  Mesh,
  MeshGeometry,
  RenderTexture,
  Shader,
  Sprite,
  UniformGroup,
  type Renderer,
  type Texture,
} from 'pixi.js'

import ui from '@assets/ui/ui.json'
import reticleUrl from '@assets/ui/cursors/C_MIRILL.png?url'
import type { Camera } from '../map/camera'
import { LENS_RADIUS, LENS_REACH, LENS_SHRINK, type Scope } from './scope'

/** Map pixels drawn on each side of the lens' centre: its reach and one more for the fraction. */
const MARGIN = Math.ceil(LENS_REACH) + 1
/** The side of the square of the map drawn for the lens (map pixels, one texel each). */
const MAP_SIZE = 2 * MARGIN + 1

const VERTEX = `
in vec2 aPosition;
out vec2 vLens;

uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vLens = aPosition;
}
`

// `lensOffset` (scope.ts), by rows and by columns. The red keeps its four high bits (the mask
// 0xf000 of an RGB565 pixel).
const FRAGMENT = `
in vec2 vLens;
out vec4 finalColor;

uniform sampler2D uMap;
uniform vec2 uCentre;
uniform float uBlocked;

const float RADIUS = ${LENS_RADIUS.toFixed(1)};

void main() {
  if (dot(vLens, vLens) > RADIUS * RADIUS) discard;
  vec2 halfWidth = sqrt(max(RADIUS * RADIUS - vLens.yx * vLens.yx, 0.0001));
  vec2 bend = asin(clamp(vLens / halfWidth, -1.0, 1.0));
  vec2 offset = ${((LENS_SHRINK * 2) / Math.PI).toFixed(8)} * halfWidth * bend;
  vec3 color = texture(uMap, (uCentre + offset) / ${MAP_SIZE.toFixed(1)}).rgb;
  vec3 red = vec3(floor(color.r * 255.0 / 16.0) * 16.0 / 255.0, 0.0, 0.0);
  finalColor = vec4(mix(color, red, uBlocked), 1.0);
}
`

/** The lens over the map: a quad of its radius and its shader's inputs. */
interface Lens {
  map: RenderTexture
  geometry: MeshGeometry
  shader: Shader
  uniforms: UniformGroup<{
    uCentre: { value: Float32Array; type: 'vec2<f32>' }
    uBlocked: { value: number; type: 'f32' }
  }>
}

export class ScopeLayer {
  readonly ready: Promise<void>
  readonly view = new Container({ label: 'scope', visible: false })
  private readonly reticle = new Sprite()
  private readonly transform = new Matrix()
  /** Made the first time the rifle comes out. */
  private lens: Lens | null = null
  private destroyed = false

  /** `map`: the container drawn in map pixels, the camera's transform aside. */
  constructor(
    private readonly renderer: Renderer,
    private readonly map: Container,
  ) {
    // The middle of the reticle's centre pixel is the lens' centre.
    const [hx, hy] = ui.reticle.hotspot as [number, number]
    this.reticle.pivot.set(hx + 0.5, hy + 0.5)
    this.view.addChild(this.reticle)
    this.ready = Assets.load<Texture>(reticleUrl).then((texture) => {
      if (!this.destroyed) this.reticle.texture = texture
    })
  }

  /**
   * Draws the lens as it is on this frame, with the map moved by `shake` (map pixels). After
   * everything on the map has been updated and before the frame is drawn.
   */
  update(scope: Scope, camera: Camera, [dx, dy]: readonly [number, number]): void {
    this.view.visible = scope.shown
    if (!scope.shown) return
    const lens = (this.lens ??= this.createLens())
    const { zoom, resolution } = camera

    const [mx, my] = camera.screenToWorld(scope.x, scope.y)
    const x = mx - dx
    const y = my - dy
    const left = Math.floor(x) - MARGIN
    const top = Math.floor(y) - MARGIN
    this.renderer.render({
      container: this.map,
      target: lens.map,
      clear: true,
      clearColor: [0, 0, 0, 1],
      transform: this.transform.identity().translate(-left, -top),
    })
    const { uniforms } = lens.uniforms
    uniforms.uCentre[0] = x - left
    uniforms.uCentre[1] = y - top
    uniforms.uBlocked = scope.blocked ? 1 : 0
    lens.uniforms.update()

    // Its pixels are the map's: the reticle's corner goes on a whole pixel of the canvas.
    const snap = (at: number, pivot: number) =>
      Math.round((at - pivot * zoom) * resolution) / resolution + pivot * zoom
    const { pivot } = this.reticle
    this.view.position.set(snap(scope.x, pivot.x), snap(scope.y, pivot.y))
    this.view.scale.set(zoom)
  }

  private createLens(): Lens {
    const map = RenderTexture.create({ width: MAP_SIZE, height: MAP_SIZE, resolution: 1 })
    const uniforms = new UniformGroup({
      uCentre: { value: new Float32Array(2), type: 'vec2<f32>' },
      uBlocked: { value: 0, type: 'f32' },
    })
    const r = LENS_RADIUS
    const geometry = new MeshGeometry({
      positions: new Float32Array([-r, -r, r, -r, r, r, -r, r]),
      uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
      indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
    })
    const shader = Shader.from({
      gl: { vertex: VERTEX, fragment: FRAGMENT, name: 'scope-lens' },
      resources: { uMap: map.source, lensUniforms: uniforms },
    })
    this.view.addChildAt(new Mesh({ geometry, shader }), 0)
    return { map, geometry, shader, uniforms }
  }

  destroy(): void {
    this.destroyed = true
    this.view.destroy({ children: true })
    if (this.lens) {
      this.lens.shader.destroy()
      this.lens.geometry.destroy()
      this.lens.map.destroy(true)
      this.lens = null
    }
    void Assets.unload(reticleUrl)
  }
}
