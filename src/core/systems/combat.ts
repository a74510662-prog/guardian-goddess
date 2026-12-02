import { ARMOR_K, CRIT_CHANCE, CRIT_MULT, DAMAGE_RANDOM_MAX, DAMAGE_RANDOM_MIN, HERO_RESPAWN_SECONDS } from '../constants';
import { ELITE, ENEMIES } from '../data/enemies';
import { checkLevelUp } from './leveling';
import { random, randRange } from '../rng';
import type { Enemy, EntityId, GameEvent, GameState, Hero } from '../types';

/** 系統共用的上下文：目前狀態＋這個 tick 產生的事件 */
export interface Ctx {
  s: GameState;
  events: GameEvent[];
}

/** 傷害公式（暫定）：攻擊力 × 倍率 × 0.9～1.1，20% 暴擊 ×1.5 */
export function rollDamage(ctx: Ctx, atk: number, mult: number, canCrit = true): { amount: number; crit: boolean } {
  const base = atk * mult * randRange(ctx.s, DAMAGE_RANDOM_MIN, DAMAGE_RANDOM_MAX);
  const crit = canCrit && random(ctx.s) < CRIT_CHANCE;
  return { amount: Math.max(1, Math.round(crit ? base * CRIT_MULT : base)), crit };
}

export function findHero(s: GameState, id: EntityId): Hero | undefined {
  return s.heroes.find((h) => h.id === id);
}

export function findEnemy(s: GameState, id: EntityId): Enemy | undefined {
  const e = s.enemies.find((en) => en.id === id);
  return e && e.hp > 0 ? e : undefined;
}

export interface HitOptions {
  time: number;
  sourceHeroId: EntityId;
  skill: string;
  /** 擊退方向（會自動正規化）與初速 */
  knock?: { dx: number; dy: number; speed: number };
  stun?: number;
}

export function damageEnemy(ctx: Ctx, e: Enemy, amount: number, crit: boolean, o: HitOptions): void {
  if (e.hp <= 0) return;
  e.hp -= amount;
  ctx.events.push({
    type: 'damage', time: o.time, targetId: e.id, targetKind: 'enemy', amount, crit,
    x: e.x, y: e.y, sourceTeam: 'hero', skill: o.skill,
  });
  let stun = 0;
  if (o.knock) {
    const len = Math.hypot(o.knock.dx, o.knock.dy) || 1;
    const sp = o.knock.speed * (1 - e.knockResist);
    e.kvx += (o.knock.dx / len) * sp;
    e.kvy += (o.knock.dy / len) * sp;
  }
  if (o.stun) {
    stun = o.stun * (1 - e.stunResist);
    e.stunUntil = Math.max(e.stunUntil, o.time + stun);
  }
  if (o.knock || stun > 0) ctx.events.push({ type: 'knock', time: o.time, targetId: e.id, stun });
  if (e.hp <= 0) killEnemy(ctx, e, o.sourceHeroId, o.time);
}

function killEnemy(ctx: Ctx, e: Enemy, killerId: EntityId, time: number): void {
  const def = ENEMIES[e.kind];
  const gold = e.elite ? ELITE.gold : def.gold;
  const exp = e.elite ? ELITE.exp : def.exp;
  const killer = findHero(ctx.s, killerId);
  if (killer) {
    killer.gold += gold;
    killer.exp += exp;
    killer.kills += 1;
    checkLevelUp(ctx, killer);
  }
  ctx.events.push({
    type: 'enemyDeath', time, enemyId: e.id, kind: e.kind, x: e.x, y: e.y,
    gold, exp, killerId,
  });
}

export function damageHero(ctx: Ctx, h: Hero, raw: number, time: number, skill: string): void {
  if (!h.alive) return;
  const guard = time < h.guardUntil ? 1 - h.guardReduce : 1;
  const amount = Math.max(1, Math.round((raw * guard * ARMOR_K) / (ARMOR_K + Math.max(0, h.armor))));
  h.hp -= amount;
  ctx.events.push({
    type: 'damage', time, targetId: h.id, targetKind: 'hero', amount, crit: false,
    x: h.x, y: h.y, sourceTeam: 'enemy', skill,
  });
  if (h.hp <= 0) {
    h.hp = 0;
    h.alive = false;
    h.moving = false;
    h.casting = null;
    h.respawnAt = time + HERO_RESPAWN_SECONDS;
    ctx.events.push({ type: 'heroDown', time, heroId: h.id, respawnAt: h.respawnAt });
  }
}

export function damageStatue(ctx: Ctx, amount: number, time: number, skill: string): void {
  const st = ctx.s.statue;
  if (st.hp <= 0) return;
  st.hp = Math.max(0, st.hp - amount);
  ctx.events.push({
    type: 'damage', time, targetId: st.id, targetKind: 'statue', amount, crit: false,
    x: st.x, y: st.y, sourceTeam: 'enemy', skill,
  });
  if (st.hp <= 0 && ctx.s.wave.phase !== 'defeat' && ctx.s.wave.phase !== 'victory') {
    ctx.s.wave.phase = 'defeat';
    ctx.events.push({ type: 'defeat', time });
  }
}
