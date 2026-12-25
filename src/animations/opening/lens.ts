/** The camera's optics, applied to each finished frame. Which of them run depends on the quality tier. */
import {
  DepthTexture, HalfFloatType, LinearFilter, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2,
  WebGLRenderTarget, type IUniform, type Texture, type WebGLRenderer,
} from 'three'
import * as glsl from './shaders.ts'
import type { Quality } from './governor.ts'

export interface Tier {
  /** most device pixels per CSS pixel */
  ratio: number
  samples: number
  /** the bloom is worked out at this fraction of the picture's size; 0 is none */
  bloom: number
  dof: boolean
  /** the floor's reflection softened with distance */
  mirror: boolean
  trail: boolean
}

/** Sharpness goes last: depth of field, bloom size, reflections and anti-aliasing are given up first. */
export const tiers: Record<Quality, Tier> = {
  high: { ratio: 2, samples: 4, bloom: 4, dof: true, mirror: true, trail: true },
  medium: { ratio: 2, samples: 2, bloom: 8, dof: false, mirror: false, trail: true },
  light: { ratio: 1.4, samples: 0, bloom: 8, dof: false, mirror: false, trail: false },
  low: { ratio: 1, samples: 0, bloom: 0, dof: false, mirror: false, trail: false },
}

export interface Look {
  focus: number
  dof: number
  glow: number
  trail: number
  fill: number
  time: number
}

export function createLens(renderer: WebGLRenderer, range: [number, number]) {
  const flat = new OrthographicCamera()
  const plane = new PlaneGeometry(2, 2)
  const materials: ShaderMaterial[] = []
  const pass = (fragmentShader: string, uniforms: Record<string, IUniform>, more: object = {}) => {
    const material = new ShaderMaterial({ vertexShader: glsl.screenVertex, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...more })
    materials.push(material)
    const scene = new Scene()
    scene.add(new Mesh(plane, material))
    return { uniforms, scene }
  }
  const lay = pass(glsl.layFragment, { uMap: { value: null }, uOpacity: { value: 1 } }, { transparent: true })
  const bright = pass(glsl.brightFragment, { uMap: { value: null }, uThreshold: { value: 0.62 } })
  const blur = pass(glsl.blurFragment, { uMap: { value: null }, uStep: { value: new Vector2() } })
  const lens = pass(glsl.lensFragment, {
    uMap: { value: null },
    uBloom: { value: null },
    uSoft: { value: null },
    uDepthMap: { value: null },
    uRange: { value: new Vector2(...range) },
    uFocus: { value: 1 },
    uDof: { value: 0 },
    uGlow: { value: 0 },
    uFill: { value: 0 },
    uTime: { value: 0 },
    uBefore: { value: null },
    uTrail: { value: 0 },
  })
  const copy = pass(glsl.layFragment, { uMap: { value: null }, uOpacity: { value: 1 } })

  let tier: Tier = tiers.high
  let targets: WebGLRenderTarget[] = []
  let main: WebGLRenderTarget
  let over: WebGLRenderTarget
  let small: WebGLRenderTarget[]
  let tiny: WebGLRenderTarget[]
  let history: WebGLRenderTarget[]
  let held = false

  function target(w: number, h: number, more: object = {}) {
    const made = new WebGLRenderTarget(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), { depthBuffer: false, minFilter: LinearFilter, ...more })
    targets.push(made)
    return made
  }

  function dispose() {
    targets.forEach((t) => {
      t.depthTexture?.dispose()
      t.dispose()
    })
    targets = []
  }

  const draw = (scene: Scene, into: WebGLRenderTarget | null) => {
    renderer.setRenderTarget(into)
    renderer.render(scene, flat)
  }

  /** Softens a picture into `pair`, leaving the result in pair[0]. */
  function soften(from: Texture, pair: WebGLRenderTarget[]) {
    const { width, height } = pair[0]
    blur.uniforms.uMap.value = from
    ;(blur.uniforms.uStep.value as Vector2).set(1 / width, 0)
    draw(blur.scene, pair[1])
    blur.uniforms.uMap.value = pair[1].texture
    ;(blur.uniforms.uStep.value as Vector2).set(0, 1 / height)
    draw(blur.scene, pair[0])
  }

  return {
    size(width: number, height: number, next: Tier) {
      tier = next
      dispose()
      const hdr = { type: HalfFloatType }
      const part = tier.bloom || 4
      // With this many pixels, edges hardly show and anti-aliasing costs the most.
      const samples = width * height > 1_500_000 ? Math.min(tier.samples, 2) : tier.samples
      main = target(width, height, { ...hdr, depthBuffer: true, samples })
      if (tier.dof) main.depthTexture = new DepthTexture(main.width, main.height)
      // The rush's footage is 720 lines: drawing it any finer than this only costs time.
      const rush = Math.min(1, Math.sqrt(1_600_000 / (width * height)))
      over = target(width * rush, height * rush, hdr)
      small = [target(width / 2, height / 2, hdr), target(width / 2, height / 2, hdr)]
      tiny = [target(width / part, height / part, hdr), target(width / part, height / part, hdr)]
      history = tier.trail ? [target(width, height), target(width, height)] : []
      held = false
    },
    /** Where the scene is to be drawn. */
    main: () => main,
    /** The rush's own picture: shown by itself, then laid over the scene as it gives way. */
    over: () => over,
    layOver(opacity: number) {
      lay.uniforms.uMap.value = over.texture
      lay.uniforms.uOpacity.value = opacity
      draw(lay.scene, main)
    },
    finish(look: Look, from = main) {
      const u = lens.uniforms
      const bloom = tier.bloom > 0 && look.glow > 0
      const dof = tier.dof && look.dof > 0
      if (bloom) {
        bright.uniforms.uMap.value = from.texture
        draw(bright.scene, small[0])
        soften(small[0].texture, tiny)
      }
      if (dof) soften(main.texture, small)
      u.uMap.value = from.texture
      u.uBloom.value = bloom ? tiny[0].texture : null
      u.uSoft.value = dof ? small[0].texture : null
      u.uDepthMap.value = dof ? main.depthTexture : null
      u.uFocus.value = look.focus
      u.uDof.value = dof ? look.dof : 0
      u.uGlow.value = bloom ? look.glow : 0
      u.uFill.value = look.fill
      u.uTime.value = look.time
      const smear = tier.trail ? look.trail : 0
      u.uTrail.value = held ? smear : 0
      u.uBefore.value = smear ? history[0]?.texture : null
      if (!smear) {
        held = false
        return draw(lens.scene, null)
      }
      // Printed with a little of the frame before, kept for the next, and copied to the screen.
      draw(lens.scene, history[1])
      history.reverse()
      held = true
      copy.uniforms.uMap.value = history[0].texture
      draw(copy.scene, null)
    },
    dispose() {
      dispose()
      materials.forEach((m) => m.dispose())
      plane.dispose()
    },
  }
}
