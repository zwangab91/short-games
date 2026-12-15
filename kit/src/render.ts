import type { Camera, Scene, WebGLRenderer } from 'three';

/**
 * Draw the 3D scene at a fixed internal height and scale it up unfiltered: the chunky-pixel look, and a
 * large saving on weak GPUs (a 270-line image is about 1/9 of the pixels of 810 lines).
 *
 *   const low = createLowRes(renderer, 270);
 *   function resize() { low.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; ... }
 *   function draw() { low.render(scene, camera); }
 *
 * The canvas's drawing buffer is set to the internal size (width follows the window's shape) and the
 * browser stretches it to the canvas's CSS size with `image-rendering: pixelated`, so the upscale costs
 * nothing and stays sharp. The canvas must be sized by CSS (100vw/100vh, or its container); HUD and menus
 * are DOM and stay sharp at any internal size. A low-res game ignores the renderScale setting.
 *
 * Only types come from three: the kit has no runtime dependency on it.
 */
export interface LowRes {
  /** Call on every resize with the canvas's CSS size. */
  setSize(width: number, height: number): void;
  render(scene: Scene, camera: Camera): void;
  /** Internal size in pixels. */
  readonly width: number;
  readonly height: number;
  /** Change the internal height (e.g. a settings option); takes effect at once. */
  setInternalHeight(h: number): void;
}

/** The internal width for a given internal height and display shape, at least 1. */
export function lowResWidth(internalHeight: number, width: number, height: number): number {
  return Math.max(1, Math.round((internalHeight * Math.max(1, width)) / Math.max(1, height)));
}

export function createLowRes(renderer: WebGLRenderer, internalHeight: number): LowRes {
  const canvas = renderer.domElement;
  canvas.style.imageRendering = 'pixelated';
  let ih = Math.max(1, Math.round(internalHeight));
  let cssW = 1;
  let cssH = 1;
  let w = 1;
  let h = ih;
  const apply = () => {
    w = lowResWidth(ih, cssW, cssH);
    h = ih;
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false); // false: leave the canvas's CSS size alone
  };
  return {
    setSize(width, height) {
      cssW = width;
      cssH = height;
      apply();
    },
    render(scene, camera) {
      renderer.render(scene, camera);
    },
    get width() {
      return w;
    },
    get height() {
      return h;
    },
    setInternalHeight(next) {
      ih = Math.max(1, Math.round(next));
      apply();
    },
  };
}
