#!/usr/bin/env node
/* Packages a game for this machine's platform as an unpacked folder (docs/tech.md, section 6):

     npm run desktop:package -- <game>        shell/release/<game>/<platform>-unpacked/
     npm run desktop -- <game> --self-test --packaged     then the launch test on that build

   Steam compresses, installs and updates, so there is no installer and no auto-updater. Windows builds
   are made on Windows and Linux builds on Linux (CI does both): koffi's native binary is per platform.
   The folder carries the game's dist as resources/game/, its shell/build/<game>.json as
   resources/shell.json, and, when steamworks_sdk/redistributable_bin/ exists at the repo root (the owner
   adds it; it is never committed), this platform's Steam library as resources/steamworks_sdk/. */
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const shellDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(shellDir, '..');

/** The executable of a packaged game on this platform, or null when it has not been packaged. */
export function packagedExe(game) {
  const configFile = path.join(shellDir, 'build', `${game}.json`);
  if (!fs.existsSync(configFile)) return null;
  const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
  const base = path.join(shellDir, 'release', game);
  const exe =
    process.platform === 'win32'
      ? path.join(base, 'win-unpacked', `${config.productName}.exe`)
      : process.platform === 'darwin'
        ? path.join(base, 'mac', `${config.productName}.app`, 'Contents', 'MacOS', config.productName)
        : path.join(base, 'linux-unpacked', slug(config.productName));
  return fs.existsSync(exe) ? exe : null;
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** The platform folders in the Steamworks SDK's redistributable_bin/ for this build. */
function steamLibFolders() {
  if (process.platform === 'win32') return ['win64'];
  if (process.platform === 'linux') return ['linux64'];
  if (process.platform === 'darwin') return ['osx'];
  return [];
}

async function main() {
  const game = process.argv.slice(2).find((a) => !a.startsWith('--'));
  if (!game) {
    console.error('usage: npm run desktop:package -- <game>');
    process.exit(2);
  }
  const configFile = path.join(shellDir, 'build', `${game}.json`);
  if (!fs.existsSync(configFile)) {
    console.error(`FAIL  no shell/build/${game}.json (copy shell/build/_template.json and change it)`);
    process.exit(2);
  }
  const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
  const { ensureShellDeps, npmOpts } = await import('./deps.mjs');
  ensureShellDeps();
  const { buildShell } = await import('./build.mjs');
  await buildShell({ quiet: true });
  execFileSync('npm', ['run', 'build', '-w', `games/${game}`], { cwd: root, stdio: 'ignore', ...npmOpts });
  const gameDist = path.join(root, 'games', game, 'dist');

  const extraResources = [
    { from: gameDist, to: 'game', filter: ['**/*', '!**/*.map'] },
    { from: configFile, to: 'shell.json' },
  ];
  const sdk = path.join(root, 'steamworks_sdk', 'redistributable_bin');
  for (const dir of steamLibFolders()) {
    if (fs.existsSync(path.join(sdk, dir))) extraResources.push({ from: path.join(sdk, dir), to: `steamworks_sdk/redistributable_bin/${dir}` });
  }
  const withSteam = extraResources.length > 2;

  const out = path.join(shellDir, 'release', game);
  fs.rmSync(out, { recursive: true, force: true });
  const require = createRequire(path.join(shellDir, 'package.json'));
  const builder = require('electron-builder');
  const t0 = Date.now();
  await builder.build({
    projectDir: shellDir,
    targets: builder.Platform.current().createTarget('dir', builder.Arch.x64),
    publish: 'never',
    config: {
      publish: null, // no auto-updater: Steam updates the game
      appId: `games.short.${slug(game) || 'game'}`,
      productName: config.productName,
      copyright: '',
      directories: { output: out },
      files: ['dist/main.js', 'dist/preload.js', 'package.json'],
      extraResources,
      asar: true,
      // koffi loads its native binary from disk, which cannot happen inside an asar archive.
      asarUnpack: ['node_modules/koffi/**', 'node_modules/@koromix/**'],
      npmRebuild: false,
      extraMetadata: { name: slug(config.productName), version: config.version ?? '0.1.0', main: 'dist/main.js' },
      linux: { target: 'dir', executableName: slug(config.productName), category: 'Game' },
      win: { target: 'dir' },
      electronFuses: {
        // The game never needs Node in the renderer or ELECTRON_RUN_AS_NODE; turn them off at the binary.
        runAsNode: false,
        enableNodeOptionsEnvironmentVariable: false,
        enableNodeCliInspectArguments: false,
        onlyLoadAppFromAsar: true,
      },
    },
  });
  const exe = packagedExe(game);
  if (!exe) throw new Error('electron-builder finished but the executable is not where expected');
  const size = du(path.dirname(exe));
  console.log(`ok    ${path.relative(root, path.dirname(exe))} (${(size / 1e6).toFixed(0)} MB, ${((Date.now() - t0) / 1000).toFixed(0)} s)${withSteam ? ', with the Steam library' : ', without Steam (no steamworks_sdk/)'}`);
  console.log(`      run it: ${path.relative(root, exe)}`);
}

function du(dir) {
  let n = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    n += e.isDirectory() ? du(p) : fs.statSync(p).size;
  }
  return n;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error('FAIL  ' + (e && e.stack ? e.stack : e));
    process.exit(1);
  });
}
