/* STAND-IN for kit/src/render.ts `createLowRes` (docs/tech.md section 5), which Session A has not
   landed yet. Draws the scene at a fixed internal height into a render target, then copies it to
   the canvas at that same size with an ordered dither and a vignette; CSS scales the canvas up
   unfiltered (image-rendering: pixelated). Delete when the kit version lands; the dither and
   vignette may then move into a game-side pass. */
import * as THREE from 'three';

export interface LowRes {
  setSize(width: number, height: number): void;
  /** Largest internal height in pixels (the render-scale setting lowers it). Call setSize after. */
  maxHeight: number;
  render(scene: THREE.Scene, camera: THREE.Camera): void;
  /** Internal size in pixels. */
  readonly size: { width: number; height: number };
  /** 0 (none) .. 1: darkening toward the corners. */
  vignette: number;
}

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const FRAG = /* glsl */ `
uniform sampler2D tScene;
uniform float vignette;
uniform float levels;
varying vec2 vUv;
float bayer2(vec2 a) { a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }
float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
void main() {
  vec4 c = texture2D(tScene, vUv);
  vec2 d = vUv - 0.5;
  d.x *= 1.3;
  c.rgb *= clamp(1.0 - vignette * dot(d, d) * 2.4, 0.0, 1.0);
  gl_FragColor = vec4(c.rgb, 1.0);
  #include <colorspace_fragment>
  float b = bayer4(gl_FragCoord.xy) - 0.5;
  gl_FragColor.rgb = clamp(floor(gl_FragColor.rgb * levels + 0.5 + b) / levels, 0.0, 1.0);
}
`;

export function createLowRes(renderer: THREE.WebGLRenderer, internalHeight: number): LowRes {
  const target = new THREE.WebGLRenderTarget(16, 16, {
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    depthBuffer: true,
    type: THREE.HalfFloatType,
  });
  const mat = new THREE.ShaderMaterial({
    uniforms: { tScene: { value: target.texture }, vignette: { value: 0.9 }, levels: { value: 31 } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const post = new THREE.Scene();
  post.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const size = { width: 16, height: 16 };
  const api: LowRes = {
    size,
    maxHeight: internalHeight,
    get vignette() {
      return mat.uniforms.vignette!.value as number;
    },
    set vignette(v: number) {
      mat.uniforms.vignette!.value = v;
    },
    setSize(width, height) {
      const h = Math.max(1, Math.min(api.maxHeight, Math.round(height)));
      const w = Math.max(1, Math.round((h * width) / Math.max(1, height)));
      size.width = w;
      size.height = h;
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
      target.setSize(w, h);
    },
    render(scene, camera) {
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(post, cam);
    },
  };
  return api;
}
