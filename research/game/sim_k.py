#!/usr/bin/env python3
"""Симуляція правил прогнозу й денної межі (engine.md 4.6, 4.9). Люди вигадані, результат не є доказом про справжніх.

Модель: у кожної людини є справжнє заниження G (у стільки разів довше виходить),
свої відхилення для шести типів (ст. відх. 0,25 у логарифмах) і випадковість кожної справи.
Запуск: python3 sim_k.py  (потрібен numpy, приблизно півтори хвилини)
"""
import collections
import numpy as np

rng = np.random.default_rng(20261224)
L = np.log
START = L(1.4)
SZ, PS = np.array([.25, .5, 1, 2, 4]), np.array([.2, .3, .25, .17, .08])
PT = np.array([.35, .25, .15, .1, .1, .05])
WINDOWS = [(0, 10), (10, 30), (30, 80)]


def clip(x):
    return np.clip(x, L(.5), L(4))


def none(h, t):
    return 0.


def draft(h, t):
    """Правило чернетки: сира медіана останніх 10 карток типу; поки їх менше 5, типове 1,4."""
    r = [x for a, x in h if a == t][-10:]
    return clip(L(np.median(np.exp(r)))) if len(r) >= 5 else START


def general(h, t=None):
    r = [x for _, x in h][-20:]
    n = len(r)
    return clip((n * np.median(r) + 4 * START) / (n + 4)) if n else START


def chosen(h, t):
    """Обране правило: тип стягується до загального, загальний до 1,4."""
    g = general(h)
    r = [x for a, x in h if a == t][-20:]
    n = len(r)
    return clip((n * np.median(r) + 4 * g) / (n + 4)) if n else g


RULES = {"без k": none, "чернетка": draft, "лише загальний": general, "обране": chosen}


def accuracy(people=2000, cards=80):
    print("Похибка прогнозу, разів (картки 1-10 / 11-30 / 31-80)")
    for noise in (.35, .6):
        print(f"  випадковість {noise}: найкраще можливе {np.exp(noise * np.sqrt(2 / np.pi)):.2f}")
        for g in (1., 1.4, 1.8):
            err = collections.defaultdict(lambda: [[], [], []])
            for _ in range(people):
                t = rng.choice(6, cards, p=PT)
                x = (L(g) + rng.normal(0, .25, 6))[t] + rng.normal(0, noise, cards)
                for i in range(cards):
                    h = list(zip(t[:i], x[:i]))
                    w = next(j for j, (a, b) in enumerate(WINDOWS) if a <= i < b)
                    for nm, f in RULES.items():
                        err[nm][w].append(abs(x[i] - f(h, t[i])))
            for nm in RULES:
                print(f"    заниження x{g} {nm:15s}", " ".join(f"{np.exp(np.mean(e)):.2f}" for e in err[nm]))


def day(g, noise, rule, cap=4., free=5.71, people=150, n=30):
    out = []
    for _ in range(people):
        b, h = L(g) + rng.normal(0, .25, 6), []
        for d in range(n):
            f = a = 0.
            today = []
            for _ in range(12):
                t, s = rng.choice(6, p=PT), rng.choice(SZ, p=PS)
                p = s * np.exp(rule(h, t))
                if f + p > cap + 1e-9:
                    continue
                x = b[t] + rng.normal(0, noise)
                f, a = f + p, a + s * np.exp(x)
                today.append((t, x))
            h = (h + today)[-120:]
            if d >= 5:
                out.append(a)
    o = np.array(out)
    return f"{100 * np.mean(o > free):.0f}% днів понад вільний час, у середньому {o.mean():.1f} год"


if __name__ == "__main__":
    accuracy()
    print("Вільних годин 5,7")
    for noise in (.35, .6):
        for g in (1., 1.4, 1.8):
            for nm in ("без k", "обране"):
                print(f"  межа 70 %, випадковість {noise}, заниження x{g}, {nm}:", day(g, noise, RULES[nm]))
        print(f"  межа 100 %, випадковість {noise}, заниження x1.4, обране:", day(1.4, noise, chosen, cap=5.71))
