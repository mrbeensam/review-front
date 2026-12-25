/**
 * The opening's shaders. The scene is lit in linear light and toned for the screen by the last pass;
 * the artwork passes through that untouched.
 */

/** Films all come from one atlas of 3 × 3 tiles, sixteen by nine each. */
const atlas = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform vec2 uInset; /* half a texel of one tile, so that neighbours never bleed in */
  vec3 linear(vec3 c) { return pow(c, vec3(2.2)); }
  vec3 film(float tile, vec2 uv) {
    vec2 cell = vec2(mod(tile, 3.0), floor(tile / 3.0));
    uv = clamp(uv, uInset, 1.0 - uInset);
    return linear(texture2D(uAtlas, vec2((cell.x + uv.x) / 3.0, 1.0 - (cell.y + 1.0 - uv.y) / 3.0)).rgb);
  }
  /* The part of a tile that covers a surface of the given shape, as object-fit: cover does. */
  vec2 cover(vec2 uv, float aspect) {
    float ratio = aspect / (16.0 / 9.0);
    return (uv - 0.5) * (ratio < 1.0 ? vec2(ratio, 1.0) : vec2(1.0, 1.0 / ratio)) + 0.5;
  }
  /* The overall colour of what a film is showing, for the light it throws. */
  vec3 glow(float tile) {
    return (film(tile, vec2(0.3, 0.3)) + film(tile, vec2(0.7, 0.4)) + film(tile, vec2(0.4, 0.7)) + film(tile, vec2(0.65, 0.75))) * 0.25;
  }
`

const logo = /* glsl */ `
  uniform sampler2D uLogo;
  varying vec2 vArt;
  vec3 artwork() { return pow(texture2D(uLogo, vec2(vArt.x / 640.0, 1.0 - vArt.y / 640.0)).rgb, vec3(2.2)); }
`

/** Seen from outside, what lies under the plate shows only through it, never past its edge. */
const underPlate = /* glsl */ `
  varying vec3 vUnder;
  void underPlate() {
    if (cameraPosition.z <= 0.0 || vUnder.z >= 0.0) return;
    vec3 crossing = mix(cameraPosition, vUnder, cameraPosition.z / (cameraPosition.z - vUnder.z));
    if (dot(crossing.xy, crossing.xy) > 320.0 * 320.0) discard;
  }
`

const art = 'vArt = vec2(position.x + 320.0, 320.0 - position.y);'

/** Walls of the wells; position.z is 0 at the foot of the bevel and -1 at the floor. */
export const wallVertex = /* glsl */ `
  ${atlas}
  uniform float uDepth;
  uniform float uBevel;
  uniform float uMirror;
  attribute vec4 panel; /* distance along the panel, its length, its own film, its other film */
  attribute vec2 facing;
  varying vec4 vPanel;
  varying float vHeight;
  varying float vKey;
  varying vec3 vBounce;
  varying vec2 vArt;
  varying vec3 vUnder;
  void main() {
    vPanel = panel;
    vHeight = position.z + 1.0;
    ${art}
    vKey = dot(facing, normalize(vec2(-0.5, 0.8)));
    /* Light from the film across the well. */
    vBounce = glow(mod(panel.w + 3.0, 9.0));
    float z = position.z * (uDepth - uBevel) - uBevel;
    if (uMirror > 0.5) z = -2.0 * uDepth - z;
    vUnder = vec3(position.xy, z);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vUnder, 1.0);
  }
`

export const wallFragment = /* glsl */ `
  ${atlas}
  ${logo}
  ${underPlate}
  uniform float uDepth;
  uniform float uMirror;
  uniform float uVariety;
  uniform float uFill;
  uniform float uTime;
  uniform float uCheap;
  varying vec4 vPanel;
  varying float vHeight;
  varying float vKey;
  varying vec3 vBounce;
  vec3 both(vec2 uv) { return mix(film(vPanel.z, uv), film(vPanel.w, uv), uVariety); }
  void main() {
    underPlate();
    /* Held to the wall: on a sliver of a triangle, anti-aliasing can ask for a point far outside it. */
    float height = clamp(vHeight, 0.0, 1.0);
    float along = vPanel.x / vPanel.y;
    /* The same way round from whichever side it is seen; a reflection is the other way. */
    if (gl_FrontFacing != (uMirror < 0.5)) along = 1.0 - along;
    /* Narrow walls squeeze the film a little rather than showing only a slice of it. */
    vec2 uv = cover(vec2(along, height), max(vPanel.y / max(uDepth, 1.0), 1.35));
    vec3 colour;
    float below = 1.0 - height;
    if (uMirror > 0.5 && uCheap > 0.5) {
      colour = both(uv) * 1.45 * exp(-below * 1.2);
    } else if (uMirror > 0.5) {
      /* A polished floor: softer the further the thing reflected is, and barely rippled. */
      uv.x += sin(vArt.y * 0.23 + vArt.x * 0.11 + uTime * 0.9) * 0.012 * below;
      float blur = 0.004 + 0.07 * below;
      colour = both(uv) * 0.28;
      colour += (both(uv + vec2(blur * 0.5, blur)) + both(uv - vec2(blur * 0.5, blur))) * 0.2;
      colour += (both(uv + vec2(-blur * 0.4, blur * 2.2)) + both(uv - vec2(-blur * 0.4, blur * 2.2))) * 0.16;
      colour *= 1.5 * exp(-below * 1.2);
    } else {
      colour = both(uv) * (0.8 + 0.3 * vKey);
    }
    /* A touch more contrast and light, so the films glow against the metal. */
    colour = pow(colour, vec3(1.08)) * (1.3 + 0.4 * height);
    colour += vBounce * 0.16 * (1.0 - 0.5 * height);
    /* Shade gathers where the wall meets the floor. */
    colour *= mix(0.4, 1.0, smoothstep(0.0, 0.22, height));
    /* Seen whole, from further off, each well's one film is lifted so that it still reads. */
    colour *= 1.0 + 0.3 * (1.0 - uVariety);
    gl_FragColor = vec4(mix(colour, artwork(), uFill), 1.0);
  }
`

export const bevelVertex = /* glsl */ `
  ${atlas}
  uniform float uBevel;
  attribute vec2 facing;
  attribute float tile;
  varying vec3 vNormal3;
  varying vec3 vWorld;
  varying vec3 vBounce;
  varying vec2 vArt;
  void main() {
    ${art}
    vNormal3 = normalize(vec3(facing * uBevel / 1.7, 1.0));
    vec3 p = vec3(position.xy, -position.z * uBevel);
    vWorld = p;
    vBounce = glow(tile);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`

/** Light on polished champagne: two lamps, the sharper one streaked by the brushing. */
const metal = /* glsl */ `
  float streaked(vec3 n, vec3 v, vec3 l, float wide, float narrow) {
    vec3 h = normalize(l + v);
    float nh = max(dot(n, h), 0.05);
    vec2 tilt = vec2(h.x - n.x * nh, h.y - n.y * nh) / vec2(wide, narrow);
    return exp(-dot(tilt, tilt) / (nh * nh)) * step(0.0, dot(n, l));
  }
  vec3 lamps(vec3 n, vec3 v, float time) {
    vec3 key = normalize(vec3(-0.45 + 0.18 * sin(time * 0.5), 0.55, 0.7));
    vec3 fill = normalize(vec3(0.7, -0.25, 0.45));
    return vec3(1.0, 0.8, 0.52) * streaked(n, v, key, 0.75, 0.3) + vec3(0.6, 0.55, 0.5) * streaked(n, v, fill, 0.5, 0.22) * 0.5;
  }
  /* A studio seen in the metal: broad soft boxes overhead and a dim floor. */
  vec3 room(vec3 r) {
    float box = smoothstep(0.45, 0.95, dot(r, normalize(vec3(-0.3, 0.6, 0.75))));
    float strip = smoothstep(0.75, 0.98, dot(r, normalize(vec3(0.75, 0.15, 0.6))));
    return vec3(0.05, 0.04, 0.03) + vec3(0.55, 0.45, 0.3) * box + vec3(0.3, 0.26, 0.2) * strip + vec3(0.12, 0.09, 0.06) * max(r.z, 0.0);
  }
`

export const bevelFragment = /* glsl */ `
  ${logo}
  ${metal}
  uniform float uTime;
  uniform float uFill;
  varying vec3 vNormal3;
  varying vec3 vWorld;
  varying vec3 vBounce;
  void main() {
    vec3 n = normalize(vNormal3);
    vec3 v = normalize(cameraPosition - vWorld);
    vec3 champagne = vec3(0.6, 0.45, 0.24);
    vec3 colour = champagne * (0.12 + room(reflect(-v, n)) * 1.3 + lamps(n, v, uTime) * 1.5) + vBounce * 0.45;
    gl_FragColor = vec4(mix(colour, artwork(), uFill), 1.0);
  }
`

export const floorVertex = /* glsl */ `
  uniform float uDepth;
  attribute vec4 box; /* the shape's bounds in artwork pixels */
  attribute float tile;
  varying vec2 vArt;
  varying vec2 vLocal;
  varying vec3 vWorld;
  varying float vAspect;
  varying float vTile;
  varying vec3 vUnder;
  void main() {
    ${art}
    vLocal = vec2((vArt.x - box.x) / (box.z - box.x), (box.w - vArt.y) / (box.w - box.y));
    vAspect = (box.z - box.x) / (box.w - box.y);
    vTile = tile;
    vWorld = vec3(position.xy, -uDepth);
    vUnder = vWorld;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vWorld, 1.0);
  }
`

/** Dark and polished among the walls, so their mirror shows; its own film, seen from above. */
export const floorFragment = /* glsl */ `
  ${atlas}
  ${logo}
  ${underPlate}
  uniform sampler2D uShade;
  uniform float uFill;
  uniform float uVariety;
  varying vec2 vLocal;
  varying vec3 vWorld;
  varying float vAspect;
  varying float vTile;
  void main() {
    underPlate();
    vec3 v = normalize(cameraPosition - vWorld);
    float open = texture2D(uShade, vec2(vArt.x / 640.0, 1.0 - vArt.y / 640.0)).r;
    float corner = mix(0.3, 1.0, smoothstep(0.45, 0.95, open));
    vec3 seen = film(vTile, cover(vLocal, vAspect)) * (1.45 + 0.4 * (1.0 - uVariety)) * corner;
    vec3 dark = vec3(0.004, 0.0035, 0.003) * corner;
    /* The flatter the view, the more the floor mirrors. */
    float mirror = 0.55 + 0.4 * pow(clamp(1.0 - v.z, 0.0, 1.0), 3.0);
    vec3 colour = mix(seen, dark, uVariety);
    float alpha = mix(0.93, 1.0 - mirror, uVariety);
    gl_FragColor = vec4(mix(colour, artwork(), uFill), mix(alpha, 1.0, uFill));
  }
`

export const faceVertex = /* glsl */ `
  varying vec2 vArt;
  varying vec3 vWorld;
  void main() {
    ${art}
    vWorld = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

/** A satin plate of finely brushed champagne bronze with a champagne rim, which turns into the artwork. */
export const faceFragment = /* glsl */ `
  ${logo}
  ${metal}
  uniform sampler2D uShade;
  uniform sampler2D uSpill;
  uniform float uWhite;
  uniform float uRing;
  uniform float uTime;
  varying vec3 vWorld;
  /* Without a sine, whose rounding would gather the grain into bands. */
  float hash(vec2 p) {
    vec3 q = fract(p.xyx * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
  }
  /* Straight brushing that keeps the same fineness on screen at any distance: the two nearest scales,
     cross-faded as mipmaps are, so that it never crawls. */
  float brushing() {
    float level = log2(max(fwidth(vArt.y), 0.02) * 2.2);
    float scale = exp2(-floor(level));
    vec2 p = vec2(vArt.x * 0.06, vArt.y) * scale;
    return mix(noise(p), noise(p * 0.5 + 17.0), fract(level)) - 0.5;
  }
  void main() {
    vec2 from = vArt - 320.0;
    float radius = length(from);
    float brushed = brushing();
    float rim = smoothstep(297.0, 300.0, radius);
    /* The rim is rounded: its two edges lean. */
    float lean = rim * clamp((radius - 310.0) / 11.0, -1.0, 1.0) * 0.7;
    vec3 n = normalize(vec3(vec2(from.x, -from.y) / max(radius, 1.0) * lean + vec2(0.0, brushed * 0.025), 1.0));
    vec3 v = normalize(cameraPosition - vWorld);
    vec3 reflected = room(reflect(-v, n));
    vec3 light = lamps(n, v, uTime);
    vec2 uv = vec2(vArt.x / 640.0, 1.0 - vArt.y / 640.0);
    vec3 bronze = vec3(0.012, 0.011, 0.0095) + vec3(0.088, 0.077, 0.06) * (reflected * 0.55 + light * 0.7) * (1.0 + brushed * 0.12);
    vec3 champagne = vec3(0.56, 0.45, 0.29) * (0.11 + reflected * 0.65 + light * 0.55);
    vec3 plate = mix(bronze, champagne, rim);
    /* Shade at the lip of each well, and the film's colour spilling out of it. */
    plate *= 1.0 - 0.45 * texture2D(uShade, uv).r;
    plate += texture2D(uSpill, uv).rgb * 0.22;
    gl_FragColor = vec4(mix(plate, artwork(), mix(uWhite, uRing, rim)), 1.0);
  }
`

/** Dust in the beams above the plate: soft, lit by the film below it, larger and fainter up close. */
export const dustVertex = /* glsl */ `
  uniform sampler2D uSpill;
  uniform float uTime;
  uniform float uScale;
  attribute float seed;
  varying vec3 vLight;
  varying float vAlpha;
  void main() {
    vec3 p = position + vec3(sin(uTime * 0.3 + seed * 6.0) * 14.0, cos(uTime * 0.23 + seed * 9.0) * 14.0, mod(uTime * (3.0 + seed * 4.0), 50.0));
    vLight = vec3(0.5, 0.4, 0.26) + texture2D(uSpill, vec2((p.x + 320.0) / 640.0, (p.y + 320.0) / 640.0)).rgb * 2.0;
    vec4 view = modelViewMatrix * vec4(p, 1.0);
    float size = (1.2 + 2.6 * seed * seed) * uScale / max(-view.z, 1.0);
    vAlpha = 0.3 * clamp(7.0 / max(size, 1.0), 0.12, 1.0);
    gl_PointSize = clamp(size, 1.0, 26.0);
    gl_Position = projectionMatrix * view;
  }
`

export const dustFragment = /* glsl */ `
  uniform float uFill;
  varying vec3 vLight;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    gl_FragColor = vec4(vLight, max(0.0, 1.0 - d * d) * vAlpha * (1.0 - uFill));
  }
`

export const screenVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

/**
 * Two films full screen: the one in front flies up towards the camera, over the one before it. They
 * come from the rush's own footage (the one behind above the one in front) or, failing that, the atlas.
 */
export const rushFragment = /* glsl */ `
  ${atlas}
  uniform sampler2D uRush;
  uniform float uOwn;
  uniform vec2 uTiles;  /* behind, in front */
  uniform vec2 uZoom;
  uniform float uScale; /* how much of the screen the front film covers yet */
  uniform float uIn;
  uniform float uStretch;
  uniform float uAspect;
  varying vec2 vUv;
  vec3 moving(float tile, float half_, vec2 p, float zoom) {
    vec3 sum = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      float pull = 1.0 - uStretch * float(i) / 4.0;
      vec2 uv = cover(p * pull / zoom + 0.5, uAspect);
      if (uOwn > 0.5) sum += linear(texture2D(uRush, vec2(uv.x, half_ + clamp(uv.y, 0.001, 0.999) * 0.5)).rgb);
      else sum += film(tile, uv);
    }
    return sum / 4.0;
  }
  void main() {
    vec2 p = vUv - 0.5;
    vec3 colour = moving(uTiles.x, 0.5, p, uZoom.x);
    vec2 card = p / uScale;
    float inside = smoothstep(0.5, 0.44, abs(card.x)) * smoothstep(0.5, 0.44, abs(card.y));
    /* The film in front throws a shadow, so the two read as layers. */
    float shadow = smoothstep(0.66, 0.46, max(abs(card.x), abs(card.y)));
    colour *= 1.0 - 0.6 * uIn * shadow;
    colour = mix(colour, moving(uTiles.y, 0.0, card, uZoom.y), uIn * inside);
    gl_FragColor = vec4(colour * (1.0 - 0.3 * dot(p, p)), 1.0);
  }
`

/** Draws one picture over another with a given strength: used to lay the fading rush over the plate. */
export const layFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() { gl_FragColor = vec4(texture2D(uMap, vUv).rgb, uOpacity); }
`

/** Keeps what is bright, for the bloom. */
export const brightFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uThreshold;
  varying vec2 vUv;
  void main() {
    vec3 c = texture2D(uMap, vUv).rgb;
    float peak = max(c.r, max(c.g, c.b));
    gl_FragColor = vec4(c * smoothstep(uThreshold, uThreshold + 0.5, peak), 1.0);
  }
`

export const blurFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec2 uStep;
  varying vec2 vUv;
  void main() {
    vec3 sum = texture2D(uMap, vUv).rgb * 0.227;
    sum += (texture2D(uMap, vUv + uStep * 1.385).rgb + texture2D(uMap, vUv - uStep * 1.385).rgb) * 0.316;
    sum += (texture2D(uMap, vUv + uStep * 3.231).rgb + texture2D(uMap, vUv - uStep * 3.231).rgb) * 0.0705;
    gl_FragColor = vec4(sum, 1.0);
  }
`

/**
 * The lens and the print: depth of field, bloom, filmic toning, the screen's gamma, a light vignette,
 * and grain that also breaks up banding. All of it lets go as the artwork takes over (uFill).
 */
export const lensFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform sampler2D uBloom;
  uniform sampler2D uSoft;
  uniform sampler2D uDepthMap;
  uniform vec2 uRange;  /* near and far planes */
  uniform float uFocus;
  uniform float uDof;
  uniform float uGlow;
  uniform float uFill;
  uniform float uTime;
  uniform sampler2D uBefore;
  uniform float uTrail;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  vec3 filmic(vec3 c) { return clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0); }
  void main() {
    vec3 colour = texture2D(uMap, vUv).rgb;
    if (uDof > 0.0) {
      float z = texture2D(uDepthMap, vUv).r * 2.0 - 1.0;
      float away = 2.0 * uRange.x * uRange.y / (uRange.y + uRange.x - z * (uRange.y - uRange.x));
      float blurred = clamp(abs(away - uFocus) / (uFocus * 1.6) - 0.25, 0.0, 1.0);
      colour = mix(colour, texture2D(uSoft, vUv).rgb, blurred * uDof);
    }
    colour += texture2D(uBloom, vUv).rgb * uGlow;
    vec2 p = vUv - 0.5;
    vec3 toned = pow(filmic(colour * 1.25 * (1.0 - 0.5 * dot(p, p))), vec3(1.0 / 2.2));
    vec3 plain = pow(colour, vec3(1.0 / 2.2));
    vec3 result = mix(toned, plain, uFill);
    /* The page's obsidian is as dark as the picture gets. */
    result = vec3(8.0 / 255.0) + result * (247.0 / 255.0);
    result += (hash(gl_FragCoord.xy + fract(uTime) * 61.7) - 0.5) * 0.018 * (1.0 - uFill);
    /* Motion blur, by holding on to a little of the frame before. */
    if (uTrail > 0.0) result = mix(result, texture2D(uBefore, vUv).rgb, uTrail);
    gl_FragColor = vec4(result, 1.0);
  }
`
