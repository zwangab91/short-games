/* Sentences the player reads, built from the string table and the rules tables. Every number here
   comes from src/rules: no rate is ever typed into a string (docs/games/01-house-edge.md section 5). */
import type { Translate } from '@short/kit';
import { DEVICES, RESTART_FINGERS, WATCH_COST, gaffOf, rate, type DeviceId, type Explanation, type Rate } from '../rules';

const nf = new Intl.NumberFormat('en');
export const num = (n: number): string => nf.format(n);

export function fmtRate(t: Translate, r: Rate, device?: DeviceId): string {
  return t(device === 'cards' ? 'rate.of' : 'rate.in', { num: num(r.num), den: num(r.den) });
}

export function placard(t: Translate, device: DeviceId): string {
  const d = DEVICES[device];
  return t(`device.${device}.placard`, { rate: fmtRate(t, d.posted, device), num: d.posted.num, den: d.posted.den });
}

export function chargeSheet(t: Translate, device: DeviceId, gaff: string): string {
  const g = gaffOf(device, gaff);
  return t('charge.line', { gaff: t(`gaff.${device}.${gaff}.name`), hitCap: t(`device.${device}.hitCap`), rate: fmtRate(t, g.rate, device) });
}

export function tipSlip(t: Translate, prior: Rate, tip: boolean): string {
  return tip ? t('tip.slip', { rate: fmtRate(t, prior) }) : t('tip.none', { rate: fmtRate(t, rate(1, 2)) });
}

export function toolCard(t: Translate, device: DeviceId, gaff: string): { name: string; cost: string; body: string } {
  const tool = DEVICES[device].tool;
  // Both rates share a denominator in the tables; say it once.
  const den = tool.catches.den;
  return {
    name: t(`tool.${tool.id}.name`),
    cost: t('tool.cost', { cost: tool.cost }),
    body: t('tool.card', {
      catches: tool.catches.num * (den / tool.catches.den),
      wolf: tool.criesWolf.num * (den / tool.criesWolf.den),
      den,
      plural: t(`gaff.${device}.${gaff}.plural`),
    }),
  };
}

export function toolReading(t: Translate, device: DeviceId, positive: boolean): string {
  return t(`tool.${DEVICES[device].tool.id}.${positive ? 'positive' : 'negative'}`);
}

export function explanation(t: Translate, e: Explanation | null): string {
  if (!e) return t('explain.blind');
  const table = e.as === 'fair' ? t(`device.${e.device}.fairTable`) : t(`gaff.${e.device}.${e.gaff}.table`);
  const say = e.say.kind === 'oneIn' ? t('say.oneIn', { n: num(e.say.n) }) : t('say.tenths', { k: e.say.k });
  return t(e.side === 'ge' ? 'explain.ge' : 'explain.le', { table, hits: num(e.hits), looks: num(e.looks), noun: t(`device.${e.device}.hits`), say });
}

export const watchCost = WATCH_COST;
export const restartFingers = RESTART_FINGERS;
