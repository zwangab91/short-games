#!/usr/bin/env node
/* Content provenance check. Why this exists: docs/platform.md, "AI disclosure".

   For every game in games/*, and for the kit (kit/content: the pause menu's text), it reads
     content/strings.<locale>.json   { "key": { "text": "...", "by": "owner" | "human:<name>" | "ai-draft" | "ai" } }
     content/assets.json             { "files": { "public/assets/x.ogg": { "made": ..., "license": ..., "source": ..., "author": ... } } }
     content/provenance.json         optional: { "aiDisclosed": true } once the owner has decided to ship AI-made content and disclose it

   Always fails on: a malformed entry, an asset file with no ledger entry, a ledger entry with no file,
   a licence outside the allowed list, CC-BY without a credit line, AI-made assets or "ai" text without aiDisclosed.
   With --release it also fails on any "ai-draft" string, so placeholder text cannot ship by accident.

   Usage: node tools/provenance.mjs [--release] [game ...]                                              */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const release = args.includes('--release');
const only = args.filter((a) => !a.startsWith('--'));

const LICENSES = new Set(['CC0-1.0', 'CC-BY-4.0', 'OFL-1.1', 'MIT', 'Apache-2.0', 'owner', 'commissioned']);
const MADE = new Set(['human', 'procedural', 'ai']);
// human       made by a person (the owner, a contractor, the author of a free pack)
// procedural  produced by a script in this repo: name it in "script" so it can be regenerated
// ai          output of a generative model. Not allowed unless the owner sets aiDisclosed.

function readJson(file, problems) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    problems.push(`${path.relative(root, file)}: not valid JSON (${e.message})`);
    return null;
  }
}

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? walk(p) : d.name === '.gitkeep' ? [] : [p];
  });
}

const gamesDir = path.join(root, 'games');
const games = fs.existsSync(gamesDir)
  ? fs.readdirSync(gamesDir, { withFileTypes: true }).filter((d) => d.isDirectory() && (!only.length || only.includes(d.name))).map((d) => d.name)
  : [];

const packages = games.map((game) => ({ game, dir: path.join(gamesDir, game) }));
if (!only.length || only.includes('kit')) packages.push({ game: 'kit', dir: path.join(root, 'kit') });

let failed = false;
for (const { game, dir } of packages) {
  const content = path.join(dir, 'content');
  if (!fs.existsSync(content)) continue;
  const problems = [];
  const notes = [];
  const settings = fs.existsSync(path.join(content, 'provenance.json')) ? readJson(path.join(content, 'provenance.json'), problems) ?? {} : {};
  const aiDisclosed = settings.aiDisclosed === true;

  // ---- text
  const counts = {};
  for (const file of fs.readdirSync(content).filter((f) => /^strings\.[\w-]+\.json$/.test(f))) {
    const table = readJson(path.join(content, file), problems);
    if (!table) continue;
    for (const [key, entry] of Object.entries(table)) {
      const where = `${game}/content/${file} "${key}"`;
      if (!entry || typeof entry.text !== 'string' || typeof entry.by !== 'string') { problems.push(`${where}: needs "text" and "by"`); continue; }
      const kind = entry.by.startsWith('human:') ? (entry.by.length > 6 ? 'human' : null) : ['owner', 'ai-draft', 'ai'].includes(entry.by) ? entry.by : null;
      if (!kind) { problems.push(`${where}: "by" must be owner, human:<name>, ai-draft or ai (got "${entry.by}")`); continue; }
      counts[kind] = (counts[kind] || 0) + 1;
      if (kind === 'ai' && !aiDisclosed) problems.push(`${where}: AI-written text marked to ship, but content/provenance.json does not set aiDisclosed`);
      if (kind === 'ai-draft' && release) problems.push(`${where}: placeholder text (ai-draft) in a release build`);
    }
  }

  // ---- files
  const ledgerFile = path.join(content, 'assets.json');
  const ledger = fs.existsSync(ledgerFile) ? readJson(ledgerFile, problems) : { files: {} };
  const entries = (ledger && ledger.files) || {};
  const onDisk = walk(path.join(dir, 'public', 'assets')).map((f) => path.relative(dir, f).split(path.sep).join('/'));
  for (const f of onDisk) if (!entries[f]) problems.push(`${game}/${f}: no entry in content/assets.json (who made it, under what licence, from where?)`);
  for (const [f, e] of Object.entries(entries)) {
    const where = `${game}/content/assets.json "${f}"`;
    if (!onDisk.includes(f)) { problems.push(`${where}: listed but the file does not exist`); continue; }
    if (!e || !MADE.has(e.made)) { problems.push(`${where}: "made" must be human, procedural or ai`); continue; }
    if (!LICENSES.has(e.license)) problems.push(`${where}: licence "${e.license}" is not on the allowed list (${[...LICENSES].join(', ')})`);
    if (e.license === 'CC-BY-4.0' && !e.credit) problems.push(`${where}: CC-BY needs a "credit" line for the credits screen`);
    if (e.made === 'human' && !e.author) problems.push(`${where}: needs "author"`);
    if (e.made === 'human' && !e.source && !['owner', 'commissioned'].includes(e.license)) problems.push(`${where}: needs "source" (the page it was downloaded from)`);
    if (e.made === 'procedural' && !(e.script && fs.existsSync(path.join(root, e.script)))) problems.push(`${where}: procedural assets need "script" pointing at the generator in this repo`);
    if (e.made === 'ai' && !aiDisclosed) problems.push(`${where}: AI-generated asset. Not allowed unless the owner sets aiDisclosed in content/provenance.json`);
  }

  const text = Object.entries(counts).map(([k, n]) => `${k} ${n}`).join(', ') || 'none';
  if (counts['ai-draft'] && !release) notes.push(`${counts['ai-draft']} placeholder strings still to be rewritten by the owner before release`);
  console.log(`${problems.length ? 'FAIL' : 'ok  '}  ${game}: text [${text}], asset files ${onDisk.length}${aiDisclosed ? ', AI content disclosed' : ''}`);
  for (const n of notes) console.log('        note: ' + n);
  for (const p of problems) console.log('        ' + p);
  if (problems.length) failed = true;
}
if (!packages.length) console.log('no games found');
process.exit(failed ? 1 : 0);
