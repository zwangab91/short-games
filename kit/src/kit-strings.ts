import table from '../content/strings.en.json';
import type { StringTable } from './strings';

/**
 * The kit's own player-facing text (pause menu, settings), keys kit.*. Merge it under the game's table so
 * one t() serves both, and a game can override any line:
 *   const t = createStrings({ ...kitStrings, ...gameTable });
 * Checked by tools/provenance.mjs like every game's table.
 */
export const kitStrings: StringTable = table as StringTable;
