/**
 * Player-facing text lives in content/strings.<locale>.json, never in code. Each entry records who
 * wrote it, because Steam asks developers to disclose AI-made content that players see
 * (docs/platform.md, "AI disclosure"). tools/provenance.mjs enforces the rules.
 *
 *   owner        written or rewritten by the owner
 *   human:<name> written by a named person (translator, contractor)
 *   ai-draft     placeholder written by a Claude session; fine during development, blocks a release build
 *   ai           AI-written text the owner has decided to ship and disclose on the store page
 */
export type Provenance = 'owner' | 'ai-draft' | 'ai' | `human:${string}`;

export interface StringEntry {
  text: string;
  by: Provenance;
  /** Context for whoever rewrites or translates the line. */
  note?: string;
}

export type StringTable = Record<string, StringEntry>;

export type Translate = (key: string, vars?: Record<string, string | number>) => string;

/**
 * Returns t(key, vars). `{name}` in the text is replaced by vars.name.
 * A missing key renders as ⟦key⟧ so it is obvious on screen, and is reported to onMissing.
 */
export function createStrings(table: StringTable, onMissing: (key: string) => void = () => {}): Translate {
  return (key, vars) => {
    const entry = table[key];
    if (!entry) {
      onMissing(key);
      return '⟦' + key + '⟧';
    }
    if (!vars) return entry.text;
    return entry.text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
  };
}
