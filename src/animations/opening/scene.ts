/**
 * The opening in 3D: films rushing at the camera, then a round plate with the logo's shapes cut into
 * it as deep wells lined with film. The finished logo is the artwork itself, laid over this by the page.
 */
import {
  CanvasTexture, ColorManagement, DoubleSide, LinearFilter, LinearMipmapLinearFilter, LinearSRGBColorSpace, Mesh, OrthographicCamera,
  PerspectiveCamera, PlaneGeometry, Points, Scene, ShaderMaterial, Texture, Vector2, VideoTexture, WebGLRenderer,
  type IUniform,
} from 'three'
import * as build from './geometry.ts'
import { cameraPath, phoneFrame } from './camera.ts'
import { createLens, tiers, type Tier } from './lens.ts'
import * as glsl from './shaders.ts'
import { openingTokens as T } from '../tokens.ts'
import type { Quality } from './governor.ts'

export interface Rest {
  x: number
  y: number
  size: number
}

const clamp = (v: number) => Math.min(1, Math.max(0, v))
const ramp = (t: number, from: number, to: number) => {
  const v = clamp((t - from) / (to - from))
  return v * v * (3 - 2 * v)
}
const RANGE: [number, number] = [2, 6000]

/** The average colour of each tile of the still, for the light the films throw on the plate. */
function tileColours(still: HTMLImageElement | HTMLCanvasElement) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 3
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.drawImage(still, 0, 0, 3, 3)
  const data = context.getImageData(0, 0, 3, 3).data
  return (tile: number) => `rgb(${data[tile * 4]} ${data[tile * 4 + 1]} ${data[tile * 4 + 2]})`
}

export function createScene(canvas: HTMLCanvasElement, logo: HTMLImageElement, still: HTMLImageElement | HTMLCanvasElement) {
  // Textures are converted to linear light in the shaders, so three must leave them alone.
  ColorManagement.enabled = false
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
  renderer.outputColorSpace = LinearSRGBColorSpace
  renderer.autoClear = false

  const textures: Texture[] = []
  // Films are seen at slants: mipmaps with anisotropy keep them crisp there without sparkling.
  const texture = <V extends Texture>(source: V, mipmaps = false) => {
    source.minFilter = mipmaps ? LinearMipmapLinearFilter : LinearFilter
    source.generateMipmaps = mipmaps
    source.anisotropy = mipmaps ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 1
    source.needsUpdate = true
    textures.push(source)
    return source
  }
  const maps = build.lightMaps(tileColours(still))
  const shared: Record<string, IUniform> = {
    uAtlas: { value: texture(new Texture(still), true) },
    uCheap: { value: 0 },
    uInset: { value: new Vector2(1 / 854, 1 / 480) },
    uRush: { value: null },
    uOwn: { value: 0 },
    uLogo: { value: texture(new Texture(logo)) },
    uShade: { value: texture(new CanvasTexture(maps.shade)) },
    uSpill: { value: texture(new CanvasTexture(maps.spill)) },
    uTime: { value: 0 },
    uDepth: { value: 1 },
    uBevel: { value: 0 },
    uVariety: { value: 1 },
    uFill: { value: 0 },
    uWhite: { value: 0 },
    uRing: { value: 0 },
    uScale: { value: 1 },
  }
  const material = (vertexShader: string, fragmentShader: string, more: object = {}, uniforms: Record<string, IUniform> = {}) =>
    new ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...shared, ...uniforms }, side: DoubleSide, ...more })

  const world = new Scene()
  const meshes: (Mesh | Points)[] = []
  const add = <M extends Mesh | Points>(object: M, order: number) => {
    object.frustumCulled = false
    object.renderOrder = order
    world.add(object)
    meshes.push(object)
    return object
  }
  const walls = build.walls()
  // Mirrored walls, then the see-through floor over them: a reflection for the price of one more draw.
  add(new Mesh(walls, material(glsl.wallVertex, glsl.wallFragment, {}, { uMirror: { value: 1 } })), 0)
  add(new Mesh(build.floors(), material(glsl.floorVertex, glsl.floorFragment, { transparent: true })), 1)
  add(new Mesh(walls, material(glsl.wallVertex, glsl.wallFragment, { transparent: true }, { uMirror: { value: 0 } })), 2)
  add(new Mesh(build.bevels(), material(glsl.bevelVertex, glsl.bevelFragment, { transparent: true })), 3)
  add(new Mesh(build.face(), material(glsl.faceVertex, glsl.faceFragment, { transparent: true })), 4)
  add(new Points(build.dust(), material(glsl.dustVertex, glsl.dustFragment, { transparent: true, depthWrite: false })), 5)

  const rushUniforms = {
    uTiles: { value: new Vector2() },
    uZoom: { value: new Vector2(1, 1) },
    uScale: { value: 1 },
    uIn: { value: 0 },
    uStretch: { value: 0 },
    uAspect: { value: 1 },
  }
  const rush = new Scene()
  const quad = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    vertexShader: glsl.screenVertex,
    fragmentShader: glsl.rushFragment,
    uniforms: { uAtlas: shared.uAtlas, uInset: shared.uInset, uRush: shared.uRush, uOwn: shared.uOwn, ...rushUniforms },
    depthTest: false,
  }))
  rush.add(quad)
  const flat = new OrthographicCamera()

  const camera = new PerspectiveCamera(60, 1, ...RANGE)
  const lens = createLens(renderer, RANGE)
  let path: ReturnType<typeof cameraPath>
  let tier: Tier = tiers.high

  function drawRush(t: number) {
    let index = 0
    let start = 0
    while (index < T.slots.length - 1 && t >= start + T.slots[index]) start += T.slots[index++]
    const length = T.slots[index]
    const arrive = ramp(t, start, start + length * 0.75)
    const age = (from: number, span: number) => clamp((t - from) / span)
    const previous = index ? T.slots[index - 1] : 1
    rushUniforms.uTiles.value.set(T.order[Math.max(0, index - 1)], T.order[index])
    rushUniforms.uZoom.value.set(1.08 + 0.34 * age(start - previous, previous + length) ** 2, 1.08 + 0.2 * age(start, length * 2))
    rushUniforms.uScale.value = index ? 0.58 + 0.5 * arrive : 1.1
    rushUniforms.uIn.value = index ? ramp(t, start, start + length * 0.55) : ramp(t, -0.1, 0.25)
    // The rush gathers speed, and the stretch with it.
    rushUniforms.uStretch.value = 0.02 + 0.14 * (t / T.rush) ** 2 * (1 - 0.7 * ramp(t, T.rush - 0.3, T.rush + 0.2))
    renderer.render(rush, flat)
  }

  const video = (element: HTMLVideoElement, mipmaps = false) => texture(new VideoTexture(element), mipmaps)

  return {
    /** `rest` is where the flat logo must land, in CSS pixels. */
    resize(width: number, height: number, dpr: number, quality: Quality, rest: Rest) {
      tier = tiers[quality]
      shared.uCheap.value = tier.mirror ? 0 : 1
      const ratio = Math.min(dpr, tier.ratio)
      renderer.setPixelRatio(ratio)
      renderer.setSize(width, height, false)
      lens.size(width * ratio, height * ratio, tier)
      camera.aspect = width / height
      rushUniforms.uAspect.value = width / height
      shared.uScale.value = height * ratio
      // The flat logo sits on whole pixels, which may be half a pixel off the middle.
      camera.setViewOffset(width, height, width / 2 - rest.x - rest.size / 2, height / 2 - rest.y - rest.size / 2, width, height)
      path = cameraPath(width / height, (fov) => ((height / rest.size) * 320) / Math.tan((fov * Math.PI) / 360), phoneFrame(width))
    },
    /** The walls' footage, once it is playing; its tiles are `tile` pixels. */
    setAtlas(element: HTMLVideoElement) {
      shared.uAtlas.value = video(element, true)
      shared.uInset.value.set(1.5 / element.videoWidth, 1.5 / element.videoHeight)
    },
    /** The rush's own footage. */
    setRush(element: HTMLVideoElement) {
      shared.uRush.value = video(element)
      shared.uOwn.value = 1
    },
    /** Builds every shader and uploads the stills now, so that no phase stalls while it happens. */
    compile() {
      camera.position.set(0, 0, 600)
      camera.updateProjectionMatrix()
      renderer.compile(world, camera)
      renderer.compile(rush, flat)
      textures.forEach((t) => !(t instanceof VideoTexture) && renderer.initTexture(t))
    },
    render(t: number) {
      shared.uTime.value = t
      shared.uVariety.value = 1 - ramp(t, T.inside[3], T.hold[0] + 0.2)
      shared.uWhite.value = ramp(t, T.hold[1] + 0.2, T.flat - 0.1)
      shared.uRing.value = ramp(t, T.hold[1] + 0.35, T.flat)
      const fill = ramp(t, T.hold[1] + 0.3, T.flat)
      shared.uFill.value = fill

      const from = T.rush - 0.15
      let focus = 1000
      let speed = 0
      // Until the walls appear, the rush is the whole picture, and the scene's own buffer is left alone.
      const alone = t < from
      renderer.setRenderTarget(alone ? lens.over() : lens.main())
      renderer.setClearColor(0x000000)
      renderer.clear()
      if (alone) drawRush(t)
      else {
        const pose = path(t)
        const next = path(t + 0.05)
        shared.uDepth.value = pose.depth
        shared.uBevel.value = Math.min(1.7, pose.depth * 0.2)
        camera.position.set(...pose.position)
        camera.up.set(...pose.up).normalize()
        camera.lookAt(...pose.target)
        camera.fov = pose.fov
        camera.updateProjectionMatrix()
        focus = Math.hypot(...pose.position.map((v, i) => v - pose.target[i]))
        speed = Math.hypot(...pose.position.map((v, i) => next.position[i] - v)) / 0.05 / Math.max(focus, 60)
        renderer.render(world, camera)
      }
      // The last film of the rush fades to show that it was the end wall of a well.
      const opacity = 1 - ramp(t, T.rush - 0.15, T.rush + 0.45)
      if (opacity > 0 && !alone) {
        renderer.setRenderTarget(lens.over())
        drawRush(t)
        lens.layOver(opacity)
      }
      lens.finish({
        focus,
        // Shallow focus only down among the walls.
        dof: ramp(t, T.rush, T.rush + 0.5) * (1 - ramp(t, T.inside[3], T.steep[0])),
        glow: 0.4 * (1 - ramp(t, T.hold[1], T.flat - 0.2)),
        trail: t < T.rush ? 0.4 * (t / T.rush) ** 2 : Math.min(0.18, speed * 0.14) * (1 - ramp(t, T.hold[0], T.hold[1])),
        fill,
        time: t,
      }, alone ? lens.over() : lens.main())
    },
    onLost(listener: () => void) {
      canvas.addEventListener('webglcontextlost', listener, { once: true })
      return () => canvas.removeEventListener('webglcontextlost', listener)
    },
    dispose() {
      for (const mesh of [...meshes, quad]) {
        mesh.geometry.dispose()
        ;(mesh.material as ShaderMaterial).dispose()
      }
      textures.forEach((t) => t.dispose())
      lens.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
