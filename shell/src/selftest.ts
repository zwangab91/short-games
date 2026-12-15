import { app, type BrowserWindow } from 'electron';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { ShellInfo } from './channels';
import type { FileKV } from './kv';

/**
 * The launch test, run inside the real shell (SHORT_SELF_TEST=<dir>): the game loads through app://game/,
 * the bridge works, saves land on disk, the network and navigation away are blocked, the menu offers Quit,
 * and quitting from the game ends the process. Phase 2 (SHORT_SELF_TEST_PHASE=2, same SHORT_USER_DATA)
 * checks that phase 1's save survived the relaunch. Results go to <dir>/result.json, a screenshot to
 * <dir>/shot.png. shell/scripts/desktop.mjs --self-test runs both phases and prints the results.
 * Meant for the template (its window.__test); a game's own checks belong in its smoke test.
 */
export async function runSelfTest(o: { win: BrowserWindow; dir: string; kv: FileKV; info: ShellInfo; log(m: string): void }): Promise<void> {
  const { win, dir, kv } = o;
  const phase = process.env.SHORT_SELF_TEST_PHASE === '2' ? 2 : 1;
  const checks: { ok: boolean; msg: string }[] = [];
  const check = (ok: boolean, msg: string) => {
    checks.push({ ok, msg });
    o.log((ok ? 'ok    ' : 'FAIL  ') + msg);
  };
  const js = <T>(code: string): Promise<T> => win.webContents.executeJavaScript(code, true) as Promise<T>;
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const finish = (code: number) => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `result-${phase}.json`), JSON.stringify({ phase, info: o.info, checks }, null, 2));
    return code;
  };
  const deadline = setTimeout(() => {
    check(false, 'self-test finished within 90 s');
    app.exit(finish(5));
  }, 90_000);

  // The page and its test hook.
  const t0 = Date.now();
  for (;;) {
    const ready = await js<boolean>('typeof window.__test === "object"').catch(() => false);
    if (ready) break;
    if (Date.now() - t0 > 30_000) throw new Error('window.__test never appeared');
    await sleep(100);
  }
  check((await js<string>('location.href')).startsWith('app://game/index.html'), 'the game is served from app://game/');
  const bridge = await js<{ steam: boolean; language: string; version: string; deck: boolean } | null>('window.shortShell ? { ...window.shortShell.info } : null');
  check(!!bridge && typeof bridge.language === 'string' && typeof bridge.version === 'string', `window.shortShell is there (info ${JSON.stringify(bridge)})`);
  check(await js<boolean>('typeof require === "undefined" && typeof process === "undefined"'), 'the page has no Node (require, process)');
  const snap = await js<{ step: number; platform: string }>('window.__test.advance(60), window.__test.snapshot()');
  check(snap.step === 60, `the game steps (step ${snap.step})`);
  check(snap.platform === (o.info.steam ? 'steam' : 'web'), `the kit picked the shell platform (kind ${snap.platform})`);
  const [w, h] = await js<[number, number]>('window.__test.size()');
  const centre = await js<number[]>(`window.__test.pixel(${Math.floor(w / 2)}, ${Math.floor(h / 2)})`);
  check(centre[0]! > 60, `WebGL draws (centre pixel ${centre.slice(0, 3)})`);

  if (phase === 1) {
    // Saves: through the bridge, onto disk.
    await js('window.shortShell.kvSet("selftest.key", "hello " + 42)');
    const back = await js<string | null>('window.shortShell.kvGet("selftest.key")');
    const file = kv.fileFor('selftest.key');
    const onDisk = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    check(back === 'hello 42' && onDisk === 'hello 42', `a save goes through the bridge to ${file}`);
    const leftovers = fs.readdirSync(path.dirname(file)).filter((f) => f.includes('.tmp-'));
    check(leftovers.length === 0, 'no temporary files are left in the saves folder');
    // The kit's settings save through the same bridge: change one so phase 2 can see it.
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
    await sleep(300);
    const menu = await js<{ open: boolean; items: { id: string }[] }>('window.__test.menu()');
    check(menu.open, 'Escape opens the pause menu');
    check(menu.items.some((r) => r.id === 'quit'), `the menu offers Quit in the desktop build (${menu.items.map((r) => r.id).join(', ')})`);
    check(menu.items[1]?.id === 'extra-0', 'the template adds its Store page row in the desktop build');
    await js('document.querySelector(".short-pause [data-id=textScale]").click()');
    await sleep(300); // the settings save is debounced
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
    await sleep(200);
    check(!(await js<{ open: boolean }>('window.__test.menu()')).open, 'Escape closes it again');
    const textScale = await js<number>('window.__test.settings().textScale');
    check(textScale === 1.25, `a setting changed in the menu (text size ${textScale})`);

    // No network, no new windows, no navigating away.
    const fetched = await js<string>('fetch("https://example.com/").then(() => "loaded", () => "blocked")');
    check(fetched === 'blocked', `fetch to the internet is blocked (${fetched})`);
    const img = await js<string>('new Promise((r) => { const i = new Image(); i.onload = () => r("loaded"); i.onerror = () => r("blocked"); i.src = "https://example.com/x.png"; })');
    check(img === 'blocked', `an image from the internet is blocked (${img})`);
    check(await js<boolean>('window.open("https://example.com/") === null'), 'window.open is refused');
    await js('location.href = "https://example.com/"; true').catch(() => {});
    await sleep(500);
    check((await js<string>('location.href')).startsWith('app://game/'), 'navigating away is refused');
    const outside = await js<string>('fetch("app://game/../../package.json").then((r) => String(r.status), () => "blocked")');
    check(outside !== '200', `files outside the game folder cannot be read (${outside})`);

    // Achievements: through the bridge, resolved without Steam (nothing to send to), never thrown.
    const unlock = await js<string>('window.shortShell.unlock("ACH_WIN_ONE_GAME").then(() => "resolved", (e) => "threw " + e)');
    check(unlock === 'resolved', `an achievement call goes through the bridge without error (${unlock})`);
    const bad = await js<string>('window.shortShell.unlock("bad name!").then(() => "accepted", () => "refused")');
    check(bad === 'refused', `a malformed achievement name is refused by the main process (${bad})`);

    // F11 toggles fullscreen in the desktop build, through the kit's setting.
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'F11' });
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'F11' });
    await sleep(500);
    const f11 = [win.isFullScreen(), await js<boolean>('window.__test.settings().fullscreen')];
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'F11' });
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'F11' });
    await sleep(500);
    const f11off = [win.isFullScreen(), await js<boolean>('window.__test.settings().fullscreen')];
    check(f11[0] === true && f11[1] === true && f11off[0] === false && f11off[1] === false, `F11 toggles fullscreen and the setting follows (on ${f11}, off ${f11off})`);

    // Losing focus (Alt+Tab) pauses the game in the desktop build.
    await js('window.dispatchEvent(new Event("blur")), true');
    await sleep(200);
    check((await js<{ open: boolean }>('window.__test.menu()')).open, 'losing window focus opens the pause menu');
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
    await sleep(200);

    // Fullscreen through the bridge (a window manager is needed for it to take effect).
    await js('window.shortShell.setFullscreen(true)');
    await sleep(500);
    const full = win.isFullScreen();
    await js('window.shortShell.setFullscreen(false)');
    await sleep(300);
    check(full, `fullscreen through the bridge (${full ? 'on' : 'not applied: needs a window manager'})`);
  } else {
    const back = await js<string | null>('window.shortShell.kvGet("selftest.key")');
    check(back === 'hello 42', `the save from the first launch is still there (${JSON.stringify(back)})`);
    const textScale = await js<number>('window.__test.settings().textScale');
    check(textScale === 1.25, `the setting changed in the first launch survived (text size ${textScale})`);
  }

  await js('window.__test.advance(0)'); // test mode only draws when stepped; a resize above cleared the canvas
  await sleep(100);
  const shot = await win.webContents.capturePage();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `shot-${phase}.png`), shot.toPNG());
  clearTimeout(deadline);
  finish(0);
  // Last: quit the way the game does. The runner checks that the process ends by itself, with code 0.
  await js('window.shortShell.quit(), true').catch(() => {});
}
