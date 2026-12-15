import type { Camera, Scene, WebGLRenderer, WebGLRenderTarget } from 'three';

/**
 * Draw the 3D scene at a fixed internal height and scale it up unfiltered: the chunky-pixel look, and a
 * large saving on weak GPUs (a 270-line image is about 1/9 of the pixels of 810 lines).
 *
 *   const low = createLowRes(renderer, 270);
 *   function resize() {
 *     low.setRenderScale(settings.get().renderScale);   // the player's Resolution setting: fewer lines
 *     low.setSize(innerWidth, innerHeight);
 *     camera.aspect = innerWidth / innerHeight; ...
 *   }
 *   function draw() { low.render(scene, camera); }
 *
 * The canvas's drawing buffer is set to the internal size (width follows the window's shape) and the
 * browser stretches it to the canvas's CSS size with `image-rendering: pixelated`, so the upscale costs
 * nothing and stays sharp. The canvas must be sized by CSS (100vw/100vh, or its container); HUD and menus
 * are DOM and stay sharp at any internal size. It never draws more lines than the canvas has CSS pixels.
 *
 * A post pass (dither, vignette, palette) goes through `post`: the scene is drawn into your render target,
 * kept at the internal size, then your `draw()` puts its texture on the canvas, e.g. with a full-screen quad:
 *
 *   const target = new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
 *   const low = createLowRes(renderer, 540, { post: { target, draw: () => renderer.render(postScene, postCamera) } });
 *
 * Drawing into a target skips three's output colour conversion, so end the post shader with
 * `#include <colorspace_fragment>`.
 *
 * Only types come from three: the kit has no runtime dependency on it.
 */
export interface LowResPost {
  /** The scene is drawn into this first. createLowRes keeps it at the internal size. */
  target: WebGLRenderTarget;
  /** Then this draws target.texture onto the canvas (the canvas is the current target). */
  draw(): void;
}

export interface LowResOptions {
  post?: LowResPost;
  /** The fewest lines the render scale may take it down to, default 120 (never above the internal height). */
  minHeight?: number;
}

export interface LowRes {
  /** Call on every resize with the canvas's CSS size. */
  setSize(width: number, height: number): void;
  render(scene: Scene, camera: Camera): void;
  /** Internal size in pixels. */
  readonly width: number;
  readonly height: number;
  /** The same, as one object. */
  readonly size: { readonly width: number; readonly height: number };
  /** Change the internal height at render scale 1 (e.g. a game option); takes effect at once. */
  setInternalHeight(h: number): void;
  /** The renderScale setting (1, 0.75, 0.5): internal height times s, at least minHeight. Takes effect at once. */
  setRenderScale(s: number): void;
}

/** The internal width for a given internal height and display shape, at least 1. */
export function lowResWidth(internalHeight: number, width: number, height: number): number {
  return Math.max(1, Math.round((internalHeight * Math.max(1, width)) / Math.max(1, height)));
}

/** Lines to draw: the internal height times the render scale (not below minHeight), and no more than the canvas has. */
export function lowResHeight(internalHeight: number, scale: number, cssHeight: number, minHeight = 120): number {
  let h = Math.round(internalHeight * scale);
  if (h < minHeight) h = Math.min(internalHeight, minHeight);
  return Math.max(1, Math.min(h, Math.round(cssHeight)));
}

export function createLowRes(renderer: WebGLRenderer, internalHeight: number, opts: LowResOptions = {}): LowRes {
  const canvas = renderer.domElement;
  canvas.style.imageRendering = 'pixelated';
  const post = opts.post;
  const minHeight = opts.minHeight ?? 120;
  let ih = Math.max(1, Math.round(internalHeight));
  let scale = 1;
  let cssW = 0;
  let cssH = 0;
  const size = { width: 1, height: ih };
  const apply = () => {
    if (!cssW || !cssH) return; // not sized yet
    size.height = lowResHeight(ih, scale, cssH, minHeight);
    size.width = lowResWidth(size.height, cssW, cssH);
    renderer.setPixelRatio(1);
    renderer.setSize(size.width, size.height, false); // false: leave the canvas's CSS size alone
    post?.target.setSize(size.width, size.height);
  };
  return {
    setSize(width, height) {
      cssW = Math.max(1, width);
      cssH = Math.max(1, height);
      apply();
    },
    render(scene, camera) {
      if (!post) {
        renderer.render(scene, camera);
        return;
      }
      renderer.setRenderTarget(post.target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      post.draw();
    },
    get width() {
      return size.width;
    },
    get height() {
      return size.height;
    },
    size,
    setInternalHeight(next) {
      ih = Math.max(1, Math.round(next));
      apply();
    },
    setRenderScale(s) {
      scale = s > 0 ? s : 1;
      apply();
    },
  };
}
