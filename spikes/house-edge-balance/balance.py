#!/usr/bin/env python3
"""House Edge balance spike.

Each case is a table that is either FAIR or RIGGED. The player pays wick (time) to
watch rounds, may use one tool, then stamps FAIR or RIGGED. This script answers:

  1. How much does one watched round tell you for each prop and gaff?  (KL divergence)
  2. How many rounds does a careful player need for 90% / 95% accuracy? (Wald SPRT, checked by simulation)
  3. How accurate is "watch N and go with what you saw" for small N?    (exact)
  4. Over the 8-night campaign, how do nine kinds of player do?         (simulation)
  5. Graveyard Shift: which candle and top-up give the targets?          (simulation)

Run:  python3 balance.py            (prints tables; writes balance.json next to this file)
      python3 balance.py --check    (also asserts the design targets; non-zero exit on failure)
Standard library only.
"""
import json, math, os, random, sys
from math import comb, log

# ------------------------------------------------------------------ props and gaffs
# Every prop reduces to "did the house-favoured outcome happen this round?" with
# probability p0 when fair and p1 when rigged. Every rate is a round number per 100 (or an exact
# fraction of the prop) so the placard in the game can state it exactly.
PROPS = {
    #  key        label                               p0        gaffs {name: p1}   (first = blatant, second = subtle)
    "coin":   ("Coin: heads pays the House",          0.5,     {"heavy": 0.70, "shaved": 0.63}),
    "die":    ("Die: six pays the House",             1/6,     {"loaded": 1/3, "tapped": 0.28}),
    "drum":   ("Raffle drum: your colour is 5 of 20", 0.25,    {"short": 0.10, "light": 0.14}),   # tracked as P(your colour is drawn); the House likes misses
    "cards":  ("High card: ten-or-face for the House",16/52,   {"stacked": 26/52, "salted": 22/52}),
    "wheel":  ("Wheel: 12 pockets, House sector of 3",0.25,    {"magnet": 0.42, "tilt": 0.36}),
    "slots":  ("Slot: advertised 1 hit in 5",         0.20,    {"starved": 0.08, "tight": 0.12}),
    "shell":  ("Shell game: you should win 1 in 3",   1/3,     {"palmed": 1/6, "slow": 0.22}),
}
# Tools: one use per case. (cost in wick, P(positive | rigged), P(positive | fair))
TOOLS = {
    "coin":  ("scale",        6, 0.80, 0.10),
    "die":   ("float test",   6, 0.85, 0.15),
    "drum":  ("peek in the drum", 8, 0.85, 0.10),
    "cards": ("UV lamp",      7, 0.70, 0.05),
    "wheel": ("spirit level", 6, 0.75, 0.15),
    "slots": ("open the back", 8, 0.80, 0.10),
    "shell": ("mirror",       5, 0.65, 0.15),
}
WATCH_COST = 1

def kl(p, q):
    """KL(Bernoulli(p) || Bernoulli(q)) in nats."""
    return p * log(p / q) + (1 - p) * log((1 - p) / (1 - q))

def wald_n(p0, p1, acc):
    """Wald's approximation: expected rounds for an SPRT with symmetric error 1-acc."""
    a = 1 - acc
    A = log((1 - a) / a)
    e = (1 - a) * A - a * A          # expected |log-likelihood ratio| at stopping
    return e / kl(p1, p0), e / kl(p0, p1)   # (if rigged, if fair)

def fixed_n_accuracy(p0, p1, n, prior=0.5):
    """Exact accuracy of: watch n rounds, stamp the hypothesis the count is more likely under
    (equal priors assumed by the player; the true prior is `prior`)."""
    acc = 0.0
    for k in range(n + 1):
        l0 = comb(n, k) * p0**k * (1 - p0)**(n - k)
        l1 = comb(n, k) * p1**k * (1 - p1)**(n - k)
        if l1 > l0:   acc += prior * l1          # says RIGGED
        elif l0 > l1: acc += (1 - prior) * l0    # says FAIR
        else:         acc += 0.5 * (prior * l1 + (1 - prior) * l0)
    return acc

# ------------------------------------------------------------------ campaign
# (prop, gaff, prior P(rigged)[, "notool"]).  Night budgets are computed in main().
# "notool": the tool is not on the table for that case (the very first case teaches watching only).
CAMPAIGN = [
    ("Night 1 - the coin",        [("coin","heavy",.5,"notool"), ("coin","heavy",.5), ("coin","heavy",.5)]),
    ("Night 2 - the die",         [("die","loaded",.5), ("die","loaded",.5), ("coin","shaved",.5)]),
    ("Night 3 - the drum, cards", [("drum","short",.5), ("cards","stacked",.5), ("die","loaded",.5)]),
    ("Night 4 - the wheel",       [("wheel","magnet",.5), ("wheel","magnet",.5), ("cards","stacked",.5)]),
    ("Night 5 - the informant",   [("coin","shaved",.75), ("wheel","tilt",.25), ("die","tapped",.75), ("drum","light",.25)]),
    ("Night 6 - slots, shells",   [("slots","starved",.5), ("shell","palmed",.5), ("slots","tight",.5)]),
    ("Night 7 - a quiet night",   [("cards","salted",.2), ("die","tapped",.2), ("wheel","tilt",.2), ("shell","slow",.2)]),
    ("Night 8 - the last audit",  [("coin","shaved",.5), ("slots","tight",.5), ("cards","salted",.5), ("wheel","tilt",.5)]),
]
FINGERS = 5

def llr_step(hit, p0, p1):
    return log(p1 / p0) if hit else log((1 - p1) / (1 - p0))

def play_case(rng, prop, gaff, prior, strategy, wick_left):
    """Returns (correct: bool, wick_spent: int)."""
    p0 = PROPS[prop][1]; p1 = PROPS[prop][2][gaff]
    rigged = rng.random() < prior
    p = p1 if rigged else p0
    tname, tcost, tpr, tpf = TOOLS[prop]
    spent = 0
    def watch():
        nonlocal spent
        spent += WATCH_COST
        return rng.random() < p
    def tool():
        nonlocal spent
        spent += tcost
        return rng.random() < (tpr if rigged else tpf)

    kind = strategy[0]
    if kind == "always":
        return (strategy[1] == rigged), 0
    if kind == "fixed":                      # watch n, go with the likelier count, ignore the stated prior
        n = min(strategy[1], wick_left)
        k = sum(watch() for _ in range(n))
        l = k * log(p1 / p0) + (n - k) * log((1 - p1) / (1 - p0))
        say = l > 0 if l != 0 else rng.random() < .5
        return (say == rigged), spent
    if kind == "streak":                     # accuse on a run of 3 house-favoured outcomes within n looks
        n = min(strategy[1], wick_left); run = 0; say = False
        house_hit_is_one = p1 > p0           # for draw/slots/shell the House likes misses
        for _ in range(n):
            h = watch()
            fav = h if house_hit_is_one else (not h)
            run = run + 1 if fav else 0
            if run >= 3: say = True; break
        return (say == rigged), spent
    if kind == "bayes":                      # sequential: stop at posterior tau, cap per case, tool first if it pays
        tau, cap, use_tool = strategy[1], strategy[2], strategy[3]
        L = log(prior / (1 - prior))
        thr = log(tau / (1 - tau))
        cap = min(cap, wick_left)
        if use_tool and tcost <= cap:
            pos = tool()
            L += log(tpr / tpf) if pos else log((1 - tpr) / (1 - tpf))
        while abs(L) < thr and spent + WATCH_COST <= cap:
            L += llr_step(watch(), p0, p1)
        say = L > 0 if L != 0 else rng.random() < .5
        return (say == rigged), spent
    raise ValueError(kind)

def tool_pays(prop, gaff):
    """Is the tool better value than watching?  Compare expected information per wick (rigged and fair averaged)."""
    p0 = PROPS[prop][1]; p1 = PROPS[prop][2][gaff]
    _, tcost, tpr, tpf = TOOLS[prop]
    def bern_kl(a, b):
        a = min(max(a, 1e-9), 1 - 1e-9); b = min(max(b, 1e-9), 1 - 1e-9)
        return kl(a, b)
    info_tool = 0.5 * (bern_kl(tpr, tpf) + bern_kl(tpf, tpr)) / tcost
    info_watch = 0.5 * (kl(p1, p0) + kl(p0, p1)) / WATCH_COST
    return info_tool > info_watch, info_tool / info_watch

STRATS = {
    "careful (stops at 95% sure, uses tools)": ("bayes", 0.95, 80, True),
    "steady (stops at 90% sure, uses tools)":  ("bayes", 0.90, 80, True),
    "steady, never uses tools":                ("bayes", 0.90, 80, False),
    "hasty (stops at 75% sure)":               ("bayes", 0.75, 80, False),
    "watches 10 and decides":                  ("fixed", 10),
    "watches 5 and decides":                   ("fixed", 5),
    "accuses on a streak of 3 (12 looks)":     ("streak", 12),
    "always stamps RIGGED":                    ("always", True),
    "always stamps FAIR":                      ("always", False),
}
RESTART_FINGERS = 2      # what the House sews back on when you run out
MAX_RESTARTS = 30

def play_night(rng, cases, strat, budget, tool_table, fingers):
    """One attempt at a night. Returns (cleared, fingers_left, wrong, wick_spent)."""
    left = budget; wrong = 0; spent = 0
    for i, case in enumerate(cases):
        prop, gaff, prior = case[:3]
        s = strat
        if strat[0] == "bayes":
            share = max(1, left // (len(cases) - i))          # split what is left over the remaining cases
            s = ("bayes", strat[1], min(strat[2], share), strat[3] and tool_table[(prop, gaff)] and len(case) == 3)
        ok, sp = play_case(rng, prop, gaff, prior, s, left)
        left -= sp; spent += sp
        if not ok:
            wrong += 1; fingers -= 1
            if fingers == 0:
                return False, 0, wrong, spent
    return True, fingers, wrong, spent

def run_campaign(rng, strat, budgets, tool_table):
    """Fingers carry across nights. At zero the night restarts with RESTART_FINGERS."""
    fingers = FINGERS; restarts = 0; wrong = 0; spent = 0
    for (name, cases), budget in zip(CAMPAIGN, budgets):
        while True:
            ok, f, w, sp = play_night(rng, cases, strat, budget, tool_table, fingers)
            wrong += w; spent += sp
            if ok: fingers = f; break
            restarts += 1; fingers = RESTART_FINGERS
            if restarts >= MAX_RESTARTS: return wrong, spent, restarts
    return wrong, spent, restarts

# ------------------------------------------------------------------ Graveyard Shift (milestone B5)
# Endless: one candle, topped up after each correct stamp (never past its full height); cases drawn
# from every device, the subtle gaff more likely as the shift goes on; varied tips; no restarts.
# Score = cases cleared (correct stamps). Targets (spec section 10): the careful player's expected
# run is 15 to 25 cases, the hasty player's under 8.
# With the campaign's five fingers no candle rule can do it: the hasty player errs about 22 times in
# 100 whatever the light, so five fingers last about 16 cases. The shift is worked with the two
# fingers the House sews back on a restart (GY_FINGERS); the grid below then picks the candle.
GY_FINGERS = 2
GY_RAMP = 20                      # by case 20 every gaff is the subtle one
GY_PRIORS = [0.25, 0.5, 0.5, 0.75]  # the tip on each table: 1 in 4, 1 in 2 (twice as often), 3 in 4
GY_GRID = [(c, t) for c in (120, 150, 180) for t in (30, 40, 50)]
GY_RESERVE = 2                    # players spend at most 1/GY_RESERVE of what is left on one case
GY_MAX_CASES = 400

def gy_case(rng, k):
    prop = rng.choice(list(PROPS))
    gaffs = list(PROPS[prop][2])
    gaff = gaffs[1] if rng.random() < min(1.0, k / GY_RAMP) else gaffs[0]
    return prop, gaff, rng.choice(GY_PRIORS)

def gy_run(rng, strat, candle, topup, tool_table):
    """One shift. Returns (score, cases played, stamps in the dark)."""
    wick = candle; fingers = GY_FINGERS; score = 0; k = 0; dark = 0
    while fingers > 0 and k < GY_MAX_CASES:
        prop, gaff, prior = gy_case(rng, k)
        if wick <= 0:
            ok = rng.random() < 0.5; sp = 0; dark += 1
        else:
            s = strat
            if strat[0] == "bayes":
                s = ("bayes", strat[1], min(strat[2], max(0, wick // GY_RESERVE)), strat[3] and tool_table[(prop, gaff)])
            ok, sp = play_case(rng, prop, gaff, prior, s, wick)
        wick -= sp
        if ok: score += 1; wick = min(candle, wick + topup)
        else: fingers -= 1
        k += 1
    return score, k, dark

def gy_mean(rng, strat, candle, topup, tool_table, T):
    sc = [gy_run(rng, strat, candle, topup, tool_table)[0] for _ in range(T)]
    sc.sort()
    return sum(sc) / T, sc[T // 2]

def graveyard(rng, tool_table, out):
    careful = STRATS["careful (stops at 95% sure, uses tools)"]
    steady = STRATS["steady (stops at 90% sure, uses tools)"]
    hasty = STRATS["hasty (stops at 75% sure)"]
    print(f"\n## 4. Graveyard Shift: choosing the candle ({GY_FINGERS} fingers, no restarts; mean cases cleared)\n")
    print("| Candle | Top-up per correct stamp | Careful | Steady | Hasty | Pick? |")
    print("|---|---|---|---|---|---|")
    rows = []
    for candle, topup in GY_GRID:
        c = gy_mean(rng, careful, candle, topup, tool_table, 800)[0]
        st = gy_mean(rng, steady, candle, topup, tool_table, 800)[0]
        h = gy_mean(rng, hasty, candle, topup, tool_table, 800)[0]
        rows.append((candle, topup, c, st, h))
    ok = [r for r in rows if 15 <= r[2] <= 25 and r[4] < 8 and r[2] - r[3] >= 1]
    pick = min(ok, key=lambda r: abs(r[2] - 20)) if ok else None
    for r in rows:
        print(f"| {r[0]} | {r[1]} | {r[2]:.1f} | {r[3]:.1f} | {r[4]:.1f} | {'**chosen**' if r is pick else ''} |")
    print("\nChosen: careful closest to 20, careful at least one case ahead of steady, hasty under 8.")
    if pick is None:
        out["graveyard"] = None
        return
    candle, topup = pick[0], pick[1]
    print(f"\n## 5. Graveyard Shift with a candle of {candle}, +{topup} per correct stamp (3,000 shifts each)\n")
    print("| Player | Cases cleared (mean) | Median | Stamps in the dark per shift |")
    print("|---|---|---|---|")
    players = {}
    for name, strat in STRATS.items():
        T = 3000
        runs = [gy_run(rng, strat, candle, topup, tool_table) for _ in range(T)]
        sc = sorted(r[0] for r in runs)
        players[name] = dict(mean=sum(sc) / T, median=sc[T // 2], dark=sum(r[2] for r in runs) / T)
        print(f"| {name} | {players[name]['mean']:.1f} | {players[name]['median']} | {players[name]['dark']:.1f} |")
    out["graveyard"] = dict(fingers=GY_FINGERS, ramp=GY_RAMP, priors=GY_PRIORS, reserve=GY_RESERVE, candle=candle, topup=topup,
                            grid=[dict(candle=r[0], topup=r[1], careful=r[2], steady=r[3], hasty=r[4]) for r in rows], players=players)

def main():
    check = "--check" in sys.argv
    out = {"rules": dict(watch_cost=WATCH_COST, fingers=FINGERS, restart_fingers=RESTART_FINGERS), "props": [], "campaign": {}, "strategies": {}}
    print("## 1. What one watched round is worth\n")
    print("| Prop | Gaff | Fair | Rigged | Info per look (nats) | Looks for 90% | Looks for 95% | Acc. after 5 | after 10 | after 20 | Tool | Tool vs watching |")
    print("|---|---|---|---|---|---|---|---|---|---|---|---|")
    tool_table = {}
    for key, (label, p0, gaffs) in PROPS.items():
        for g, p1 in gaffs.items():
            info = 0.5 * (kl(p1, p0) + kl(p0, p1))
            n90 = sum(wald_n(p0, p1, .90)) / 2; n95 = sum(wald_n(p0, p1, .95)) / 2
            a5, a10, a20 = (fixed_n_accuracy(p0, p1, n) for n in (5, 10, 20))
            pays, ratio = tool_pays(key, g); tool_table[(key, g)] = pays
            t = TOOLS[key]
            print(f"| {label} | {g} | {p0:.3f} | {p1:.3f} | {info:.3f} | {n90:.0f} | {n95:.0f} | {a5:.0%} | {a10:.0%} | {a20:.0%} | {t[0]} ({t[1]} wick) | {ratio:.1f}x |")
            out["props"].append(dict(prop=key, gaff=g, p0=p0, p1=p1, info=info, n90=n90, n95=n95, acc5=a5, acc10=a10, acc20=a20, tool=t[0], tool_cost=t[1], tool_catches=t[2], tool_cries_wolf=t[3], tool_ratio=ratio))

    # ---- budgets: 1.25x what the careful player uses on average, rounded up to 5
    rng = random.Random(20261215)
    careful = STRATS["careful (stops at 95% sure, uses tools)"]
    T = 4000
    use = [0.0] * len(CAMPAIGN)
    for _ in range(T):
        for ni, (name, cases) in enumerate(CAMPAIGN):
            for case in cases:
                prop, gaff, prior = case[:3]
                st = ("bayes", careful[1], careful[2], tool_table[(prop, gaff)] and len(case) == 3)
                ok, sp = play_case(rng, prop, gaff, prior, st, 10**6)
                use[ni] += sp / T
    budgets = [int(math.ceil(1.25 * u / 5.0) * 5) for u in use]
    print("\n## 2. Night budgets (wick)\n")
    print("| Night | Cases (prop/gaff/chance it is rigged) | Careful player uses (mean) | Budget (1.25x, rounded up to 5) |")
    print("|---|---|---|---|")
    for (name, cases), u, b in zip(CAMPAIGN, use, budgets):
        cs = ", ".join(f"{c[0]}/{c[1]}/{int(c[2]*100)}%" + (" (no tool)" if len(c) > 3 else "") for c in cases)
        print(f"| {name} | {cs} | {u:.0f} | {b} |")
    out["campaign"] = dict(nights=[n for n, _ in CAMPAIGN], cases=[[list(c) for c in cs] for _, cs in CAMPAIGN], careful_use=use, budgets=budgets)

    # ---- player types
    ncases = sum(len(c) for _, c in CAMPAIGN)
    print(f"\n## 3. Nine kinds of player over the campaign ({ncases} cases, {FINGERS} fingers, night restarts with {RESTART_FINGERS})\n")
    print("| Player | Wrong stamps per 100 | Night restarts (mean) | Finishes with no restart | Wick used on first pass | Wick budget |")
    print("|---|---|---|---|---|---|")
    T = 6000
    for name, strat in STRATS.items():
        tw = ts = tr = 0; clean = 0; stamps = 0
        for _ in range(T):
            w, sp, r = run_campaign(rng, strat, budgets, tool_table)
            tw += w; ts += sp; tr += r; clean += (r == 0)
        # error rate measured separately on single cases so restarts do not distort it
        errs = 0; n = 0; first_pass = 0
        for _ in range(1500):
            for (nm, cases), b in zip(CAMPAIGN, budgets):
                ok, f, w, sp = play_night(rng, cases, strat, b, tool_table, 99)
                errs += w; n += len(cases); first_pass += sp
        print(f"| {name} | {100 * errs / n:.0f} | {tr / T:.1f} | {clean / T:.0%} | {first_pass / 1500:.0f} | {sum(budgets)} |")
        out["strategies"][name] = dict(wrong_per_100=100 * errs / n, restarts=tr / T, clean=clean / T, wick=first_pass / 1500)
    graveyard(random.Random(20261216), tool_table, out)
    json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "balance.json"), "w"), indent=1)

    if check:
        st = out["strategies"]
        assert st["careful (stops at 95% sure, uses tools)"]["clean"] >= 0.85, "careful play should usually finish without a restart"
        assert st["steady, never uses tools"]["clean"] < st["steady (stops at 90% sure, uses tools)"]["clean"], "tools should matter"
        assert st["watches 5 and decides"]["clean"] <= 0.10, "five looks should rarely be enough"
        assert st["always stamps RIGGED"]["restarts"] >= 4 and st["always stamps FAIR"]["restarts"] >= 4, "no free lunch"
        gy = out["graveyard"]
        assert gy is not None, "no candle in the Graveyard Shift grid meets the targets"
        gp = gy["players"]
        assert 15 <= gp["careful (stops at 95% sure, uses tools)"]["mean"] <= 25, "Graveyard: careful should clear 15 to 25 cases"
        assert gp["hasty (stops at 75% sure)"]["mean"] < 8, "Graveyard: hasty should clear under 8"
        print("\ntargets hold")

if __name__ == "__main__":
    main()
