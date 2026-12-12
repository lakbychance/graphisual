// (Graphisual fork) Everything the controls' runtime (runtime.ts) asked of the GPU: the shader, the
// two layers' textures and their uploads, the draw and the copy onto the control's canvas, cut out
// of runtime.ts word for word, with no page in it. The page runs it where the glass has no lane
// (runtime.ts, as the kit did); in the glass's lane the worker runs it (lane-worker.ts).

// The quad three's PlaneGeometry drew: two triangles that meet on the same diagonal, each corner
// with its place in the layers (v = 1 at the top).
const QUAD = new Float32Array([-1, 1, 0, 1, -1, -1, 0, 0, 1, 1, 1, 1, -1, -1, 0, 0, 1, -1, 1, 0, 1, 1, 1, 1])

const VERTEX = `#version 300 es
in vec2 aPos;
in vec2 aUv;
out vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`

// Hero slider constants (params.ts), as they stand in the shader: centre flatness 1.4 (its
// inverse, 0.7142857142857143), normal strength 42, edge distortion 1.6, fresnel power 6, rim
// width 1.1. The engine darkens linear colour; on sRGB values the same factor is k^(1 / 2.2),
// the 0.45454545454545453 below. q… is the rounded box's distance, written out where it is used:
// ( length( max( q, 0 ) ) + min( max( q.x, q.y ), 0 ) ) - radius.
//
// Do not tidy this source. A GPU's compiler rounds by the shape of an expression: the same maths
// in helper functions, or the values as plain uniforms and not a block, came out one level of
// colour off in a few pixels of every thousand controls. As it stands it matches three's output
// on every pixel. (No backtick may appear in it: it is a template string.)
const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

layout( std140 ) uniform Lens {
  vec2 uSize;
  float uUnit;
  vec2 uCenter;
  vec2 uStretch;
  vec2 uHalf;
  float uRadius;
  float uBevel;
  float uRefract;
  vec2 uShift;
  float uMag;
  float uDisp;
  float uBlurC;
  float uBlurE;
  float uBlurShift;
  vec3 uSurface;
  float uTopRefl;
  vec3 uFrostCenter;
  vec3 uFrostEdge;
  float uFrost;
  float uInner;
  vec2 uLightDir;
  float uLightMix;
  float uDevicePx;
  float uRim;
  float uCaustic;
  vec4 uLight;
  float uLensOn;
  float uFgHide;
  float uShSoft;
  float uShOff;
  float uShOp;
};
uniform sampler2D uBack;
uniform sampler2D uFront;

in vec2 vUv;
out vec4 outColor;

vec2 px;
vec2 p;
vec2 st;
vec2 stBack;
vec4 baseTexel;
vec4 base;
vec2 local;
vec2 q;
float dist;
vec2 qH;
float h;
vec2 qHx;
vec2 qHy;
vec3 normal;
float depth;
float edge;
vec2 qDx;
vec2 qDy;
vec2 sdfDir;
vec2 refr;
vec2 origin;
vec2 magnified;
vec2 atG;
vec2 uvG;
float disp;
vec2 atR;
vec2 uvR;
vec2 stR;
float lod;
vec4 texelR;
vec2 uvGreen;
vec2 stG;
vec4 texelG;
vec2 atB;
vec2 uvB;
vec2 stB;
vec4 texelB;
vec3 glass;
float nx;
float up;
float left;
float right;
float down;
float lightCos;
float facing;
vec3 rimCol;
float away;
float lean;
float rimW;
float aa;
float mask;
vec2 stFg;
vec2 stFront;
vec4 fgTexel;
vec4 fg;
vec2 qNear;
vec2 qFar;
float keep;
vec4 col;

void main() {
  px = ( vec2( vUv.x, ( 1.0 - vUv.y ) ) * uSize );
  p = ( px / vec2( uUnit ) );
  st = vec2( vUv.x, vUv.y );
  stBack = st;
  baseTexel = texture( uBack, stBack );
  base = baseTexel;

  // The lens: this pixel from its centre, and how far outside its edge (negative inside)
  local = ( ( p - uCenter ) / uStretch );
  q = ( ( abs( local ) - uHalf ) + vec2( uRadius ) );
  dist = ( ( length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ) ) - uRadius );

  // Surface normal from the bevel height field (0 at the rim, 1 across the flat middle)
  qH = ( ( abs( local ) - uHalf ) + vec2( uRadius ) );
  h = sqrt( ( 1.0 - pow( ( 1.0 - pow( clamp( ( ( - ( ( length( max( qH, 0.0 ) ) + min( max( qH.x, qH.y ), 0.0 ) ) - uRadius ) ) / uBevel ), 0.0, 1.0 ), 0.7142857142857143 ) ), 2.0 ) ) );
  qHx = ( ( abs( ( local + vec2( 1.25, 0.0 ) ) ) - uHalf ) + vec2( uRadius ) );
  qHy = ( ( abs( ( local + vec2( 0.0, 1.25 ) ) ) - uHalf ) + vec2( uRadius ) );
  normal = normalize( vec3( ( - ( ( vec2( ( sqrt( ( 1.0 - pow( ( 1.0 - pow( clamp( ( ( - ( ( length( max( qHx, 0.0 ) ) + min( max( qHx.x, qHx.y ), 0.0 ) ) - uRadius ) ) / uBevel ), 0.0, 1.0 ), 0.7142857142857143 ) ), 2.0 ) ) ) - h ), ( sqrt( ( 1.0 - pow( ( 1.0 - pow( clamp( ( ( - ( ( length( max( qHy, 0.0 ) ) + min( max( qHy.x, qHy.y ), 0.0 ) ) - uRadius ) ) / uBevel ), 0.0, 1.0 ), 0.7142857142857143 ) ), 2.0 ) ) ) - h ) ) / vec2( 1.25 ) ) * vec2( 42.0 ) ) ), 1.0 ) );
  depth = clamp( ( 1.0 - h ), 0.0, 1.0 );
  edge = smoothstep( ( uBevel * 0.35 ), 0.0, ( - dist ) );
  qDx = ( ( abs( ( local + vec2( 1.25, 0.0 ) ) ) - uHalf ) + vec2( uRadius ) );
  qDy = ( ( abs( ( local + vec2( 0.0, 1.25 ) ) ) - uHalf ) + vec2( uRadius ) );
  sdfDir = normalize( vec2( ( ( ( length( max( qDx, 0.0 ) ) + min( max( qDx.x, qDx.y ), 0.0 ) ) - uRadius ) - dist ), ( ( ( length( max( qDy, 0.0 ) ) + min( max( qDy.x, qDy.y ), 0.0 ) ) - uRadius ) - dist ) ) );

  // Refraction with chromatic dispersion; the layers are read where nothing was drawn as the
  // surface the control sits on
  refr = ( - ( ( sdfDir * vec2( uRefract ) ) * vec2( pow( edge, 1.6 ) ) ) );
  origin = ( uCenter + uShift );
  magnified = ( local * vec2( ( 1.0 / ( ( uMag * h ) + 1.0 ) ) ) );
  atG = ( ( ( origin + magnified ) + refr ) * vec2( uUnit ) );
  uvG = clamp( vec2( ( atG.x / uSize.x ), ( 1.0 - ( atG.y / uSize.y ) ) ), vec2( 0.0005, 0.0005 ), vec2( 0.9995, 0.9995 ) );
  disp = ( uDisp * 0.35 );
  atR = ( ( ( origin + magnified ) + ( refr * vec2( ( disp + 1.0 ) ) ) ) * vec2( uUnit ) );
  uvR = clamp( vec2( ( atR.x / uSize.x ), ( 1.0 - ( atR.y / uSize.y ) ) ), vec2( 0.0005, 0.0005 ), vec2( 0.9995, 0.9995 ) );
  stR = uvR;
  lod = max( ( mix( uBlurC, uBlurE, pow( edge, 1.3 ) ) + uBlurShift ), 0.0 );
  texelR = textureLod( uBack, stR, lod );
  uvGreen = uvG;
  stG = uvGreen;
  texelG = textureLod( uBack, stG, lod );
  atB = ( ( ( origin + magnified ) + ( refr * vec2( ( 1.0 - disp ) ) ) ) * vec2( uUnit ) );
  uvB = clamp( vec2( ( atB.x / uSize.x ), ( 1.0 - ( atB.y / uSize.y ) ) ), vec2( 0.0005, 0.0005 ), vec2( 0.9995, 0.9995 ) );
  stB = uvB;
  texelB = textureLod( uBack, stB, lod );
  glass = vec3( ( texelR.xyz + ( vec3( ( 1.0 - texelR.w ) ) * uSurface ) ).x, ( texelG.xyz + ( vec3( ( 1.0 - texelG.w ) ) * uSurface ) ).y, ( texelB.xyz + ( vec3( ( 1.0 - texelB.w ) ) * uSurface ) ).z );

  // Top reflection
  nx = ( local.x / uHalf.x );
  glass = ( glass * pow( clamp( ( vec3( 1.0 ) - ( vec3( 1.0, 1.0, 0.72 ) * vec3( ( ( ( ( smoothstep( 0.75, -0.05, ( local.y / uHalf.y ) ) * ( ( nx * -0.12 ) + 1.0 ) ) * uTopRefl ) * 0.6 ) + 0.02 ) ) ) ), vec3( 0.0 ), vec3( 1.0 ) ), vec3( 0.45454545454545453 ) ) );

  // Frosted resting state
  glass = mix( glass, mix( uFrostCenter, uFrostEdge, pow( depth, 1.6 ) ), uFrost );

  // Inner shading
  up = clamp( ( - sdfDir.y ), 0.0, 1.0 );
  left = clamp( ( - sdfDir.x ), 0.0, 1.0 );
  right = clamp( sdfDir.x, 0.0, 1.0 );
  down = clamp( sdfDir.y, 0.0, 1.0 );
  glass = ( glass * vec3( pow( clamp( ( 1.0 - ( ( ( smoothstep( ( uBevel * -0.19 ), ( uBevel * -0.024 ), dist ) * ( ( ( up + ( left * 0.6 ) ) + ( right * 0.3 ) ) + ( down * 0.15 ) ) ) * uInner ) * 2.2 ) ), 0.0, 1.0 ), 0.45454545454545453 ) ) );
  glass = ( glass * vec3( pow( clamp( ( 1.0 - ( ( ( smoothstep( ( uBevel * -0.73 ), ( uBevel * -0.13 ), dist ) * left ) * uInner ) * 2.0 ) ), 0.0, 1.0 ), 0.45454545454545453 ) ) );
  glass = ( glass * vec3( pow( clamp( ( 1.0 - ( ( ( exp( ( - pow( ( ( dist + ( uBevel * 0.45 ) ) / ( uBevel * 0.26 ) ), 2.0 ) ) ) * ( ( ( ( right * 0.9 ) + ( up * 0.5 ) ) + ( left * 0.4 ) ) + ( down * 0.3 ) ) ) * uInner ) * 1.5 ) ), 0.0, 1.0 ), 0.45454545454545453 ) ) );

  // Rim light + fresnel. With a pointer on the page the rim faces the cursor instead: a bright
  // lit side and a faint cool bounce on the far side, so the highlight drifts a little as the
  // cursor moves. Only lean the fixed studio lighting toward the cursor (0.4): a full swing
  // reads as fake.
  lightCos = dot( sdfDir, uLightDir );
  facing = clamp( lightCos, 0.0, 1.0 );
  rimCol = mix( vec3( 1.0, 1.0, 1.0 ), mix( vec3( 0.82, 0.9, 1.08 ), vec3( 1.2, 0.95, 0.78 ), smoothstep( 0.1, -0.5, nx ) ), ( down * 0.6 ) );
  away = clamp( ( - lightCos ), 0.0, 1.0 );
  lean = ( uLightMix * 0.4 );
  rimCol = mix( rimCol, vec3( 0.12, 0.6, 1.2 ), ( mix( left, away, lean ) * 0.85 ) );
  rimW = max( ( uDevicePx * 1.1 ), 1.0 );
  glass = ( glass + ( rimCol * vec3( ( ( ( smoothstep( ( rimW * 1.6 ), 0.0, abs( ( dist + ( rimW * 1.8 ) ) ) ) * mix( ( ( ( ( pow( right, 2.0 ) * exp( ( - pow( ( local.y / 30.0 ), 2.0 ) ) ) ) * 0.9 ) + ( pow( down, 2.0 ) * 0.2 ) ) + ( pow( left, 2.0 ) * 0.55 ) ), ( ( pow( facing, 2.0 ) * 0.9 ) + ( pow( away, 2.0 ) * 0.55 ) ), lean ) ) * uRim ) + ( ( pow( clamp( ( 1.0 - normal.z ), 0.0, 1.0 ), 6.0 ) * mix( right, facing, lean ) ) * 0.02 ) ) ) ) );

  // Caustic
  glass = ( glass + ( vec3( 1.0, 0.92, 0.86 ) * vec3( ( ( smoothstep( 0.72, 0.98, depth ) * down ) * uCaustic ) ) ) );

  // Pointer light (LIGHT in engine.ts): white laid over the glass, strongest under the
  // pointer and falling off evenly to nothing at its radius.
  glass = mix( glass, vec3( 1.0, 1.0, 1.0 ), ( uLight.w * max( ( 1.0 - ( length( ( ( p - uCenter ) - uLight.xy ) ) / max( uLight.z, 0.001 ) ) ), 0.0 ) ) );

  // The edge of the lens, one pixel soft
  aa = max( fwidth( dist ), 0.0001 );
  mask = ( smoothstep( aa, ( - aa ), dist ) * uLensOn );

  // Foreground layer on top (optionally hidden inside the clear lens)
  stFg = vec2( vUv.x, vUv.y );
  stFront = stFg;
  fgTexel = texture( uFront, stFront );
  fg = ( fgTexel * vec4( ( 1.0 - ( ( mask * ( 1.0 - uFrost ) ) * uFgHide ) ) ) );

  // Glass drop shadow (tight + ambient), kept close to the glass and faded at the canvas border
  qNear = ( ( abs( ( local - vec2( 0.0, uShOff ) ) ) - uHalf ) + vec2( uRadius ) );
  qFar = ( ( abs( ( local - vec2( 0.0, ( uShOff * 1.6 ) ) ) ) - uHalf ) + vec2( uRadius ) );
  keep = pow( clamp( ( 1.0 - ( ( clamp( ( ( ( ( ( 1.0 - smoothstep( -6.0, uShSoft, ( ( length( max( qNear, 0.0 ) ) + min( max( qNear.x, qNear.y ), 0.0 ) ) - uRadius ) ) ) * uShOp ) + ( ( 1.0 - smoothstep( -10.0, ( uShSoft * 1.5 ), ( ( length( max( qFar, 0.0 ) ) + min( max( qFar.x, qFar.y ), 0.0 ) ) - uRadius ) ) ) * uShOp ) ) * ( ( smoothstep( -0.1, 0.9, ( local.y / uHalf.y ) ) * 0.92 ) + 0.08 ) ) * smoothstep( -4.0, 14.0, dist ) ), 0.0, 0.85 ) * smoothstep( 0.0, 14.0, min( min( px.x, px.y ), min( ( uSize.x - px.x ), ( uSize.y - px.y ) ) ) ) ) * uLensOn ) ), 0.0, 1.0 ), 0.45454545454545453 );

  // Outside the lens the backdrop under its shadow, inside it the glass, and the foreground over both
  col = ( fg + ( mix( vec4( ( base.xyz * vec3( keep ) ), ( base.w + ( ( 1.0 - base.w ) * ( 1.0 - keep ) ) ) ), vec4( clamp( glass, vec3( 0.0 ), vec3( 1.0 ) ), 1.0 ), mask ) * vec4( ( 1.0 - fg.w ) ) ) );
  outColor = max( vec4( col.xyz, col.w ), 0.0 );
}
`

/** The members of the shader's Lens block, as createUniforms() names them. */
const UNIFORMS = ['uSize', 'uUnit', 'uCenter', 'uStretch', 'uHalf', 'uRadius', 'uBevel', 'uRefract', 'uShift', 'uMag', 'uDisp', 'uBlurC', 'uBlurE', 'uBlurShift', 'uSurface', 'uTopRefl', 'uFrostCenter', 'uFrostEdge', 'uFrost', 'uInner', 'uLightDir', 'uLightMix', 'uDevicePx', 'uRim', 'uCaustic', 'uLight', 'uLensOn', 'uFgHide', 'uShSoft', 'uShOff', 'uShOp'] as const

/** How many numbers each member of the Lens block takes, in UNIFORMS' order: a view's uniforms as one row of numbers (`packUniforms`). */
const SIZES = [2, 1, 2, 2, 2, 1, 1, 1, 2, 1, 1, 1, 1, 1, 3, 1, 3, 3, 1, 1, 2, 1, 1, 1, 1, 4, 1, 1, 1, 1, 1]
export const UNIFORM_FLOATS = SIZES.reduce((a, b) => a + b, 0)

type Vec2 = [number, number]
type Vec3 = [number, number, number]
type Vec4 = [number, number, number, number]

/** What a view last asked the shader for. Lengths are in design units unless they say otherwise. */
export function createUniforms() {
  return {
    size: [1, 1] as Vec2,
    unit: 1,
    devicePx: 1,
    blurShift: 0,
    center: [0, 0] as Vec2,
    half: [1, 1] as Vec2,
    radius: 1,
    bevel: 1,
    refract: 0,
    mag: 0,
    disp: 0,
    blurC: 0.35,
    blurE: 2.2,
    frost: 0,
    rim: 0.55,
    caustic: 0.08,
    inner: 0.1,
    topRefl: 0.3,
    shOp: 0.12,
    shSoft: 34,
    shOff: 22,
    stretch: [1, 1] as Vec2,
    shift: [0, 0] as Vec2,
    frostCenter: [0.98, 0.98, 0.99] as Vec3,
    frostEdge: [0.89, 0.89, 0.91] as Vec3,
    surface: [0.87, 0.87, 0.89] as Vec3,
    lensOn: 1,
    // Cursor light: direction from the lens to the pointer and its fade-in amount.
    lightDir: [0, -1] as Vec2,
    lightMix: 0,
    // Pointer light: its centre from the lens centre and its radius (design units), and how white.
    light: [0, 0, 1, 0] as Vec4,
    fgHide: 0,
  }
}
export type Uniforms = ReturnType<typeof createUniforms>

/** A view's uniforms as one row of numbers, in UNIFORMS' order: what `present` takes, on the page or in the worker. */
export function packUniforms(u: Uniforms, out = new Float32Array(UNIFORM_FLOATS)) {
  let i = 0
  out[i++] = u.size[0]
  out[i++] = u.size[1]
  out[i++] = u.unit
  out[i++] = u.center[0]
  out[i++] = u.center[1]
  out[i++] = u.stretch[0]
  out[i++] = u.stretch[1]
  out[i++] = u.half[0]
  out[i++] = u.half[1]
  out[i++] = u.radius
  out[i++] = u.bevel
  out[i++] = u.refract
  out[i++] = u.shift[0]
  out[i++] = u.shift[1]
  out[i++] = u.mag
  out[i++] = u.disp
  out[i++] = u.blurC
  out[i++] = u.blurE
  out[i++] = u.blurShift
  out[i++] = u.surface[0]
  out[i++] = u.surface[1]
  out[i++] = u.surface[2]
  out[i++] = u.topRefl
  out[i++] = u.frostCenter[0]
  out[i++] = u.frostCenter[1]
  out[i++] = u.frostCenter[2]
  out[i++] = u.frostEdge[0]
  out[i++] = u.frostEdge[1]
  out[i++] = u.frostEdge[2]
  out[i++] = u.frost
  out[i++] = u.inner
  out[i++] = u.lightDir[0]
  out[i++] = u.lightDir[1]
  out[i++] = u.lightMix
  out[i++] = u.devicePx
  out[i++] = u.rim
  out[i++] = u.caustic
  out[i++] = u.light[0]
  out[i++] = u.light[1]
  out[i++] = u.light[2]
  out[i++] = u.light[3]
  out[i++] = u.lensOn
  out[i++] = u.fgHide
  out[i++] = u.shSoft
  out[i++] = u.shOff
  out[i++] = u.shOp
  return out
}

/** A layer as the GPU takes it, and a canvas's 2D context, on the page or in a worker. */
type Layer = HTMLCanvasElement | OffscreenCanvas
type Target = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

export type ControlsGl = {
  /** False between a lost context and its return: nothing is drawn. */
  alive: () => boolean
  /** Uploads a layer into its texture (made on first use), the backdrop with its mipmaps for the blur. */
  upload: (tex: WebGLTexture | null, unit: number, layer: Layer, mipmapped: boolean) => WebGLTexture | null
  /** Draws a view (its two layers and its uniforms, `packUniforms`) and copies it onto the view's canvas. */
  present: (ctx: Target, devW: number, devH: number, bgTex: WebGLTexture | null, fgTex: WebGLTexture | null, values: Float32Array) => void
  drop: (tex: WebGLTexture | null) => void
  /** Gives the context back to the browser. */
  dispose: () => void
}

/**
 * The drawing on `glCanvas` (a canvas of the page, or of a worker). `lost`: the context is gone
 * (nothing is drawn until it is back); `restored`: it is back, and every texture is to be made again.
 * Throws where there is no WebGL2.
 */
export function createControlsGl(glCanvas: Layer, lost: () => void, restored: () => void): ControlsGl {
  const context = glCanvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false }) as WebGL2RenderingContext | null
  if (!context) throw new Error('WebGL2 is not available')
  const gl = context
  let glW = 0
  let glH = 0
  /** Where each member of the Lens block starts, in floats, and the block as it is sent. */
  let at: number[] = []
  let block = new Float32Array(0)
  let alive = false

  /** The program, the quad and the state every draw shares. Again after a lost context comes back. */
  function setUp() {
    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!
      gl.shaderSource(sh, src)
      gl.compileShader(sh)
      return sh
    }
    const vs = compile(gl.VERTEX_SHADER, VERTEX)
    const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT)
    const program = gl.createProgram()!
    gl.attachShader(program, vs)
    gl.attachShader(program, fs)
    gl.bindAttribLocation(program, 0, 'aPos')
    gl.bindAttribLocation(program, 1, 'aUv')
    gl.linkProgram(program)
    // A shader's own status is asked for only when linking fails (as in engine.ts).
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      if (gl.isContextLost()) return false
      for (const sh of [vs, fs]) if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) console.warn('[liquid-glass] control shader failed to compile', gl.getShaderInfoLog(sh))
      throw new Error('The glass shader did not link')
    }
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, QUAD, gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0)
    gl.enableVertexAttribArray(1)
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8)
    const lens = gl.getUniformBlockIndex(program, 'Lens')
    gl.uniformBlockBinding(program, lens, 0)
    const offsets: number[] = gl.getActiveUniforms(program, gl.getUniformIndices(program, [...UNIFORMS])!, gl.UNIFORM_OFFSET)
    at = offsets.map((offset) => offset / 4)
    block = new Float32Array(gl.getActiveUniformBlockParameter(program, lens, gl.UNIFORM_BLOCK_DATA_SIZE) / 4)
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, gl.createBuffer())
    gl.bufferData(gl.UNIFORM_BUFFER, block.byteLength, gl.DYNAMIC_DRAW)
    gl.uniform1i(gl.getUniformLocation(program, 'uBack'), 0)
    gl.uniform1i(gl.getUniformLocation(program, 'uFront'), 1)
    // The glass is opaque where it draws and the canvas is see-through elsewhere: nothing blends.
    gl.disable(gl.BLEND)
    gl.disable(gl.DEPTH_TEST)
    // The layers are 2D canvases: top row at v = 1, colour already multiplied by alpha, untouched.
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
    return true
  }
  alive = setUp()

  // A lost context takes the program and every texture with it. When it comes back they are
  // made again and every view is drawn again; until then the canvases keep their last picture.
  const onLost = (e: Event) => {
    e.preventDefault()
    alive = false
    lost()
  }
  const onRestored = () => {
    restored()
    glW = glCanvas.width
    glH = glCanvas.height
    alive = setUp()
  }
  glCanvas.addEventListener('webglcontextlost', onLost)
  glCanvas.addEventListener('webglcontextrestored', onRestored)

  return {
    alive: () => alive,
    upload(tex, unit, layer, mipmapped) {
      gl.activeTexture(gl.TEXTURE0 + unit)
      if (!tex) {
        tex = gl.createTexture()
        gl.bindTexture(gl.TEXTURE_2D, tex)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmapped ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR)
      } else gl.bindTexture(gl.TEXTURE_2D, tex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, layer)
      if (mipmapped) gl.generateMipmap(gl.TEXTURE_2D)
      return tex
    },
    present(ctx, devW, devH, bgTex, fgTex, values) {
      if (!alive || !bgTex || !fgTex) return
      // The shared GL canvas only grows, and each view is drawn into its top-left corner. Sizing
      // it to every view in turn gave it a new drawing buffer for each control on each frame: the
      // costliest call of a page with several controls.
      if (glW < devW || glH < devH) {
        glW = glCanvas.width = Math.max(glW, devW)
        glH = glCanvas.height = Math.max(glH, devH)
      }
      gl.viewport(0, glH - devH, devW, devH)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, bgTex)
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, fgTex)
      // (The members' values, each where the block has it.)
      for (let i = 0, from = 0; i < SIZES.length; from += SIZES[i++]) {
        for (let k = 0; k < SIZES[i]; k++) block[at[i] + k] = values[from + k]
      }
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, block)
      gl.drawArrays(gl.TRIANGLES, 0, 6)
      ctx.clearRect(0, 0, devW, devH)
      ctx.drawImage(glCanvas, 0, 0, devW, devH, 0, 0, devW, devH)
    },
    drop: (tex) => gl.deleteTexture(tex),
    dispose() {
      alive = false
      glCanvas.removeEventListener('webglcontextlost', onLost)
      glCanvas.removeEventListener('webglcontextrestored', onRestored)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
