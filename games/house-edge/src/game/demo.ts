/* The demo cut (docs/games/01-house-edge.md section 10): Nights 1 to 3, then the wishlist card.
   Built with VITE_DEMO=1, or switched on with ?demo=1 for testing. Pure. */
import { NIGHTS, type RunState } from '../rules';

export const DEMO_LAST_NIGHT = 3;
/** Nights the full game has beyond the demo, for the wishlist card. */
export const NIGHTS_AFTER_DEMO = NIGHTS.length - DEMO_LAST_NIGHT;

/** The demo is over: its last night is cleared (or a save from further on was loaded). */
export function demoOver(s: RunState): boolean {
  return s.night > DEMO_LAST_NIGHT || (s.night === DEMO_LAST_NIGHT && (s.phase === 'nightCleared' || s.phase === 'done'));
}
