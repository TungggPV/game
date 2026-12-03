import Phaser from "phaser";

const POST_FRAG_SHADER = `
#define SHADER_NAME COMBAT_POST_FX
precision mediump float;

uniform sampler2D uMainSampler;
uniform vec2 uResolution;
uniform float uTime;
uniform vec2 uShockCenter;
uniform float uShockTime;
uniform float uShockStrength;
uniform float uChroma;
uniform float uBloomStrength;
uniform float uGradeDarken;
uniform vec3 uGradeTint;

varying vec2 outTexCoord;

vec3 brightSample(vec2 uv) {
  vec3 c = texture2D(uMainSampler, clamp(uv, 0.002, 0.998)).rgb;
  float luma = dot(c, vec3(0.299, 0.587, 0.114));
  float mask = smoothstep(0.64, 0.98, luma);
  return c * mask;
}

void main() {
  vec2 uv = outTexCoord;
  vec2 res = max(uResolution, vec2(1.0));
  float aspect = res.x / res.y;

  // 1. Expanding radial shockwave refraction
  if (uShockStrength > 0.0005 && uShockTime > 0.0 && uShockTime < 1.0) {
    vec2 diff = uv - uShockCenter;
    vec2 adiff = vec2(diff.x * aspect, diff.y);
    float dist = length(adiff);
    float radius = uShockTime * 0.78;
    float band = 0.085;
    float wave = exp(-pow((dist - radius) / band, 2.0));
    float ripple = sin((dist - radius) * 58.0) * 0.35 + 0.65;
    vec2 dir = dist > 0.0001 ? normalize(adiff) : vec2(0.0);
    uv -= dir * vec2(1.0 / aspect, 1.0) * wave * ripple * uShockStrength * (1.0 - uShockTime);
  }

  // 2. Radial RGB chromatic aberration on heavy impacts & guard breaks
  vec3 baseCol;
  if (uChroma > 0.0002) {
    vec2 fromCenter = uv - vec2(0.5);
    vec2 shift = fromCenter * uChroma;
    float r = texture2D(uMainSampler, clamp(uv + shift, 0.001, 0.999)).r;
    float g = texture2D(uMainSampler, clamp(uv, 0.001, 0.999)).g;
    float b = texture2D(uMainSampler, clamp(uv - shift, 0.001, 0.999)).b;
    baseCol = vec3(r, g, b);
  } else {
    baseCol = texture2D(uMainSampler, clamp(uv, 0.001, 0.999)).rgb;
  }

  // 3. Fast selective emissive bloom (keeps dark backgrounds razor sharp)
  vec2 px = vec2(3.2 / res.x, 3.2 / res.y);
  vec3 bloom =
    brightSample(uv + vec2(px.x, px.y)) +
    brightSample(uv + vec2(-px.x, px.y)) +
    brightSample(uv + vec2(px.x, -px.y)) +
    brightSample(uv + vec2(-px.x, -px.y)) +
    brightSample(uv + vec2(0.0, px.y * 1.6)) * 0.75 +
    brightSample(uv + vec2(0.0, -px.y * 1.6)) * 0.75;
  bloom *= 0.185;
  vec3 col = baseCol + bloom * uBloomStrength;

  // 4. Subtle vignette + cinematic contrast grading during Ultimates
  vec2 d = uv - vec2(0.5);
  float vig = smoothstep(0.38, 0.92, dot(d, d) * 1.35);
  if (uGradeDarken > 0.002) {
    col = mix(col, col * uGradeTint, clamp(uGradeDarken * (0.45 + 0.55 * vig), 0.0, 0.68));
  }
  col *= 1.0 - vig * 0.14;

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

// Outputs bright neutral plasma turbulence so Phaser Image.setTint(colorMain) + ADD tints cleanly!
const PLASMA_BEAM_FRAG = `
#define SHADER_NAME VFX_PLASMA_BEAM
precision mediump float;

uniform vec2 resolution;
uniform float time;

varying vec2 fragCoord;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.04 + vec2(11.3, 5.7);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 uv = fragCoord / max(resolution, vec2(1.0));
  float dy = abs(uv.y - 0.5) * 2.0;

  float scroll = time * 5.2;
  float n1 = fbm(vec2(uv.x * 5.5 - scroll, uv.y * 4.2 + time * 1.4));
  float n2 = fbm(vec2(uv.x * 11.0 - scroll * 1.65, uv.y * 8.5 - time * 2.2));
  float turb = n1 * 0.65 + n2 * 0.35;

  float wobble = (turb - 0.5) * 0.22;
  float distCore = abs((uv.y - 0.5) + wobble * 0.32) * 2.0;
  float core = exp(-distCore * distCore * 26.0);
  float body = exp(-pow(max(0.0, dy - wobble * 0.45), 1.55) * 3.8) * (0.68 + 0.62 * turb);

  float helixA = sin(uv.x * 16.0 - scroll * 2.1 + n1 * 3.5) * 0.21;
  float helixB = sin(uv.x * 16.0 - scroll * 2.1 + 3.14159 + n2 * 3.5) * 0.21;
  float strand = exp(-abs((uv.y - 0.5) - helixA) * 34.0) * 0.9 + exp(-abs((uv.y - 0.5) - helixB) * 34.0) * 0.75;

  float edgeX = smoothstep(0.0, 0.03, uv.x) * smoothstep(1.0, 0.95, uv.x);
  float edgeY = smoothstep(1.0, 0.62, dy);

  float intensity = clamp(body * 0.88 + strand * 0.72 + core * 1.25, 0.0, 1.5);
  vec3 col = mix(vec3(0.55, 0.65, 0.8), vec3(1.0), smoothstep(0.25, 1.15, intensity));
  float alpha = clamp((body * 0.8 + core + strand * 0.62) * edgeX * edgeY, 0.0, 1.0);
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

const VOID_VORTEX_FRAG = `
#define SHADER_NAME VFX_VOID_VORTEX
precision mediump float;

uniform vec2 resolution;
uniform float time;

varying vec2 fragCoord;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

void main() {
  vec2 uv = (fragCoord / max(resolution, vec2(1.0))) * 2.0 - 1.0;
  float r = length(uv);
  float ang = atan(uv.y, uv.x);

  float swirl = ang + 5.2 / (r + 0.18) - time * 4.4;
  float n = noise(vec2(cos(swirl) * 2.6 + time * 1.4, r * 7.0 - time * 2.8));
  float arm = pow(0.5 + 0.5 * sin(swirl * 3.0 + n * 2.6), 1.5);

  float outerFade = smoothstep(0.98, 0.3, r);
  float eventMask = smoothstep(0.22, 0.26, r);
  float photonRing = exp(-pow((r - 0.27) / 0.048, 2.0));
  float disk = arm * smoothstep(0.22, 0.34, r) * outerFade * (0.7 + 0.55 * n);

  vec3 cDark = vec3(0.42, 0.13, 0.66);
  vec3 cMain = vec3(0.88, 0.3, 0.96);
  vec3 coronaCol = mix(cDark, cMain, clamp(disk * 1.2 + photonRing * 0.7, 0.0, 1.0));
  coronaCol = mix(coronaCol, vec3(1.0, 0.94, 1.0), clamp(photonRing * 0.98, 0.0, 1.0));

  float coreAlpha = 1.0 - smoothstep(0.225, 0.26, r);
  float glowAlpha = clamp((disk * 0.95 + photonRing * 1.05) * outerFade, 0.0, 1.0);
  float totalAlpha = clamp(max(coreAlpha, glowAlpha), 0.0, 1.0);
  vec3 finalRgb = coronaCol * eventMask + vec3(0.02, 0.005, 0.05) * (1.0 - eventMask);

  gl_FragColor = vec4(finalRgb * totalAlpha, totalAlpha);
}
`;

export const COMBAT_POST_FX_KEY = "CombatPostFX";
export const PLASMA_BEAM_SHADER_KEY = "vfx_plasma_beam";
export const VOID_VORTEX_SHADER_KEY = "vfx_void_vortex";
export const PLASMA_BEAM_TEX_KEY = "vfx_tex_plasma_beam";
export const VOID_VORTEX_TEX_KEY = "vfx_tex_void_vortex";

export const isWebGLScene = (scene: Phaser.Scene): boolean => scene.game.renderer.type === Phaser.WEBGL;

export class CombatPostFXPipeline extends Phaser.Renderer.WebGL.Pipelines.PostFXPipeline {
  private camera?: Phaser.Cameras.Scene2D.Camera;
  private allowPostFX = true;
  private elapsed = 0;
  private shockCenterX = 0.5;
  private shockCenterY = 0.5;
  private shockElapsed = 0;
  private shockDuration = 0;
  private shockStrength = 0;
  private chromaStrength = 0;
  private chromaElapsed = 0;
  private chromaDuration = 0;
  private gradeDarken = 0;
  private gradeElapsed = 0;
  private gradeDuration = 0;
  private gradeR = 0.04;
  private gradeG = 0.08;
  private gradeB = 0.18;

  constructor(game: Phaser.Game) {
    super({
      game,
      name: COMBAT_POST_FX_KEY,
      renderTarget: true,
      fragShader: POST_FRAG_SHADER,
    });
  }

  attach(camera: Phaser.Cameras.Scene2D.Camera) {
    this.camera = camera;
    this.syncActive();
  }

  private syncActive() {
    this.active = this.allowPostFX && (this.shockDuration > 0 || this.chromaDuration > 0 || this.gradeDuration > 0);
    if (this.camera) this.camera.hasPostPipeline = this.active || this.camera.postPipelines.some((pipeline) => pipeline !== this && pipeline.active);
  }

  triggerShockwave(uvX: number, uvY: number, strength = 0.024, duration = 0.36) {
    this.shockCenterX = Phaser.Math.Clamp(uvX, 0.05, 0.95);
    this.shockCenterY = Phaser.Math.Clamp(uvY, 0.05, 0.95);
    this.shockStrength = Math.max(this.shockStrength, strength);
    this.shockElapsed = 0;
    this.shockDuration = Math.max(0.08, duration);
    this.syncActive();
  }

  triggerChroma(strength = 0.007, duration = 0.14) {
    this.chromaStrength = Math.max(this.chromaStrength, strength);
    this.chromaElapsed = 0;
    this.chromaDuration = Math.max(0.05, duration);
    this.syncActive();
  }

  triggerCinemaGrade(darken = 0.36, tintHex = 0x0b1636, duration = 0.85) {
    const col = Phaser.Display.Color.IntegerToColor(tintHex);
    this.gradeDarken = Math.max(this.gradeDarken, darken);
    this.gradeR = 0.35 + (col.red / 255) * 0.45;
    this.gradeG = 0.35 + (col.green / 255) * 0.45;
    this.gradeB = 0.38 + (col.blue / 255) * 0.48;
    this.gradeElapsed = 0;
    this.gradeDuration = Math.max(0.15, duration);
    this.syncActive();
  }

  step(dt: number, highQuality = true) {
    this.allowPostFX = highQuality;
    this.elapsed += dt;
    if (this.shockDuration > 0) {
      this.shockElapsed += dt;
      if (this.shockElapsed >= this.shockDuration) {
        this.shockStrength = 0;
        this.shockDuration = 0;
      }
    }
    if (this.chromaDuration > 0) {
      this.chromaElapsed += dt;
      if (this.chromaElapsed >= this.chromaDuration) {
        this.chromaStrength = 0;
        this.chromaDuration = 0;
      }
    }
    if (this.gradeDuration > 0) {
      this.gradeElapsed += dt;
      if (this.gradeElapsed >= this.gradeDuration) {
        this.gradeDarken = 0;
        this.gradeDuration = 0;
      }
    }
    this.syncActive();
  }

  onPreRender() {
    const w = this.renderer?.width || 1280;
    const h = this.renderer?.height || 720;
    this.set2f("uResolution", w, h);
    this.set1f("uTime", this.elapsed);

    const sProg = this.shockDuration > 0 ? Math.min(1, this.shockElapsed / this.shockDuration) : 0;
    this.set2f("uShockCenter", this.shockCenterX, this.shockCenterY);
    this.set1f("uShockTime", sProg);
    this.set1f("uShockStrength", this.shockDuration > 0 ? this.shockStrength : 0);

    const cProg = this.chromaDuration > 0 ? Math.max(0, 1 - this.chromaElapsed / this.chromaDuration) : 0;
    this.set1f("uChroma", this.chromaStrength * cProg);

    const gProg =
      this.gradeDuration > 0
        ? Math.sin(Math.min(1, this.gradeElapsed / this.gradeDuration) * Math.PI)
        : 0;
    const activeDark = this.gradeDarken * gProg;
    this.set1f("uGradeDarken", activeDark);
    this.set3f("uGradeTint", this.gradeR, this.gradeG, this.gradeB);
    this.set1f("uBloomStrength", 0.16 + activeDark * 0.42);
  }
}

export const installCombatPostFX = (scene: Phaser.Scene): CombatPostFXPipeline | undefined => {
  if (!isWebGLScene(scene)) return undefined;
  const renderer = scene.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
  if (!renderer.pipelines.has(COMBAT_POST_FX_KEY)) {
    renderer.pipelines.addPostPipeline(COMBAT_POST_FX_KEY, CombatPostFXPipeline);
  }
  const cam = scene.cameras.main;
  const existing = cam.getPostPipeline(COMBAT_POST_FX_KEY);
  if (Array.isArray(existing) ? existing.length === 0 : !existing) {
    cam.setPostPipeline(COMBAT_POST_FX_KEY);
  }
  const res = cam.getPostPipeline(COMBAT_POST_FX_KEY);
  const pipeline = (Array.isArray(res) ? res[0] : res) as CombatPostFXPipeline | undefined;
  pipeline?.attach(cam);
  return pipeline;
};

const shaderUsage = new WeakMap<Phaser.Scene, { beam: number; vortex: number }>();

function useShader(scene: Phaser.Scene, image: Phaser.GameObjects.Image, kind: "beam" | "vortex") {
  const usage = shaderUsage.get(scene);
  if (usage) {
    usage[kind] += 1;
    image.once(Phaser.GameObjects.Events.DESTROY, () => { usage[kind] -= 1; });
  }
  return image;
}

/**
 * Registers offscreen WebGL RenderTexture shaders (`vfx_tex_plasma_beam` & `vfx_tex_void_vortex`)
 * updated cleanly on PRE_RENDER so Images backed by them composite inside CombatPostFXPipeline
 * with full alpha, scale, tint, and blendMode support!
 */
export const registerVfxShaders = (scene: Phaser.Scene) => {
  if (!isWebGLScene(scene)) return;
  const cache = scene.cache.shader;
  if (!cache.exists(PLASMA_BEAM_SHADER_KEY)) {
    cache.add(PLASMA_BEAM_SHADER_KEY, new Phaser.Display.BaseShader(PLASMA_BEAM_SHADER_KEY, PLASMA_BEAM_FRAG));
  }
  if (!cache.exists(VOID_VORTEX_SHADER_KEY)) {
    cache.add(VOID_VORTEX_SHADER_KEY, new Phaser.Display.BaseShader(VOID_VORTEX_SHADER_KEY, VOID_VORTEX_FRAG));
  }

  for (const tk of [PLASMA_BEAM_TEX_KEY, VOID_VORTEX_TEX_KEY]) {
    if (scene.textures.exists(tk)) scene.textures.remove(tk);
  }

  const beamRt = scene.make.shader({ key: PLASMA_BEAM_SHADER_KEY, x: 0, y: 0, width: 512, height: 192 }, false);
  beamRt.setRenderToTexture(PLASMA_BEAM_TEX_KEY, false);

  const voidRt = scene.make.shader({ key: VOID_VORTEX_SHADER_KEY, x: 0, y: 0, width: 256, height: 256 }, false);
  voidRt.setRenderToTexture(VOID_VORTEX_TEX_KEY, false);

  const usage = { beam: 0, vortex: 0 };
  shaderUsage.set(scene, usage);
  const renderer = scene.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
  const onPreRender = () => {
    if (!scene.sys.isActive() || renderer.contextLost || (!usage.beam && !usage.vortex)) return;
    renderer.pipelines.clear();
    if (usage.beam) {
      beamRt.load();
      beamRt.flush();
    }
    if (usage.vortex) {
      voidRt.load();
      voidRt.flush();
    }
    renderer.pipelines.rebind();
  };

  scene.game.events.on(Phaser.Core.Events.PRE_RENDER, onPreRender);
  scene.events.once("shutdown", () => {
    shaderUsage.delete(scene);
    scene.game.events.off(Phaser.Core.Events.PRE_RENDER, onPreRender);
    beamRt.destroy();
    voidRt.destroy();
  });
};

export const spawnPlasmaBeamImage = (
  scene: Phaser.Scene,
  x: number,
  y: number,
  width: number,
  height: number,
  colorMain: number,
  depth = 24,
): Phaser.GameObjects.Image => {
  const key = scene.textures.exists(PLASMA_BEAM_TEX_KEY)
    ? PLASMA_BEAM_TEX_KEY
    : scene.textures.exists("beam")
    ? "beam"
    : "streak";
  const image = scene.add
    .image(x, y, key)
    .setTint(colorMain)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDisplaySize(width, height)
    .setDepth(depth);
  return key === PLASMA_BEAM_TEX_KEY ? useShader(scene, image, "beam") : image;
};

export const spawnVoidVortexImage = (
  scene: Phaser.Scene,
  x: number,
  y: number,
  size: number,
  depth = 23,
): Phaser.GameObjects.Image | undefined => {
  if (!scene.textures.exists(VOID_VORTEX_TEX_KEY)) return undefined;
  const image = scene.add
    .image(x, y, VOID_VORTEX_TEX_KEY)
    .setBlendMode(Phaser.BlendModes.NORMAL)
    .setDisplaySize(size, size)
    .setDepth(depth);
  return useShader(scene, image, "vortex");
};
