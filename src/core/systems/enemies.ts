import { DT, ENEMY_AGGRO_RANGE, ENEMY_LEASH_RANGE, ENEMY_MARCH_HERO_RANGE, ENEMY_MARCH_MULT } from '../constants';
import { ELITE, ENEMIES, ENEMY_ARMOR, ENEMY_ATTACK_CD_MULT, HEXER_BOSS, armorHpComp, enemyDefense } from '../data/enemies';
import type { WaveDef } from '../data/waves';
import type { MapDef } from '../data/map';
import { dist } from '../math';
import { randRange } from '../rng';
import type { Enemy, EnemyKind, GameState, Hero, SpawnEntry, Summon } from '../types';
import { FIRE_MAGE } from '../data/heroes';
import { damageSummon, findTargetableSummon, nearestTargetableSummon } from './summons';
import { damageHero, damageStatue, findHero, rollDamage, type Ctx } from './combat';
import { clampArena, resolveObstacles } from './physics';
import { applyBleed, inSpringZone, keepOutOfSpring, newBossState, updateBossSkills } from './boss';
import { gateDetour, insideArena, insideWall } from '../data/map';
import { isOrcCaster, newOrcState, orcBossAttack, updateOrcBoss, updateOrcSummon, updateOrcWorld } from './boss-orc';

export function spawnEnemy(ctx: Ctx, map: MapDef, entry: SpawnEntry, wave?: WaveDef): void {
  const s = ctx.s;
  const { kind, gate } = entry;
  const def = ENEMIES[kind];
  const elite = !!entry.elite;
  const boss = !!entry.boss;
  // Boss 的數值不乘波次倍率：Boss 波照那一波的 Boss 表（waves.ts BOSS_WAVES_CH1）；測試召喚的 Boss 照 ENEMIES 舊數值
  const bw = boss && wave?.boss && wave.boss.kind === kind ? wave.boss : undefined;
  const hpMult = boss ? (bw ? bw.hp / def.maxHp : 1) : (wave?.hpMult ?? 1) * (elite ? ELITE.hp : 1);
  const atkMult = boss ? (bw ? bw.atk / def.atk : 1) : (wave?.atkMult ?? 1) * (elite ? ELITE.atk : 1);
  // 護甲：Boss／菁英／一般；生命上限乘護甲補償，沒破甲時難度不變
  const baseArmor = boss ? (bw?.armor ?? def.armor ?? ENEMY_ARMOR.boss) : elite ? Math.max(def.armor ?? 0, ELITE.armor) : (def.armor ?? ENEMY_ARMOR.normal);
  // 難度（2026-12-07）：生命上限、攻擊、護甲、魔法防禦同一倍率；護甲補償用基礎護甲算（難度加的防禦是真的變硬）。
  // 魔法防禦基礎值＝護甲，所以法術方也被同一個補償抵銷（見 data/enemies.ts enemyDefense）
  const dm = s.diff.enemyMult;
  const { armor, mdef } = enemyDefense(baseArmor, dm);
  const hp = Math.round(def.maxHp * hpMult * armorHpComp(baseArmor) * dm);
  const atk = Math.round(def.atk * atkMult * dm);
  // 從那一路城外的出生處出發（gate＝走哪一路）
  const lane = Math.max(0, Math.min(map.lanes.length - 1, gate));
  const sp = map.spawns[lane];
  const x = sp.x + randRange(s, -map.spawnSpread, map.spawnSpread);
  const y = sp.y + randRange(s, -map.spawnSpread, map.spawnSpread);
  const e = makeEnemy(s, kind, x, y, {
    armor, mdef, hp, maxHp: hp, atk, speed: def.speed * (boss ? 1 : randRange(s, 0.92, 1.08)),
    radius: def.radius * (elite ? ELITE.radius : 1),
    attackReadyAt: s.time + randRange(s, 0, 0.5),
    knockResist: elite ? Math.max(def.knockResist, ELITE.knockResist) : def.knockResist,
    stunResist: elite ? Math.max(def.stunResist, ELITE.stunResist) : def.stunResist,
    lane, elite, boss,
  });
  // 祖靈薩滿／咒幻師（2026-12-08）用自己的招式狀態；其他 Boss（獸人戰士）照舊
  if (boss && isOrcCaster(e)) e.orcState = newOrcState(s.time);
  else if (boss) e.bossState = newBossState(s.time);
  if (bw) e.bossReward = { gold: bw.gold, exp: bw.exp, loot: bw.loot, wave: s.wave.index };
  s.enemies.push(e);
  ctx.events.push({ type: 'enemySpawn', time: s.time, enemyId: e.id });
  if (boss) ctx.events.push({ type: 'bossSpawn', time: s.time, enemyId: e.id, name: def.name, final: !!entry.final });
}

/**
 * 建一隻敵人（共用的預設欄位）。over 蓋掉預設值；Boss 召喚物（幽魂狼、血魄圖騰）、魂靈復甦也用這個（2026-12-08）
 */
export function makeEnemy(s: GameState, kind: EnemyKind, x: number, y: number, over: Partial<Enemy>): Enemy {
  const def = ENEMIES[kind];
  const e: Enemy = {
    id: s.nextId++, kind, armor: 0, mdef: 0, x, y, px: x, py: y,
    facing: x > 0 ? -1 : 1, moving: true,
    hp: def.maxHp, maxHp: def.maxHp, atk: def.atk, speed: def.speed,
    radius: def.radius, range: def.range, attackCd: def.attackCd * ENEMY_ATTACK_CD_MULT,
    attackReadyAt: s.time,
    knockResist: def.knockResist, stunResist: def.stunResist,
    stunUntil: 0, kvx: 0, kvy: 0,
    targetHeroId: null, targetSummonId: null, inside: false, sprinting: false, lane: 0, wp: 0, attackAnimUntil: 0, tauntUntil: 0, tauntBy: 0,
    elite: false, boss: false, baseAtk: def.atk, spinReadyAt: s.time + 4, spinUntil: 0, spinTickAt: 0,
    speedBase: 0, burnUntil: 0, burnNextAt: 0, burnDmg: 0, burnBy: 0, mburnUntil: 0, mburnNextAt: 0, mburnDmg: 0, mburnStacks: 0, mburnBy: 0, brkStacks: 0, brkUntil: 0, brkPer: 0, brkMax: 0, brkCrush: false, brkBy: 0, frozenUntil: 0, freezeReadyAt: 0, shatterBonus: 0, hmStacks: 0, hmUntil: 0, hmPer: 0, hmMax: 0, hmBy: 0, judgeReadyAt: 0, gazeUntil: 0, gazeBy: 0, knockedUntil: 0, knockedBy: 0, markUntil: 0, markBy: 0, slowUntil: 0, zoneSlow: 0, zoneSlowUntil: 0,
    ...over,
  };
  e.baseAtk = e.atk;
  e.speedBase = e.speed;
  return e;
}

function nearestAliveHero(heroes: Hero[], x: number, y: number, range: number): Hero | undefined {
  let best: Hero | undefined;
  let bestD = range;
  for (const h of heroes) {
    if (!h.alive) continue;
    const d = dist(x, y, h.x, h.y);
    if (d <= bestD) {
      bestD = d;
      best = h;
    }
  }
  return best;
}

export function updateEnemies(ctx: Ctx, map: MapDef): void {
  const s = ctx.s;
  const now = s.time;
  const st = s.statue;
  // 祖靈薩滿／咒幻師：延遲落地的攻擊、護盾到期、連結斷線、狂熱扣血（2026-12-08）
  updateOrcWorld(ctx);

  for (const e of s.enemies) {
    if (e.hp <= 0) continue;
    // 野區野怪另外處理（camps.ts）
    if (e.camp) continue;
    e.sprinting = false;

    // 擊退：速度逐 tick 衰減
    if (e.kvx !== 0 || e.kvy !== 0) {
      e.x += e.kvx * DT;
      e.y += e.kvy * DT;
      e.kvx *= 0.7;
      e.kvy *= 0.7;
      if (Math.hypot(e.kvx, e.kvy) < 0.05) e.kvx = e.kvy = 0;
    }
    if (now < e.stunUntil) {
      e.moving = false;
      continue;
    }
    // Boss 召喚物（幽魂狼、血魄圖騰）有自己的行為
    if (e.bossSummon) {
      updateOrcSummon(ctx, e, map);
      continue;
    }
    if (e.boss && (e.orcState ? updateOrcBoss(ctx, e, map) : updateBossSkills(ctx, e, map))) {
      keepOutOfSpring(map, e);
      continue;
    }

    // 選目標：英雄靠近就轉打英雄，追太遠就放棄回頭打神像
    // 被嘲諷時只追打嘲諷者（不受放棄距離限制）
    const taunter = now < e.tauntUntil ? findHero(s, e.tauntBy) : undefined;
    let hero: Hero | undefined = taunter?.alive ? taunter : e.targetHeroId !== null ? findHero(s, e.targetHeroId) : undefined;
    // Boss 是敵方英雄：不會放棄追擊，而且全場找英雄單挑；英雄都倒下才去打女神
    if (hero && hero !== taunter && (!hero.alive || (!e.boss && dist(e.x, e.y, hero.x, hero.y) > ENEMY_LEASH_RANGE))) hero = undefined;
    // Boss 遠離溫泉（2026-12-04 使用者）：躲進溫泉的英雄 Boss 不追（嘲諷也一樣）
    if (e.boss && hero && inSpringZone(map, hero.x, hero.y)) hero = undefined;
    if (!hero && (e.inside || e.boss)) {
      hero = e.boss
        ? nearestAliveHero(s.heroes.filter((h) => !inSpringZone(map, h.x, h.y)), e.x, e.y, 999)
        : nearestAliveHero(s.heroes, e.x, e.y, ENEMY_AGGRO_RANGE);
    }
    // 目標優先順序（2026-12-04 使用者定）：召喚物（非英雄角色）> 英雄 > 女神；被嘲諷時例外，只打嘲諷者
    let summon: Summon | undefined;
    if (!(taunter?.alive)) {
      summon = findTargetableSummon(ctx, e.targetSummonId);
      if (summon && !e.boss && dist(e.x, e.y, summon.x, summon.y) > ENEMY_LEASH_RANGE) summon = undefined;
      if (!summon && (e.inside || e.boss)) summon = nearestTargetableSummon(ctx, e.x, e.y, e.boss ? 999 : ENEMY_AGGRO_RANGE);
      if (e.boss && summon && inSpringZone(map, summon.x, summon.y)) summon = undefined;
    }
    e.targetSummonId = summon ? summon.id : null;
    if (summon) hero = undefined;
    else e.targetHeroId = hero ? hero.id : null;

    // 沒有英雄目標時沿著自己那一路走：先走完路徑點，最後才走向女神
    const wp = hero || summon ? null : nextWaypoint(map, e);
    if (wp) {
      const d = dist(e.x, e.y, wp.x, wp.y);
      if (Math.abs(wp.x - e.x) > 0.05) e.facing = wp.x > e.x ? 1 : -1;
      const step = Math.min(e.speed * marchMult(ctx, map, e) * DT, d);
      e.x += ((wp.x - e.x) / (d || 1)) * step;
      e.y += ((wp.y - e.y) / (d || 1)) * step;
      e.moving = true;
      continue;
    }
    const tgt = summon ? { x: summon.x, y: summon.y, radius: FIRE_MAGE.phoenix.radius } : hero ?? st;
    const tx = tgt.x;
    const ty = tgt.y;
    const tr = tgt.radius;
    // 追的英雄在城牆另一側：先走到最近的城門
    const via = gateDetour(map, e.x, e.y, tx, ty, false); // 敵人只走三個城門（小門要不要給敵人走待使用者決定）
    if (via) {
      const dv = dist(e.x, e.y, via.x, via.y) || 1;
      if (Math.abs(via.x - e.x) > 0.05) e.facing = via.x > e.x ? 1 : -1;
      e.x += ((via.x - e.x) / dv) * Math.min(e.speed * DT, dv);
      e.y += ((via.y - e.y) / dv) * Math.min(e.speed * DT, dv);
      e.moving = true;
      continue;
    }
    const d = dist(e.x, e.y, tx, ty);
    const gap = d - e.radius - tr;

    if (Math.abs(tx - e.x) > 0.05) e.facing = tx > e.x ? 1 : -1;

    if (gap > e.range) {
      const step = Math.min(e.speed * (hero || summon ? 1 : marchMult(ctx, map, e)) * DT, gap - e.range * 0.8);
      e.x += ((tx - e.x) / d) * step;
      e.y += ((ty - e.y) / d) * step;
      e.moving = true;
    } else {
      e.moving = false;
      if (now >= e.attackReadyAt) attack(ctx, e, hero, summon);
    }
  }

  separate(ctx, map);
  // 血魄圖騰插在地上，不會被推走
  for (const e of s.enemies) if (e.bossSummon?.kind === 'totem') {
    e.x = e.bossSummon.ax;
    e.y = e.bossSummon.ay;
  }
  // Boss 遠離溫泉：所有移動（追人、行軍、被推擠）之後都推回禁區外
  for (const e of s.enemies) if (e.boss && e.hp > 0) keepOutOfSpring(map, e);
}

/** 被動「行軍衝刺」：附近沒有英雄、而且在城牆外時加速 */
function marchMult(ctx: Ctx, map: MapDef, e: Enemy): number {
  const sprint = !insideWall(map, e.x, e.y) && !nearestAliveHero(ctx.s.heroes, e.x, e.y, ENEMY_MARCH_HERO_RANGE);
  e.sprinting = sprint;
  return sprint ? ENEMY_MARCH_MULT : 1;
}

/** 路徑點到達判定距離 */
const WP_REACH = 1.6;

function distToSegment(x: number, y: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}

/** 敵人目前要走向的路徑點；路徑走完（該打女神了）回傳 null */
function nextWaypoint(map: MapDef, e: Enemy): { x: number; y: number } | null {
  const pts = map.lanes[e.lane];
  while (e.wp < pts.length) {
    const p = pts[e.wp];
    if (dist(e.x, e.y, p.x, p.y) <= WP_REACH) {
      e.wp++;
      continue;
    }
    // 追完英雄回來時，如果已經走過這個點（離下一個點比較近），就直接往下一個點走。
    // 2026-12-04 修正：還在「上一點→這一點」的路上時不跳（中路 S 彎正常行軍時也會比較近，會切過草地）
    const n = e.wp + 1 < pts.length ? pts[e.wp + 1] : map.statue;
    const prev = e.wp > 0 ? pts[e.wp - 1] : map.spawns[e.lane];
    const onRoad = distToSegment(e.x, e.y, prev.x, prev.y, p.x, p.y) <= map.laneWidth * 0.6;
    if (e.wp > 0 && !onRoad && dist(e.x, e.y, n.x, n.y) < dist(p.x, p.y, n.x, n.y)) {
      e.wp++;
      continue;
    }
    return p;
  }
  return null;
}

function attack(ctx: Ctx, e: Enemy, hero: Hero | undefined, summon?: Summon): void {
  const s = ctx.s;
  const now = s.time;
  const def = ENEMIES[e.kind];
  // 祖靈薩滿／咒幻師的普攻（預警小圈、夜影狼爪）另外處理
  if (e.orcState && orcBossAttack(ctx, e, hero, summon)) return;
  // 咒幻師「熱血狂熱」：攻速 +30%
  e.attackReadyAt = now + e.attackCd / (now < (e.frenzyUntil ?? 0) ? 1 + HEXER_BOSS.frenzyBonus : 1);
  e.attackAnimUntil = now + 0.25;
  if (def.ranged) {
    const tx = summon ? summon.x : hero ? hero.x : s.statue.x;
    const ty = summon ? summon.y : hero ? hero.y : s.statue.y;
    const dx = tx - e.x;
    const dy = ty - e.y;
    const len = Math.hypot(dx, dy) || 1;
    const sp = def.projectileSpeed ?? 10;
    s.projectiles.push({
      id: s.nextId++, kind: 'axe', team: 'enemy', ownerId: e.id, targetId: summon ? summon.id : hero ? hero.id : 0,
      x: e.x, y: e.y, px: e.x, py: e.y, speed: sp, vx: (dx / len) * sp, vy: (dy / len) * sp,
      damageMult: 1, baseAtk: e.atk, splash: 0, expireAt: now + 2,
    });
    return;
  }
  const tx = summon ? summon.x : hero ? hero.x : s.statue.x;
  const ty = summon ? summon.y : hero ? hero.y : s.statue.y;
  ctx.events.push({ type: 'meleeSwing', time: now, enemyId: e.id, tx, ty });
  const { amount } = rollDamage(ctx, e.atk, 1, false);
  if (summon) damageSummon(ctx, summon, amount, e.kind);
  else if (hero) {
    // 一般攻擊：可以被閃避（屬性點・敏捷）；躲掉就不會流血
    const hit = damageHero(ctx, hero, amount, now, e.kind, e.boss ? 'boss' : 'enemy', { basic: true, attacker: e });
    // Boss 獸人戰士：普攻附加流血（其他 Boss 沒有）
    if (e.boss && hit && e.kind === 'orcBerserker') applyBleed(ctx, e, hero);
  } else damageStatue(ctx, amount, now, e.kind);
}

/** 敵人彼此推開、不穿過英雄、繞過柱子，進城後不會再走出城牆 */
function separate(ctx: Ctx, map: MapDef): void {
  const s = ctx.s;
  const list = s.enemies.filter((e) => e.hp > 0);
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const min = a.radius + b.radius;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2) || 0.001;
      const push = (min - d) * 0.5;
      // 重的被推得少
      const wa = 1 - a.knockResist * 0.6;
      const wb = 1 - b.knockResist * 0.6;
      const nx = dx / d;
      const ny = dy / d;
      a.x -= nx * push * wa;
      a.y -= ny * push * wa;
      b.x += nx * push * wb;
      b.y += ny * push * wb;
    }
  }
  for (const e of list) {
    for (const h of s.heroes) {
      if (!h.alive) continue;
      const dx = e.x - h.x;
      const dy = e.y - h.y;
      const min = e.radius + h.radius;
      const d = Math.hypot(dx, dy);
      if (d < min && d > 1e-4) {
        e.x = h.x + (dx / d) * min;
        e.y = h.y + (dy / d) * min;
      }
    }
    resolveObstacles(s, map, e, e.radius, e.id % 2 === 0 ? 0.08 : -0.08);
    if (!e.inside && insideArena(map, e.x, e.y, 1)) e.inside = true;
    if (e.inside) clampArena(map, e, e.radius);
  }
}
