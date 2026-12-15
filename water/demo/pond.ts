/* The demo pond: a bowl 19.2 m across with an island, 1 m deep in the middle, 0.1 m cells. */
export const POND = { nx: 192, ny: 192, cell: 0.1, level: 0, dt: 0.009, guardDepth: 1.6 };

export function pondBed(): Float32Array {
  const { nx, ny, cell } = POND;
  const bed = new Float32Array(nx * ny);
  const smooth = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const c = (nx - 1) * cell * 0.5;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const x = i * cell - c;
      const y = j * cell - c;
      const r = Math.hypot(x * 1.08, y) + 0.35 * Math.sin(Math.atan2(y, x) * 3);
      let b = -1.0 + 1.75 * smooth(5.2, 9.2, r);
      const ri = Math.hypot(x - 3.4, y + 2.2);
      b = Math.max(b, 0.45 - 1.4 * smooth(0.6, 2.0, ri));
      bed[j * nx + i] = b;
    }
  return bed;
}
