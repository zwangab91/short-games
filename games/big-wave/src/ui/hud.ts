/* DOM over the canvas: HUD, prompts, buttons, score card, shop. Reads state, never changes it:
   every button pushes a UiAction that main.ts applies at the next fixed step. */
import type { Device, Translate } from '@short/kit';
import { FAMILIES, type Economy, type Family } from '../rules/economy';
import { canBuy, nextCost, type Progress, type Scored } from '../rules/progress';
import type { RunState } from '../rules/run';
import type { StageDef, StageKey } from '../rules/stages';
import type { WallFamily } from '../sim/walls';

export type UiAction =
  | { type: 'drop' }
  | { type: 'skip' }
  | { type: 'again' }
  | { type: 'buy'; family: Family }
  | { type: 'shop'; open: boolean }
  | { type: 'continue' }
  | { type: 'stage'; key: StageKey }
  | { type: 'walls'; open: boolean }
  | { type: 'wall'; family: WallFamily; mode: 'draw' | 'helper' | 'clear' };

/** The wall tools: one row per wall family the player owns a level of. */
export interface WallsModel {
  open: boolean;
  /** The family the pointer draws for, while open. */
  family: WallFamily | null;
  rows: { family: WallFamily; used: number; budget: number; drawn: boolean }[];
  /** Metres per cell, to state budgets in metres of wall. */
  cell: number;
}

export interface HudModel {
  stage: StageDef;
  econ: Economy;
  progress: Progress;
  run: RunState;
  device: Device;
  /** Live run-up while the water runs, m, or null. */
  live: number | null;
  speed: number;
  shopOpen: boolean;
  /** The last score, shown on the card. */
  scored: Scored | null;
  /** Show the stage-complete card. */
  done: boolean;
  /** Height of the finish post above the still water, m. */
  goalHeight: number;
  /** Stages the player can move to (open and not the current one). */
  stages: StageKey[];
  /** The stage after this one, if it is open. */
  next: StageKey | null;
  walls: WallsModel;
}

/** Families the stage sells: the ones with levels to buy. */
export function shopFamilies(e: Economy): Family[] {
  return FAMILIES.filter((f) => e.costs[f].length > 0);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  parent.appendChild(e);
  return e;
}

export function createHud(root: HTMLElement, t: Translate, send: (a: UiAction) => void) {
  // small stages read in centimetres, the rest in metres to a tenth
  let metres = false;
  const cm = (m: number) => (metres ? t('unit.m', { n: (Math.round(m * 10) / 10).toFixed(1) }) : t('unit.cm', { n: Math.round(m * 100) }));
  root.innerHTML = '';
  const top = el('div', 'bw-top', root);
  const title = el('div', 'bw-title', top);
  const spray = el('div', 'bw-spray', top);
  const best = el('div', 'bw-best', top);
  const goal = el('div', 'bw-goal', top);
  const live = el('div', 'bw-live', root);
  const speed = el('div', 'bw-speed', root);
  const prompt = el('div', 'bw-prompt', root);
  const buttons = el('div', 'bw-buttons', root);
  const dropBtn = el('button', 'bw-btn bw-main', buttons);
  const wallsBtn = el('button', 'bw-btn bw-walls-btn', buttons);
  const shopBtn = el('button', 'bw-btn', buttons);
  const card = el('div', 'bw-card', root);
  const shop = el('div', 'bw-shop', root);
  const doneCard = el('div', 'bw-card bw-done', root);
  const travel = el('div', 'bw-travel', root);
  const walls = el('div', 'bw-shop bw-walls', root);

  dropBtn.addEventListener('click', () => send({ type: dropBtn.dataset.act as 'drop' | 'skip' | 'again' }));
  shopBtn.addEventListener('click', () => send({ type: 'shop', open: shopBtn.dataset.open !== '1' }));
  wallsBtn.addEventListener('click', () => send({ type: 'walls', open: wallsBtn.dataset.open !== '1' }));
  for (const b of [dropBtn, shopBtn, wallsBtn]) b.addEventListener('pointerdown', (e) => e.stopPropagation());

  let last = '';
  return {
    /** True when a DOM panel is under the pointer, so a click there is not a drop. */
    blocks(target: EventTarget | null): boolean {
      return target instanceof Element && !!target.closest('.bw-card, .bw-shop, .bw-buttons, .bw-travel');
    },
    render(m: HudModel): void {
      const key = JSON.stringify([m.stage.id, m.progress, m.run.phase, m.run.drop, m.device, m.live === null ? null : Math.round(m.live * 100), m.speed, m.shopOpen, m.scored, m.done, m.stages, m.next, m.walls]);
      if (key === last) return;
      last = key;
      const p = m.progress;
      metres = m.stage.cell >= 1;
      const families = shopFamilies(m.econ);
      title.textContent = t('stage.' + m.stage.id);
      spray.textContent = t('hud.spray', { n: p.spray });
      best.textContent = p.best === null ? t('hud.best.none') : t('hud.best', { h: cm(p.best) });
      goal.textContent = p.finished ? t('hud.goal.done.' + m.stage.id) : t('hud.goal.' + m.stage.id, { h: cm(m.goalHeight) });

      const phase = m.run.phase;
      live.style.display = phase === 'sim' && m.live !== null && m.live > 0 ? 'block' : 'none';
      if (m.live !== null) live.textContent = t('hud.live', { h: cm(Math.max(0, m.live)) });
      speed.style.display = phase === 'sim' && m.speed !== 1 && !m.run.skipping ? 'block' : 'none';
      speed.textContent = t('hud.speed', { n: m.speed });

      const stone = t('stone.' + m.stage.id + '.' + p.owned.mass);
      const aim = p.owned.aim > 0;
      if (m.walls.open) prompt.textContent = t('walls.prompt.' + m.device);
      else if (phase === 'aim') prompt.textContent = t((aim ? 'prompt.aim.' : 'prompt.drop.') + m.device, { stone, place: t('place.' + m.stage.id) });
      else if (phase === 'sim') prompt.textContent = t('prompt.watch.' + m.device);
      else if (phase === 'scoring') prompt.textContent = t('prompt.scoring');
      else prompt.textContent = '';
      prompt.style.display = prompt.textContent ? 'block' : 'none';

      const act = phase === 'aim' ? 'drop' : phase === 'sim' ? 'skip' : phase === 'card' ? 'again' : '';
      dropBtn.dataset.act = act;
      dropBtn.textContent = act ? t('button.' + act) : '';
      dropBtn.style.visibility = act ? 'visible' : 'hidden';
      dropBtn.disabled = (m.shopOpen || m.walls.open) && act !== 'skip';
      wallsBtn.textContent = t('button.walls');
      wallsBtn.dataset.open = m.walls.open ? '1' : '0';
      wallsBtn.style.display = (phase === 'aim' || phase === 'card') && m.walls.rows.length && !m.shopOpen ? '' : 'none';
      wallsBtn.classList.toggle('bw-on', m.walls.open);
      shopBtn.textContent = t('button.shop');
      shopBtn.dataset.open = m.shopOpen ? '1' : '0';
      shopBtn.style.visibility = phase === 'aim' || phase === 'card' ? 'visible' : 'hidden';
      shopBtn.classList.toggle('bw-glow', families.some((f) => canBuy(m.econ, p, f)) && !m.shopOpen);

      // moving between stages: between runs only
      const between = (phase === 'aim' || phase === 'card') && !m.shopOpen && !m.done;
      travel.style.display = between && m.stages.length ? 'flex' : 'none';
      travel.innerHTML = '';
      if (between)
        for (const k of m.stages) {
          const b = el('button', 'bw-btn bw-small', travel);
          b.dataset.stage = k;
          b.textContent = t('button.to.' + k);
          b.addEventListener('click', () => send({ type: 'stage', key: k }));
          b.addEventListener('pointerdown', (e) => e.stopPropagation());
        }

      // score card
      const s = m.scored;
      card.style.display = phase === 'card' && s && !m.shopOpen && !m.done ? 'block' : 'none';
      if (s) {
        const lines: string[] = [];
        lines.push(`<div class="bw-card-head">${s.runUp > 0 ? t('card.runup', { h: cm(s.runUp) }) : t('card.nothing')}</div>`);
        lines.push(`<div class="bw-card-earn">${t('card.earned', { n: s.earned })}</div>`);
        if (s.newBest) lines.push(`<div>${s.previousBest === null ? t('card.best.first') : t('card.best', { h: cm(s.previousBest) })}</div>`);
        for (const k of s.newFlags) lines.push(`<div class="bw-flag">${k === m.stage.flags.length - 1 ? t('card.post') : t('card.flag', { n: m.econ.flagBonus[k] ?? 0 })}</div>`);
        card.innerHTML = lines.join('');
      }

      // stage complete
      doneCard.style.display = m.done && !m.shopOpen ? 'block' : 'none';
      if (m.done) {
        doneCard.innerHTML = `<div class="bw-card-head">${t('done.title.' + m.stage.id)}</div><p>${t('done.body.' + m.stage.id)}</p>`;
        const row = el('div', 'bw-done-row', doneCard);
        if (m.next) {
          const go = el('button', 'bw-btn bw-main', row);
          go.dataset.stage = m.next;
          go.textContent = t('button.to.' + m.next);
          go.addEventListener('click', () => send({ type: 'stage', key: m.next! }));
        }
        const b = el('button', 'bw-btn' + (m.next ? '' : ' bw-main'), row);
        b.textContent = t('button.continue');
        b.addEventListener('click', () => send({ type: 'continue' }));
      }

      // shop
      shop.style.display = m.shopOpen ? 'block' : 'none';
      if (m.shopOpen) {
        shop.innerHTML = `<div class="bw-shop-head">${t('shop.title')} <span class="bw-shop-spray">${t('hud.spray', { n: p.spray })}</span></div>`;
        for (const f of families) {
          const max = m.econ.costs[f].length;
          const row = el('div', 'bw-row', shop);
          const cost = nextCost(m.econ, p, f);
          const info = el('div', 'bw-row-info', row);
          info.innerHTML = `<div class="bw-row-name">${t('shop.' + f + '.name')}</div><div class="bw-row-level">${t('shop.level', { n: p.owned[f], max })}</div><div class="bw-row-line">${t('shop.' + f + '.line')}</div>`;
          const b = el('button', 'bw-btn', row);
          if (cost === null) {
            b.textContent = t('shop.max');
            b.disabled = true;
          } else {
            b.textContent = t('shop.buy', { n: cost });
            b.disabled = !canBuy(m.econ, p, f);
            b.addEventListener('click', () => send({ type: 'buy', family: f }));
          }
        }
        const close = el('button', 'bw-btn bw-close', shop);
        close.textContent = t('button.close');
        close.addEventListener('click', () => send({ type: 'shop', open: false }));
      }

      // wall tools: draw a family's walls, go back to its helper, or clear it
      walls.style.display = m.walls.open ? 'block' : 'none';
      if (m.walls.open) {
        walls.innerHTML = `<div class="bw-shop-head">${t('walls.title')}</div><div class="bw-row-line">${t('walls.line')}</div>`;
        for (const r of m.walls.rows) {
          const row = el('div', 'bw-row bw-wall-row', walls);
          row.dataset.family = r.family;
          const info = el('div', 'bw-row-info', row);
          const status = r.drawn
            ? t('walls.used', { used: Math.round(r.used * m.walls.cell), budget: Math.round(r.budget * m.walls.cell) })
            : t('walls.helper.on');
          info.innerHTML = `<div class="bw-row-name">${t('shop.' + r.family + '.name')}</div><div class="bw-row-level">${status}</div>`;
          const tools = el('div', 'bw-wall-tools', row);
          for (const mode of ['draw', 'helper', 'clear'] as const) {
            const b = el('button', 'bw-btn bw-small', tools);
            b.dataset.mode = mode;
            b.textContent = t('walls.' + mode);
            if (mode === 'draw') b.classList.toggle('bw-on', m.walls.family === r.family);
            if (mode === 'helper') b.disabled = !r.drawn;
            if (mode === 'clear') b.disabled = r.drawn && r.used === 0;
            b.addEventListener('click', () => send({ type: 'wall', family: r.family, mode }));
          }
        }
        const done = el('button', 'bw-btn bw-close', walls);
        done.textContent = t('walls.done');
        done.addEventListener('click', () => send({ type: 'walls', open: false }));
      }
    },
  };
}

export type Hud = ReturnType<typeof createHud>;
