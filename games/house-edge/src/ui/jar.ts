/* The reveal: the device is run 10,000 times and its long-run rate settles against the posted line
   (the model is Second Guess's Machine and drawChart). Drawn on a small 2D canvas in the DOM.
   The rounds come from the rules' 'jar' stream, so the picture is the truth, not a story. */
import { jarRounds, type RunState } from '../rules';

const N = 10000;

export interface JarLabels {
  posted: number;
  gaff: number;
  postedLabel: string;
  gaffLabel: string;
}

/**
 * Draws the running rate over the first 10^(4t) rounds on a log axis, with the posted rate (solid)
 * and the suspected gaff's rate (dashed). Returns the rounds so the caller can count hits.
 */
export function drawJar(canvas: HTMLCanvasElement, s: RunState, data: Uint8Array | null, t: number, l: JarLabels): Uint8Array {
  const rounds = data ?? jarRounds(s, N);
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  const w = Math.max(200, Math.round(canvas.clientWidth || 360));
  const h = Math.max(90, Math.round(canvas.clientHeight || 140));
  if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
    canvas.width = w * dpr;
    canvas.height = h * dpr;
  }
  const g = canvas.getContext('2d');
  if (!g) return rounds;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);

  const padL = 8;
  const padR = 8;
  const padT = 10;
  const padB = 16;
  const top = Math.min(1, Math.max(l.posted, l.gaff) * 1.6 + 0.05);
  const X = (n: number) => padL + (Math.log10(Math.max(1, n)) / 4) * (w - padL - padR);
  const Y = (r: number) => padT + (1 - r / top) * (h - padT - padB);

  // axis ticks: 1, 10, 100, 1,000, 10,000
  g.strokeStyle = 'rgba(232,224,204,0.18)';
  g.fillStyle = 'rgba(232,224,204,0.45)';
  g.font = '10px ui-monospace, Menlo, Consolas, monospace';
  g.lineWidth = 1;
  for (let k = 0; k <= 4; k++) {
    const x = X(10 ** k);
    g.beginPath();
    g.moveTo(x, padT);
    g.lineTo(x, h - padB);
    g.stroke();
    const lab = (10 ** k).toLocaleString('en');
    g.fillText(lab, Math.min(w - padR - g.measureText(lab).width, Math.max(0, x - g.measureText(lab).width / 2)), h - 4);
  }

  // the two lines: solid for the posted rate, dashed for the gaff
  const line = (r: number, dash: number[], label: string) => {
    g.save();
    g.strokeStyle = '#e9e6dc';
    g.setLineDash(dash);
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(padL, Y(r));
    g.lineTo(w - padR, Y(r));
    g.stroke();
    g.restore();
    g.fillStyle = '#e9e6dc';
    g.fillText(label, padL + 2, Y(r) - 3);
  };
  line(l.posted, [], l.postedLabel);
  line(l.gaff, [6, 4], l.gaffLabel);

  // the running rate
  const n = t > 0 ? Math.round(Math.pow(10, 4 * t)) : 0;
  if (n > 0) {
    g.strokeStyle = '#e8c97a';
    g.lineWidth = 2;
    g.beginPath();
    let k = 0;
    let next = 1;
    for (let i = 0; i < n; i++) {
      k += rounds[i] as number;
      if (i + 1 >= next || i === n - 1) {
        const x = X(i + 1);
        const y = Y(k / (i + 1));
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
        next = Math.ceil((i + 1) * 1.03);
      }
    }
    g.stroke();
  }
  return rounds;
}
