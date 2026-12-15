/* The screen: the kit's createLowRes sizes the canvas's drawing buffer to a fixed internal height and
   lets the browser upscale it unfiltered. House Edge adds its own pass on top: the scene is drawn into
   a render target of that size, then copied to the canvas with an ordered dither (31 levels a channel)
   and a vignette, so candlelight bands into visible steps (spec section 7). */
import * as THREE from 'three';
import { createLowRes } from '@short/kit';

export interface Screen {
  /** The canvas's CSS size; call on every resize. */
  setSize(width: number, height: number): void;
  /** Largest internal height in pixels (540 at render scale 1). Never more than the display has. */
  setMaxHeight(h: number): void;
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
  const low = createLowRes(renderer, internalHeight);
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
  let maxH = internalHeight;
  let cssW = 1;
  let cssH = 1;
  const apply = () => {
    // never more lines than the display has: a small window would otherwise drop rows of the dither
    const devH = Math.round(cssH * Math.max(1, globalThis.devicePixelRatio || 1));
    low.setInternalHeight(Math.max(1, Math.min(maxH, devH)));
    low.setSize(cssW, cssH);
    target.setSize(low.width, low.height);
  };
  return {
    setSize(width, height) {
      cssW = Math.max(1, width);
      cssH = Math.max(1, height);
      apply();
    },
    setMaxHeight(h) {
      maxH = Math.max(1, Math.round(h));
      apply();
    },
    render(scene, camera) {
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      low.render(post, cam);
    },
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
