/** Colour grading and effects on the GPU. Preview and export share this code, so both always match
 *  (canvas `filter` is not supported by every browser, notably Safari). */
export type Adjust = Record<'exposure' | 'brightness' | 'contrast' | 'highlights' | 'shadows' | 'saturation' | 'vibrance' | 'warmth' | 'tint' | 'hue' | 'fade' | 'sharpen' | 'blur' | 'vignette' | 'grain', number>
export type Look = { filter: string; strength: number; adjust: Adjust; effect: string; amount: number }

export const NEUTRAL: Adjust = { exposure: 0, brightness: 0, contrast: 0, highlights: 0, shadows: 0, saturation: 0, vibrance: 0, warmth: 0, tint: 0, hue: 0, fade: 0, sharpen: 0, blur: 0, vignette: 0, grain: 0 }
export const NO_LOOK: Look = { filter: 'Original', strength: 100, adjust: NEUTRAL, effect: 'None', amount: 60 }

export const SLIDERS: { group: string; items: [keyof Adjust, string, number][] }[] = [
  { group: 'Light', items: [['exposure', 'Exposure', -100], ['brightness', 'Brightness', -100], ['contrast', 'Contrast', -100], ['highlights', 'Highlights', -100], ['shadows', 'Shadows', -100]] },
  { group: 'Colour', items: [['saturation', 'Saturation', -100], ['vibrance', 'Vibrance', -100], ['warmth', 'Warmth', -100], ['tint', 'Tint', -100], ['hue', 'Hue', -100]] },
  { group: 'Detail', items: [['sharpen', 'Sharpness', 0], ['blur', 'Blur', 0], ['fade', 'Fade', 0], ['vignette', 'Vignette', 0], ['grain', 'Grain', 0]] },
]

type Preset = Partial<Adjust> & { mono?: number; sepia?: number }
export const FILTERS: Record<string, Preset> = {
  Original: {},
  'Kiki Amber': { sepia: 25, saturation: 30, warmth: 20, contrast: 6 },
  Vivid: { saturation: 40, contrast: 18, vibrance: 25 },
  'Golden Hour': { warmth: 45, sepia: 15, brightness: 6, saturation: 20, highlights: -10 },
  Portrait: { warmth: 10, shadows: 20, contrast: -5, vibrance: 15 },
  Cinema: { contrast: 22, saturation: -12, warmth: -12, tint: 6, shadows: -10, vignette: 20 },
  'Cool Breeze': { warmth: -35, brightness: 4, contrast: 6 },
  Drama: { contrast: 40, saturation: 10, shadows: -22, highlights: 8, vignette: 25 },
  Fade: { fade: 45, contrast: -12, saturation: -10 },
  Vintage: { sepia: 50, contrast: -10, fade: 20, grain: 25, vignette: 20 },
  'Soft Glow': { brightness: 12, contrast: -6, saturation: 14, highlights: 15 },
  Mono: { mono: 100 },
  Noir: { mono: 100, contrast: 38, brightness: -6, vignette: 30 },
  Sepia: { sepia: 100 },
}
export const EFFECTS = ['None', 'Glitch', 'RGB split', 'VHS', 'Pixelate', 'Mirror', 'Dreamy', 'Light leak', 'Zoom blur', 'Sparkle', 'Invert', 'Duotone']

const VERTEX = `attribute vec2 p; varying vec2 v; void main(){ v = vec2((p.x+1.)/2., (1.-p.y)/2.); gl_Position = vec4(p,0.,1.); }`
const KEYS = Object.keys(NEUTRAL) as (keyof Adjust)[]
const FRAGMENT = `
precision highp float;
varying vec2 v; uniform sampler2D img; uniform vec2 px; uniform float time, amount, mono, sepia; uniform int effect;
uniform float ${KEYS.map((k) => `u_${k}`).join(', ')};
float rand(vec2 c){ return fract(sin(dot(c, vec2(12.9898,78.233))) * 43758.5453); }
vec3 tex(vec2 c){ return texture2D(img, clamp(c, 0., 1.)).rgb; }
float lum(vec3 c){ return dot(c, vec3(.2126,.7152,.0722)); }
void main(){
  vec2 uv = v; float a = amount; float unit = max(1./px.x, 1./px.y);
  if (effect == 4) { vec2 cell = px * max(1., a * unit * .03); uv = (floor(uv/cell) + .5) * cell; }
  if (effect == 5) uv.x = uv.x > .5 ? 1. - uv.x : uv.x;
  if (effect == 1) { float row = floor(uv.y * 24.); float n = rand(vec2(row, floor(time * 8.))); if (n > .72) uv.x += (n - .86) * a * .25; }
  if (effect == 3) uv.x += sin(uv.y * 180. + time * 6.) * .0022 * a;
  vec3 c = tex(uv);
  if (u_blur > 0. || effect == 6) {
    float r = (u_blur * .00018 + (effect == 6 ? a * .006 : 0.)) * unit;
    vec3 sum = c; for (int i = 0; i < 24; i++) { float f = float(i) + 1.; float ang = f * 2.39996; sum += tex(uv + vec2(cos(ang), sin(ang)) * sqrt(f / 24.) * r * px); }
    sum /= 25.; c = effect == 6 ? mix(c, 1. - (1. - c) * (1. - sum * .6), a) : sum;
  }
  if (u_sharpen > 0.) { vec3 n = tex(uv + vec2(px.x,0.)) + tex(uv - vec2(px.x,0.)) + tex(uv + vec2(0.,px.y)) + tex(uv - vec2(0.,px.y)); c += (c - n * .25) * u_sharpen * .02; }
  if (effect == 1 || effect == 2 || effect == 3) { float o = a * (effect == 2 ? .014 : .008); c.r = tex(uv + vec2(o,0.)).r; c.b = tex(uv - vec2(o,0.)).b; }
  if (effect == 8) { vec3 sum = vec3(0.); for (int i = 0; i < 16; i++) sum += tex(.5 + (uv - .5) * (1. - a * .12 * float(i) / 16.)); c = sum / 16.; }
  c *= pow(2., u_exposure * .012);
  c += u_brightness * .003;
  c = (c - .5) * (1. + u_contrast * .008) + .5;
  float l = lum(c);
  c += u_shadows * .004 * (1. - smoothstep(0., .6, l)) + u_highlights * .004 * smoothstep(.4, 1., l);
  c.r += u_warmth * .0016; c.b -= u_warmth * .0016; c.g -= u_tint * .0012; c.r += u_tint * .0005; c.b += u_tint * .0005;
  l = lum(c); c = mix(vec3(l), c, max(0., 1. + u_saturation * .01));
  float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  c = mix(vec3(l), c, 1. + u_vibrance * .01 * (1. - clamp(sat, 0., 1.)));
  if (u_hue != 0.) { float h = u_hue * .0314159; vec3 k = vec3(.57735); c = c * cos(h) + cross(k, c) * sin(h) + k * dot(k, c) * (1. - cos(h)); }
  c = mix(c, vec3(lum(c)), mono * .01);
  c = mix(c, lum(c) * vec3(1.2, 1.0, .76), sepia * .01);
  c = mix(c, c * .75 + .18, u_fade * .01);
  if (effect == 3) c *= 1. - a * .18 * step(.5, fract(uv.y * 240.));
  if (effect == 7) { float g = 1. - distance(uv, vec2(.08 + .05 * sin(time), .12)); c = 1. - (1. - c) * (1. - vec3(1.,.5,.15) * pow(max(g, 0.), 2.) * a); }
  if (effect == 9) { vec2 g = floor(uv / (px * unit * .014)); float n = rand(g); if (n > .985) { vec2 f = abs(fract(uv / (px * unit * .014)) - .5); float star = max(0., .06 - min(f.x, f.y)) * 16. * max(0., .5 - max(f.x, f.y)) * 2.; c += star * a * (.6 + .4 * sin(time * 5. + n * 90.)); } }
  if (effect == 10) c = mix(c, 1. - c, a);
  if (effect == 11) c = mix(c, mix(vec3(.12,.05,.35), vec3(1.,.55,.12), smoothstep(.05, .95, lum(c))), a);
  c *= 1. - u_vignette * .009 * smoothstep(.25, .75, distance(v, vec2(.5)));
  if (u_grain > 0.) c += (rand(floor(v / (px * max(1., unit / 900.))) + fract(time)) - .5) * u_grain * .003;
  gl_FragColor = vec4(clamp(c, 0., 1.), 1.);
}`

type GL = { canvas: HTMLCanvasElement; gl: WebGLRenderingContext; loc: (name: string) => WebGLUniformLocation | null; max: number }
let shared: GL | null = null
function setup(): GL | null {
  if (shared && !shared.gl.isContextLost()) return shared
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl', { premultipliedAlpha: false })
  if (!gl) return null
  const program = gl.createProgram()!
  for (const [type, code] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, code); gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) { console.error(gl.getShaderInfoLog(shader)); return null }
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program); gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const p = gl.getAttribLocation(program, 'p')
  gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0)
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  for (const [k, value] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, value)
  const cache = new Map<string, WebGLUniformLocation | null>()
  const loc = (name: string) => { if (!cache.has(name)) cache.set(name, gl.getUniformLocation(program, name)); return cache.get(name)! }
  return (shared = { canvas, gl, loc, max: gl.getParameter(gl.MAX_TEXTURE_SIZE) as number })
}

/** Returns a canvas holding the graded picture. It is reused, so draw it straight away. */
export function grade(source: HTMLCanvasElement, look: Look, time = 0): HTMLCanvasElement {
  const preset = FILTERS[look.filter] ?? {}, k = look.strength / 100
  const value = (key: keyof Adjust) => Math.max(-100, Math.min(100, look.adjust[key] + (preset[key] ?? 0) * k))
  const effect = Math.max(0, EFFECTS.indexOf(look.effect))
  if (!effect && !(preset.mono || preset.sepia) && KEYS.every((key) => !value(key))) return source
  const s = setup()
  if (!s) return source
  const { gl, canvas, loc } = s
  const scale = Math.min(1, s.max / Math.max(source.width, source.height))
  const w = Math.round(source.width * scale), h = Math.round(source.height * scale)
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
  gl.viewport(0, 0, w, h)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source)
  gl.uniform2f(loc('px'), 1 / w, 1 / h)
  gl.uniform1f(loc('time'), time % 600)
  gl.uniform1f(loc('amount'), look.amount / 100)
  gl.uniform1i(loc('effect'), effect)
  gl.uniform1f(loc('mono'), (preset.mono ?? 0) * k)
  gl.uniform1f(loc('sepia'), (preset.sepia ?? 0) * k)
  for (const key of KEYS) gl.uniform1f(loc(`u_${key}`), value(key))
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  return canvas
}
export const canGrade = () => Boolean(setup())
