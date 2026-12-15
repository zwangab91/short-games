#!/usr/bin/env python3
"""Reference water solver for Big Wave, Low Tide and Tidewater.

Shallow-water "virtual pipes" on a regular grid (after Mei, Decaudin & Hu 2007), with the pipe
cross-section tied to local depth so that waves travel at sqrt(g * depth) and steepen in shallows.

State per cell:   b  terrain height (m)      d  water depth (m, >= 0)
State per face:   fx flux through the +x face of each cell (m^3/s, signed)
                  fy flux through the +y face of each cell (m^3/s, signed)

One step (order matters: fluxes first, then depths = symplectic Euler):
  1. H = b + d
  2. fx += dt * g * A * (H[i] - H[i+1]) / L        A = L * depth at the face (upwind surface, see face_depth)
     fx *= (1 - friction * dt)                     same for fy
  3. limiter: scale every outgoing flux of a cell by k = min(1, d * L^2 / (outflow * dt)) so no cell goes negative
  4. d += dt * (inflow - outflow) / L^2
Closed (reflecting) boundary: flux through the outer faces is zero.

This file is the oracle. The GPU version must match it on the scenes in `scenes()` within the
tolerance in spikes/water-gpu/check.cjs. Run:  python3 water_ref.py   (prints the report, writes water_ref.json
next to this file, non-zero exit on failure)
"""
import json, math, os, sys
import numpy as np

G = 9.81

class Water:
    def __init__(self, b, d, L=1.0, friction=0.0, g=G):
        self.b = np.array(b, dtype=np.float64); self.d = np.array(d, dtype=np.float64)
        self.L = float(L); self.fr = float(friction); self.g = g
        ny, nx = self.b.shape
        self.fx = np.zeros((ny, nx - 1)); self.fy = np.zeros((ny - 1, nx))
        self.t = 0.0

    def max_dt(self, cfl=0.5):
        dmax = max(float(self.d.max()), 1e-6)
        return cfl * self.L / math.sqrt(2.0 * self.g * dmax)

    @staticmethod
    def face_depth(Ha, Hb, ba, bb, da, db):
        """Depth of the water column that can actually cross the face: surface on the higher side
        minus the higher of the two beds, never negative. Dry-over-ridge faces get zero."""
        return np.maximum(0.0, np.maximum(Ha, Hb) - np.maximum(ba, bb)) * ((da > 0) | (db > 0))

    def step(self, dt):
        b, d, L, g = self.b, self.d, self.L, self.g
        H = b + d
        ax = self.face_depth(H[:, :-1], H[:, 1:], b[:, :-1], b[:, 1:], d[:, :-1], d[:, 1:]) * L
        ay = self.face_depth(H[:-1, :], H[1:, :], b[:-1, :], b[1:, :], d[:-1, :], d[1:, :]) * L
        damp = max(0.0, 1.0 - self.fr * dt)
        fx = (self.fx + dt * g * ax * (H[:, :-1] - H[:, 1:]) / L) * damp
        fy = (self.fy + dt * g * ay * (H[:-1, :] - H[1:, :]) / L) * damp
        fx[ax == 0] = 0.0; fy[ay == 0] = 0.0
        # outflow per cell
        out = np.zeros_like(d)
        out[:, :-1] += np.maximum(fx, 0);  out[:, 1:] += np.maximum(-fx, 0)
        out[:-1, :] += np.maximum(fy, 0);  out[1:, :] += np.maximum(-fy, 0)
        k = np.ones_like(d)
        m = out * dt > d * L * L
        k[m] = d[m] * L * L / (out[m] * dt)
        # each face is limited by its donor cell
        fx = np.where(fx > 0, fx * k[:, :-1], fx * k[:, 1:])
        fy = np.where(fy > 0, fy * k[:-1, :], fy * k[1:, :])
        net = np.zeros_like(d)
        net[:, :-1] -= fx; net[:, 1:] += fx
        net[:-1, :] -= fy; net[1:, :] += fy
        self.d = np.maximum(0.0, d + dt * net / (L * L))
        self.fx, self.fy = fx, fy
        self.t += dt

    def volume(self): return float(self.d.sum() * self.L * self.L)
    def surface(self): return self.b + self.d

    def splash(self, cx, cy, volume, radius):
        """Add `volume` m^3 as a Gaussian mound centred on cell (cx, cy)."""
        ny, nx = self.d.shape
        y, x = np.mgrid[0:ny, 0:nx]
        w = np.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2.0 * radius ** 2))
        self.d += volume * w / (w.sum() * self.L * self.L)

# ------------------------------------------------------------------ checks
def t_conservation():
    rng = np.random.default_rng(7)
    ny = nx = 96
    y, x = np.mgrid[0:ny, 0:nx]
    b = 2.0 * np.sin(x / 9.0) * np.cos(y / 7.0) + rng.normal(0, 0.3, (ny, nx)) + 3.0
    d = np.maximum(0.0, 4.0 - b)                      # lake at level 4 with islands
    w = Water(b, d); w.splash(30, 40, 3000.0, 4.0)
    v0 = w.volume(); dt = w.max_dt(0.5) * 0.6
    for _ in range(6000): w.step(dt)
    drift = abs(w.volume() - v0) / v0
    return dict(name="volume conserved (islands, big splash, 6000 steps)", value=drift, ok=drift < 1e-9 and float(w.d.min()) >= 0.0, show=f"relative drift {drift:.1e}, min depth {w.d.min():.1e}")

def wave_speed(depth):
    nx, ny = 600, 3
    w = Water(np.zeros((ny, nx)), np.full((ny, nx), depth))
    xs = np.arange(nx)
    w.d += (0.01 * depth) * np.exp(-((xs - 60) ** 2) / (2 * 6.0 ** 2))[None, :]
    dt = w.max_dt(0.5)
    def crest(): return int(np.argmax(w.d[1, 90:])) + 90
    t1 = x1 = None
    for _ in range(100000):
        w.step(dt); c = crest()
        if t1 is None and c >= 200: t1, x1 = w.t, c
        if c >= 480: return (c - x1) / (w.t - t1)
    return float("nan")

def t_speed():
    rows = []
    ok = True
    for depth in (1.0, 4.0, 16.0, 64.0):
        v = wave_speed(depth); ref = math.sqrt(G * depth)
        rows.append((depth, v, ref)); ok &= abs(v / ref - 1) < 0.05
    return dict(name="wave speed = sqrt(g * depth)", value=max(abs(v / r - 1) for _, v, r in rows), ok=ok,
                show="; ".join(f"depth {dp:g} m: {v:.2f} vs {r:.2f} m/s" for dp, v, r in rows))

def energy(w):
    """Potential + kinetic energy of the water (J per unit density). Conserved by a stable frictionless run."""
    H = w.surface(); wet = w.d > 0
    level = float((H * wet).sum() / max(1, wet.sum()))
    pe = 0.5 * w.g * float((((H - level) ** 2) * wet).sum()) * w.L ** 2
    ax = Water.face_depth(H[:, :-1], H[:, 1:], w.b[:, :-1], w.b[:, 1:], w.d[:, :-1], w.d[:, 1:])
    ay = Water.face_depth(H[:-1, :], H[1:, :], w.b[:-1, :], w.b[1:, :], w.d[:-1, :], w.d[1:, :])
    ke = 0.5 * float((w.fx ** 2 / np.maximum(ax, 1e-9) * (ax > 0)).sum() + (w.fy ** 2 / np.maximum(ay, 1e-9) * (ay > 0)).sum())
    return pe + ke

def t_stability():
    """Flat 8 m basin, small ripple, no friction: energy must not grow. CFL is defined so that 1.0 is the linear limit."""
    ny = nx = 64
    res = []
    for cfl in (0.3, 0.5, 0.7, 0.9, 1.05, 1.3):
        w = Water(np.zeros((ny, nx)), np.full((ny, nx), 8.0)); w.splash(20, 24, 40.0, 2.0)
        dt = w.max_dt(cfl); w.step(dt); e0 = energy(w); worst = 1.0
        for _ in range(3000):
            w.step(dt)
            if not np.isfinite(w.d).all(): worst = float("inf"); break
            worst = max(worst, energy(w) / e0)
            if worst > 50: break
        res.append((cfl, worst))
    ok = all(g < 1.5 for c, g in res if c <= 0.7) and any(g > 1.5 for c, g in res if c > 1.0)
    safe = max(c for c, g in res if g < 1.5)
    return dict(name="stable time step (energy growth over 3000 steps)", value=safe, ok=ok,
                show="; ".join(f"CFL {c}: x{g:.2f}" if g < 50 else f"CFL {c}: blows up" for c, g in res))

def t_shoaling():
    nx, ny = 1400, 3
    xs = np.arange(nx)
    deep, shallow = 40.0, 2.5
    bed = np.clip((xs - 500) / 500.0, 0, 1) * (deep - shallow)       # ramp between x=500 and x=1000
    b = np.tile(bed, (ny, 1)); d = np.tile(deep - bed, (ny, 1))
    w = Water(b, d)
    a0 = 0.02
    w.d += a0 * np.exp(-((xs - 150) ** 2) / (2 * 25.0 ** 2))[None, :]
    still = deep
    amp_deep = amp_shallow = 0.0
    dt = w.max_dt(0.5)
    for _ in range(40000):
        w.step(dt)
        s = w.surface()[1] - still
        amp_deep = max(amp_deep, float(s[400]))
        amp_shallow = max(amp_shallow, float(s[1150]))
        if w.t > 400: break
    ratio = amp_shallow / amp_deep; green = (deep / shallow) ** 0.25
    return dict(name="waves grow in shallow water (Green's law)", value=ratio / green, ok=abs(ratio / green - 1) < 0.15,
                show=f"amplitude x{ratio:.2f} going from {deep:g} m to {shallow:g} m; Green's law says x{green:.2f}")

def t_dambreak():
    nx, ny = 300, 3
    d = np.zeros((ny, nx)); d[:, :100] = 5.0
    w = Water(np.zeros((ny, nx)), d)
    v0 = w.volume(); front = 100
    for _ in range(3000):
        w.step(w.max_dt(0.4))
        if w.t >= 10.0: break
    wet = np.where(w.d[1] > 1e-3)[0]; front = int(wet.max())
    ritter = 100 + 2 * math.sqrt(G * 5.0) * w.t          # ideal frictionless front
    ok = float(w.d.min()) >= 0 and np.isfinite(w.d).all() and abs(w.volume() - v0) / v0 < 1e-9 and 130 < front <= ritter
    return dict(name="dam break onto a dry bed (no negative depth, front advances)", value=front, ok=ok,
                show=f"after {w.t:.1f} s the front has travelled {front - 100} m; an ideal frictionless front would have travelled {ritter - 100:.0f} m; min depth {w.d.min():.1e}")

def runup(volume, nx=260, ny=96):
    """Lake 20 m deep, 4 m cells, a beach rising 120 m. Returns how far above the lake the water climbed (m)."""
    y, x = np.mgrid[0:ny, 0:nx]
    bed = np.clip((x - 140) / 120.0, 0, 1) * 140.0        # shore begins at x=140; slope about 0.29
    d = np.maximum(0.0, 20.0 - bed)
    w = Water(bed, d, L=4.0, friction=0.02); w.splash(30, ny // 2, volume, 5.0)
    top = 20.0
    for _ in range(100000):
        w.step(w.max_dt(0.45))
        wet = w.d > 0.02
        top = max(top, float((w.b * wet).max()))
        if w.t > 200: break
    return top - 20.0

def t_runup():
    vols = [2e4, 8e4, 3.2e5, 1.28e6, 5.12e6]
    ups = [runup(v) for v in vols]
    mono = all(b > a for a, b in zip(ups, ups[1:]))
    lx = np.log(vols); ly = np.log(ups)
    alpha = float(np.polyfit(lx, ly, 1)[0])
    return dict(name="bigger splash, higher run-up", value=alpha, ok=mono and ups[0] > 0 and ups[-1] < 119,
                show="; ".join(f"{v:.0e} m^3 -> {u:.1f} m" for v, u in zip(vols, ups)) + f"; run-up grows like volume^{alpha:.2f}", data=dict(volumes=vols, runup=ups))

def scenes():
    """Small deterministic scenes for comparing the GPU solver against this one."""
    out = {}
    ny = nx = 32
    y, x = np.mgrid[0:ny, 0:nx]
    b = 1.2 * np.sin(x / 4.0) * np.cos(y / 5.0) + 2.0
    w = Water(b, np.maximum(0.0, 2.6 - b)); w.splash(10, 12, 60.0, 2.0)
    dt = 0.02
    for _ in range(400): w.step(dt)
    out["islands32"] = dict(nx=nx, ny=ny, L=1.0, dt=dt, steps=400, friction=0.0, level=2.6, splash=[10, 12, 60.0, 2.0],
                            terrain="1.2*sin(x/4)*cos(y/5)+2.0", depth_sum=float(w.d.sum()), depth_max=float(w.d.max()),
                            probes={f"{px},{py}": float(w.d[py, px]) for px, py in [(4, 4), (10, 12), (16, 16), (25, 7), (30, 30)]})
    return out

def main():
    checks = [t_conservation(), t_speed(), t_stability(), t_shoaling(), t_dambreak(), t_runup()]
    print("| Check | Result | Pass |\n|---|---|---|")
    for c in checks: print(f"| {c['name']} | {c['show']} | {'yes' if c['ok'] else 'NO'} |")
    json.dump(dict(checks=[{k: v for k, v in c.items() if k != 'show'} | {"detail": c["show"]} for c in checks], scenes=scenes()),
              open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "water_ref.json"), "w"), indent=1, default=lambda o: bool(o) if isinstance(o, np.bool_) else float(o))
    sys.exit(0 if all(c["ok"] for c in checks) else 1)

if __name__ == "__main__":
    main()
