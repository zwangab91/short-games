/* Big Wave smoke test: opens the built game in headless Chromium (software WebGL), checks one run
   against the tuning sweep (the CPU solver on the same pond), drives every input path once, then
   lets a scripted player finish the pond the way the sweep's scripted buyer did, moves on to the
   lake and the fjord, and finishes those the same way.
   Screenshots: out/aim.png, out/wave.png, out/card.png, out/shop.png, out/pause.png, out/smoke.png (pond done),
   out/post.png (the wetted post, close), out/lake-aim.png, out/lake-wave.png, out/lake-shop.png,
   out/lake-reflector.png (walls behind the drop), out/lake-done.png, out/fjord-aim.png, out/fjord-shop.png,
   out/fjord-wave.png (the follow camera at the head), out/fjord-funnel.png (walls at the head),
   out/fjord-done.png, out/fjord-draw.png (a funnel wall being dragged), out/fjord-drawn.png, out/fjord-walls.png (the end).
   Times reported are game time (steps / 60), never headless frame times. */
const path = require('path');
const { withPage, fakeGamepad } = require('../../../tools/smoke-lib.cjs');

const out = (f) => path.join(__dirname, '..', 'out', f);
const physics = require('../content/tuning/pond.physics.json');
const tuning = require('../content/tuning/pond.json');
const lakePhysics = require('../content/tuning/lake.physics.json');
const lakeTuning = require('../content/tuning/lake.json');
const fjordPhysics = require('../content/tuning/fjord.physics.json');
const fjordTuning = require('../content/tuning/fjord.json');

withPage(
  { dir: path.join(__dirname, '..', 'dist'), url: '/?test=1&seed=7&fresh=1', viewport: { width: 1280, height: 800 }, before: fakeGamepad, screenshot: out('fjord-walls.png') },
  async (page, check) => {
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 30000 });
    const T = (fn, arg) => page.evaluate(fn, arg);
    // Wait for the GPU to finish the solver steps queued so far (a blocking read): on software
    // rendering a screenshot after a long stretch of steps can otherwise outlast its 30 s timeout.
    const gpuSync = () => T(() => window.__test.stats());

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
    await gpuSync();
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
    /** Play a stage the way the sweep's buyer did; returns the run it finished on. */
    async function play(name, tun, phys) {
      const plan = tun.buyer.purchases;
      const tol = tun.economy.margin * 2 + 1e-6;
      const log = [];
      let finished = null;
      let gameSteps = 0;
      // runs already played on this stage count as the buyer's: make its purchases after them first
      const first = (await T(() => window.__test.snapshot())).progress.runs;
      for (const p of plan.filter((q) => q.run <= first)) check(await T((f) => window.__test.buy(f), p.family), `${name}: buys ${p.family} after run ${p.run}, as the buyer did`);
      for (let run = first + 1; run <= first + 40 && finished === null; run++) {
        const snap = await T(() => window.__test.snapshot());
        const o = snap.progress.owned;
        const ref = tun.reference[o.reflector][o.funnel][o.mass][o.impact];
        if (o.aim > 0) await T(([x, y]) => window.__test.drop(x, y), ref.at);
        else await T(() => window.__test.drop());
        // play it at the normal speed schedule, counting game steps (the solver runs in the rule step; nothing is drawn)
        let n = 0;
        for (; n < 4000; n++) {
          const ph = await T(() => {
            window.__test.steps(10);
            return window.__test.snapshot().phase;
          });
          if (ph !== 'falling' && ph !== 'sim') break;
        }
        gameSteps += n * 10;
        const r = await T(() => window.__test.finishRun());
        const after = await T(() => window.__test.snapshot());
        log.push({ run, owned: { ...o }, runUp: +r.runUp.toFixed(4), cpu: o.aim > 0 ? ref.runUp : phys.fixed[o.mass][o.impact].runUp, earned: after.scored.earned, spray: after.progress.spray, flags: after.progress.flags.map(Number).join('') });
        if (after.progress.finished) finished = run;
        // buy what the scripted buyer bought after this run, if we can afford it
        for (const p of plan.filter((q) => q.run === run)) {
          const ok = await T((f) => window.__test.buy(f), p.family);
          if (!ok) log[log.length - 1].missed = (log[log.length - 1].missed || '') + p.family + ' ';
        }
        if (name === 'lake' && o.reflector === 0 && (await T(() => window.__test.snapshot().progress.owned.reflector)) > 0) {
          // the reflector just bought: walls stand behind the drop point as soon as the next run is set up
          await T(() => window.__test.ui({ type: 'again' }));
          const w = await T(() => window.__test.snapshot().walls);
          check(w.startsWith('1:'), `buying the Reflector puts walls behind the drop point (${w})`);
          await page.screenshot({ path: out('lake-reflector.png') });
        }
        if (name === 'fjord' && o.funnel === 0 && (await T(() => window.__test.snapshot().progress.owned.funnel)) > 0) {
          // the funnel just bought: its walls stand at the head of the fjord from the next run on
          await T(() => window.__test.ui({ type: 'again' }));
          const w = await T(() => window.__test.snapshot().walls);
          check(w.split(':')[1] === '1', `buying the Funnel puts its walls up (${w})`);
          await T(() => window.__test.camera([2900, 1200, 960], [4500, 0, 960]));
          await page.screenshot({ path: out('fjord-funnel.png') });
          await T(() => window.__test.cameraAuto());
        }
      }
      console.log(`  ${name}: run | mass impact aim refl funnel | run-up GPU / CPU (m) | earned | spray | flags`);
      for (const l of log) {
        console.log(`  ${String(l.run).padStart(3)} | ${l.owned.mass}    ${l.owned.impact}      ${l.owned.aim}   ${l.owned.reflector}    ${l.owned.funnel}     | ${l.runUp.toFixed(4)} / ${l.cpu.toFixed(4)}     | ${String(l.earned).padStart(6)} | ${String(l.spray).padStart(5)} | ${l.flags}${l.missed ? '  could not buy ' + l.missed : ''}`);
      }
      const worst = Math.max(...log.map((l) => Math.abs(l.runUp - l.cpu)));
      check(worst <= tol, `${name}: every scripted run is within ${tol.toFixed(4)} m of the CPU sweep (worst ${worst.toFixed(4)})`);
      check(finished !== null, `${name}: the scripted player finished on run ${finished} (the sweep's buyer: run ${tun.buyer.finishedOn})`);
      check(finished !== null && Math.abs(finished - tun.buyer.finishedOn) <= 1, `${name}: the GPU game paces like the CPU design, within one run`);
      console.log(`  ${name} game time: ${(gameSteps / 60 / log.length).toFixed(1)} s per run at the normal playback speed, ${(gameSteps / 60 / 60).toFixed(1)} min plus the time spent aiming and shopping`);
      return finished;
    }
    await play('pond', tuning, physics);
    await T(() => window.__test.advance(1));
    const done = await T(() => window.__test.snapshot());
    check(done.progress.finished, 'the stage is marked finished in the save');
    const doneText = await page.textContent('.bw-done');
    check(/lake/i.test(doneText || ''), `the pond's done card offers the lake ("${(doneText || '').slice(0, 60)}…")`);
    await page.screenshot({ path: out('smoke.png') });
    // a close look at the head of the cove: the post and the second flag, both gold once wet
    await T(() => window.__test.ui({ type: 'continue' }));
    await T(() => window.__test.camera([10.6, 2.6, 4.2], [14.2, 0.3, 7.6]));
    await page.screenshot({ path: out('post.png') });

    // ---- on to the lake, by the travel button ----
    const travel = await page.$('.bw-travel [data-stage="lake"]');
    check(!!travel, 'once the pond is done, a button leads to the lake');
    await travel.click();
    await T(() => window.__test.advance(1));
    const l0 = await T(() => window.__test.snapshot());
    check(l0.stage === 'lake' && l0.phase === 'aim' && l0.progress.runs === 0 && l0.progress.spray === 0, 'the lake starts with its own empty record');
    check(l0.progress.owned.aim === 1, 'the lake starts with Aim owned: ideas carry over');
    check((await T(() => window.__test.physicsHash)) === lakePhysics.hash, 'the build carries the tuning made for this lake');
    check(/ m\b/.test((await page.textContent('.bw-goal')) || ''), `the lake reads in metres ("${await page.textContent('.bw-goal')}")`);
    await page.screenshot({ path: out('lake-aim.png') });
    // a click on the beach moves the marker to the buoy line, not onto the beach
    const beach = await T(() => window.__test.screenOf(120, 80));
    await page.mouse.click(beach[0], beach[1]);
    await T(() => window.__test.advance(1));
    const clamped = await T(() => window.__test.snapshot());
    check(clamped.phase === 'aim' && clamped.drop[0] <= 86 + 1e-9, `aiming past the buoys stops at the buoy line (marker at x ${clamped.drop[0].toFixed(1)})`);
    await T(() => window.__test.ui({ type: 'shop', open: true }));
    const shopText = await page.textContent('.bw-shop');
    check(/Reflector/.test(shopText || '') && !/Aim/.test(shopText || ''), 'the lake shop sells the Reflector and not Aim again');
    await page.screenshot({ path: out('lake-shop.png') });
    await T(() => window.__test.ui({ type: 'shop', open: false }));

    // lake run 1 against the CPU sweep, with a look at the wave
    const lref = lakeTuning.reference[0][0][0][0];
    await T(([x, y]) => window.__test.drop(x, y), lref.at);
    await T(() => window.__test.advance(29 + 200));
    await gpuSync();
    await page.screenshot({ path: out('lake-wave.png') });
    const lr1 = await T(() => window.__test.finishRun());
    const ltol = lakeTuning.economy.margin * 2 + 1e-6;
    check(Math.abs(lr1.runUp - lref.runUp) <= ltol, `lake run-up ${lr1.runUp.toFixed(3)} m matches the CPU sweep ${lref.runUp.toFixed(3)} m (within ${ltol.toFixed(3)})`);
    check((await T(() => window.__test.snapshot().simSteps)) === lakePhysics.runSteps, `a lake run is ${lakePhysics.runSteps} solver steps`);

    // a reload comes back to the lake, with the pond still done
    await T(() => new Promise((r) => setTimeout(r, 200)));
    await page.goto(page.url().replace('&fresh=1', ''));
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 30000 });
    const lb = await T(() => window.__test.snapshot());
    check(lb.stage === 'lake' && lb.progress.runs === 1, `a reload comes back to the lake (stage ${lb.stage}, run ${lb.progress.runs})`);
    check(!!(await page.$('.bw-travel [data-stage="pond"]')), 'the pond stays open from the lake');

    await play('lake', lakeTuning, lakePhysics);
    await T(() => window.__test.advance(1));
    check((await T(() => window.__test.snapshot())).progress.finished, 'the lake is marked finished in the save');
    const lakeDone = await page.textContent('.bw-done');
    check(/fjord/i.test(lakeDone || ''), `the lake's done card offers the fjord ("${(lakeDone || '').slice(0, 60)}…")`);
    await page.screenshot({ path: out('lake-done.png') });

    // ---- on to the fjord, by the done card's button ----
    const onward = await page.$('.bw-done [data-stage="fjord"]');
    check(!!onward, "the lake's done card has a button to the fjord");
    await (onward || (await page.$('.bw-travel [data-stage="fjord"]'))).click();
    await T(() => window.__test.advance(1));
    const f0 = await T(() => window.__test.snapshot());
    check(f0.stage === 'fjord' && f0.phase === 'aim' && f0.progress.runs === 0 && f0.progress.spray === 0, 'the fjord starts with its own empty record');
    check(f0.progress.owned.aim === 1 && f0.progress.owned.funnel === 0, 'the fjord starts with Aim owned and no funnel');
    check((await T(() => window.__test.physicsHash)) === fjordPhysics.hash, 'the build carries the tuning made for this fjord');
    check(/tree line/i.test((await page.textContent('.bw-goal')) || ''), `the fjord's goal is the tree line ("${await page.textContent('.bw-goal')}")`);
    await page.screenshot({ path: out('fjord-aim.png') });
    await T(() => window.__test.ui({ type: 'shop', open: true }));
    const fshop = await page.textContent('.bw-shop');
    check(/Funnel/.test(fshop || '') && /Reflector/.test(fshop || '') && !/Aim/.test(fshop || ''), 'the fjord shop sells the Funnel and the Reflector, not Aim again');
    await page.screenshot({ path: out('fjord-shop.png') });
    await T(() => window.__test.ui({ type: 'shop', open: false }));

    // fjord run 1 against the CPU sweep; the camera follows the wave to the head and comes back
    const aimCam = await T(() => window.__test.camera());
    const fref = fjordTuning.reference[0][0][0][0];
    await T(([x, y]) => window.__test.drop(x, y), fref.at);
    for (let i = 0; i < 400 && (await T(() => window.__test.snapshot().simSteps)) * fjordPhysics.dt < 75; i++) await T(() => window.__test.advance(10));
    const headCam = await T(() => window.__test.camera());
    check(headCam[0] > aimCam[0] + 2000, `the camera follows the wave up the fjord (x ${aimCam[0].toFixed(0)} m to ${headCam[0].toFixed(0)} m)`);
    await gpuSync();
    await page.screenshot({ path: out('fjord-wave.png') });
    const fr1 = await T(() => window.__test.finishRun());
    const ftol = fjordTuning.economy.margin * 2 + 1e-6;
    check(Math.abs(fr1.runUp - fref.runUp) <= ftol, `fjord run-up ${fr1.runUp.toFixed(3)} m matches the CPU sweep ${fref.runUp.toFixed(3)} m (within ${ftol.toFixed(3)})`);
    check((await T(() => window.__test.snapshot().simSteps)) === fjordPhysics.runSteps, `a fjord run is ${fjordPhysics.runSteps} solver steps`);
    await T(() => window.__test.ui({ type: 'again' }));
    await T(() => window.__test.advance(120));
    const backCam = await T(() => window.__test.camera());
    check(Math.abs(backCam[0] - aimCam[0]) < 1, `and glides back behind the drop for the next aim (x ${backCam[0].toFixed(0)} m)`);

    await play('fjord', fjordTuning, fjordPhysics);
    await T(() => window.__test.advance(1));
    check((await T(() => window.__test.snapshot())).progress.finished, 'the fjord is marked finished in the save');
    await page.screenshot({ path: out('fjord-done.png') });

    // ---- drawing walls: the finished fjord owns Reflector 2 and Funnel 1 ----
    const step = (n = 1) => T((k) => window.__test.advance(k), n);
    await T(() => window.__test.ui({ type: 'continue' }));
    await T(() => window.__test.ui({ type: 'again' }));
    await page.keyboard.down('KeyW');
    await step();
    await page.keyboard.up('KeyW');
    const b0 = await T(() => window.__test.snapshot());
    check(b0.build && b0.build.family === 'reflector', 'W opens the wall tools, on the Reflector');
    const panel = (await page.textContent('.bw-walls')) || '';
    check(/Reflector/.test(panel) && /Funnel/.test(panel) && /helper/i.test(panel), 'the wall panel lists both families, each on its helper');
    await page.click('.bw-wall-row[data-family="funnel"] [data-mode="draw"]');
    await step(120);
    const helperKey = (await T(() => window.__test.snapshot())).walls;
    const camHead = await T(() => window.__test.camera());
    check(camHead[0] > 2000, `drawing the Funnel moves the camera over the head (x ${camHead[0].toFixed(0)} m)`);
    // mouse: drag a wall across the valley below the throat
    const A = [186, 40];
    const B = [196, 36];
    const [ax, ay] = await T(([x, y]) => window.__test.screenOf(x, y, true), A);
    const [bx, by] = await T(([x, y]) => window.__test.screenOf(x, y, true), B);
    await page.mouse.move(ax, ay);
    await step();
    await page.mouse.down();
    await step();
    await page.mouse.move(bx, by, { steps: 4 });
    await step();
    const drag = (await T(() => window.__test.snapshot())).build;
    check(drag.start && drag.end && Math.hypot(drag.start[0] - A[0], drag.start[1] - A[1]) < 1.5, `a drag shows the wall it will build (from ${drag.start && drag.start.map((v) => v.toFixed(1))} to ${drag.end})`);
    await page.screenshot({ path: out('fjord-draw.png') });
    await page.mouse.up();
    await step();
    const d1 = await T(() => window.__test.snapshot());
    const w1 = d1.progress.drawn.funnel;
    check(w1 && w1.length === 1 && Math.hypot(w1[0].x1 - B[0], w1[0].y1 - B[1]) < 1.5, `releasing builds it (${JSON.stringify(w1)})`);
    check(d1.walls !== helperKey && d1.walls.includes('"funnel"'), 'the drawn wall stands in the bed in place of the helper');
    const row = (await page.textContent('.bw-wall-row[data-family="funnel"]')) || '';
    check(/\d+ m of \d+ m/.test(row), `the panel states the funnel's wall used and left ("${row.replace(/\s+/g, ' ').slice(0, 60)}")`);
    await page.screenshot({ path: out('fjord-drawn.png') });
    // a click on the wall takes it down again
    const [cx, cy] = await T(([x, y]) => window.__test.screenOf(x, y, true), [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]);
    await page.mouse.click(cx, cy);
    await step(2);
    check((await T(() => window.__test.snapshot().progress.drawn.funnel.length)) === 0, 'a click on a drawn wall removes it');
    // gamepad: A starts a wall at the cursor, the stick moves it, A ends it, B removes the one under the cursor
    await T(() => window.__pad.press('a'));
    await step();
    await T(() => window.__pad.release('a'));
    await T(() => window.__pad.stick(0, -1));
    await step(10);
    await T(() => window.__pad.stick(0, 0));
    await step();
    await T(() => window.__pad.press('a'));
    await step();
    await T(() => window.__pad.release('a'));
    await step();
    const g1 = await T(() => window.__test.snapshot());
    const gw = g1.progress.drawn.funnel;
    check(gw.length === 1 && gw[0].x1 > gw[0].x0 + 5, `pad: A, the stick up (away from the camera, up the valley) and A build a wall (${JSON.stringify(gw)})`);
    await T(() => window.__pad.press('b'));
    await step();
    await T(() => window.__pad.release('b'));
    await step();
    check((await T(() => window.__test.snapshot().progress.drawn.funnel.length)) === 0, 'pad B removes the wall under the cursor');
    // draw one again, play a run with it, and keep it over a reload
    await page.mouse.move(ax, ay);
    await page.mouse.down();
    await step();
    await page.mouse.move(bx, by, { steps: 4 });
    await page.mouse.up();
    await step(2);
    check((await T(() => window.__test.snapshot().progress.drawn.funnel.length)) === 1, 'a second drag builds the wall again');
    await page.keyboard.down('KeyW');
    await step();
    await page.keyboard.up('KeyW');
    check((await T(() => window.__test.snapshot().build)) === null, 'W closes the wall tools');
    await T(() => window.__test.drop());
    const rd = await T(() => window.__test.finishRun());
    check(rd && Number.isFinite(rd.runUp), `a run plays with the drawn wall standing (run-up ${rd && rd.runUp.toFixed(1)} m)`);
    const keep = JSON.stringify((await T(() => window.__test.snapshot())).progress.drawn);
    await T(() => new Promise((r) => setTimeout(r, 200)));
    await page.goto(page.url().replace('&fresh=1', ''));
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 30000 });
    const rb = await T(() => window.__test.snapshot());
    check(rb.stage === 'fjord' && rb.progress.drawn.funnel.length === 1 && JSON.stringify(rb.progress.drawn) === keep && rb.walls.includes('"funnel"'), `a reload keeps the drawn walls standing (${keep})`);
    // Helper puts the funnel's own shape back
    await T(() => window.__test.ui({ type: 'walls', open: true }));
    await T(() => window.__test.ui({ type: 'wall', family: 'funnel', mode: 'helper' }));
    const hb = await T(() => window.__test.snapshot());
    check(hb.progress.drawn.funnel === undefined && !hb.walls.includes('"funnel"'), 'Helper puts the funnel helper back');
    await T(() => window.__test.ui({ type: 'walls', open: false }));
  },
);
