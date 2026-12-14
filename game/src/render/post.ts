import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/**
 * Warm "film" grade applied after tone mapping (sRGB in, sRGB out):
 * lifted warm shadows, golden highlights, gentle saturation, vignette and fine grain.
 */
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    time: { value: 0 },
    grain: { value: 0.035 },
    vignette: { value: 0.32 },
    aspect: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float time, grain, vignette, aspect;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      // Split toning: shadows lean plum-brown, highlights lean honey.
      vec3 shadowTint = vec3(0.10, 0.045, 0.06);
      vec3 highTint = vec3(1.06, 1.0, 0.86);
      c = mix(c + shadowTint * (1.0 - l) * 0.35, c * highTint, smoothstep(0.35, 0.95, l));
      // Soft S-curve with lifted blacks: a warm printed-photo look.
      c = mix(vec3(0.02, 0.012, 0.01), vec3(1.0), c);
      c = c * c * (3.0 - 2.0 * c) * 0.45 + c * 0.55;
      // Slight extra saturation for greens and reds without going neon.
      float g = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(g), c, 1.18);
      // Vignette, oval to the screen, warm-dark at the corners.
      vec2 q = (vUv - 0.5) * vec2(aspect, 1.0) / max(aspect, 1.0);
      float v = smoothstep(0.85, 0.2, length(q) * 1.25);
      c *= mix(vec3(1.0 - vignette, 1.0 - vignette * 1.1, 1.0 - vignette * 1.3), vec3(1.0), v);
      // Fine animated grain, stronger in mid-tones.
      float n = hash(vUv * 1000.0 + fract(time) * 37.0) - 0.5;
      c += n * grain * (1.0 - abs(g - 0.5) * 1.4);
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }
  `,
};

/** Post-processing chain: scene (MSAA, HDR) → bloom (high only) → tone map + sRGB → warm grade. */
export class Post {
  readonly composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private grade: ShaderPass;
  enabled = true;

  constructor(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(gl, rt);
    this.composer.addPass(new RenderPass(scene, camera));
    // Only bright things bloom: lamp halos, sparkles, coins in the sun.
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.45, 0.5, 1.0);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
  }

  configure(quality: 'low' | 'medium' | 'high') {
    this.enabled = quality !== 'low';
    this.bloom.enabled = quality === 'high';
    this.grade.uniforms.grain.value = quality === 'high' ? 0.035 : 0.0;
  }

  setSize(w: number, h: number, pixelRatio: number) {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
    this.grade.uniforms.aspect.value = w / Math.max(1, h);
  }

  render(time: number) {
    this.grade.uniforms.time.value = time;
    this.composer.render();
  }
}
