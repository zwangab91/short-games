/* The screen: the kit's createLowRes draws at a fixed internal height (lowered by the Resolution
   setting, never more lines than the window has) and lets the browser upscale it unfiltered. House
   Edge's own post pass, through the kit's `post` hook: an ordered dither (31 levels a channel) and a
   vignette, so candlelight bands into visible steps (spec section 7). */
import * as THREE from 'three';
import { createLowRes } from '@short/kit';

export interface Screen {
  /** The canvas's CSS size; call on every resize. */
  setSize(width: number, height: number): void;
  /** The Resolution setting (1, 0.75, 0.5). */
  setRenderScale(s: number): void;
  render(scene: THREE.Scene, camera: THREE.Camera): void;
  /** Internal size in pixels. */
  readonly width: number;
  readonly height: number;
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

export function createScreen(renderer: THREE.WebGLRenderer, internalHeight: number): Screen {
  const target = new THREE.WebGLRenderTarget(1, 1, {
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
  const low = createLowRes(renderer, internalHeight, { post: { target, draw: () => renderer.render(post, cam) } });
  return {
    setSize: (w, h) => low.setSize(w, h),
    setRenderScale: (sc) => low.setRenderScale(sc),
    render: (scene, camera) => low.render(scene, camera),
    get width() {
      return low.width;
    },
    get height() {
      return low.height;
    },
    get vignette() {
      return mat.uniforms.vignette!.value as number;
    },
    set vignette(v: number) {
      mat.uniforms.vignette!.value = v;
    },
  };
}
