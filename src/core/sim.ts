// 規則層入口：固定頻率 step()，輸入是指令，輸出是新狀態＋事件。
// 這個資料夾不 import 任何畫面程式（three.js / DOM），之後連線時可以原封不動搬到伺服器。

import { DT } from './constants';
import { HEROES } from './data/heroes';
import { MAP_ROYAL_CITY, type MapDef } from './data/map';
import { PREPARE_SECONDS, WAVES_CH1, type WaveDef } from './data/waves';
import type { Ctx } from './systems/combat';
import { updateEnemies } from './systems/enemies';
import { processScheduled, updateHeroes } from './systems/heroes';
import { updateProjectiles } from './systems/projectiles';
import { updateWaves } from './systems/waves';
import type { Command, GameEvent, GameState, Hero, HeroKind } from './types';

export interface PlayerSetup {
  id: number;
  hero: HeroKind;
}

export interface GameConfig {
  seed: number;
  players: PlayerSetup[];
  map?: MapDef;
  waves?: WaveDef[];
  statueHp?: number;
  /** 從第幾波開始（1 起算，測試用） */
  startWave?: number;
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

    for (const c of commands) applyCommand(s, c);

    s.tick += 1;
    s.time = s.tick * DT;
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

    const ctx: Ctx = { s, events };
    updateWaves(ctx, this.map, this.waves);
    processScheduled(ctx);
    updateHeroes(ctx, this.map);
    updateEnemies(ctx, this.map);
    updateProjectiles(ctx);
    s.enemies = s.enemies.filter((e) => e.hp > 0);
    return events;
  }
}

function applyCommand(s: GameState, c: Command): void {
  const p = s.players.find((pl) => pl.id === c.playerId);
  if (!p) return;
  if (c.type === 'move') {
    p.moveX = Math.max(-1, Math.min(1, c.dx));
    p.moveY = Math.max(-1, Math.min(1, c.dy));
  }
}

function createState(cfg: GameConfig, map: MapDef, waves: WaveDef[]): GameState {
  let nextId = 1;
  const statueHp = cfg.statueHp ?? 2500;
  const statue = { id: nextId++, x: 0, y: 0, radius: map.statueRadius, hp: statueHp, maxHp: statueHp };
  const heroes: Hero[] = [];
  const players = cfg.players.map((ps, i) => {
    const def = HEROES[ps.hero];
    const a = (i / Math.max(1, cfg.players.length)) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(a) * (map.statueRadius + 1.5);
    const y = Math.sin(a) * (map.statueRadius + 1.5);
    const hero: Hero = {
      id: nextId++, kind: ps.hero, playerId: ps.id, x, y, px: x, py: y,
      facing: 1, moving: false, hp: def.maxHp, maxHp: def.maxHp, atk: def.atk, speed: def.speed,
      radius: def.radius, alive: true, respawnAt: 0, attackReadyAt: 0, skillReadyAt: { fireArrow: 0 },
      casting: null, gold: 0, exp: 0, kills: 0,
    };
    heroes.push(hero);
    return { id: ps.id, heroId: hero.id, moveX: 0, moveY: 0 };
  });
  return {
    tick: 0, time: 0, seed: cfg.seed, rng: cfg.seed | 0, nextId,
    players, heroes, enemies: [], projectiles: [], scheduled: [], statue,
    wave: {
      index: Math.max(0, Math.min(waves.length, cfg.startWave ?? 1) - 1), total: waves.length, phase: 'prepare', phaseEndsAt: PREPARE_SECONDS,
      waveStartTime: 0, queue: [],
    },
  };
}
