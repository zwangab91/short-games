/* House Edge in headless Chromium, desktop size, mouse and keyboard.
   Plays into Night 1 with real key and mouse input stepped through window.__test, checks the
   hold-to-stamp, the reveal, save and resume mid-case, then plays the rest of the night with the
   careful simulated player and drives Night 2 at the table's real timing.
   Writes out/case.png, out/reveal.png and out/smoke.png: look at them. Run after `npm run build`. */
const path = require('path');
const { withPage } = require('../../../tools/smoke-lib.cjs');

// `--file <page>` runs the same checks on the one-file demo (demos/house-edge.html) opened from file://.
const fileArg = process.argv.indexOf('--file');
const file = fileArg >= 0 ? path.resolve(process.argv[fileArg + 1]) : null;
const target = file ? { file } : { dir: path.join(__dirname, '..', 'dist') };
const out = (f) => path.join(__dirname, '..', 'out', file ? f.replace('.png', '-demo.png') : f);

withPage(
  { ...target, url: '/?test=1&seed=7', screenshot: out('smoke.png') },
  async (page, check) => {
    await page.waitForFunction(() => window.__test && window.__test.snapshot().mode === 'play', null, { timeout: 30000 });
    const snap = () => page.evaluate(() => window.__test.snapshot());
    const adv = (n) => page.evaluate((k) => window.__test.advance(k), n);

    let s = await snap();
    check(s.phase === 'nightIntro' && s.night === 1 && s.fingers === 5 && s.wick === 105, `a new run starts on the Night 1 card with 5 fingers and 105 wick (${s.phase}, ${s.fingers}, ${s.wick})`);
    check(s.seed === 7, 'seed comes from the URL');
    await adv(10);
    check((await snap()).steps === 0 || (await snap()).phase === 'nightIntro', 'test mode does not start the loop by itself');
    const title = await page.textContent('.card-title');
    check(/coin/i.test(title || ''), `the night card names the night ("${title}")`);

    // keyboard: Space continues the card (and unlocks sound), then Space held watches
    const quiet = await page.evaluate(() => window.__test.audio());
    check(!quiet.unlocked && quiet.started === 0, `sound is locked and silent before the first key (${quiet.state})`);
    await adv(40);
    await page.keyboard.press('Space');
    await adv(2);
    const unlocked = await page.waitForFunction(() => window.__test.audio().state === 'running', null, { timeout: 5000 }).then(() => true, () => false);
    check(unlocked, 'the first key press unlocks sound');
    s = await snap();
    check(s.phase === 'case' && s.caseIndex === 0, `Space continues into the first case (${s.phase})`);
    await page.keyboard.press('Space');
    await adv(72);
    s = await snap();
    check(s.looks === 1 && s.shown.looks === 1 && s.wick === 104, `a tap of Space watches one round at normal speed (looks ${s.looks}, wick ${s.wick})`);
    await page.keyboard.down('Space');
    await adv(24 + 60);
    await page.keyboard.up('Space');
    await adv(10);
    s = await snap();
    check(s.looks >= 9 && s.looks <= 12, `holding Space switches to fast rounds after 0.4 s, about 9 a second (${s.looks} looks)`);
    const looksAfterKeys = s.looks;
    const a = await page.evaluate(() => window.__test.audio());
    check(a.perBus.sfx >= 1 && a.perBus.ambience >= 1, `rounds landing play on the sfx bus and the room drone on ambience (sfx ${a.perBus.sfx}, ambience ${a.perBus.ambience})`);

    // the tool is absent at the first table of Night 1 (rule 10)
    await page.keyboard.press('KeyT');
    await adv(2);
    s = await snap();
    check(s.tool === null && s.wick === 105 - s.looks, 'T does nothing at the first table: no tool there');

    // mouse: press and hold on the device
    const [w, h] = await page.evaluate(() => [window.innerWidth, window.innerHeight]);
    const dev = await page.evaluate(() => window.__test.labels().device);
    const dx = Math.round(dev.x), dy = Math.round(dev.y + h * 0.12);
    await page.mouse.move(dx, dy);
    await page.mouse.down();
    await page.mouse.up();
    await adv(80);
    s = await snap();
    check(s.looks === looksAfterKeys + 1, `pressing the device with the mouse watches a round (${looksAfterKeys} -> ${s.looks})`);
    await page.mouse.down();
    await adv(150);
    await page.mouse.up();
    await adv(14);
    s = await snap();
    check(s.looks >= looksAfterKeys + 12, `holding the device fast-watches (${s.looks} looks)`);
    await page.screenshot({ path: out('case.png') });

    // the chalk lines and the stack have labels on screen
    const honest = await page.textContent('.chalk-label.honest');
    const count = await page.textContent('.tally-count');
    check(/honest/.test(honest || '') && /looks/.test(count || ''), `chalk-line and tally labels show ("${honest}", "${count}")`);

    // hold-to-stamp: releasing early cancels; holding 0.6 s commits
    const rig = await page.locator('.stamp.rigged').boundingBox();
    await page.mouse.move(rig.x + rig.width / 2, rig.y + rig.height / 2);
    await page.mouse.down();
    await adv(20);
    await page.mouse.up();
    await adv(2);
    s = await snap();
    check(s.phase === 'case' && s.charge === 0, 'releasing the stamp early cancels it');
    await page.mouse.down();
    await adv(40);
    await page.mouse.up();
    s = await snap();
    check(s.phase === 'reveal' && s.reveal && s.reveal.verdict === 'rigged', `holding RIGGED for 0.6 s stamps it (${s.phase})`);
    const fingersBefore = 5;
    await adv(200);
    await page.screenshot({ path: out('reveal.png') });
    const truth = await page.textContent('.rv-truth');
    const jar = await page.textContent('.rv-count');
    check(/Rigged|Honest/.test(truth || '') && /rounds/.test(jar || ''), `the reveal shows the truth and the jar ("${truth}", "${jar}")`);
    await adv(400);
    s = await snap();
    const correct = s.reveal && s.reveal.correct;
    check(s.fingers === (correct ? fingersBefore : fingersBefore - 1), `a ${correct ? 'right' : 'wrong'} stamp leaves ${s.fingers} fingers`);
    const explainLine = await page.textContent('.rv-explain');
    check(/ in /.test(explainLine || ''), `an explanation line follows the stamp ("${explainLine}")`);
    await page.keyboard.press('Enter');
    await adv(2);
    s = await snap();
    check(s.phase === 'case' && s.caseIndex === 1, `Enter continues to the second table (${s.phase} ${s.caseIndex})`);

    // the kit's pause menu: Escape opens it, the rules stop, our two rows are there, Escape resumes
    await page.keyboard.up('Enter');
    await page.keyboard.press('Escape');
    await adv(2);
    let m = await page.evaluate(() => window.__test.menu());
    const stepsPaused = (await snap()).steps;
    await adv(60);
    s = await snap();
    check(m.open && s.paused && s.steps === stepsPaused && s.looks === 0, `Escape opens the pause menu and the table stops (open ${m.open}, paused ${s.paused}, steps ${stepsPaused}->${s.steps}, looks ${s.looks})`);
    const liveIdx = m.items.findIndex((i) => /odds/i.test(i.label));
    check(liveIdx > 0 && m.items.some((i) => i.id === 'master') && m.items.some((i) => i.id === 'renderScale'), 'the menu holds Live odds and the kit settings');
    await page.click(`.short-pause__item[data-id="extra-0"]`);
    m = await page.evaluate(() => window.__test.menu());
    check((await snap()).liveOdds === true && /on/i.test(m.items[liveIdx].label), `Live odds can be turned on from the menu (${m.items[liveIdx].label})`);
    await page.click(`.short-pause__item[data-id="extra-1"]`);
    m = await page.evaluate(() => window.__test.menu());
    check(m.open && (await snap()).caseIndex === 1, `New run asks again before losing the run (${m.items[liveIdx + 1].label})`);
    await page.click(`.short-pause__item[data-id="extra-0"]`);
    await page.keyboard.press('Escape');
    await adv(2);
    s = await snap();
    check(!s.paused && !s.liveOdds && s.caseIndex === 1 && s.phase === 'case', 'Escape resumes the same table');

    // second table: watch a little, use the scale, then save and reload mid-case
    await page.keyboard.down('Space');
    await adv(100);
    await page.keyboard.up('Space');
    await adv(80);
    await page.keyboard.press('KeyT');
    await adv(2);
    s = await snap();
    check(s.tool !== null, 'T uses the scale at the second table');
    await adv(200);
    const before = await snap();
    const stBefore = await page.evaluate(() => window.__test.state());
    await page.evaluate(() => window.__test.flush());
    await page.goto(page.url().replace(/\?.*/, '?test=1'));
    await page.waitForFunction(() => window.__test && window.__test.snapshot().mode === 'play', null, { timeout: 30000 });
    const after = await snap();
    const stAfter = await page.evaluate(() => window.__test.state());
    check(
      after.night === before.night && after.caseIndex === before.caseIndex && after.looks === before.looks && after.hits === before.hits && after.wick === before.wick && JSON.stringify(after.tool) === JSON.stringify(before.tool),
      `a reload resumes mid-case exactly (night ${after.night}, table ${after.caseIndex + 1}, ${after.looks} looks, ${after.hits} hits, ${after.wick} wick)`,
    );
    check(JSON.stringify(stAfter) === JSON.stringify(stBefore), 'the saved state equals the state before the reload');

    // the rest of Night 1 with the careful player, through the rules
    const log = await page.evaluate(() => window.__test.play('careful'));
    s = await snap();
    check(Array.isArray(log) && log.length >= 1 && (s.phase === 'nightCleared' || s.phase === 'nightRestart'), `__test.play('careful') finishes the night (${s.phase}, ${log.length} stamps)`);
    await page.evaluate(() => window.__test.flush());
    await page.goto(page.url().replace(/\?.*/, '?test=1'));
    await page.waitForFunction(() => window.__test && window.__test.snapshot().mode === 'play', null, { timeout: 30000 });
    const reloaded = await snap();
    check(reloaded.phase === s.phase && reloaded.night === s.night && reloaded.logLength === s.logLength, 'the end of the night survives a reload');

    // Night 2 at the table's real timing, with scripted hands
    if (reloaded.phase === 'nightCleared') {
      await adv(40);
      await page.keyboard.press('Enter');
      await adv(2);
    }
    const timed = await page.evaluate(() => window.__test.drive('careful', 'hold', 3));
    s = await snap();
    check(timed.cases.length >= 3 && timed.median > 5 && timed.median < 120, `scripted hands play a night at real timing (median ${timed.median.toFixed(1)} s over ${timed.cases.length} cases)`);
    check(s.phase === 'nightCleared' || s.phase === 'nightRestart' || s.night > reloaded.night, `the night ends (${s.phase})`);

    check(s.achievements.includes('NIGHT_CLEARED'), `clearing a night unlocks its achievement (${s.achievements.join(', ')})`);

    // something is drawn: the candle lights the room
    const [cw, ch] = await page.evaluate(() => window.__test.size());
    check(ch === 540 || ch === h, `renders at the fixed internal height (${cw}x${ch})`);
    void w;

    // the last night to the end: an ending card and the campaign achievement
    await page.goto(page.url().replace(/\?.*/, '?test=1&seed=5&night=8'));
    await page.waitForFunction(() => window.__test && window.__test.snapshot().mode === 'play', null, { timeout: 30000 });
    for (let i = 0; i < 12 && (await snap()).phase !== 'done'; i++) await page.evaluate((k) => window.__test.play('careful', k), i + 1);
    await adv(30);
    s = await snap();
    const endText = await page.evaluate(() => document.querySelector('.card')?.innerText ?? '');
    check(s.phase === 'done' && /debt is paid/i.test(endText) && /Tables \d+/.test(endText), `Night 8 ends on an ending card (${endText.replace(/\s+/g, ' ').slice(0, 90)})`);
    check(s.achievements.includes('CAMPAIGN_DONE'), `finishing unlocks the campaign achievement (${s.achievements.join(', ')})`);
    await page.screenshot({ path: out('ending.png') });

    // the demo cut (?demo=1, as a VITE_DEMO=1 build): Night 3 cleared shows the wishlist card and goes no further
    await page.goto(page.url().replace(/\?.*/, '?test=1&seed=5&night=3&demo=1'));
    await page.waitForFunction(() => window.__test && window.__test.snapshot().mode === 'play', null, { timeout: 30000 });
    for (let i = 0; i < 12 && (await snap()).phase !== 'nightCleared'; i++) await page.evaluate((k) => window.__test.play('careful', k), i + 1);
    await adv(40);
    await page.keyboard.press('Enter');
    await adv(5);
    s = await snap();
    const demoText = await page.evaluate(() => document.querySelector('.card')?.innerText ?? '');
    check(s.demoOver && s.phase === 'nightCleared' && s.night === 3 && /Wishlist/.test(demoText), `the demo stops after Night 3 on the wishlist card (${s.phase}, night ${s.night})`);
    await page.click('.card .card-btn.ghost');
    await adv(2);
    s = await snap();
    check(s.phase === 'nightIntro' && s.logLength === 0, `"Sit down again" starts a new run (${s.phase})`);
    await page.evaluate(() => window.__test.toTitle());
    const demoButtons = await page.evaluate(() => window.__test.titleButtons());
    check(!demoButtons.some((b) => /shift/i.test(b)), `the demo cut offers no Graveyard Shift (${demoButtons.join(' | ')})`);

    // Graveyard Shift: from the title, the day's shift, its own save slot, played to the end at real timing
    const DAY = '2026-12-15';
    const shiftUrl = () => page.url().replace(/\?.*/, `?test=1&day=${DAY}`);
    await page.goto(shiftUrl());
    await page.waitForFunction(() => window.__test && window.__test.snapshot().mode === 'play', null, { timeout: 30000 });
    const campaign = (await snap()).campaignSaved;
    const campaignState = await page.evaluate(() => window.__test.state());
    await page.evaluate(() => window.__test.toTitle());
    let buttons = await page.evaluate(() => window.__test.titleButtons());
    check((await snap()).mode === 'title' && buttons.includes('Graveyard Shift'), `the title offers the Graveyard Shift (${buttons.join(' | ')})`);
    const tableHidden = await page.evaluate(() => [...document.querySelectorAll('#ui > .stamps, #ui > .papers, #ui > .status')].every((e) => getComputedStyle(e).display === 'none'));
    check(tableHidden, 'nothing of the table shows under the title');
    await page.evaluate(() => [...document.querySelectorAll('.overlay.title button')].find((b) => b.textContent === 'Graveyard Shift').click());
    await adv(2);
    s = await snap();
    let cardText = await page.evaluate(() => document.querySelector('.card')?.innerText ?? '');
    check(
      s.runMode === 'graveyard' && s.phase === 'nightIntro' && s.wick === 120 && s.fingers === 2 && s.shift.board === `graveyard-${DAY}` && s.shift.dailyTaken === DAY,
      `the day's shift starts on its card with 2 fingers and 120 wick, on the day's board (${s.runMode}, ${s.phase}, ${s.fingers}, ${s.wick}, ${s.shift.board})`,
    );
    check(cardText.toLowerCase().includes(`graveyard shift · ${DAY}`) && /today's tables/i.test(cardText), `the shift card names the day (${cardText.replace(/\s+/g, ' ').slice(0, 80)})`);
    await adv(40); // the card ignores keys for its first moments
    await page.screenshot({ path: out('shift-intro.png') });
    await page.keyboard.press('Enter');
    await adv(2);
    await page.keyboard.down('Space');
    await adv(70);
    await page.keyboard.up('Space');
    await adv(40);
    s = await snap();
    const statusText = await page.evaluate(() => document.querySelector('.status')?.innerText ?? '');
    check(s.phase === 'case' && s.looks > 0 && /Graveyard Shift · table 1/.test(statusText), `the shift plays its first table (${s.looks} looks; "${statusText.replace(/\s+/g, ' ')}")`);
    await page.screenshot({ path: out('shift-case.png') });

    // save, reload, and come back to the shift: the same table; the campaign slot never moved
    const shiftBefore = await page.evaluate(() => window.__test.state());
    await page.evaluate(() => window.__test.flush());
    await page.goto(shiftUrl());
    await page.waitForFunction(() => window.__test && window.__test.snapshot().mode === 'play', null, { timeout: 30000 });
    s = await snap();
    check(s.runMode === 'campaign' && JSON.stringify(await page.evaluate(() => window.__test.state())) === JSON.stringify(campaignState), 'a shift leaves the campaign run as it was');
    check(s.shift.saved === 0 && s.shift.board === `graveyard-${DAY}`, `the shift waits in its own slot (${JSON.stringify(s.shift)})`);
    await page.evaluate(() => window.__test.resumeShift());
    await adv(2);
    check(JSON.stringify(await page.evaluate(() => window.__test.state())) === JSON.stringify(shiftBefore), 'the shift resumes mid-table exactly');

    // the careful player at real timing until the last finger goes
    const shiftRun = await page.evaluate(() => window.__test.drive('careful', 'hold', 3));
    await adv(30);
    s = await snap();
    cardText = await page.evaluate(() => document.querySelector('.card')?.innerText ?? '');
    check(
      s.phase === 'done' && s.fingers === 0 && s.shift.settled && s.shift.best === s.marks && s.marks >= 1,
      `the careful player's shift ends with the last finger: ${s.marks} tables cleared in ${shiftRun.cases.length} cases, median ${shiftRun.median.toFixed(1)} s each`,
    );
    check(cardText.includes(`Tables cleared: ${s.marks}`) && /best shift yet/.test(cardText) && !/board/.test(cardText), `the end card gives the score and the best; the web build sends no board (${cardText.replace(/\s+/g, ' ').slice(0, 120)})`);
    check(!s.shift.sent, 'the web platform has no leaderboard');
    const wantAch = [['SHIFT_10', 10], ['SHIFT_25', 25], ['SHIFT_50', 50]].filter(([, n]) => s.marks >= n).map(([a]) => a);
    check(wantAch.every((a) => s.achievements.includes(a)) && !s.achievements.includes('CAMPAIGN_DONE'), `the shift's achievements unlock (${s.achievements.join(', ') || 'none'})`);
    await page.screenshot({ path: out('shift-done.png') });
    const scored = s.marks;

    // after the day's shift, another is practice; the title then offers both runs and shows the best
    await page.click('.card .card-btn:not(.ghost)');
    await adv(2);
    s = await snap();
    cardText = await page.evaluate(() => document.querySelector('.card')?.innerText ?? '');
    check(s.runMode === 'graveyard' && s.phase === 'nightIntro' && s.shift.board === null && /practice/i.test(cardText), `"Another shift" the same day is practice, off the board (${s.shift.board})`);
    await page.evaluate(() => window.__test.toTitle());
    buttons = await page.evaluate(() => window.__test.titleButtons());
    const titleText = await page.evaluate(() => document.querySelector('.overlay.title')?.innerText ?? '');
    check(buttons.some((b) => /^Continue: Night/.test(b)) && buttons.includes('Back to the shift: 0 cleared') && titleText.includes(`Best shift so far: ${scored}`), `the title offers both runs and the best (${buttons.join(' | ')})`);
    await page.screenshot({ path: out('shift-title.png') });
    await page.evaluate(() => [...document.querySelectorAll('.overlay.title button')].find((b) => /^Continue/.test(b.textContent)).click());
    await adv(2);
    s = await snap();
    check(s.runMode === 'campaign' && s.mode === 'play' && s.night === campaign.night && s.caseIndex === campaign.caseIndex, `Continue goes back to the campaign where it was (night ${s.night}, table ${s.caseIndex + 1})`);
    const rows = (await page.evaluate(() => window.__test.menu())).items.map((i) => i.label);
    check(rows.includes('To the title'), 'the pause menu has a way back to the title');

    // the two reels still end as their scripts say (seeds picked with the rules: see src/reels.ts)
    for (const [name, last, expect] of [
      ['case', 699, (st) => st.log[1] && st.log[1].stamp === 'rigged' && st.log[1].rigged && st.log[1].usedTool && st.fingers === 5],
      ['stamp', 429, (st) => st.log[1] && st.log[1].stamp === 'fair' && st.log[1].rigged && st.log[1].looks === 14 && st.fingers === 4],
    ]) {
      await page.goto(page.url().replace(/\?.*/, `?test=1&reel=${name}`));
      await page.waitForFunction(() => window.__test && window.__test.reel(), null, { timeout: 30000 });
      await page.evaluate((k) => window.__test.frame(k), last);
      const st = await page.evaluate(() => window.__test.state());
      check(!!expect(st), `the "${name}" reel ends as scripted (${JSON.stringify(st.log[1] ?? null)}, fingers ${st.fingers})`);
    }
  },
);
