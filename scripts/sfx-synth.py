"""守護女神 音效（2026-12-05 試做）：全部用程式離線合成（numpy），沒有任何外部素材、沒有版權問題。
清單見 AI遊戲工作室/文件/音效清單.md（環境音使用者說不用）。
用法：python scripts/sfx-synth.py            → 輸出 public/assets/audio/sfx/*.mp3（需要 ffmpeg）
      python scripts/sfx-synth.py SFX-KNT-01 → 只做指定的幾個
"""
import os
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import numpy as np
from scipy import signal

SR = 44100
OUT = Path(__file__).resolve().parent.parent / 'public' / 'assets' / 'audio' / 'sfx'
rng = np.random.default_rng(20261205)


# ---------------- 基本元件 ----------------
def t_(d):
    return np.arange(int(d * SR)) / SR


def noise(d):
    return rng.uniform(-1, 1, int(d * SR))


def env(d, a=0.005, decay=None, hold=0.0, curve=4.0):
    """起音 a 秒 → 保持 hold → 指數衰減到結尾"""
    n = int(d * SR)
    t = np.arange(n) / SR
    e = np.ones(n)
    if a > 0:
        e = np.minimum(e, t / a)
    rest = np.clip((t - a - hold) / max(1e-4, d - a - hold), 0, 1)
    e *= np.exp(-curve * rest) * (1 - rest) ** 0.5 if decay is None else np.exp(-rest * (d - a - hold) / decay)
    return e


def hump(d, peak=0.4):
    """先升後降（破風聲用）"""
    t = np.linspace(0, 1, int(d * SR))
    return np.where(t < peak, (t / peak) ** 1.5, ((1 - t) / (1 - peak)) ** 2)


def bp(x, lo, hi, order=2):
    lo = max(20, lo)
    hi = min(SR / 2 - 100, hi)
    b, a = signal.butter(order, [lo, hi], 'band', fs=SR)
    return signal.lfilter(b, a, x)


def lp(x, f, order=2):
    b, a = signal.butter(order, min(f, SR / 2 - 100), 'low', fs=SR)
    return signal.lfilter(b, a, x)


def hp(x, f, order=2):
    b, a = signal.butter(order, f, 'high', fs=SR)
    return signal.lfilter(b, a, x)


def sweep_bp(x, f0, f1, q=3.0, steps=40):
    """帶通濾波中心頻率從 f0 掃到 f1（分段處理）"""
    out = np.zeros_like(x)
    n = len(x)
    seg = max(1, n // steps)
    for i in range(0, n, seg):
        k = i / n
        fc = f0 * (f1 / f0) ** k
        lo, hi = fc / (1 + 1 / q), fc * (1 + 1 / q)
        y = bp(x[max(0, i - 2000):i + seg], lo, hi)
        out[i:i + seg] = y[-len(x[i:i + seg]):]
    return out


def osc(d, f0, f1=None, kind='sine', vib=0.0, vibf=6.0):
    t = t_(d)
    f = np.full_like(t, f0) if f1 is None else f0 * (f1 / f0) ** (t / d)
    if vib:
        f = f * (1 + vib * np.sin(2 * np.pi * vibf * t))
    ph = 2 * np.pi * np.cumsum(f) / SR
    if kind == 'sine':
        return np.sin(ph)
    if kind == 'tri':
        return 2 / np.pi * np.arcsin(np.sin(ph))
    if kind == 'saw':
        return 2 * ((ph / (2 * np.pi)) % 1) - 1
    if kind == 'square':
        return np.sign(np.sin(ph))
    raise ValueError(kind)


def pad(x, d):
    n = int(d * SR)
    return np.pad(x, (0, max(0, n - len(x))))[:n] if len(x) < n else x


def mix(*parts, d=None):
    """parts: (訊號, 起點秒) 或 訊號"""
    items = [(p, 0.0) if isinstance(p, np.ndarray) else p for p in parts]
    n = max(int(s * SR) + len(x) for x, s in items)
    if d:
        n = max(n, int(d * SR))
    out = np.zeros(n)
    for x, s in items:
        i = int(s * SR)
        out[i:i + len(x)] += x
    return out


def sat(x, k=2.0):
    return np.tanh(k * x) / np.tanh(k)


def reverb(x, size=0.6, wet=0.25, bright=4000):
    ir_n = int(size * SR)
    ir = rng.standard_normal(ir_n) * np.exp(-np.linspace(0, 7, ir_n))
    ir = lp(ir, bright)
    ir /= np.sqrt(np.sum(ir ** 2)) + 1e-9
    y = signal.fftconvolve(x, ir)
    xx = np.pad(x, (0, len(y) - len(x)))
    return xx * (1 - wet) + y * wet * 0.6


def ks(f, d, damp=0.996, bright=0.5):
    """Karplus-Strong 撥弦（弓弦、魯特琴）"""
    n = int(d * SR)
    p = int(SR / f)
    buf = rng.uniform(-1, 1, p)
    buf = lp(buf, 1000 + bright * 8000)
    out = np.zeros(n)
    for i in range(n):
        out[i] = buf[i % p]
        buf[i % p] = damp * 0.5 * (buf[i % p] + buf[(i + 1) % p])
    return out


def metal(f, d, partials=(1, 2.76, 5.4, 8.93, 13.3), decay=0.4):
    t = t_(d)
    x = sum(np.sin(2 * np.pi * f * r * t + rng.uniform(0, 6)) * np.exp(-t / (decay / (1 + i * 0.6))) / (1 + i * 0.5)
            for i, r in enumerate(partials))
    return x


def bell(freqs, d, decay=0.5):
    t = t_(d)
    return sum(np.sin(2 * np.pi * f * t) * np.exp(-t / decay) for f in freqs)


def crackle(d, rate=60, dens_env=None):
    """火焰劈啪聲：隨機小脈衝"""
    n = int(d * SR)
    x = np.zeros(n)
    k = int(rate * d)
    for p in rng.integers(0, n - 400, k):
        L = int(rng.integers(40, 300))
        x[p:p + L] += rng.uniform(-1, 1, L) * np.exp(-np.linspace(0, 6, L)) * rng.uniform(0.3, 1)
    x = hp(x, 1500)
    if dens_env is not None:
        x *= dens_env[:n]
    return x


def fire_body(d, lo=150, hi=1800):
    return bp(noise(d), lo, hi) * 1.5


def whoosh(d, f0=400, f1=2500, peak=0.45):
    return sweep_bp(noise(d), f0, f1, q=2.0) * hump(d, peak) * 2.5


def boom(d, f0=110, f1=40, noise_lp=900):
    t = t_(d)
    body = osc(d, f0, f1) * np.exp(-t / (d * 0.35))
    rumble = lp(noise(d), noise_lp) * np.exp(-t / (d * 0.3)) * 1.5
    return sat(body * 1.0 + rumble, 1.5)


def thud(d=0.3, f0=90):
    t = t_(d)
    return sat(osc(d, f0, f0 * 0.45) * np.exp(-t / 0.08) + lp(noise(d), 400) * np.exp(-t / 0.05) * 1.2, 2)


def click(d=0.03, f=3000):
    return bp(noise(d), f * 0.6, f * 1.6) * env(d, 0.001, curve=8)


def growl(d, f0=90, f1=None, rough=0.6, formants=(400, 900, 2200), vib=0.04):
    """野獸低吼：鋸齒波＋粗糙調變，經過幾個共振峰"""
    t = t_(d)
    src = osc(d, f0, f1 or f0 * 0.85, 'saw', vib=vib, vibf=7) * (1 + rough * lp(noise(d), 60) * 3)
    src += lp(noise(d), 1500) * rough * 0.6
    y = sum(bp(src, f * 0.8, f * 1.25) * (1 / (i + 1)) for i, f in enumerate(formants))
    return sat(y * 2, 2) * hump(d, 0.2)


def shimmer(d, base=880, up=True, n=8):
    """魔法光芒（2026-12-05 改：不再用一串鈴聲，改成空氣感上揚＋柔和和弦）"""
    f = base / 2
    chord = [f, f * 1.26, f * 1.5] if up else [f, f * 1.19, f * 1.5]
    return mix(swell(d, 2500, 0.55 if up else 0.2) * 1.2, pad(d, chord, d * 0.3) * 0.5)


def horn(d, notes, a=0.05):
    t = t_(d)
    x = sum(osc(d, f, kind='saw', vib=0.004, vibf=5) for f in notes)
    x = lp(x, 1400) * env(d, a, hold=d * 0.5, curve=3)
    return x


def gulp(d=0.5, n=3):
    parts = []
    for i in range(n):
        L = 0.12
        tt = t_(L)
        bub = osc(L, 260, 520) * np.exp(-tt / 0.04)
        parts.append((lp(bub, 1200) + lp(noise(L), 500) * np.exp(-tt / 0.03) * 0.5, i * 0.15))
    return mix(*parts, d=d)


def arp(notes, step, d_note, kind='saw', decay=0.3):
    """樂句（2026-12-05 改：銅管感、起音柔和、音和音連在一起，不像鋼琴敲）"""
    parts = []
    for i, f in enumerate(notes):
        dd = d_note + step
        x = lp(osc(dd, f, kind='saw', vib=0.004, vibf=5), 1800) * env(dd, 0.03, hold=step, curve=2.5)
        parts.append((x * 0.6, i * step))
    return mix(*parts)


N = lambda m: 440 * 2 ** ((m - 69) / 12)  # MIDI → Hz


# ---------------- 75 個音效 ----------------
def make():
    S = {}
    # 一、火焰法師
    S['SFX-MAGE-01'] = lambda: mix(whoosh(0.3, 600, 2200, 0.25) * 0.8, fire_body(0.3) * hump(0.3, 0.2) * 0.6, crackle(0.3, 40) * 0.5)
    S['SFX-MAGE-02'] = lambda: reverb(mix(kick(0.15, 140, 40, 0.05) * 1.0, boom(0.4, 160, 60, 1600) * 0.7, crackle(0.4, 120, env(0.4, 0.001)) * 0.8), 0.4, 0.2)
    S['SFX-MAGE-03'] = lambda: reverb(mix(whoosh(0.12, 3000, 800, 0.8) * 0.6, (kick(0.15, 130, 40, 0.05) * 1.1, 0.08), (boom(0.35, 130, 45, 1800) * 0.8 + crackle(0.35, 150, env(0.35, 0.001)) * 0.7, 0.08)), 0.5, 0.2)
    S['SFX-MAGE-04'] = lambda: mix(sweep_bp(noise(1.2), 150, 1500, 1.5) * env(1.2, 0.5, hold=0.3, curve=3) * 3, crackle(1.2, 80, env(1.2, 0.4, curve=2)) * 0.6)
    S['SFX-MAGE-05'] = lambda: loopable(lambda d: (bp(noise(d), 120, 900) * (1 + 0.4 * np.sin(2 * np.pi * 3 * t_(d)))) * 2 + crackle(d, 60) * 0.4, 2.0)
    S['SFX-MAGE-06'] = lambda: reverb(mix(boom(0.6, 90, 35, 1200) * 1.0, whoosh(0.5, 300, 4000, 0.1) * 0.9, crackle(0.6, 200, env(0.6, 0.001, curve=5)) * 0.8), 0.6, 0.25)
    S['SFX-MAGE-07'] = lambda: reverb(mix(bird(1.0, 1400, 2600) * 0.7, (sweep_bp(noise(1.4), 200, 3000, 1.5) * hump(1.4, 0.5) * 2.2, 0.0), (shimmer(1.0, 990) * 0.5, 0.3)), 1.0, 0.3)
    S['SFX-MAGE-08'] = lambda: mix(sweep_bp(noise(0.5), 500, 1800, 1.2) * hump(0.5, 0.15) * 2.4, crackle(0.5, 80, hump(0.5, 0.2)) * 0.6)
    S['SFX-MAGE-09'] = lambda: mix(sweep_bp(noise(0.5), 2000, 200, 1.5) * env(0.5, 0.01, curve=3) * 1.6, (thud(0.3, 120) * 0.9, 0.45))
    S['SFX-MAGE-10'] = lambda: reverb(mix(shatter(0.4) * 0.8, (boom(0.6, 120, 50, 2000) * 0.8, 0.05), (bird(0.7, 1600, 2800) * 0.6, 0.25)), 0.8, 0.3)
    S['SFX-MAGE-11'] = lambda: mix(shatter(0.4) * 0.8, (crackle(0.4, 60, env(0.4, 0.001, curve=4)) * 0.5, 0.05))
    # 二、騎士團長
    S['SFX-KNT-01'] = lambda: whoosh(0.2, 800, 4000, 0.3) * 1.0
    S['SFX-KNT-02'] = lambda: mix(punch(1.1, 160, 7000), whoosh(0.08, 3000, 1500, 0.2) * 0.4)
    S['SFX-KNT-03'] = lambda: reverb(mix(clank(0.4, 400, 3000, 1.3), (rumble(0.5) * 0.6, 0.05), (swell(0.5, 1500, 0.3) * 0.5, 0.05)), 0.6, 0.25)
    S['SFX-KNT-04'] = lambda: mix(whoosh(0.6, 500, 1500, 0.5) * (1 + 0.6 * np.sin(2 * np.pi * 14 * t_(0.6))) * 0.8)
    S['SFX-KNT-05'] = lambda: mix(punch(1.2, 130), clank(0.15, 500, 2000, 0.6))
    S['SFX-KNT-06'] = lambda: mix(whoosh(0.5, 300, 1500, 0.7) * 0.9, footsteps(0.5, 4) * 0.6)
    S['SFX-KNT-07'] = lambda: reverb(mix(boom(0.6, 80, 30, 700) * 1.2, rubble(0.5) * 0.6, punch(1.0, 110)), 0.6, 0.25)
    S['SFX-KNT-08'] = lambda: reverb(mix(shimmer(0.8, 660) * 0.6, sweep_bp(noise(0.8), 300, 4000, 2) * hump(0.8, 0.3) * 1.8, boom(0.5, 100, 50, 600) * 0.5), 0.9, 0.35)
    S['SFX-KNT-09'] = lambda: loopable(lambda d: sweep_saw(d, 4) * 1.6, 1.0)
    S['SFX-KNT-10'] = lambda: reverb(mix(whoosh(0.4, 300, 5000, 0.5) * 1.2, (shimmer(0.6, 1320, up=False) * 0.4, 0.2), (thud(0.3, 110) * 0.5, 0.15)), 0.8, 0.3)
    # 三、攻箭手
    S['SFX-ARC-01'] = lambda: thwip(0.2)
    S['SFX-ARC-02'] = lambda: mix(kick(0.05, 110, 50, 0.018) * 0.5, snap(0.035, 1800, 7000) * 1.2, lp(noise(0.05), 900) * env(0.05, 0.0008, curve=8) * 0.6)
    S['SFX-ARC-03'] = lambda: reverb(mix(gulp(0.5, 3) * 0.9, (shimmer(0.6, 660) * 0.6, 0.4)), 0.6, 0.25)
    S['SFX-ARC-04'] = lambda: mix(lp(noise(0.4), 1200) * hump(0.4, 0.3) * 1.2, (thud(0.15, 90) * 0.5, 0.3))
    S['SFX-ARC-05'] = lambda: mix(*[(thwip(0.16), i * 0.1) for i in range(3)])
    S['SFX-ARC-06'] = lambda: reverb(mix(osc(1.2, 70, 55, 'saw') * env(1.2, 0.3, curve=2) * 0.25, bp(noise(1.2), 200, 800) * env(1.2, 0.4, curve=2) * 1.2, (shimmer(0.8, 330, up=False) * 0.5, 0.3)), 1.2, 0.4, 2500)
    S['SFX-ARC-07'] = lambda: mix(whoosh(0.6, 2000, 600, 0.6) * 0.9, sweep_bp(noise(0.6), 3000, 1200, 8) * hump(0.6, 0.3) * 1.2)
    S['SFX-ARC-08'] = lambda: reverb(mix(thud(0.2, 100) * 0.7, bp(noise(0.3), 300, 1500) * env(0.3, 0.002, curve=5) * 0.9, osc(0.3, 300, 90, 'saw') * env(0.3, 0.002, curve=6) * 0.2), 0.4, 0.3)
    # 四、元素石
    S['SFX-ELM-01'] = lambda: mix(bp(noise(0.4), 2000, 7000) * hump(0.4, 0.15) * 0.9, crackle(0.4, 50) * 0.5)
    S['SFX-ELM-02'] = lambda: mix(ice_crack(0.4) * 0.9, hp(noise(0.3), 4000) * env(0.3, 0.002, curve=5) * 0.4)
    S['SFX-ELM-03'] = lambda: shatter(0.4) * 1.0
    S['SFX-ELM-04'] = lambda: lp(noise(0.5), 900) * hump(0.5, 0.3) * 1.3
    # 五、女神
    S['SFX-GOD-01'] = lambda: reverb(mix(whoosh(0.3, 1500, 4000, 0.3) * 0.6, pad(0.4, [N(76), N(83)], 0.05) * 0.4), 0.5, 0.3)
    S['SFX-GOD-02'] = lambda: reverb(mix(rubble(0.3) * 0.7, punch(1.0, 100), rumble(0.4) * 0.5), 0.5, 0.25)
    S['SFX-GOD-03'] = lambda: reverb(mix(pad(1.0, [N(64), N(68), N(71)], 0.25) * 0.7, swell(1.0, 2500, 0.5) * 0.8), 1.0, 0.35)
    # 六、敵人
    S['SFX-ENM-01'] = lambda: mix(whoosh(0.2, 600, 3000, 0.3) * 0.9, (kick(0.08, 140, 60, 0.03) * 0.4, 0.15))
    S['SFX-ENM-02'] = lambda: whoosh(0.4, 400, 1400, 0.5) * (1 + 0.7 * np.sin(2 * np.pi * 18 * t_(0.4))) * 0.7
    S['SFX-ENM-03'] = lambda: mix(thud(0.4, 70) * 1.1, rubble(0.4) * 0.6)
    S['SFX-ENM-04'] = lambda: mix(growl(0.25, 140, 90, 0.4) * 0.45, (punch(0.9, 110), 0.12))
    S['SFX-ENM-05'] = lambda: mix(rubble(0.6) * 1.0, thud(0.3, 60) * 0.7)
    S['SFX-ENM-06'] = lambda: reverb(mix(growl(0.8, 110, 95, 0.8, (350, 900, 2100)) * 0.7, boom(0.7, 70, 30, 500) * 1.0), 0.8, 0.3)
    S['SFX-ENM-07'] = lambda: punch(1.0, 175)
    S['SFX-ENM-08'] = lambda: sat(mix(punch(1.3, 150, 8000), (snap(0.05, 2500, 9000) * 1.0, 0.035), (kick(0.16, 110, 40, 0.07) * 0.9, 0.035)), 1.5)
    # 七、Boss 獸人戰士
    S['SFX-BOSS-01'] = lambda: reverb(mix(growl(1.4, 210, 150, 0.7, (600, 1200, 2600)) * 0.9, boom(1.2, 60, 25, 500) * 1.1, (rumble(1.0) * 0.7, 0.3)), 1.0, 0.3)
    S['SFX-BOSS-02'] = lambda: sting(0.45)
    S['SFX-BOSS-03'] = lambda: mix(whoosh(0.25, 400, 2200, 0.4) * 1.0, (whoosh(0.25, 500, 2600, 0.4) * 1.0, 0.12), (punch(0.7, 120), 0.2))
    S['SFX-BOSS-04'] = lambda: whoosh(0.5, 300, 1400, 0.5) * (1 + 0.8 * np.sin(2 * np.pi * 14 * t_(0.5))) * 0.9
    S['SFX-BOSS-05'] = lambda: reverb(mix(clank(0.3, 300, 1800, 1.0), boom(0.4, 90, 35, 700) * 0.9, (rubble(0.3) * 0.5, 0.03)), 0.5, 0.2)
    S['SFX-BOSS-06'] = lambda: loopable(lambda d: rattle(d) * 0.9 + whoosh(d, 400, 1200, 0.5) * 0.6, 0.5)
    S['SFX-BOSS-07'] = lambda: reverb(mix(boom(0.8, 70, 28, 600) * 1.3, punch(1.2, 90), rubble(0.7) * 0.9, (rumble(0.6) * 0.7, 0.05)), 0.8, 0.3)
    S['SFX-BOSS-08'] = lambda: loopable(lambda d: sweep_saw(d, 2, 150, 1800) * 2.0 + lp(noise(d), 300) * 0.6, 2.0)
    S['SFX-BOSS-09'] = lambda: reverb(mix(growl(1.0, 180, 80, 0.7, (500, 1100, 2400)) * 0.8, (thud(0.5, 60) * 1.2, 0.9), (rubble(0.5) * 0.4, 0.9)), 1.0, 0.3)
    # 八、野區野怪
    S['SFX-WLD-01'] = lambda: mix(snort(0.25) * 0.8, (growl(0.3, 160, 120, 0.8, (500, 1300, 2800)) * 0.5, 0.15), (thud(0.2, 110) * 0.7, 0.3))
    S['SFX-WLD-02'] = lambda: mix(growl(0.3, 120, 140, 0.5, (350, 800, 2000)) * 0.6, (bite(), 0.25))
    S['SFX-WLD-03'] = lambda: reverb(mix(growl(0.5, 110, 80, 0.9, (400, 1000, 2400)) * 0.8, (boom(0.5, 70, 30, 600) * 1.2, 0.35), (rubble(0.4) * 0.6, 0.35)), 0.7, 0.25)
    S['SFX-WLD-04'] = lambda: reverb(mix(shatter(0.5) * 0.7, growl(0.6, 200, 110, 0.5, (600, 1400, 3000)) * 0.4), 0.6, 0.25)
    S['SFX-WLD-05'] = lambda: growl(0.6, 100, 95, 0.8, (350, 900, 2100)) * 0.8
    S['SFX-WLD-06'] = lambda: reverb(mix(swell(0.8, 3000, 0.4) * 1.0, pad(0.8, [N(72), N(76), N(79)], 0.1) * 0.5), 0.8, 0.3)
    # 九、英雄通用
    S['SFX-HERO-01'] = lambda: mix(kick(0.07, 100, 40, 0.025) * 0.6, lp(noise(0.09), 1400) * env(0.09, 0.0008, curve=7) * 1.2)
    S['SFX-HERO-02'] = lambda: reverb(mix(sweep_bp(noise(0.8), 2000, 200, 2) * env(0.8, 0.02, curve=3) * 1.6, (punch(1.0, 90), 0.6), (rumble(0.5) * 0.6, 0.6)), 0.8, 0.3)
    S['SFX-HERO-03'] = lambda: reverb(mix(shimmer(1.0, 523) * 0.5, sweep_bp(noise(1.0), 300, 3000, 2) * hump(1.0, 0.6) * 1.2), 1.0, 0.3)
    S['SFX-HERO-04'] = lambda: reverb(mix(sweep_bp(noise(0.8), 400, 5000, 2) * hump(0.8, 0.6) * 2.0, (pad(0.8, [N(72), N(76), N(79)], 0.1) * 0.4, 0.3)), 0.9, 0.3)
    S['SFX-HERO-05'] = lambda: mix(gulp(0.45, 2) * 0.9, (shimmer(0.4, 1320) * 0.3, 0.25))
    S['SFX-HERO-06'] = lambda: bp(noise(0.8), 300, 900) * (0.6 + 0.4 * np.sin(2 * np.pi * 7 * t_(0.8))) * hump(0.8, 0.2) * 1.6
    # 十、介面與戰況
    S['SFX-UI-01'] = lambda: click(0.02, 2200) * 1.3
    S['SFX-UI-02'] = lambda: mix(bp(noise(0.3), 600, 3000) * hump(0.3, 0.3) * 0.9, (thud(0.1, 150) * 0.3, 0.2))
    S['SFX-UI-03'] = lambda: pouch(0.35, 7) * 1.0
    S['SFX-UI-04'] = lambda: mix(lp(noise(0.12), 500) * env(0.12, 0.002, curve=5) * 1.4, kick(0.1, 110, 60, 0.04) * 0.6)
    S['SFX-UI-06'] = lambda: mix(bp(noise(0.2), 1000, 4000) * hump(0.2, 0.3) * 0.7, (swell(0.4, 3000, 0.4) * 0.6, 0.1))
    S['SFX-UI-07'] = lambda: reverb(mix(sting(0.6) * 0.8, (boom(0.6, 70, 30, 600) * 1.0, 0.55), (swell(0.5, 1500, 0.2) * 0.5, 0.55)), 0.9, 0.3)
    S['SFX-UI-08'] = lambda: reverb(mix(swell(0.8, 2000, 0.35) * 0.9, pad(0.9, [N(60), N(64), N(67)], 0.15) * 0.35), 0.9, 0.3)
    S['SFX-UI-09'] = lambda: reverb(mix(boom(0.8, 80, 30, 800) * 1.0, (boom(0.8, 80, 30, 800) * 1.0, 0.3), (swell(2.2, 2500, 0.3) * 1.0, 0.5), (pad(2.4, [N(60), N(64), N(67), N(72)], 0.3) * 0.6, 0.6)), 1.0, 0.3)
    S['SFX-UI-10'] = lambda: reverb(mix(sweep_bp(noise(2.0), 1500, 150, 2) * env(2.0, 0.05, curve=2) * 1.6, rumble(2.2) * 0.8, (pad(2.4, [N(57), N(60), N(64)], 0.4) * 0.5, 0.3)), 1.2, 0.35)
    S['SFX-WLD-07'] = lambda: reverb(mix(snort(0.3) * 0.8, *[(kick(0.1, 120, 45, 0.035) * 0.9 + lp(noise(0.1), 700) * env(0.1, 0.001, curve=6) * 0.5, 0.25 + i * 0.11) for i in range(5)], (whoosh(0.6, 300, 1600, 0.6) * 0.9, 0.25), (growl(0.4, 120, 90, 0.8, (400, 1000, 2400)) * 0.5, 0.2)), 0.5, 0.2)
    return S


# ---- 組合用的小零件 ----
def clank(d=0.25, lo=600, hi=2500, w=1.0):
    """（2026-12-05）金屬撞擊改成沒有餘音的「喀」：寬頻噪音很快收掉＋低頻，不會「丁」"""
    return mix(bp(noise(d), lo, hi) * env(d, 0.0008, curve=10) * 1.4 * w, kick(0.12, 140, 50, 0.04) * 0.8)


def rumble(d, lo=40, hi=220):
    """低沉的地鳴（取代有音高的鼓）"""
    return lp(hp(noise(d), lo), hi) * 2.2


def rattle(d, rate=45):
    """鐵鍊嘩啦：一串很短的噪音碰撞（沒有音高）"""
    parts = [(bp(noise(0.015), 1500, 6000) * env(0.015, 0.0005, curve=9) * rng.uniform(0.4, 1), rng.uniform(0, d)) for _ in range(int(d * rate))]
    return mix(*parts, d=d)[:int(d * SR)]


def sting(d=0.5):
    """危險預警：由小到大的噪音上衝＋地鳴（取代嗶嗶聲）"""
    t = np.linspace(0, 1, int(d * SR))
    return mix(sweep_bp(noise(d), 300, 2500, 2.5) * t ** 2 * 1.6, rumble(d) * t * 0.8)


def thwip(d=0.18):
    """弓弦放箭：短促的「咻」＋悶響（沒有弦的音高）"""
    return mix(lp(noise(0.03), 1200) * env(0.03, 0.0005, curve=8) * 1.2, kick(0.06, 180, 90, 0.02) * 0.5, (whoosh(d - 0.02, 1500, 5000, 0.3) * 0.6, 0.02))


def kick(d=0.12, f0=160, f1=45, decay=0.045):
    """打擊的低頻「咚」：音高快速下滑、很快收掉（打擊感的核心）"""
    t = t_(d)
    return sat(osc(d, f0, f1) * np.exp(-t / decay), 2.5)


def snap(d=0.035, lo=1200, hi=5500):
    """打擊的「啪」：很短的噪音爆裂"""
    return bp(noise(d), lo, hi) * env(d, 0.0008, curve=9) * 1.6


def punch(w=1.0, f0=170, bright=5000):
    """一般打擊：悶的「啪」＋肉感，0.1 秒內結束（2026-12-05 低頻改短改低，不要聽起來像「登」）"""
    f0 = min(f0, 110)
    return mix(kick(0.07, f0, 40, 0.022) * 0.7 * w, snap(0.04, 900, bright) * 1.1, lp(noise(0.08), 700) * env(0.08, 0.0008, curve=8) * 1.0 * w)


def swell(d, lo=2500, peak=0.5):
    """空氣感的上揚（取代叮叮噹噹的閃光聲）"""
    return hp(noise(d), lo) * hump(d, peak) * 0.9


def pad(d, freqs, a=0.15):
    """柔和的和弦長音（沒有敲擊的起音）"""
    x = sum(osc(d, f, kind='sine', vib=0.003, vibf=5) + osc(d, f * 2, kind='sine') * 0.2 for f in freqs)
    return x * env(d, a, hold=d * 0.3, curve=3) / max(1, len(freqs))


def pouch(d=0.3, n=5):
    """錢袋：一串很小的「沙沙」碰撞（不是鈴聲）"""
    parts = [(hp(noise(0.02), 3500) * env(0.02, 0.0005, curve=8) * rng.uniform(0.4, 1), rng.uniform(0, d * 0.5)) for _ in range(n)]
    return mix(*parts, (kick(0.06, 300, 120, 0.02) * 0.5, 0), d=d)


def loopable(fn, d):
    """做成可無縫循環：多做一段，頭尾交叉淡化"""
    xf = min(0.25, d * 0.25)
    x = fn(d + xf)
    n, m = int(d * SR), int(xf * SR)
    out = x[:n].copy()
    w = np.linspace(0, 1, m)
    out[:m] = x[:m] * w + x[n:n + m] * (1 - w)
    return out


def bird(d, f0, f1):
    t = t_(d)
    return osc(d, f0, f1, 'sine', vib=0.06, vibf=25) * hump(d, 0.3) + osc(d, f0 * 2, f1 * 2, 'sine', vib=0.06, vibf=25) * hump(d, 0.3) * 0.3


def shatter(d):
    parts = [(bell([rng.uniform(2500, 7000)], 0.15, 0.04) * 0.3, rng.uniform(0, d * 0.5)) for _ in range(14)]
    return mix(bp(noise(d), 2500, 9000) * env(d, 0.001, curve=6) * 0.8, *parts, d=d)


def ice_crack(d):
    parts = [(click(0.01, rng.uniform(2000, 5000)) * rng.uniform(0.5, 1.5), rng.uniform(0, d * 0.6)) for _ in range(10)]
    return mix(*parts, d=d)


def rubble(d):
    parts = [(lp(noise(0.06), rng.uniform(600, 2000)) * env(0.06, 0.001, curve=6) * rng.uniform(0.3, 1), rng.uniform(0, d * 0.7)) for _ in range(16)]
    return mix(*parts, d=d)


def footsteps(d, n):
    return mix(*[(thud(0.08, 140) * 0.6, i * d / n) for i in range(n)], d=d)


def drum(d, f0):
    t = t_(d)
    return sat(osc(d, f0 * 1.6, f0) * np.exp(-t / 0.15) + lp(noise(d), 300) * np.exp(-t / 0.05) * 0.6, 1.5)


def sweep_saw(d, cycles, lo=300, hi=3500):
    x = noise(d)
    out = np.zeros_like(x)
    seg = int(SR * 0.01)
    for i in range(0, len(x), seg):
        k = i / SR
        fc = lo + (hi - lo) * (0.5 + 0.5 * np.sin(2 * np.pi * cycles * k / d))
        y = bp(x[max(0, i - 1500):i + seg], fc * 0.7, fc * 1.4)
        out[i:i + seg] = y[-len(x[i:i + seg]):]
    return out


def chain(d):
    return rattle(d)


def snort(d):
    return lp(noise(d), 1200) * hump(d, 0.2) * 1.4


def bite():
    return mix(click(0.02, 2500) * 1.5, thud(0.12, 200) * 0.6)


def coin(d, f):
    """（2026-12-05 改）金幣：錢袋沙沙聲"""
    return pouch(d, 4)


def fanfare(notes, durs, kind='saw', bright=2200):
    parts, t0 = [], 0.0
    for f, dd in zip(notes, durs):
        x = osc(dd + 0.1, f, kind=kind, vib=0.004, vibf=5) + osc(dd + 0.1, f * 1.5, kind=kind)[:int((dd + 0.1) * SR)] * 0.3
        x = lp(x, bright) * env(dd + 0.1, 0.02, hold=dd * 0.6, curve=3)
        parts.append((x * 0.35, t0))
        t0 += dd
    return mix(*parts)


# ---------------- 輸出 ----------------
def finish(x, peak=0.89):
    x = np.asarray(x, float)
    x = x - np.mean(x)
    # 頭尾 3ms 淡入淡出避免爆音；結尾安靜的部分剪掉
    f = int(0.003 * SR)
    x[:f] *= np.linspace(0, 1, f)
    a = np.abs(x)
    thr = a.max() * 0.002
    last = np.nonzero(a > thr)[0]
    if len(last):
        x = x[: last[-1] + int(0.02 * SR)]
    x[-f:] *= np.linspace(1, 0, f)
    return x / (np.abs(x).max() + 1e-9) * peak


def write_mp3(x, path):
    with tempfile.TemporaryDirectory() as d:
        wav = os.path.join(d, 'a.wav')
        with wave.open(wav, 'wb') as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(SR)
            w.writeframes((x * 32767).astype(np.int16).tobytes())
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-b:a', '96k', str(path)], check=True)


def main(only):
    OUT.mkdir(parents=True, exist_ok=True)
    S = make()
    loops = {'SFX-MAGE-05', 'SFX-KNT-09', 'SFX-BOSS-06', 'SFX-BOSS-08'}
    for k, fn in S.items():
        if only and k not in only:
            continue
        x = fn()
        if k in loops:
            x = x / (np.abs(x).max() + 1e-9) * 0.89
        else:
            x = finish(x)
        write_mp3(x, OUT / f'{k}.mp3')
        print(k, f'{len(x) / SR:.2f}s')
    print('total', len(S))


if __name__ == '__main__':
    main(set(sys.argv[1:]))
