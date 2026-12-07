import { provokeCamp, scheduleCampRespawn } from './camps';
import { ARMOR_K, CRIT_CHANCE, CRIT_MULT, DAMAGE_RANDOM_MAX, DAMAGE_RANDOM_MIN, heroRespawnSeconds } from '../constants';
import { ELITE, ENEMIES, CAMP } from '../data/enemies';
import { ELEMENT_STONE } from '../data/items';
import { elementStoneApplies, skillDamageBonus } from '../data/skill-tags';
import { DT } from '../constants';
import { checkLevelUp } from './leveling';
import { random, randRange } from '../rng';
import type { DamageFrom, Enemy, EntityId, GameEvent, GameState, Hero } from '../types';
import { statSkillKey } from '../data/skill-names';
import { rollLoot } from './loot';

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

/**
 * 元素石的燃燒／凍結這一下會不會觸發（每顆 +5 傷害不受影響，另外算）。
 * 2026-12-07 使用者定：弓箭手索命箭開啟期間（deathMarkUntil 內）所有攻擊都不觸發元素效果，
 * 之後由索命箭天賦把元素效果帶回 —— 天賦接上時改這裡（可用 skill 區分哪些攻擊帶回）。
 */
export function stoneEffectsOn(h: Hero, skill: string, time: number): boolean {
  void skill; // 預留給天賦：例如只讓索命箭的追蹤命中帶回元素效果
  if (time < h.deathMarkUntil) return false;
  return true;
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
  // 野怪走回出生點途中不受傷害；被打到就整個據點反擊
  if (e.camp?.returning) return;
  if (e.camp) provokeCamp(ctx, e, o.sourceHeroId);
  const E = ELEMENT_STONE;
  // 元素石：只對物理技能有效，每顆 +5 傷害（可累加）
  const src = findHero(ctx.s, o.sourceHeroId);
  const phys = !!src && elementStoneApplies(src, o.skill);
  if (src) {
    // 裝備詞條（2026-12-06）：額外暴擊率（基礎 20% 沒暴擊的那 80% 裡再擲一次，合計＝20%＋詞條）
    if (!crit && src.critBonus > 0 && random(ctx.s) < src.critBonus / (1 - CRIT_CHANCE)) {
      crit = true;
      amount = Math.round(amount * CRIT_MULT);
    }
    // 物理／法術技能傷害、元素傷害（都含普攻；2026-12-06 使用者第二輪）
    // 看技能標籤（含裝備／天賦追加的），見 data/skill-tags.ts
    const bonus = skillDamageBonus(src, o.skill);
    if (bonus > 0) amount = Math.max(1, Math.round(amount * (1 + bonus)));
  }
  if (phys && src!.physBonus > 0) amount += src!.physBonus;
  // 敵人護甲（2026-12-07）：和英雄同一個公式
  if (e.armor > 0) amount = Math.max(1, Math.round((amount * ARMOR_K) / (ARMOR_K + e.armor)));
  // 凍結中再受到傷害（任何來源）：解凍，這一下 ×1.2
  let shattered = false;
  let shatterBonus = 0;
  if (e.frozenUntil > o.time) {
    const before = amount;
    amount = Math.round(amount * E.shatterMult);
    shatterBonus = amount - before;
    if (e.stunUntil <= e.frozenUntil) e.stunUntil = o.time;
    e.frozenUntil = 0;
    e.freezeReadyAt = o.time + E.freezeImmune;
    shattered = true;
    ctx.events.push({ type: 'shatter', time: o.time, enemyId: e.id, x: e.x, y: e.y });
  }
  // 結算統計：只算實際扣掉的生命（不含溢出）；碎裂多出來的那部分另外記在「冰原石・碎裂」
  if (src) {
    const eff = Math.min(amount, e.hp);
    const shatterEff = shatterBonus > 0 ? Math.round((eff * shatterBonus) / amount) : 0;
    addDealt(src, e, statSkillKey(o.skill), eff - shatterEff);
    if (shatterEff > 0) addDealt(src, e, 'shatter', shatterEff);
  }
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
  if (e.hp <= 0) {
    killEnemy(ctx, e, o.sourceHeroId, o.time);
    return;
  }
  if (!phys) return;
  // 索命箭期間元素效果被覆蓋（見 stoneEffectsOn）
  if (!stoneEffectsOn(src!, o.skill, o.time)) return;
  // 火原石：燃燒（不疊加，只刷新時間；每次傷害取最新施放者的攻擊力）
  if (src!.elemFire) {
    if (e.burnUntil <= o.time) e.burnNextAt = o.time + E.burnTick;
    e.burnUntil = o.time + E.burnDuration;
    e.burnDmg = Math.max(1, Math.round(src!.atk * E.burnAtkRatio));
    e.burnBy = src!.id;
  }
  // 冰原石：凍結（Boss 改成緩速）；剛被打碎的這一下不會馬上又凍住
  if (src!.elemIce && !shattered && o.time >= e.freezeReadyAt) {
    if (e.boss) {
      e.slowUntil = o.time + E.bossSlowDuration;
      e.freezeReadyAt = o.time + E.bossSlowDuration;
      ctx.events.push({ type: 'freeze', time: o.time, enemyId: e.id, until: e.slowUntil, slow: true });
    } else {
      e.frozenUntil = o.time + E.freezeDuration;
      e.freezeReadyAt = e.frozenUntil + E.freezeImmune;
      e.stunUntil = Math.max(e.stunUntil, e.frozenUntil);
      ctx.events.push({ type: 'freeze', time: o.time, enemyId: e.id, until: e.frozenUntil, slow: false });
    }
  }
}

/** 記一筆輸出傷害（Boss 與一般敵人分開；野怪算一般敵人） */
function addDealt(h: Hero, e: Enemy, key: string, amount: number): void {
  if (amount <= 0) return;
  const t = e.boss ? h.stats.dmgBoss : h.stats.dmgEnemy;
  t[key] = (t[key] ?? 0) + amount;
}

/** 每 tick 更新敵人身上的狀態：燃燒跳傷害、緩速 */
export function updateEnemyStatus(ctx: Ctx): void {
  const now = ctx.s.time;
  for (const e of ctx.s.enemies) {
    if (e.hp <= 0) continue;
    e.speed = e.speedBase * (now < e.slowUntil ? ELEMENT_STONE.bossSlowMult : 1);
    if (e.burnUntil > 0 && now >= e.burnNextAt && e.burnNextAt <= e.burnUntil + DT / 2) {
      e.burnNextAt += ELEMENT_STONE.burnTick;
      damageEnemy(ctx, e, e.burnDmg, false, { time: now, sourceHeroId: e.burnBy, skill: 'burn' });
    }
  }
}

function killEnemy(ctx: Ctx, e: Enemy, killerId: EntityId, time: number): void {
  const def = ENEMIES[e.kind];
  // 野區的菁英不吃一般菁英的獎勵（照野怪自己的數值）
  // 野怪：每級獎勵 +10%
  const lvMult = e.camp ? 1 + CAMP.perLevelReward * (e.camp.level - 1) : 1;
  const baseGold = e.elite && !e.camp ? ELITE.gold : def.gold * lvMult;
  const exp = e.elite && !e.camp ? ELITE.exp : Math.round(def.exp * lvMult);
  const killer = findHero(ctx.s, killerId);
  // 掉落金幣倍率（場外金幣決定）
  const gold = Math.round(baseGold * (killer?.goldMult ?? 1));
  if (killer) {
    killer.gold += gold;
    killer.goldEarned += gold;
    killer.exp += exp;
    killer.stats.expEarned += exp;
    killer.kills += 1;
    checkLevelUp(ctx, killer);
    // 野怪：本場掉寶機率 +10%
    // 2026-12-05 使用者：只有菁英（中間那隻）和野豬王給掉寶增益，跟班不給
    if (e.camp && (e.elite || e.kind === 'boarKing')) {
      killer.lootBonus += CAMP.lootPerKill;
      ctx.events.push({ type: 'campLoot', time, heroId: killer.id, bonus: killer.lootBonus });
    }
  }
  scheduleCampRespawn(ctx, e);
  ctx.events.push({
    type: 'enemyDeath', time, enemyId: e.id, kind: e.kind, x: e.x, y: e.y,
    gold, exp, killerId,
  });
  // 簡易掉寶（2026-12-06）：放在死亡事件之後，畫面先播死亡再噴裝備
  if (killer) rollLoot(ctx, e, killer, time);
}

/** from：傷害來源分類（結算的「自身承受傷害」用） */
export function damageHero(ctx: Ctx, h: Hero, raw: number, time: number, skill: string, from: DamageFrom = 'enemy'): void {
  if (!h.alive) return;
  // 祭司絕招・神聖祝福：無敵期間不受任何傷害
  if (time < h.invulnUntil) return;
  const guard = time < h.guardUntil ? 1 - h.guardReduce : 1;
  const amount = Math.max(1, Math.round((raw * guard * ARMOR_K) / (ARMOR_K + Math.max(0, h.armor))));
  h.stats.taken[from] += Math.min(amount, Math.max(0, h.hp));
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
    h.respawnAt = time + heroRespawnSeconds(h.level);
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
