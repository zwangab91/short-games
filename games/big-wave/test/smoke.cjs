/* Big Wave smoke test: opens the built game in headless Chromium (software WebGL), checks one run
   against the tuning sweep (the CPU solver on the same pond), drives every input path once, then
   lets a scripted player finish the pond the way the sweep's scripted buyer did.
   Screenshots: out/aim.png, out/wave.png, out/card.png, out/shop.png, out/pause.png, out/smoke.png (stage done),
   out/post.png (the wetted post, close).
   Times reported are game time (steps / 60), never headless frame times. */
const path = require('path');
const { withPage, fakeGamepad } = require('../../../tools/smoke-lib.cjs');

const out = (f) => path.join(__dirname, '..', 'out', f);
const physics = require('../content/tuning/pond.physics.json');
const tuning = require('../content/tuning/pond.json');

withPage(
  { dir: path.join(__dirname, '..', 'dist'), url: '/?test=1&seed=7&fresh=1', viewport: { width: 1280, height: 800 }, before: fakeGamepad, screenshot: out('post.png') },
  async (page, check) => {
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 30000 });
    const T = (fn, arg) => page.evaluate(fn, arg);

    const s0 = await T(() => window.__test.snapshot());
    check(s0.phase === 'aim' && s0.simSteps === 0, 'test mode waits in the aim phase with still water');
    check((await T(() => window.__test.seed)) === 7, 'seed comes from the URL');
    check((await T(() => window.__test.physicsHash)) === physics.hash, 'the build carries the tuning made for this pond');
    const prompt = await page.textContent('#ui');
    check(/Space|click/i.test(prompt || ''), `the prompt names the keyboard and mouse controls`);
    await page.screenshot({ path: out('aim.png') });

    // ---- run 1, from the keyboard: Space drops the pebble on the fixed point ----
    await page.keyboard.down('Space');
    await T(() => window.__test.advance(1));
    await page.keyboard.up('Space');
    const s1 = await T(() => window.__test.snapshot());
    check(s1.phase === 'falling', `Space drops the stone (phase ${s1.phase})`);
    await T(() => window.__test.advance(29 + 70));
    const mid = await T(() => window.__test.snapshot());
    check(mid.phase === 'sim' && mid.simSteps > 0, `the wave runs (${mid.simSteps} solver steps after 70 game steps)`);
    await page.screenshot({ path: out('wave.png') });
    const [w, h] = await T(() => window.__test.size());
    const px = await T(([x, y]) => window.__test.pixel(x, y), [Math.floor(w / 2), Math.floor(h / 2)]);
    check(px[3] === 255 && px[0] + px[1] + px[2] > 60, `the pond is drawn (centre pixel ${px.slice(0, 3)})`);

    const r1 = await T(() => window.__test.finishRun());
    const ref = physics.fixed[0][0];
    const tol = tuning.economy.margin * 2 + 1e-6;
    check(Math.abs(r1.runUp - ref.runUp) <= tol, `run-up ${r1.runUp.toFixed(4)} m matches the CPU sweep ${ref.runUp.toFixed(4)} m (within ${tol.toFixed(4)})`);
    const s2 = await T(() => window.__test.snapshot());
    check(s2.phase === 'card' && s2.scored && s2.progress.spray === s2.scored.earned, `the score card shows ${s2.scored && s2.scored.earned} spray`);
    check(s2.simSteps === physics.runSteps, `a run is ${physics.runSteps} solver steps (${s2.simSteps})`);
    const card = await page.textContent('#ui');
    check(/cm/.test(card || ''), 'the card states the run-up in centimetres');
    await page.screenshot({ path: out('card.png') });

    // ---- run 2, with the mouse: the Drop button, then Skip ----
    await page.click('.bw-main[data-act="again"]');
    await T(() => window.__test.advance(1));
    await page.click('.bw-main[data-act="drop"]');
    await T(() => window.__test.advance(40));
    const sk = await T(() => window.__test.snapshot());
    check(sk.phase === 'sim', 'the Drop button drops');

    // ---- the kit's pause menu, mid-wave: Escape opens it, the water stops, Escape resumes ----
    await page.keyboard.press('Escape');
    const m1 = await T(() => window.__test.menu());
    await T(() => window.__test.advance(30));
    const frozen = await T(() => window.__test.snapshot());
    check(m1.open && frozen.solved === sk.solved && frozen.simSteps === sk.simSteps, `Escape pauses mid-wave (menu rows: ${m1.items.map((i) => i.id).join(', ')}; solver steps stay at ${frozen.simSteps})`);
    await page.screenshot({ path: out('pause.png') });
    await page.keyboard.press('Escape');
    await T(() => window.__test.advance(2));
    const resumed = await T(() => window.__test.snapshot());
    check(!(await T(() => window.__test.menu().open)) && resumed.simSteps > sk.simSteps, 'Escape again resumes the wave');
    await page.click('.bw-main[data-act="skip"]');
    let skipSteps = 0;
    for (; skipSteps < 400; skipSteps++) {
      await T(() => window.__test.advance(1));
      if ((await T(() => window.__test.snapshot().phase)) !== 'sim') break;
    }
    const r2 = await T(() => window.__test.finishRun());
    check(Math.abs(r2.runUp - r1.runUp) < 1e-9, `Skip gives the same run-up (${r2.runUp.toFixed(4)} m) because it runs the same water faster`);
    check(skipSteps < 30, `Skip ends the run within half a second of game time (${skipSteps} steps)`);

    // ---- the shop, from the keyboard ----
    await page.keyboard.down('KeyS');
    await T(() => window.__test.advance(1));
    await page.keyboard.up('KeyS');
    await T(() => window.__test.advance(1));
    check((await T(() => window.__test.snapshot().shopOpen)) === true, 'S opens the shop');
    await page.screenshot({ path: out('shop.png') });
    await page.keyboard.down('KeyS');
    await T(() => window.__test.advance(1));
    await page.keyboard.up('KeyS');
    await T(() => window.__test.advance(1));
    check((await T(() => window.__test.snapshot().shopOpen)) === false, 'S again closes it');

    // ---- run 3, from a gamepad: A for "again", A to drop ----
    const pad = async (b) => {
      await T((n) => window.__pad.press(n), b);
      await T(() => window.__test.advance(1));
      await T((n) => window.__pad.release(n), b);
      await T(() => window.__test.advance(1));
    };
    await pad('a');
    check((await T(() => window.__test.snapshot().phase)) === 'aim', 'pad A on the score card starts the next run');
    const padPrompt = await page.textContent('.bw-prompt');
    await pad('a');
    check(/^A:/.test(padPrompt || ''), `the prompt switches to the pad's buttons ("${padPrompt}")`);
    check((await T(() => window.__test.snapshot().phase)) === 'falling', 'pad A drops');
    await T(() => window.__test.finishRun());

    // ---- reload: the save keeps the spray and nothing re-rolls ----
    const sprayBefore = (await T(() => window.__test.snapshot())).progress.spray;
    await T(() => new Promise((r) => setTimeout(r, 200)));
    await page.goto(page.url().replace('&fresh=1', ''));
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 30000 });
    const back = await T(() => window.__test.snapshot());
    check(back.progress.spray === sprayBefore && back.progress.runs === 3, `a reload keeps the saved spray (${back.progress.spray}) and run count`);
    await page.goto(page.url().includes('fresh') ? page.url() : page.url() + '&fresh=1');
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 30000 });

    // ---- the scripted player: the sweep's buyer, on the GPU ----
    const plan = tuning.buyer.purchases;
    const log = [];
    let finished = null;
    let gameSteps = 0;
    for (let run = 1; run <= 40 && finished === null; run++) {
      const snap = await T(() => window.__test.snapshot());
      const o = snap.progress.owned;
      const at = o.aim > 0 ? tuning.reference[o.mass][o.impact].at : null;
      if (at) await T(([x, y]) => window.__test.drop(x, y), at);
      else await T(() => window.__test.drop());
      // play it at the normal speed schedule, counting game steps
      let n = 0;
      for (; n < 4000; n++) {
        const ph = await T(() => {
          window.__test.advance(10);
          return window.__test.snapshot().phase;
        });
        if (ph !== 'falling' && ph !== 'sim') break;
      }
      gameSteps += n * 10;
      const r = await T(() => window.__test.finishRun());
      const after = await T(() => window.__test.snapshot());
      const cpu = o.aim > 0 ? tuning.reference[o.mass][o.impact].runUp : physics.fixed[o.mass][o.impact].runUp;
      log.push({ run, owned: { ...o }, runUp: +r.runUp.toFixed(4), cpu, earned: after.scored.earned, spray: after.progress.spray, flags: after.progress.flags.map(Number).join('') });
      if (after.progress.finished) finished = run;
      // buy what the scripted buyer bought after this run, if we can afford it
      for (const p of plan.filter((q) => q.run === run)) {
        const ok = await T((f) => window.__test.buy(f), p.family);
        if (!ok) log[log.length - 1].missed = (log[log.length - 1].missed || '') + p.family + ' ';
      }
    }
    console.log('  run | mass impact aim | run-up GPU / CPU (m) | earned | spray | flags');
    for (const l of log) {
      console.log(`  ${String(l.run).padStart(3)} | ${l.owned.mass}    ${l.owned.impact}      ${l.owned.aim}   | ${l.runUp.toFixed(4)} / ${l.cpu.toFixed(4)}     | ${String(l.earned).padStart(6)} | ${String(l.spray).padStart(5)} | ${l.flags}${l.missed ? '  could not buy ' + l.missed : ''}`);
    }
    const worst = Math.max(...log.map((l) => Math.abs(l.runUp - l.cpu)));
    check(worst <= tol, `every scripted run is within ${tol.toFixed(4)} m of the CPU sweep (worst ${worst.toFixed(4)})`);
    check(finished !== null, `the scripted player finished the pond on run ${finished} (the sweep's buyer: run ${tuning.buyer.finishedOn})`);
    check(finished !== null && Math.abs(finished - tuning.buyer.finishedOn) <= 1, 'the GPU game paces like the CPU design, within one run');
    console.log(`  game time: ${(gameSteps / 60 / log.length).toFixed(1)} s per run at the normal playback speed, ${(gameSteps / 60 / 60).toFixed(1)} min for the pond plus the time spent aiming and shopping`);
    await T(() => window.__test.advance(1));
    const done = await T(() => window.__test.snapshot());
    check(done.progress.finished, 'the stage is marked finished in the save');
    await page.screenshot({ path: out('smoke.png') });
    // a close look at the head of the cove: the post and the second flag, both gold once wet
    await T(() => window.__test.ui({ type: 'continue' }));
    await T(() => window.__test.camera([10.6, 2.6, 4.2], [14.2, 0.3, 7.6]));
  },
);
