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
      python3 focus.py resonance   (the resonance trial below; writes resonance.json)
Not part of `npm run spikes`: it is a measurement, not a pass/fail check.

The resonance trial (docs/games/02-big-wave.md, section 5): can a player pump a basin by dropping
stones in rhythm with its sloshing? In a closed basin with a beach at one end, measure the basin's
sloshing period from a single drop, then compare N equal drops spaced at that period (and at other
spacings, and timed to land on a crest at the drop point, the best a player could do) with the same
N drops at once. Two basins: a channel, where nothing spreads sideways (the most favourable case for
resonance), and a broad pond. The family is kept only if four timed drops beat four at once by x1.5.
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

# ------------------------------------------------------------------ resonance trial
R_L, R_LEVEL, R_TOE = 4.0, 20.0, 100

def r_basin(nx, ny):
    """Closed basin (the grid edges are walls): flat 20 m deep, a 1:3 beach from x = R_TOE to the east wall."""
    y, x = np.mgrid[0:ny, 0:nx]
    bed = np.clip((x - R_TOE) * R_L / 3.0, 0, None)
    return bed, x, y

def r_run(nx, ny, drops, t_end, probe_at=None, crest=None):
    """drops: list of (time_s, volume) at the west end; crest = (n, volume, min_gap): instead of fixed
    times, after the first drop wait at least min_gap, then drop on the next crest at the drop point.
    Returns run-up on the beach (m above the still level), the drop times used, and the probe trace.
    Run-up here is the highest water surface over wet beach cells, which is continuous; the highest
    wet bed (what the game scores) moves in whole-cell steps of 1.33 m on this beach, too coarse to
    compare variants with."""
    bed, x, y = r_basin(nx, ny)
    d = np.maximum(0.0, R_LEVEL - bed)
    w = Water(bed, d, L=R_L, friction=0.02)
    sx, sy = 8, ny // 2
    beach = x >= R_TOE
    top = R_LEVEL
    # fixed step sized for the deepest the water gets with every drop at once, so all variants share dt
    total = sum(v for _, v in drops) if drops else crest[0] * crest[1]
    peak = total / (2 * np.pi * 5.0 ** 2 * R_L ** 2)
    dt = 0.45 * R_L / np.sqrt(2 * 9.81 * (R_LEVEL + peak))
    pending = sorted(drops)
    used, trace = [], []
    prev = [None, None]
    while w.t < t_end:
        if crest is not None:
            n, vol, gap = crest
            if not used:
                w.splash(sx, sy, vol, 5.0); used.append(w.t)
            elif len(used) < n and w.t - used[-1] >= gap:
                h = float(w.d[sy, sx] + w.b[sy, sx])
                if prev[1] is not None and prev[0] > prev[1] and prev[0] >= h:   # the last sample was a crest
                    w.splash(sx, sy, vol, 5.0); used.append(w.t)
        while pending and w.t >= pending[0][0] - 1e-9:
            tt, vol = pending.pop(0); w.splash(sx, sy, vol, 5.0); used.append(w.t)
        w.step(dt)
        h = float(w.d[sy, sx] + w.b[sy, sx])
        prev = [h, prev[0]]
        if probe_at is not None:
            col = w.d[:, probe_at[0]] + w.b[:, probe_at[0]]
            trace.append((float(col.mean()), float(col[ny // 2])))
        wet = (w.d > 0.02) & beach
        if wet.any(): top = max(top, float((w.b + w.d)[wet].max()))
    return top - R_LEVEL, used, np.array(trace), dt

def r_period(nx, ny, vol):
    """The basin's lengthwise sloshing period (the mode that carries water to the beach): the strongest
    peak, between 30 and 150 s, of the water level at the drop end averaged across the basin's width,
    so that sideways modes cancel. Also returns the strongest peak at the drop point itself, whatever its direction."""
    _, _, tr, dt = r_run(nx, ny, [(0.0, vol)], 900.0, probe_at=(4, None))
    def peak(sig, lo, hi):
        sig = sig - sig.mean()
        f = np.fft.rfftfreq(len(sig), dt)
        a = np.abs(np.fft.rfft(sig * np.hanning(len(sig))))
        band = (f > 1 / hi) & (f < 1 / lo)
        return 1.0 / f[band][np.argmax(a[band])]
    theory = 2 * (R_TOE + (nx - R_TOE) / 3) * R_L / np.sqrt(9.81 * R_LEVEL)   # rough: the beach counts a third
    return peak(tr[:, 0], 30.0, 150.0), peak(tr[:, 1], 10.0, 150.0), theory

def resonance():
    out = {}
    print("Run-up: the highest water surface on the wet beach, m above the still level. T: the lengthwise sloshing period.")
    print()
    print("| Basin | Drop volume (m^3) | T (s) | One drop | Four at once | Four timed, best | Timing that did best | Timed / at once |")
    print("|---|---|---|---|---|---|---|---|")
    verdict = True
    for name, nx, ny in (("channel 120 x 16", 120, 16), ("pond 120 x 80", 120, 80)):
        T, T_local, T_theory = r_period(nx, ny, 2e4)
        spacings = {f"every {k:g} T": k * T for k in (0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 2.0)}
        if abs(T_local - T) > 0.1 * T:
            spacings[f"every {T_local:.0f} s (the drop point's own strongest period)"] = T_local
        for vol in (2e4, 8e4):
            one = r_run(nx, ny, [(0.0, vol)], 500.0)[0]
            once = r_run(nx, ny, [(0.0, 4 * vol)], 500.0)[0]
            timed = {}
            for label, gap in spacings.items():
                timed[label] = r_run(nx, ny, [(i * gap, vol) for i in range(4)], 3 * gap + 500.0)[0]
            ru, used, _, _ = r_run(nx, ny, [], 3 * 1.3 * T + 500.0, crest=(4, vol, 0.8 * T))
            timed["on a crest at the drop point, about every T"] = ru
            best = max(timed, key=timed.get)
            ratio = timed[best] / once
            verdict = verdict and ratio < 1.5
            print(f"| {name} | {vol:.0e} | {T:.1f} (formula {T_theory:.0f}) | {one:.2f} | {once:.2f} | {timed[best]:.2f} | {best} | x{ratio:.2f} |")
            out[f"{name}, {vol:.0e}"] = dict(period=T, local_period=T_local, one=one, four_at_once=once, timed=timed, crest_times=used, ratio=ratio)
    print()
    print("Verdict:", "four timed drops never beat four at once by x1.5: replace the family with a second reflector tier."
          if verdict else "timed drops beat four at once by x1.5 or more somewhere: keep the family.")
    out["verdict"] = "replace" if verdict else "keep"
    json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "resonance.json"), "w"), indent=1)

if __name__ == "__main__":
    resonance() if sys.argv[1:] == ["resonance"] else main()
