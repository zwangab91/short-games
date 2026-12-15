#!/usr/bin/env node
/* One pull request, one owner.

   Several sessions work in this repo at once, each in its own folders (CLAUDE.md, "Who owns what").
   This check makes that rule mechanical. It lists the files a branch changes compared with main and
   fails when they belong to more than one session's area, or when one of them is a file that only
   the owner may change. It does not need to know which session it is running in.

   Usage:  node tools/ownership.mjs [base]        base defaults to origin/main
           node tools/ownership.mjs --self-test   checks the path table itself

   It runs as its own job on every pull request (.github/workflows/ci.yml). If it cannot work out
   what changed (no base to compare with), it says so and passes: it must never block work by mistake. */
import { execFileSync } from 'node:child_process';

// letter -> what the session builds, the path prefixes it owns, and the names it may use in demos/, reports/ and docs/questions/
const AREAS = {
  A: { name: 'Kit', paths: ['kit/', 'shell/', 'tools/', '.github/', 'games/_template/', 'docs/tech.md', 'docs/hardware-checklist.md'], games: ['_template'] },
  B: { name: 'House Edge', paths: ['games/house-edge/', 'spikes/house-edge-', 'docs/games/01-'], games: ['house-edge'] },
  C: { name: 'Water core and Big Wave', paths: ['water/', 'games/big-wave/', 'spikes/water-', 'docs/water-core.md', 'docs/games/02-'], games: ['big-wave', 'water'] },
  D: { name: 'Dead Air', paths: ['games/dead-air/', 'spikes/dead-air-', 'docs/games/08-'], games: ['dead-air'] },
  E: { name: 'On Call', paths: ['games/on-call/', 'spikes/on-call-', 'docs/games/09-'], games: ['on-call'] },
  F: { name: 'Star Party', paths: ['games/star-party/', 'spikes/star-party-', 'docs/games/10-'], games: ['star-party'] },
  G: { name: 'Birdie', paths: ['games/birdie/', 'spikes/birdie-', 'docs/games/07-'], games: ['birdie'] },
  H: { name: 'Scram', paths: ['games/scram/', 'spikes/scram-', 'docs/games/05-'], games: ['scram'] },
  I: { name: 'Low Tide', paths: ['games/low-tide/', 'spikes/low-tide-', 'docs/games/04-'], games: ['low-tide'] },
  J: { name: 'Full Table', paths: ['games/full-table/', 'spikes/full-table-', 'docs/games/03-'], games: ['full-table'] },
  Q: { name: 'Checks and the digest', paths: ['qa/'], games: [] },
};
// Root config files belong to Session A. Every other root file (CLAUDE.md, HANDOFF.md, README.md) is the owner's.
const ROOT_CONFIG = new Set(['package.json', 'package-lock.json', 'tsconfig.base.json', 'vitest.config.ts', '.gitignore', '.nvmrc']);
const OWNER = 'owner';

/** The area letter a file belongs to, 'owner' for files only the owner changes, or null for files that do not count. */
export function ownerOf(file) {
  const f = file.replace(/\\/g, '/');
  if (f.endsWith('/.gitkeep')) return null;
  const perGame = f.match(/^demos\/([^/]+)\.html$/);
  if (perGame) {
    const hit = Object.entries(AREAS).find(([, a]) => a.games.includes(perGame[1]));
    return hit ? hit[0] : OWNER;
  }
  const perLetter = f.match(/^(?:reports|docs\/questions)\/([A-Z])\.md$/);
  if (perLetter) return AREAS[perLetter[1]] ? perLetter[1] : OWNER;
  for (const [letter, area] of Object.entries(AREAS)) {
    if (area.paths.some((p) => f === p || f.startsWith(p))) return letter;
  }
  if (!f.includes('/') && ROOT_CONFIG.has(f)) return 'A';
  return OWNER;
}

/** Groups files by owner and decides. Returns { ok, areas: { letter: files[] }, ownerOnly: files[] }. */
export function judge(files) {
  const areas = {};
  const ownerOnly = [];
  for (const file of files) {
    const who = ownerOf(file);
    if (who === null) continue;
    if (who === OWNER) ownerOnly.push(file);
    else (areas[who] ||= []).push(file);
  }
  return { ok: Object.keys(areas).length <= 1 && ownerOnly.length === 0, areas, ownerOnly };
}

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
}

function changedFiles(base) {
  let mergeBase;
  try {
    mergeBase = git(['merge-base', base, 'HEAD']);
  } catch {
    return null;
  }
  const lines = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);
  const committed = lines(git(['diff', '--name-only', mergeBase, 'HEAD']));
  let local = [];
  try {
    local = [...lines(git(['diff', '--name-only', 'HEAD'])), ...lines(git(['ls-files', '--others', '--exclude-standard']))];
  } catch {
    /* a bare checkout in CI has no working changes to add */
  }
  return [...new Set([...committed, ...local])].sort();
}

function selfTest() {
  const cases = [
    ['kit/src/input.ts', 'A'], ['tools/demo.mjs', 'A'], ['.github/workflows/ci.yml', 'A'], ['package-lock.json', 'A'],
    ['games/_template/src/main.ts', 'A'], ['docs/tech.md', 'A'], ['demos/_template.html', 'A'], ['reports/A.md', 'A'],
    ['games/house-edge/src/rules/run.ts', 'B'], ['spikes/house-edge-balance/balance.py', 'B'], ['docs/games/01-house-edge.md', 'B'],
    ['demos/house-edge.html', 'B'], ['docs/questions/B.md', 'B'],
    ['water/src/gpu.ts', 'C'], ['games/big-wave/src/main.ts', 'C'], ['spikes/water-ref/focus.py', 'C'], ['docs/water-core.md', 'C'],
    ['games/dead-air/src/rules/watch.ts', 'D'], ['spikes/dead-air-df/df.py', 'D'], ['docs/games/08-dead-air.md', 'D'],
    ['games/on-call/content/script/night1.json', 'E'], ['docs/games/09-on-call-authoring.md', 'E'],
    ['games/star-party/public/assets/data/stars.json', 'F'], ['spikes/star-party-sky/sky.py', 'F'],
    ['games/birdie/src/rules/flight.ts', 'G'], ['games/scram/src/net/room.ts', 'H'], ['spikes/scram-plant/plant.py', 'H'],
    ['games/low-tide/src/rules/valley.ts', 'I'], ['docs/games/04-low-tide.md', 'I'],
    ['games/full-table/src/rules/table.ts', 'J'], ['docs/games/03-house-edge-full-table.md', 'J'],
    ['qa/TONIGHT.md', 'Q'], ['qa/reports/scram.md', 'Q'], ['reports/Q.md', 'Q'],
    ['CLAUDE.md', OWNER], ['HANDOFF.md', OWNER], ['README.md', OWNER], ['docs/demo-sprint.md', OWNER], ['docs/context.md', OWNER],
    ['docs/platform.md', OWNER], ['docs/games/06-tidewater.md', OWNER], ['spikes/README.md', OWNER], ['demos/unknown-game.html', OWNER],
    ['reports/Z.md', OWNER], ['demos/.gitkeep', null], ['qa/reports/.gitkeep', null],
  ];
  let failures = 0;
  for (const [file, want] of cases) {
    const got = ownerOf(file);
    if (got !== want) {
      failures++;
      console.log(`FAIL  ${file}: expected ${want}, got ${got}`);
    }
  }
  const verdicts = [
    [['games/scram/src/main.ts', 'spikes/scram-plant/plant.py', 'demos/scram.html', 'reports/H.md', 'docs/questions/H.md'], true],
    [['water/src/ref.ts', 'games/big-wave/src/main.ts'], true],
    [['games/scram/src/main.ts', 'kit/src/audio.ts'], false],
    [['games/birdie/src/main.ts', 'package-lock.json'], false],
    [['games/dead-air/src/main.ts', 'CLAUDE.md'], false],
    [['games/full-table/src/rules/table.ts', 'games/house-edge/src/rules/index.ts'], false],
    [['qa/TONIGHT.md', 'games/on-call/src/main.ts'], false],
    [[], true],
  ];
  for (const [files, want] of verdicts) {
    if (judge(files).ok !== want) {
      failures++;
      console.log(`FAIL  verdict for [${files.join(', ')}]: expected ${want}`);
    }
  }
  console.log(failures ? `${failures} self-test failure(s)` : `ownership self-test passed (${cases.length} paths, ${verdicts.length} verdicts)`);
  process.exit(failures ? 1 : 0);
}

function main() {
  const arg = process.argv[2];
  if (arg === '--self-test') return selfTest();
  const base = arg || process.env.OWNERSHIP_BASE || 'origin/main';
  const files = changedFiles(base);
  if (files === null) {
    console.log(`ownership: could not compare with ${base} (is it fetched?). Skipped.`);
    return;
  }
  if (files.length === 0) {
    console.log(`ownership: no changes compared with ${base}.`);
    return;
  }
  const { ok, areas, ownerOnly } = judge(files);
  const letters = Object.keys(areas);
  if (ok) {
    const who = letters.length ? `Session ${letters[0]} (${AREAS[letters[0]].name})` : 'no session area';
    console.log(`ownership: ok. ${files.length} changed file(s), all in ${who}.`);
    return;
  }
  console.log('ownership: FAIL. A pull request may change one session\'s files only (CLAUDE.md, "Who owns what").');
  for (const letter of letters) {
    console.log(`  Session ${letter} (${AREAS[letter].name}):`);
    for (const f of areas[letter]) console.log(`    ${f}`);
  }
  if (ownerOnly.length) {
    console.log('  Only the owner changes these:');
    for (const f of ownerOnly) console.log(`    ${f}`);
  }
  console.log('  Move the other session\'s files out of this branch. To ask another session for a change, write it in your own docs/questions/<letter>.md.');
  process.exit(1);
}

main();
