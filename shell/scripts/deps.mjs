/* The shell's own dependencies live in shell/node_modules (its own lockfile, outside the root workspaces). */
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const shellDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** npm is npm.cmd on Windows, which Node only starts through a shell. */
export const npmOpts = { shell: process.platform === 'win32' };

/** Installs them when missing, and Electron's binary if its download was skipped. */
export function ensureShellDeps() {
  const electronDir = path.join(shellDir, 'node_modules', 'electron');
  if (!fs.existsSync(electronDir)) {
    console.log("      installing the shell's dependencies (Electron, electron-builder, Steam binding) into shell/node_modules");
    execFileSync('npm', ['ci', '--no-audit', '--no-fund'], { cwd: shellDir, stdio: 'inherit', ...npmOpts });
  }
  if (!fs.existsSync(path.join(electronDir, 'path.txt'))) execFileSync(process.execPath, [path.join(electronDir, 'install.js')], { cwd: electronDir, stdio: 'inherit' });
}
