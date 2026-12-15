/**
 * URL of a file under the game's public/ folder, e.g. assetUrl('assets/sfx/coin.ogg').
 *
 * In a normal build this returns the path unchanged (relative to index.html, which works from a
 * web host, an itch.io zip and the desktop shell). In a one-file demo (tools/demo.mjs) the page
 * carries its files as data: URLs in window.__shortAssets, and this returns the matching one.
 * Use it whenever the path is built at run time ('assets/sfx/' + id + '.ogg'); a path written out
 * in full as a string literal is inlined by the demo tool either way.
 */
export function assetUrl(path: string): string {
  const key = path.replace(/^\.?\//, '');
  const map = (globalThis as { __shortAssets?: Record<string, string> }).__shortAssets;
  return (map && map[key]) || path;
}
