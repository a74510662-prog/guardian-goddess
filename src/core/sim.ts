// 規則層入口：固定頻率 step()，輸入是指令，輸出是新狀態＋事件。
// 這個資料夾不 import 任何畫面程式（three.js / DOM），之後連線時可以原封不動搬到伺服器。

import { DT, GUARDIAN } from './constants';
import { HERO_SKILLS, HEROES } from './data/heroes';
import { INVENTORY_SIZE } from './data/items';
import { MAP_ROYAL_CITY, type MapDef } from './data/map';
import { PREPARE_SECONDS, WAVES_CH1, type WaveDef } from './data/waves';
import { updateEnemyStatus, type Ctx } from './systems/combat';
import { updateEnemies } from './systems/enemies';
import { updateCamps } from './systems/camps';
import { updateGuardian } from './systems/guardian';
import { processScheduled, updateHeroes } from './systems/heroes';
import { updateProjectiles } from './systems/projectiles';
import { applyTradeCommand, recomputeStats } from './systems/trade';
import { updateWaves } from './systems/waves';
import { updateZones } from './systems/zones';
import { updateSummons } from './systems/summons';
import type { Command, GameEvent, GameState, Hero, HeroKind, ItemStack } from './types';
import { talentAddedTags } from './systems/talents';
import { sanitizeAttrs, type Attrs } from './data/attributes';
import { diffEffects } from './data/difficulty';
import { OUTER_MAX_LEVEL } from './data/outer-level';
import { updateEnvHazards } from './systems/env-hazard';

export interface PlayerSetup {
  id: number;
  hero: HeroKind;
  /** 場內起始金錢（2026-12-05 起每場從 0 開始） */
  gold?: number;
  /** 掉落金幣倍率（由場外金幣算） */
  goldMult?: number;
  items?: (ItemStack | null)[];
  /** 臨時包包（放著不生效；遊戲本體每場從空的開始，場外倉庫不帶進關卡） */
  bag?: ItemStack[];
  /** 屬性點（2026-12-07，轉生素質；不填＝全 0） */
  attrs?: Partial<Attrs>;
  /** 天賦有效配點（2026-12-07，systems/talents.ts effectiveTalents；不填＝沒有天賦） */
  talents?: Record<string, Record<string, number>>;
  /** 場外等級 1～50（2026-12-08；不填＝1 級，沒有加成）：進關卡時有這個等級的素質，關卡內等級仍從 1 開始 */
  outerLevel?: number;
  /** 副職專精天賦（2026-12-08）：借來的副職技能代號 → 固定等級（systems/talents.ts borrowedSkills；不填＝沒借） */
  borrowed?: Record<string, number>;
}

export interface GameConfig {
  seed: number;
  players: PlayerSetup[];
  map?: MapDef;
  waves?: WaveDef[];
  statueHp?: number;
  /** 從第幾波開始（1 起算，測試用） */
  startWave?: number;
  /** 難度階數 1～30（2026-12-07，data/difficulty.ts；不填＝普通 1） */
  difficulty?: number;
}

export class Simulation {
  state: GameState;
  readonly map: MapDef;
  readonly waves: WaveDef[];

  constructor(cfg: GameConfig) {
    this.map = cfg.map ?? MAP_ROYAL_CITY;
    this.waves = cfg.waves ?? WAVES_CH1;
    this.state = createState(cfg, this.map, this.waves);
  }

  /** 推進一個 tick。commands 是這個 tick 收到的所有玩家指令 */
  step(commands: Command[]): GameEvent[] {
    const s = this.state;
    const events: GameEvent[] = [];
    if (s.wave.phase === 'victory' || s.wave.phase === 'defeat') return events;

    s.tick += 1;
    s.time = s.tick * DT;
    const ctx: Ctx = { s, events };
    for (const c of commands) {
      if (c.type === 'move') applyMove(s, c);
      else applyTradeCommand(ctx, this.map, c);
    }

    for (const h of s.heroes) {
      h.px = h.x;
      h.py = h.y;
    }
    for (const e of s.enemies) {
      e.px = e.x;
      e.py = e.y;
    }
    for (const p of s.projectiles) {
      p.px = p.x;
      p.py = p.y;
    }
    for (const z of s.zones) {
      z.px = z.x;
      z.py = z.y;
    }
    for (const m of s.summons) {
      m.px = m.x;
      m.py = m.y;
    }

    updateWaves(ctx, this.map, this.waves);
    processScheduled(ctx);
    updateHeroes(ctx, this.map);
    updateGuardian(ctx);
    updateEnemyStatus(ctx);
    updateEnemies(ctx, this.map);
    updateCamps(ctx, this.map);
    updateProjectiles(ctx);
    updateZones(ctx);
    updateSummons(ctx);
    updateEnvHazards(ctx);
    s.enemies = s.enemies.filter((e) => e.hp > 0);
    return events;
  }
}

function applyMove(s: GameState, c: Extract<Command, { type: 'move' }>): void {
  const p = s.players.find((pl) => pl.id === c.playerId);
  if (!p) return;
  p.moveX = Math.max(-1, Math.min(1, c.dx));
  p.moveY = Math.max(-1, Math.min(1, c.dy));
}

/** 只收別的職業的技能（自己的技能不能借；不認得的代號丟掉） */
function borrowedFor(ps: PlayerSetup): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, lv] of Object.entries(ps.borrowed ?? {})) {
    const owner = (Object.keys(HERO_SKILLS) as HeroKind[]).find((hk) => HERO_SKILLS[hk].some((sk) => sk.key === k && !sk.unlockLevel));
    if (!owner || owner === ps.hero || !(lv > 0)) continue;
    out[k] = Math.floor(lv);
  }
  return out;
}

function createState(cfg: GameConfig, map: MapDef, waves: WaveDef[]): GameState {
  let nextId = 1;
  const statueHp = cfg.statueHp ?? GUARDIAN.maxHp;
  const statue = {
    id: nextId++, x: map.statue.x, y: map.statue.y, radius: map.statueRadius, hp: statueHp, maxHp: statueHp,
    atk: GUARDIAN.atk, range: GUARDIAN.range, attackInterval: GUARDIAN.attackInterval, attackReadyAt: 2,
    regenLevel: 1, regenAt: GUARDIAN.regen.interval,
  };
  const heroes: Hero[] = [];
  const players = cfg.players.map((ps, i) => {
    const def = HEROES[ps.hero];
    const a = (i / Math.max(1, cfg.players.length)) * Math.PI * 2 + Math.PI / 2;
    // 從溫泉出發
    const x = map.spring.x + Math.cos(a) * 1.2;
    const y = map.spring.y + Math.sin(a) * 1.2;
    const hero: Hero = {
      id: nextId++, kind: ps.hero, playerId: ps.id, x, y, px: x, py: y,
      facing: 1, moving: false, hp: def.maxHp, maxHp: def.maxHp, atk: def.atk, speed: def.speed,
      radius: def.radius, alive: true, respawnAt: 0, attackReadyAt: 0, skillReadyAt: {},
      autoCast: {}, castQueue: null, castQueueUntil: 0,
      casting: null, gold: Math.max(0, ps.gold ?? 0), exp: 0, kills: 0,
      items: Array.from({ length: INVENTORY_SIZE }, (_, i) => (ps.items?.[i] ? { ...ps.items[i]!, affixes: ps.items[i]!.affixes?.map((a) => ({ ...a })) } : null)),
      bag: (ps.bag ?? []).map((b) => ({ ...b })),
      regen: 0, cdr: 0, armor: 0, blessUntil: 0, goddessReadyAt: { repair: 0, bless: 0 }, goldEarned: 0, goldMult: Math.max(1, ps.goldMult ?? 1), swingCount: 0, springAcc: 0, springNextAt: 0, charge: null, spinUntil: 0, spinTickAt: 0, spinTicks: 0, spinOn: false, guardUntil: 0, guardReduce: 0, guardOn: false, lethalStacks: 0, shieldHp: 0, shieldUntil: 0, oathUntil: 0, windGuardUntil: 0, windGuardPct: 0, lingerAmt: 0, lingerUntil: 0, lingerNextAt: 0, lingerBy: 0, sancBy: 0, sancUntil: 0, sancInspire: 0, sancWings: 0, sancWingsR: 0, killerUntil: 0, rollEndAt: -99, frenzyExt: 0, killDashUntil: 0, guardAbsorb: 0, wrathFlat: 0, echoUntil: 0, formationUntil: 0, neverFallAt: 0, stunUntil: 0, bleedStacks: 0, bleedUntil: 0, bleedNextAt: 0, bleedDmg: 0, hasteUntil: 0, furyUntil: 0,
      level: 1, outerLevel: Math.max(1, Math.min(OUTER_MAX_LEVEL, Math.floor(ps.outerLevel ?? 1) || 1)), skillPoints: 0, skillLvBonus: 0, borrowed: borrowedFor(ps),
      skillLevels: Object.fromEntries(HERO_SKILLS[ps.hero].map((sk) => [sk.key, sk.startLevel])),
      castTx: null, castTy: null, physBonus: 0, elemFire: false, elemIce: false,
      frenzyUntil: 0, frenzyBonus: 0, deathMarkUntil: 0, roll: null, lootBonus: 0, invulnUntil: 0,
      critBonus: 0, atkSpeed: 0, physDmg: 0, spellDmg: 0, elemDmg: { fire: 0, holy: 0 }, areaMult: 1, projExtra: 0, targetExtra: 0, timesExtra: 0, summonExtra: 0, extraSkillTags: { item: {}, talent: talentAddedTags(ps.talents ?? {}) },
      talents: Object.fromEntries(Object.entries(ps.talents ?? {}).map(([k, v]) => [k, { ...v }])), talentCount: {},
      attrs: sanitizeAttrs(ps.attrs),
      physAtk: 0, spellAtk: 0, rangedAtk: 0, skillDmg: 0, dodge: 0, evade: 0, statusResist: 0, mdef: 0, procBonus: 0,
      stats: { expEarned: 0, dmgEnemy: {}, dmgBoss: {}, taken: { enemy: 0, boss: 0, camp: 0 }, heal: {}, healDone: {} },
    };
    heroes.push(hero);
    return { id: ps.id, heroId: hero.id, moveX: 0, moveY: 0 };
  });
  const state: GameState = {
    tick: 0, time: 0, seed: cfg.seed, rng: cfg.seed | 0, nextId,
    players, heroes, enemies: [], projectiles: [], zones: [], summons: [], scheduled: [], statue,
    wave: {
      index: Math.max(0, Math.min(waves.length, cfg.startWave ?? 1) - 1), total: waves.length, phase: 'prepare', phaseEndsAt: PREPARE_SECONDS,
      waveStartTime: 0, queue: [],
    },
    campsReady: false, campRespawns: [],
    diff: diffEffects(cfg.difficulty ?? 1),
    hazard: { nextAt: 0, strikes: [] },
  };
  // 套用裝備數值，並以滿血開場
  const ctx: Ctx = { s: state, events: [] };
  for (const h of state.heroes) {
    recomputeStats(ctx, h);
    h.hp = h.maxHp;
  }
  return state;
}
