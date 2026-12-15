#!/usr/bin/env python3
"""Does shaping the water beat adding more of it?  (Big Wave's skill layer.)

Same lake as water_ref.runup(): 20 m deep, 4 m cells, a beach starting at x=140 that rises 140 m.
One splash volume, several ways of spending it. Run-up is measured on the beach only (x >= 140),
so water sloshing against a wall does not count.

  baseline      one splash at (30, mid)
  reflector     a parabolic wall behind the splash with the splash at its focus (sends the wave at the beach)
  funnel        two straight walls narrowing the lake from 76 cells wide to 16 at the shore
  both          reflector and funnel
  two halves    the same volume as two half-size splashes, the second timed for the wave coming back off
                the rear wall (best of three delays)
  twice volume  one splash with double the volume, to compare shaping with "just add more"

Run:  python3 focus.py        (about a minute and a half; prints a table, writes focus.json next to this file)
Not part of `npm run spikes`: it is a measurement, not a pass/fail check.
"""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from water_ref import Water

NX, NY, L, LEVEL, SHORE = 260, 96, 4.0, 20.0, 140
SX, SY = 30, NY // 2
WALL = 80.0   # wall crest, far above any wave here

def lake():
    y, x = np.mgrid[0:NY, 0:NX]
    return np.clip((x - SHORE) / 120.0, 0, 1) * 140.0, x, y

def add_reflector(bed, x, y, a=8.0, half_width=34):
    """Parabola with focus at the splash, opening toward +x: x = SX - a + (y - SY)^2 / (4a)."""
    px = SX - a + (y - SY) ** 2 / (4.0 * a)
    m = (np.abs(x - px) <= 1.0) & (np.abs(y - SY) <= half_width) & (x < SHORE - 10)
    bed[m] = WALL

def add_funnel(bed, x, y, x0=70, mouth=38, throat=8):
    """Walls from half-width `mouth` at x0 down to half-width `throat` at the shore line."""
    t = np.clip((x - x0) / float(SHORE - x0), 0, 1)
    half = mouth + (throat - mouth) * t
    m = (x >= x0) & (x <= SHORE + 40) & (np.abs(np.abs(y - SY) - half) <= 1.0)
    bed[m] = np.maximum(bed[m], WALL)

def run(volume, reflector=False, funnel=False, second=None, t_end=260.0):
    """second = (delay_seconds, volume) adds another splash at the same spot."""
    bed, x, y = lake()
    if reflector: add_reflector(bed, x, y)
    if funnel: add_funnel(bed, x, y)
    d = np.maximum(0.0, LEVEL - bed)
    w = Water(bed, d, L=L, friction=0.02); w.splash(SX, SY, volume, 5.0)
    beach = (x >= SHORE) & (bed < WALL)
    top = LEVEL; dropped = second is None
    dt = w.max_dt(0.45) * 0.8          # fixed step with headroom for the second splash
    while w.t < t_end:
        w.step(dt)
        if not dropped and w.t >= second[0]:
            w.splash(SX, SY, second[1], 5.0); dropped = True
        wet = (w.d > 0.02) & beach
        if wet.any(): top = max(top, float(w.b[wet].max()))
    return top - LEVEL

def main():
    out = {}
    print("| Splash volume | Setup | Run-up on the beach (m) | vs baseline |")
    print("|---|---|---|---|")
    for vol in (8e4, 3.2e5):
        base = run(vol)
        rows = [("baseline", base)]
        rows.append(("reflector", run(vol, reflector=True)))
        rows.append(("funnel", run(vol, funnel=True)))
        rows.append(("reflector + funnel", run(vol, reflector=True, funnel=True)))
        # the wave that went the wrong way bounces off the back wall (x=0) and returns after about 2*SX*L/sqrt(g*depth)
        back = 2 * SX * L / (9.81 * LEVEL) ** 0.5
        best = max(((dly, run(vol / 2, second=(dly, vol / 2))) for dly in (back * 0.6, back, back * 1.4)), key=lambda r: r[1])
        rows.append((f"same volume as two halves, second after {best[0]:.0f} s", best[1]))
        rows.append(("twice the volume in one splash", run(2 * vol)))
        for name, r in rows:
            print(f"| {vol:.0e} m^3 | {name} | {r:.1f} | x{r / base:.2f} |")
        out[f"{vol:.0e}"] = {name: r for name, r in rows}
    json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "focus.json"), "w"), indent=1)

if __name__ == "__main__":
    main()
