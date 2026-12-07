// 地獄環境傷害（2026-12-07 使用者定案；數值與形式見 data/hazards.ts）。
// 全隊共用一個計時（每次 10～15 秒）；時間到每位活著的英雄各被指定一次，在他身邊出現一個隨機形式的預警，
// 預警結束那一刻判定：站在範圍內的英雄受到 60 × 敵人素質倍率的傷害（無視防禦、打滿）。只傷英雄。
// 波次進行中才計時（開場準備時間不算）；非地獄完全不跑（不擲骰子，普通／困難的亂數序列不受影響）。
import { ENV_HAZARD, HAZARD_SETS, type HazardShape } from '../data/hazards';
import { random, randRange } from '../rng';
import type { Hero, HazardStrike } from '../types';
import { damageHero, type Ctx } from './combat';

export function updateEnvHazards(ctx: Ctx): void {
  const s = ctx.s;
  if (!s.diff.envDamage) return;
  const hz = s.hazard;
  const now = s.time;
  // 判定到時間的落點
  if (hz.strikes.length) {
    const left: HazardStrike[] = [];
    for (const st of hz.strikes) {
      if (now < st.hitAt) {
        left.push(st);
        continue;
      }
      resolveStrike(ctx, st);
    }
    hz.strikes = left;
  }
  const ph = s.wave.phase;
  if (ph === 'prepare' || ph === 'victory' || ph === 'defeat') return;
  if (hz.nextAt <= 0) {
    hz.nextAt = now + randRange(s, ENV_HAZARD.intervalMin, ENV_HAZARD.intervalMax);
    return;
  }
  if (now < hz.nextAt) return;
  hz.nextAt = now + randRange(s, ENV_HAZARD.intervalMin, ENV_HAZARD.intervalMax);
  const set = HAZARD_SETS[1];
  for (const h of s.heroes) {
    if (!h.alive) continue;
    const shape = set[Math.floor(random(s) * set.length)] ?? set[0];
    for (const st of makeStrikes(ctx, h, shape)) {
      hz.strikes.push(st);
      ctx.events.push({ type: 'hazardWarn', time: now, strike: st });
    }
  }
}

function base(ctx: Ctx, h: Hero, shape: HazardShape, hitAt: number): HazardStrike {
  return { id: ctx.s.nextId++, shape, heroId: h.id, hitAt, kind: 'circle', x: h.x, y: h.y, r: 0, inner: 0, tx: 0, ty: 0, width: 0 };
}

/** 依形式產生落點（連環落石一次 3 個） */
function makeStrikes(ctx: Ctx, h: Hero, shape: HazardShape): HazardStrike[] {
  const s = ctx.s;
  const now = s.time;
  const H = ENV_HAZARD;
  switch (shape) {
    case 'rock': {
      const st = base(ctx, h, shape, now + H.rock.warn);
      st.r = H.rock.radius;
      return [st];
    }
    case 'fissure': {
      const a = random(s) * Math.PI * 2;
      const half = H.fissure.length / 2;
      const st = base(ctx, h, shape, now + H.fissure.warn);
      st.kind = 'line';
      st.x = h.x - Math.cos(a) * half;
      st.y = h.y - Math.sin(a) * half;
      st.tx = h.x + Math.cos(a) * half;
      st.ty = h.y + Math.sin(a) * half;
      st.width = H.fissure.width;
      return [st];
    }
    case 'chain': {
      // 移動方向：這個 tick 的位移；沒在移動就用面向（左右）
      let dx = h.x - h.px;
      let dy = h.y - h.py;
      const len = Math.hypot(dx, dy);
      if (len < 1e-4) {
        dx = h.facing;
        dy = 0;
      } else {
        dx /= len;
        dy /= len;
      }
      const out: HazardStrike[] = [];
      for (let i = 0; i < H.chain.count; i++) {
        const d = H.chain.lead + H.chain.spacing * i;
        const st = base(ctx, h, shape, now + H.chain.warn + H.chain.step * i);
        st.x = h.x + dx * d;
        st.y = h.y + dy * d;
        st.r = H.chain.radius;
        out.push(st);
      }
      return out;
    }
    case 'ring': {
      const a = random(s) * Math.PI * 2;
      const st = base(ctx, h, shape, now + H.ring.warn);
      st.x = h.x + Math.cos(a) * H.ring.offset;
      st.y = h.y + Math.sin(a) * H.ring.offset;
      st.r = H.ring.outer;
      st.inner = H.ring.inner;
      return [st];
    }
  }
}

/** 英雄（以中心點、加上半徑）在不在範圍內 */
export function inStrike(st: HazardStrike, x: number, y: number, rad: number): boolean {
  if (st.kind === 'line') {
    const vx = st.tx - st.x;
    const vy = st.ty - st.y;
    const l2 = vx * vx + vy * vy || 1;
    const t = Math.max(0, Math.min(1, ((x - st.x) * vx + (y - st.y) * vy) / l2));
    const d = Math.hypot(x - (st.x + vx * t), y - (st.y + vy * t));
    return d <= st.width / 2 + rad;
  }
  const d = Math.hypot(x - st.x, y - st.y);
  // 甜甜圈：中間安全（整個身體在內圈裡才算安全）
  if (st.inner > 0 && d + rad < st.inner) return false;
  return d <= st.r + rad;
}

function resolveStrike(ctx: Ctx, st: HazardStrike): void {
  const s = ctx.s;
  const dmg = ENV_HAZARD.baseDmg * s.diff.enemyMult;
  const hit: number[] = [];
  for (const h of s.heroes) {
    if (!h.alive || !inStrike(st, h.x, h.y, h.radius * 0.5)) continue;
    damageHero(ctx, h, dmg, s.time, `hazard_${st.shape}`, 'env', { pure: true });
    hit.push(h.id);
  }
  ctx.events.push({ type: 'hazardHit', time: s.time, strike: st, hit });
}
