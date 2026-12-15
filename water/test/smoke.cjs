/* Browser half of docs/water-core.md section 7, run on the built pages in headless Chromium with
   software WebGL (SwiftShader). Tests 3, 4 and 5 on WaterSim against WaterRef in check.html, then
   test 7: the pond demo draws, a click drops a splash, and the screenshot is written for a person
   to look at. Step times printed here come from software rendering and are not performance numbers. */
const path = require('path');
const { withPage } = require('../../tools/smoke-lib.cjs');

const TOL = 2e-3; // the tolerance of spikes/water-gpu/check.cjs
const close = (a, b) => Math.abs(a - b) < TOL || Math.abs(a - b) / Math.max(1e-9, Math.abs(b)) < TOL;
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-12, Math.abs(b));

withPage(
  { dir: path.join(__dirname, '..', 'dist'), url: '/check.html', screenshot: path.join(__dirname, '..', 'out', 'smoke.png') },
  async (page, check) => {
    await page.waitForFunction(() => window.__check, null, { timeout: 30000 });
    const info = await page.evaluate(() => ({ supported: window.__check.supported, renderer: window.__check.renderer, scenes: window.__check.scenes }));
    console.log('      renderer: ' + info.renderer);
    check(info.supported, 'WebGL2 with float render targets');

    // Test 3: GPU against CPU on three scenes (and the GPU's own splash on the two that have one).
    for (const name of info.scenes) {
      for (const gpuSplash of name === 'damBreak' ? [false] : [false, true]) {
        const r = await page.evaluate(([n, g]) => window.__check.compare(n, g), [name, gpuSplash]);
        const tag = `${name}${gpuSplash ? ' (GPU splash)' : ''}`;
        check(close(r.depthSum.gpu, r.depthSum.ref), `${tag}: depth sum ${r.depthSum.gpu.toFixed(6)} vs ${r.depthSum.ref.toFixed(6)}`);
        check(close(r.depthMax.gpu, r.depthMax.ref), `${tag}: depth max ${r.depthMax.gpu.toFixed(6)} vs ${r.depthMax.ref.toFixed(6)}`);
        const badProbes = r.probes.filter((p) => !close(p.gpu, p.ref));
        check(badProbes.length === 0, `${tag}: ${r.probes.length} probes within ${TOL}` + (badProbes.length ? ' ' + JSON.stringify(badProbes) : ''));
        check(r.maxCellDiff < TOL, `${tag}: every cell within ${TOL} m (worst ${r.maxCellDiff.toExponential(2)} at cell ${r.maxCellAt})`);
        check(r.minDepth >= 0, `${tag}: no negative depth`);
        console.log(`      ${tag}: ${r.steps} steps, ${r.msPerStep.toFixed(3)} ms per step (software rendering)`);
      }
    }

    // Test 4 on the GPU.
    const v = await page.evaluate(() => window.__check.volumes());
    check(rel(v.splash.added, v.splash.asked) < 1e-4, `splash adds the stated volume (${v.splash.added.toFixed(3)} of ${v.splash.asked} m^3)`);
    check(rel(v.source.added, v.source.asked) < 0.01, `setSource adds rate x time within 1% (${v.source.added.toFixed(3)} of ${v.source.asked.toFixed(3)} m^3)`);
    check(rel(v.afterClear.after, v.afterClear.before) < 1e-5, 'clearSource stops the flow');
    check(v.editBed.rightAfter === v.editBed.before, 'editBed changes the volume by nothing');
    check(rel(v.editBed.after300Steps, v.editBed.before) < 1e-5, `volume holds after the edited bed reshapes the flow (${rel(v.editBed.after300Steps, v.editBed.before).toExponential(1)})`);
    check(v.editBed.bedDiff < 1e-5, 'GPU and CPU edit the same cells');
    check(v.drain.minDepth >= 0 && v.drain.after <= v.drain.before * (1 + 1e-6), 'a drain on dry ground leaves no negative depth');

    // Test 5: highestWetBed.
    const h = await page.evaluate(() => window.__check.highWater());
    check(Number.isFinite(h.stats.highestWetBed), `stats() reports a highest wet bed (${h.stats.highestWetBed.toFixed(3)} m)`);
    check(Math.abs(h.stats.highestWetBed - h.scan) <= h.heightStep, `highestWetBed ${h.stats.highestWetBed.toFixed(3)} agrees with a CPU scan of full readbacks ${h.scan.toFixed(3)} within one cell's height step (${h.heightStep.toFixed(3)} m)`);
    check(Math.abs(h.stats.highestWetBed - h.refHighest) <= h.heightStep, `and with WaterRef's record ${h.refHighest.toFixed(3)} within one height step`);
    check(rel(h.stats.volume, h.volume) < 1e-5, `stats() volume ${h.stats.volume.toFixed(2)} vs readback ${h.volume.toFixed(2)}`);
    check(Math.abs(h.stats.maxDepth - h.maxDepth) < 1e-6, 'stats() max depth matches the readback');
    check(rel(h.statsRegion.volume, h.regionVolume) < 1e-5 && Math.abs(h.statsRegion.maxDepth - h.regionMax) < 1e-6, 'stats(region) matches the readback of that region');
    check(h.probed.every((p, i) => p === h.direct[i]), `probe() returns the depths at the asked cells (${h.probed.map((p) => p.toFixed(4)).join(', ')})`);

    const g = await page.evaluate(() => window.__check.guard());
    check(g.before === 1 && g.after === 2, `the depth guard switches to half steps when the water outgrows dt (${g.before} -> ${g.after})`);

    // Largest grids tried, for the report.
    for (const n of [256, 512]) {
      const t = await page.evaluate((m) => window.__check.timing(m), n);
      console.log(`      ${n} x ${n}: ${t.msPerStep.toFixed(2)} ms per step (software rendering, SwiftShader; not a performance number)`);
    }

    // Test 7: the demo page.
    const base = page.url().replace(/check\.html.*$/, '');
    await page.goto(base + 'index.html?test=1');
    await page.waitForFunction(() => window.__test, null, { timeout: 30000 });
    const s0 = await page.evaluate(() => window.__test.snapshot());
    const [cx, cy] = await page.evaluate(() => window.__test.screenOf(60, 110));
    await page.mouse.click(cx, cy);
    const s1 = await page.evaluate(() => window.__test.snapshot());
    check(s1.drops === 1 && s1.volume > s0.volume + 0.1, `a click drops a splash (volume ${s0.volume.toFixed(3)} -> ${s1.volume.toFixed(3)} m^3)`);
    await page.evaluate(() => window.__test.drop(96, 140));
    await page.evaluate(() => window.__test.advance(120));
    const s2 = await page.evaluate(() => window.__test.snapshot());
    check(s2.steps === 120, 'the demo steps the water');
    check(s2.highestWetBed > 0.005, `the waves climb the bank (${s2.highestWetBed.toFixed(3)} m above the pond)`);
    const [w, hgt] = await page.evaluate(() => window.__test.size());
    const mid = await page.evaluate(([x, y]) => window.__test.pixel(x, y), [Math.floor(w / 2), Math.floor(hgt / 2)]);
    const corner = await page.evaluate(() => window.__test.pixel(3, 3));
    check(mid[2] > mid[0] && Math.abs(mid[2] - corner[2]) + Math.abs(mid[0] - corner[0]) > 30, `the pond is drawn (centre ${mid.slice(0, 3)}, corner ${corner.slice(0, 3)})`);
  },
);
