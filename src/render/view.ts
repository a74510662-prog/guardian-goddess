// 畫面層：讀規則層狀態做補幀，依事件的精確時間播放特效。
// 只「讀」狀態，絕不修改規則層的資料。
import { onSettings, settings, type Quality } from '../settings';
import { fadeWithSetting } from './fx-settings';
import * as THREE from 'three';
import type { SpriteKey } from '../assets/manifest';
import { DT } from '../core/constants';
import { smoothAnim } from '../core/data/anim-feel';
import { FIRE_MAGE, KNIGHT_LEON } from '../core/data/heroes';
import type { Simulation } from '../core/sim';
import { SHOP_NAMES } from '../core/data/items';
import type { Enemy, EnemyKind, GameEvent, GameState, Hero, HeroKind, ShopId } from '../core/types';
import { HEXER_BOSS } from '../core/data/enemies';
import { BillboardUnit, type UnitAnim } from './billboard';
import { FogOfWar } from './fog';
import { SpringScene } from './spring';
import { Decal, FireArrowStreak, FlowRibbon, GlowBurst, GroundSheetFx, LightPool, LiquidStream, MagicCircle, SheetFx, WarnLine, WarnSector, WarnZone, type Effect } from './fx';
import { FX, HAZARD_FISSURE, itemIcon } from '../assets/manifest';
import { Overlay } from './overlay';
import { ParticleSystem } from './particles';
import { glowTexture, magicCircleTexture, scorchTexture, shadowTexture } from './textures';
import { buildWorld, type WorldRefs } from './world';
import { ForestScene } from './forest';
import { PosternScene, posternGround } from './postern';

export type PickTarget = 'goddess' | ShopId | null;

const NPC_SPRITE: Record<ShopId, SpriteKey> = { item: 'npcItem', weapon: 'npcWeapon', armor: 'npcArmor', accessory: 'npcAccessory' };

const CAMERA_PITCH = (36 * Math.PI) / 180;
const CAMERA_FOV = 40;
const BASE_DISTANCE = 20; // 2026-12-03 使用者：視角不要拉太遠（原 24）

/** 祭司（批次017）的特效貼圖：祭司出場時先載入 */
const PRIEST_FX = ['priestBolt', 'priestBoltHit', 'holyBeamCast', 'holyBeamRain', 'smiteFall', 'smiteImpact', 'healWindFlow',
  'healWindCast', 'healWindSplash', 'sanctuaryDescend', 'sanctuaryEnd', 'sanctuaryWings', 'sanctuaryDome'] as const;
import { HeroModel, loadModel, type ModelAnim } from './hero-model';
import { HERO_MODELS, type HeroModelKey } from '../assets/manifest';
const SPRITE_OF_HERO: Record<HeroKind, SpriteKey> = { fireMage: 'fireMagePainted', knightLeon: 'knightLeon', archer: 'archer', priest: 'priest' };
/** 各英雄目前使用的外觀圖（純外觀，由主程式依存檔設定） */
export const heroSpriteOverride: Partial<Record<HeroKind, SpriteKey>> = {};
/** 英雄外觀的 3D 模型（2026-12-08；main.ts applySkin 設定，沒有＝用 2D 圖） */
export const heroModelOverride: Partial<Record<HeroKind, HeroModelKey | undefined>> = {};
/** 英雄外觀的動作圖（走路、攻擊、施法） */
export const heroAnimOverride: Partial<Record<HeroKind, Partial<Record<UnitAnim, SpriteKey | undefined>>>> = {};

/** 動作長度（秒） */
const ACT_DUR = { attack: 0.32, cast: 0.42 };
/** 女神施法動作長度（秒） */
const STATUE_CAST_DUR = 0.5;
/** 祖靈薩滿／咒幻師各招的預警顏色（2026-12-08） */
const ORC_WARN_COLOR: Record<string, number> = {
  soulFire: 0x5ab8ff, tide: 0x40ff80, link: 0x50e890, totem: 0xff3030, revive: 0xa080ff,
  hexBolt: 0x70ff40, curse: 0x30c050, frenzy: 0xff3a1a, shift: 0x30a060, claw: 0xff3a1a, pounce: 0xb050ff, howl: 0x9a50ff, burst: 0x70ff50,
};
const SPRITE_OF_ENEMY: Record<EnemyKind, SpriteKey> = {
  orcGrunt: 'orcGrunt',
  orcAxe: 'orcAxe',
  earthElemental: 'earthElemental',
  // Boss 獸人戰士（批次006 定稿）
  orcBerserker: 'orcWarrior',
  crystalBoar: 'crystalBoar',
  mossWolf: 'mossWolf',
  boarKing: 'boarKing',
  // 第 10／15 波 Boss（2026-12-08；批次029 動作圖）
  orcShaman: 'orcShaman',
  orcHexer: 'orcHexer',
  // 敵方幽魂狼：暫代＝苔狼染暗綠半透明；血魄圖騰：暫代單張
  ghostWolf: 'mossWolf',
  bloodTotem: 'bloodTotem',
};
/** 怪物的動作圖（走路、攻擊） */
const ENEMY_ANIMS: Record<EnemyKind, Partial<Record<UnitAnim, SpriteKey>>> = {
  // 倒地 death：批次027 ORC-M01-A2（2026-12-08，取代程式傾倒淡出）
  orcGrunt: { walk: 'orcGruntWalk', attack: 'orcGruntAttack', death: 'orcGruntDeath', walkBack: 'orcGruntBackWalk', idleBack: 'orcGruntBackIdle' },
  orcAxe: { walk: 'orcAxeWalk', attack: 'orcAxeAttack', death: 'orcAxeDeath', walkBack: 'orcAxeBackWalk', idleBack: 'orcAxeBackIdle' },
  earthElemental: { walk: 'earthElementalWalk', attack: 'earthElementalAttack', death: 'earthElementalDeath', walkBack: 'earthElementalBackWalk', idleBack: 'earthElementalBackIdle' },
  orcBerserker: {
    walk: 'orcWarriorRun', attack: 'orcWarriorAttack', throw: 'orcWarriorThrow', chain: 'orcWarriorChain',
    walkBack: 'orcWarriorBackWalk', idleBack: 'orcWarriorBackIdle',
    jump: 'orcWarriorJump', spin: 'orcWarriorSpin', pickup: 'orcWarriorPickup', death: 'orcWarriorDeath',
  },
  crystalBoar: { walk: 'crystalBoarWalk', attack: 'crystalBoarAttack', death: 'crystalBoarDeath', walkBack: 'crystalBoarBackWalk', idleBack: 'crystalBoarBackIdle' },
  mossWolf: { walk: 'mossWolfWalk', attack: 'mossWolfAttack', death: 'mossWolfDeath', walkBack: 'mossWolfBackWalk', idleBack: 'mossWolfBackIdle' },
  boarKing: { walk: 'boarKingWalk', attack: 'boarKingAttack', death: 'boarKingDeath', walkBack: 'boarKingBackWalk', idleBack: 'boarKingBackIdle' },
  // 祖靈薩滿／咒幻師（批次029）：招式動作 tide／link／totem／revive／frenzy／shift 由 poseOrcBoss 依出招預警播放
  orcShaman: {
    walk: 'orcShamanWalk', attack: 'orcShamanAttack', death: 'orcShamanDeath', walkBack: 'orcShamanBackWalk', idleBack: 'orcShamanBackIdle',
    tide: 'orcShamanTide', link: 'orcShamanLink', totem: 'orcShamanTotem', revive: 'orcShamanRevive',
  },
  orcHexer: {
    walk: 'orcHexerWalk', attack: 'orcHexerAttack', death: 'orcHexerDeath', walkBack: 'orcHexerBackWalk', idleBack: 'orcHexerBackIdle',
    frenzy: 'orcHexerFrenzy', shift: 'orcHexerShift',
  },
  ghostWolf: { walk: 'mossWolfWalk', attack: 'mossWolfAttack', walkBack: 'mossWolfBackWalk', idleBack: 'mossWolfBackIdle' },
  bloodTotem: {},
};
/** 咒幻師變成夜影狼後整組動作換掉（批次029 ORC-H03-W1-A1～A2）；月嚎用倒地第 1 格（仰頭長嚎） */
const WOLF_ANIMS: Partial<Record<UnitAnim, SpriteKey>> = {
  idle: 'orcWolfIdle', walk: 'orcWolfRun', attack: 'orcWolfClaw', death: 'orcWolfDeath',
  walkBack: 'orcWolfBackRun', idleBack: 'orcWolfBackIdle', howl: 'orcWolfDeath',
};
/** 祖靈薩滿／咒幻師：哪些招式預警時播自己的動作圖（其餘招式照舊播普攻動作）；hold＝出手後停在最後一格多久 */
const ORC_SKILL_ANIM: Record<string, { anim: UnitAnim; hold: number }> = {
  tide: { anim: 'tide', hold: 0.3 }, link: { anim: 'link', hold: 0.3 }, totem: { anim: 'totem', hold: 0.25 },
  revive: { anim: 'revive', hold: 0.4 }, frenzy: { anim: 'frenzy', hold: 0.3 }, shift: { anim: 'shift', hold: 0 },
  howl: { anim: 'howl', hold: 0.3 },
};
/** 待機呼吸循環：每格秒數 */
const IDLE_FRAME_SEC = 0.4;
/** 英雄倒下後幾秒換成墓碑（先讓倒地姿勢播一下） */
const TOMB_DELAY = 0.9;
/** 有倒地動作圖的英雄：6 格 × 0.14 秒播完後再躺約 0.5 秒 */
const TOMB_DELAY_SHEET = 1.35;

interface UnitVis {
  unit: BillboardUnit;
  pos: THREE.Vector3;
  flashUntil: number;
  /** 正在做的動作（攻擊／施法）；null＝沒有 */
  act: 'attack' | 'cast' | 'roll' | 'ult' | null;
  /** 身上的狀態特效（燃燒、凍結）：名稱 → 面向鏡頭的貼片 */
  status?: Record<string, THREE.Sprite>;
  actStart: number;
  actDur: number;
  /** 攻擊方向（地面座標，已正規化） */
  actX: number;
  actZ: number;
  bob: number;
  /** 待機動畫的起始相位（讓一群怪不要同步呼吸） */
  idlePhase: number;
  stunUntil: number;
  deadAt: number; // -1 = 活著
  /** 一般小怪（非 Boss、非野怪）：倒地 4 格播得快（2026-12-08 批次027） */
  smallDeath?: boolean;
  /** 咒幻師已換成夜影狼整組動作（批次029） */
  wolfForm?: boolean;
  /** 英雄 3D 模型外觀（載入完成後才有；null＝載入失敗，繼續用 2D 圖） */
  model?: HeroModel | null;
  /** 從規則層消失、但還沒收到死亡事件的時間（-1 = 沒有消失） */
  missingSince: number;
  isHero: boolean;
  tint: THREE.Color;
  /** 平常的染色（菁英、Boss 用）；受擊、死亡會暫時改 tint */
  baseTint: THREE.Color;
  /** 整體縮放（菁英、Boss 比較大） */
  scale: number;
  /** 背對鏡頭（往畫面上方走）：有背面圖時顯示背面（2026-12-04 使用者；批次010） */
  back?: boolean;
  lastX?: number;
  lastZ?: number;
  /** 最後面向的地圖方向（左右翻轉依「目前視角」換算成畫面左右；2026-12-04 使用者） */
  faceX?: number;
  faceZ?: number;
  lastFacing?: number;
  /** 畫面上朝左（-1）或朝右（1） */
  screenFace?: number;
  /** 腳下地面高度（小門平台與階梯；平滑過的，只影響畫面） */
  gy?: number;
  /** 新版動作（2026-12-08 動作流暢度試做，見 core/data/anim-feel.ts）；false＝舊版 */
  smooth?: boolean;
  /** 新版：動畫時鐘（頓格時停住；待機循環用它，不直接用 vt） */
  clock?: number;
  /** 新版：頓格到這個時間（只凍結自己的動畫，不影響規則層） */
  freezeUntil?: number;
  /** 新版：這個動作命中時要頓格（瞬發範圍技在出手格頓；火球在爆炸時頓）；已頓過就是 false */
  actImpact?: boolean;
  /** 新版：轉身開始時間與轉身前的朝向（scaleX 先縮再展開） */
  turnAt?: number;
  turnFrom?: number;
  /** 新版：起步／停步的時間（傾身用）與上一幀是否在走 */
  moveEdgeAt?: number;
  moveEdgeStart?: boolean;
  wasWalking?: boolean;
  /** 新版：連續走了多久／停了多久（避免規則層 moving 抖一下就觸發起停步） */
  walkFor?: number;
  stillFor?: number;
}

/** 新版動作的參數（2026-12-08 動作流暢度試做） */
const SMOOTH = {
  /** 走一格動畫的距離（公尺）：基礎移速 6 時約 0.13 秒一格，和舊版一樣；加速時步伐跟著變快，不會滑步 */
  strideFrame: 0.78,
  /** 交叉淡化：每格最後多少比例的時間淡到下一格（走路、待機） */
  walkBlend: 0.4,
  idleBlend: 0.6,
  /** 出招節奏：出手格之前（蓄力）佔整段的比例、出手格停留比例，剩下是收招 */
  windup: 0.28,
  hold: 0.47,
  /** 頓格秒數 */
  hitStop: 0.05,
  /** 收招進行到多少（0～1）之後可以被移動取消 */
  cancelAfter: 0.6,
  /** 轉身：scaleX 縮到最窄再展開的總秒數、最窄比例 */
  turnSec: 0.08,
  turnMin: 0.15,
  /** 起步前傾、停步慣性前傾（弧度）與秒數 */
  startLean: 0.1,
  startSec: 0.2,
  stopLean: 0.08,
  stopSec: 0.16,
};

/**
 * 出招節奏（新版）：把動作進度 t（0～1）換成小數格位置。
 * 出手格（約在中間）停最久；前面的蓄力格平分 windup、後面的收招格平分剩下的時間。回傳 [格位置, 出手格]
 */
function pacedFrame(t: number, n: number): [number, number] {
  if (n <= 1) return [0, 0];
  const hit = Math.min(n - 1, Math.max(1, Math.round(n * 0.5)));
  const w = SMOOTH.windup;
  const h = SMOOTH.hold;
  const after = n - 1 - hit;
  if (t < w) return [(t / w) * hit, hit];
  if (t < w + h || after === 0) return [hit + Math.min(0.999, (t - w) / h), hit];
  const k = (t - w - h) / (1 - w - h);
  return [hit + 1 + Math.min(after - 0.001, k * after), hit];
}

interface ProjVis {
  obj: THREE.Object3D;
  kind: 'fireball' | 'axe' | 'holyBolt' | 'fireBomb' | 'shield' | 'arrow' | 'deathArrow';
}


/** 持續範圍效果的畫面：地面光圈＋每幀噴的粒子 */
interface ZoneVis {
  ground: THREE.Mesh;
  born: number;
  spin: number;
  /** 龍捲風本體（兩片：一正一鏡像交錯，做出旋轉感）／地面火海 */
  art: THREE.Mesh[];
}

function loadFxTexture(url: string): THREE.Texture {
  const t = new THREE.TextureLoader().load(url);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 一次性的程式特效（例如詠唱時的聚氣粒子） */
class CallbackEffect implements Effect {
  private readonly fn: (vt: number, dt: number) => boolean;
  constructor(fn: (vt: number, dt: number) => boolean) {
    this.fn = fn;
  }
  update(vt: number, dt: number): boolean {
    return this.fn(vt, dt);
  }
  dispose(): void {}
}

/** 鳳凰金色吐息持續秒數（2026-12-03 使用者：約 1.5 秒，先試試看） */
/** 2026-12-04 使用者：鳳凰攻速加快、特效也要快 → 1.5→0.5（比攻擊間隔 0.6 短，不會疊在一起） */
const BREATH_TIME = 0.5;

export class GameView {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly overlay: Overlay;
  private readonly container: HTMLElement;
  private readonly additive = new ParticleSystem(2500, true);
  private readonly smoke = new ParticleSystem(800, false);
  private readonly lights: LightPool;
  private readonly tex = {
    circle: magicCircleTexture(),
    glow: glowTexture(),
    shadow: shadowTexture(),
    scorch: scorchTexture(),
    fireStorm: loadFxTexture(FX.fireStorm.url),
    fireBombExplode: loadFxTexture(FX.fireBombExplode.url),
    burnGround: loadFxTexture(FX.burnGround.url),
    phoenixRebirth: loadFxTexture(FX.phoenixRebirth.url),
    whirlwind: loadFxTexture(FX.whirlwind.url),
    fireball: loadFxTexture(FX.fireball.url),
    fireballHit: loadFxTexture(FX.fireballHit.url),
    fireArrow: loadFxTexture(FX.fireArrow.url),
    fireArrowImpact: loadFxTexture(FX.fireArrowImpact.url),
    fireCircle: loadFxTexture(FX.fireCircle.url),
    phoenixBreath: loadFxTexture(FX.phoenixBreath.url),
    holySlash: loadFxTexture(FX.holySlash.url),
    tauntWave: loadFxTexture(FX.tauntWave.url),
    guardRing: loadFxTexture(FX.guardRing.url),
    chargeFront: loadFxTexture(FX.chargeFront.url),
    chargeImpact: loadFxTexture(FX.chargeImpact.url),
  };
  /** 批次002／003 的特效貼圖：第一次用到才載入 */
  private readonly fxTex = new Map<string, THREE.Texture>();
  private fxt(key: keyof typeof FX): THREE.Texture {
    let t = this.fxTex.get(key);
    if (!t) { t = loadFxTexture(FX[key].url); this.fxTex.set(key, t); }
    return t;
  }
  /** 依時間取第幾格 */
  private fxFrame(key: keyof typeof FX, fps = 12, phase = 0): number {
    return Math.floor(this.vt * fps + phase) % FX[key].frames;
  }
  /** 面向鏡頭的多格貼片（Sprite），自己控制位置與格數；回傳後由呼叫端加入場景 */
  private fxSprite(key: keyof typeof FX, height: number): THREE.Sprite {
    const t = this.fxt(key).clone();
    t.repeat.set(1 / FX[key].frames, 1);
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
    spr.scale.set(height * FX[key].aspect, height, 1);
    spr.renderOrder = 6;
    spr.userData.tex = t;
    fadeWithSetting(spr);
    return spr;
  }
  /** 殘影：複製目前這一格，留在原地淡出 */
  private spawnGhost(src: THREE.Sprite, key: keyof typeof FX, frame: number, life = 0.22, alpha = 0.55): void {
    const g = this.fxSprite(key, 1);
    g.scale.copy(src.scale);
    g.position.copy(src.position);
    g.material.rotation = src.material.rotation;
    g.material.blending = THREE.AdditiveBlending;
    g.material.color.setRGB(1, 0.55, 0.75);
    g.renderOrder = 5;
    this.setFxFrame(g, key, frame);
    this.scene.add(g);
    const born = this.vt;
    const s0 = src.scale.clone();
    this.effects.push({
      update: (vt) => {
        const t = (vt - born) / life;
        if (t >= 1) return false;
        g.material.opacity = alpha * (1 - t) * (1 - t);
        g.scale.set(s0.x * (1 - 0.25 * t), s0.y * (1 - 0.4 * t), 1);
        return true;
      },
      dispose: () => {
        g.removeFromParent();
        g.material.dispose();
        (g.userData.tex as THREE.Texture).dispose();
      },
    });
  }
  private setFxFrame(spr: THREE.Sprite, key: keyof typeof FX, frame: number): void {
    (spr.userData.tex as THREE.Texture).offset.x = frame / FX[key].frames;
  }
  /** 一次性的手繪特效：寬度 w，時間 dur，可跟隨 */
  private fx(key: keyof typeof FX, pos: THREE.Vector3, w: number, dur: number, loop = 0,
    follow?: () => THREE.Vector3 | null, followY = 0, flip = false): SheetFx {
    return this.sheetFx(this.fxt(key), key, pos, w, dur, loop, follow, followY, flip);
  }
  /** 有對齊點的手繪特效（FX 的 ax／ay）：對齊點貼在 at 上（地面特效＝地面橢圓中心貼地）；height 不給就照圖的比例 */
  private anchoredFx(key: keyof typeof FX, at: THREE.Vector3, w: number, dur: number,
    opt: { loop?: number; follow?: () => THREE.Vector3 | null; height?: number; flip?: boolean } = {}): SheetFx {
    const f = FX[key] as { aspect: number; frames: number; ax?: number; ay?: number };
    const h = opt.height ?? w / f.aspect;
    const fx = new SheetFx(this.scene, this.fxt(key), f.frames, at, w, h, this.vt, dur, opt.loop ?? 0, opt.follow, at.y);
    fx.anchor(f.ax ?? 0.5, f.ay ?? 0.5);
    fx.mesh.quaternion.copy(this.camera.quaternion);
    if (opt.flip) fx.mesh.scale.x = -1;
    this.effects.push(fx);
    return fx;
  }
  /** 祭司神聖祝福（批次017）：光罩底環寬（公尺，三張圖共用）、光罩循環圖往上拉長的倍數（跟降臨圖的光罩一樣高）、
   *  頭頂小翅膀：中心高度與寬度 */
  private static readonly SANCT_RING = 2.2;
  private static readonly SANCT_DOME_STRETCH = 1.25;
  private static readonly SANCT_WING_Y = 2.56;
  private static readonly SANCT_WING_W = 2.0;
  /** 神聖祝福降臨的時間（畫面時間）：降臨 6 格播完才換成循環的翅膀＋光罩 */
  private sanctAt = new Map<number, number>();
  /** 上一幀是不是在神聖祝福中（結束那一刻播結束 4 格） */
  private sanctOn = new Map<number, boolean>();
  /** 神聖祝福持續中的翅膀與光罩（面向鏡頭的貼片，center 對齊到地面腳底） */
  private sanctuaryLoop(v: UnitVis, on: boolean, left: number): void {
    v.status ??= {};
    const keys = ['sanctuaryDome', 'sanctuaryWings'] as const;
    for (const key of keys) {
      let spr = v.status[key];
      if (!on) {
        if (spr) spr.visible = false;
        continue;
      }
      const f = FX[key];
      if (!spr) {
        if (key === 'sanctuaryDome') {
          const w = GameView.SANCT_RING / FX.sanctuaryDome.ringW;
          const h = (w / f.aspect) * GameView.SANCT_DOME_STRETCH;
          spr = this.fxSprite(key, h);
          spr.scale.set(w, h, 1);
          spr.center.set(f.ax, 1 - f.ay);
        } else {
          const w = GameView.SANCT_WING_W;
          const h = w / f.aspect;
          spr = this.fxSprite(key, h);
          // 翅膀中心在腳底往上 SANCT_WING_Y（沿畫面往上）
          spr.center.set(f.ax, 1 - f.ay - GameView.SANCT_WING_Y / h);
        }
        spr.renderOrder = 7;
        this.scene.add(spr);
        v.status[key] = spr;
      }
      spr.visible = true;
      spr.position.set(v.pos.x, 0.05, v.pos.z + 0.02);
      this.setFxFrame(spr, key, this.fxFrame(key, key === 'sanctuaryWings' ? 7 : 6, v.idlePhase * 3));
      // 最後 2 秒閃爍提醒
      spr.material.opacity = left < 2 ? 0.675 + 0.325 * Math.cos(this.vt * 14) : 1;
    }
  }
  private world!: WorldRefs;
  /** 地圖迷霧（2026-12-04 使用者；測試面板可開關） */
  private fog: FogOfWar | null = null;
  /** 手繪溫泉（批次007） */
  private spring: SpringScene | null = null;
  private forest: ForestScene | null = null;
  private postern: PosternScene | null = null;
  /** 英雄上一幀是不是在溫泉裡（走進去時濺水花） */
  private inSpring = new Map<number, boolean>();
  private fogOn = localStorage.getItem('gg-fog') !== '0';

  /** 測試用：顯示物件碰撞範圍（紅圈）（2026-12-04） */
  private collisionDebug: THREE.Group | null = null;
  get collisionShown(): boolean {
    return !!this.collisionDebug?.visible;
  }
  setCollisionDebug(on: boolean): void {
    if (on && !this.collisionDebug && this.sim) {
      const g = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: 0xff2020, transparent: true, opacity: 0.85, depthTest: false });
      const ring = (x: number, z: number, r: number) => {
        const m = new THREE.Mesh(new THREE.RingGeometry(Math.max(0.01, r - 0.07), r, 32), mat);
        m.rotation.x = -Math.PI / 2;
        m.position.set(x, 0.12, z);
        m.renderOrder = 20;
        g.add(m);
      };
      const map = this.sim.map;
      for (const o of map.obstacles) {
        ring(o.x, o.y, o.r);
        if (o.x2 !== undefined && o.y2 !== undefined) ring(o.x2, o.y2, o.r);
      }
      for (const n of map.npcs) ring(n.x, n.y, n.r);
      ring(map.statue.x, map.statue.y, map.statueRadius);
      this.scene.add(g);
      this.collisionDebug = g;
    }
    if (this.collisionDebug) this.collisionDebug.visible = on;
  }

  setFog(on: boolean): void {
    this.fogOn = on;
    this.fog?.setEnabled(on);
  }

  get fogEnabled(): boolean {
    return this.fogOn;
  }

  /** 迷霧下某點看不看得到（小地圖用） */
  isFogVisible(x: number, y: number): boolean {
    return !this.fog || this.fog.isVisible(x, y);
  }
  private effects: Effect[] = [];
  /** 延遲執行的特效（例如火焰流到達目標才爆炸）；時間到才產生，避免在 effects 迴圈中途加東西 */
  private timed: { at: number; fn: () => void }[] = [];
  private heroVis = new Map<number, UnitVis>();
  /** 英雄倒地後的墓碑（2026-12-06）：英雄 id → 墓碑與倒地時間（畫面時間） */
  private tombs = new Map<number, { unit: BillboardUnit; downAt: number }>();
  private enemyVis = new Map<number, UnitVis>();
  private projVis = new Map<number, ProjVis>();
  /** Boss 丟出去的紅斧（飛行→插在地上→被撿走） */
  private bossAxe = new Map<number, { done: boolean; until: number; zone: WarnZone | null; art: SheetFx | null }>();
  /** Boss 動作時間點（畫面用）：丟斧出手、撿回斧頭、跳砍落地 */
  private bossAnim = new Map<number, { throwAt: number; pickAt: number; landAt: number }>();
  private zoneVis = new Map<number, ZoneVis>();
  /** 召喚物（火鳳凰）：飛行中的鳥與鳳凰蛋各一個圖 */
  private summonVis = new Map<number, { bird: BillboardUnit; egg: BillboardUnit; flash: number }>();
  /** 每隻鳳凰目前的吐息（新的一口出來就把舊的收掉） */
  private breaths = new Map<number, LiquidStream[]>();
  private readonly tmpMouth = new THREE.Vector3();
  private statueUnit!: BillboardUnit;

  /** 手繪特效貼片：面向鏡頭；flip＝左右翻轉（劍光、衝撞光依方向） */
  private sheetFx(tex: THREE.Texture, key: keyof typeof FX, pos: THREE.Vector3, width: number, dur: number,
    loop = 0, follow?: () => THREE.Vector3 | null, followY = 0, flip = false): SheetFx {
    const f = FX[key];
    const fx = new SheetFx(this.scene, tex, f.frames, pos, width, width / f.aspect, this.vt, dur, loop, follow, followY);
    fx.mesh.quaternion.copy(this.camera.quaternion);
    if (flip) fx.mesh.scale.x = -1;
    this.effects.push(fx);
    return fx;
  }
  /** 地面方向 (dx,dz) 在畫面上的角度（圖朝右畫的貼片用）；方向是 0 就維持原角度 */
  private screenAngle(dx: number, dz: number, keep: number): number {
    if (Math.abs(dx) + Math.abs(dz) < 1e-5) return keep;
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    return Math.atan2(-(dx * s + dz * c) * Math.sin(CAMERA_PITCH), dx * c - dz * s);
  }
  /** 地面方向 (dx,dz) 在畫面上是不是朝左 */
  private screenLeft(dx: number, dz: number): boolean {
    return dx * Math.cos(this.yaw) - dz * Math.sin(this.yaw) < 0;
  }
  /** 女神上次施法（射聖光彈）的時間 */
  private statueCastAt = -99;
  private statueGlow!: THREE.Sprite;
  private statueFlash = 0;
  private queue: GameEvent[] = [];
  private sim: Simulation | null = null;
  private localHeroId = 0;
  private distance = BASE_DISTANCE;
  /** 滑鼠滾輪縮放：目標值與目前值（平滑過渡） */
  private zoomTarget = 1;
  /** 2026-12-04 使用者：右鍵拖曳轉動視角。yaw＝鏡頭繞角色水平轉的角度（0＝原本的正南方視角） */
  private yaw = 0;
  private yawTarget = 0;
  private zoom = 1;
  private npcUnits: { shop: ShopId; unit: BillboardUnit; facing: number }[] = [];
  private hover: PickTarget = null;
  private camTarget = new THREE.Vector3();
  /** 2026-12-04 使用者：小地圖按右鍵切換畫面（鏡頭離開英雄），F1 回到英雄視角 */
  private camFree = false;
  private readonly camGoal = new THREE.Vector3();
  /** 鏡頭移到地圖上某一點（不再跟隨英雄，直到 followHero） */
  lookAtPoint(x: number, y: number): void {
    this.camFree = true;
    this.camGoal.set(x, 0, y);
  }
  /** 鏡頭回到英雄身上 */
  followHero(): void {
    this.camFree = false;
  }
  get cameraFree(): boolean {
    return this.camFree;
  }
  private trauma = 0;
  /** 畫面用時鐘（秒），遊戲結束後仍會走，讓動畫能播完 */
  vt = 0;
  /** 目前畫面顯示的規則層時間 */
  displayTime = 0;
  combo = 0;
  comboLastHit = -99;
  comboBumpAt = -99;
  /** 播放 UI 相關事件（波次開始、勝負…）給 HUD */
  onUiEvent: (ev: GameEvent) => void = () => {};
  /** 每個事件真正播放（畫面時間到了）時呼叫：給聲音用 */
  onPlayEvent: (ev: GameEvent) => void = () => {};
  /** 鏡頭跟著的位置（聲音的聽者） */
  get listenerPos(): { x: number; y: number } {
    return { x: this.camTarget.x, y: this.camTarget.z };
  }

  constructor(container: HTMLElement) {
    this.container = container;
    const mobile = matchMedia('(pointer: coarse)').matches;
    this.renderer = new THREE.WebGLRenderer({ antialias: !mobile || devicePixelRatio < 2, powerPreference: 'high-performance' });
    this.mobile = mobile;
    this.quality = settings().quality;
    this.renderer.setPixelRatio(this.pixelRatioFor(this.quality));
    this.renderer.shadowMap.enabled = this.quality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false; // 場景是靜態的，影子只算一次
    container.appendChild(this.renderer.domElement);
    this.overlay = new Overlay(container);

    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 0.5, 220);
    this.scene.background = new THREE.Color(0x9cc4e4);
    this.scene.fog = new THREE.Fog(0x9cc4e4, 55, 120);

    const hemi = new THREE.HemisphereLight(0xfff2dc, 0x5a5040, 1.5);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff0d8, 2.4);
    sun.position.set(-25, 40, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -62;
    sc.right = 62;
    sc.top = 62;
    sc.bottom = -62;
    sc.near = 1;
    sc.far = 140;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.04;
    this.scene.add(sun);

    this.scene.add(this.additive.points, this.smoke.points);
    this.lights = new LightPool(this.scene, 4);

    window.addEventListener('resize', () => this.resize());
    this.resize();
    onSettings((st) => this.setQuality(st.quality));
  }

  private readonly mobile: boolean;
  private quality: Quality;
  /** 畫質（2026-12-08 設定頁）：低＝解析度 1 倍、無陰影；中＝最多 1.5 倍；高＝原本（電腦最多 2 倍、手機 1.75 倍） */
  private pixelRatioFor(q: Quality): number {
    if (q === 'low') return 1;
    if (q === 'mid') return Math.min(devicePixelRatio, 1.5);
    return Math.min(devicePixelRatio, this.mobile ? 1.75 : 2);
  }

  setQuality(q: Quality): void {
    if (q === this.quality) return;
    const shadowsWas = this.quality !== 'low';
    this.quality = q;
    this.renderer.setPixelRatio(this.pixelRatioFor(q));
    const shadows = q !== 'low';
    if (shadows !== shadowsWas) {
      // 開關陰影要讓材質重新編譯
      this.renderer.shadowMap.enabled = shadows;
      this.renderer.shadowMap.needsUpdate = true;
      this.scene.traverse((o) => {
        const m = (o as THREE.Mesh).material;
        if (m) for (const mm of Array.isArray(m) ? m : [m]) mm.needsUpdate = true;
      });
    }
    this.resize();
  }

  /** 英雄頭上名稱（main.ts 提供：本機英雄用玩家取的名字） */
  heroLabel: (kind: string, playerId: number) => string = (kind) => kind;

  /** 開新的一局：重建場景物件 */
  reset(sim: Simulation, localPlayerId: number): void {
    this.sim = sim;
    for (const v of [...this.heroVis.values(), ...this.enemyVis.values()]) this.disposeUnit(v);
    this.heroVis.clear();
    for (const t of this.tombs.values()) { t.unit.root.removeFromParent(); t.unit.dispose(); }
    this.tombs.clear();
    this.enemyVis.clear();
    for (const p of this.projVis.values()) p.obj.removeFromParent();
    this.projVis.clear();
    for (const m of this.summonVis.values()) this.disposeSummon(m);
    this.summonVis.clear();
    for (const e of this.effects) e.dispose();
    this.effects = [];
    this.timed = [];
    this.breaths.clear();
    this.queue = [];
    this.additive.clear();
    this.smoke.clear();
    this.overlay.clear();
    this.combo = 0;
    this.trauma = 0;
    this.fog?.reset();

    if (!this.world) {
      this.world = buildWorld(sim.map);
      this.scene.add(this.world.root);
      this.spring = new SpringScene(sim.map);
      this.scene.add(this.spring.root);
      this.forest = new ForestScene(sim.map);
      this.scene.add(this.forest.root);
      this.postern = new PosternScene(sim.map);
      this.scene.add(this.postern.root);
      this.fog = new FogOfWar(sim.map);
      this.fog.setEnabled(this.fogOn);
      this.scene.add(this.fog.mesh);
      this.statueUnit = new BillboardUnit('statueRadiance', this.tex.shadow);
      this.statueUnit.setSheets({ cast: 'statueRadianceCast' });
      this.statueUnit.root.position.set(sim.state.statue.x, this.world.pedestalTop, sim.state.statue.y);
      this.statueUnit.shadow.visible = false;
      this.scene.add(this.statueUnit.root);
      this.statueGlow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.tex.glow, color: 0xffe08a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.5,
      }));
      this.statueGlow.scale.set(9, 9, 1);
      const stp = sim.state.statue;
      this.statueGlow.position.set(stp.x, this.world.pedestalTop + 4.2, stp.y - 0.2);
      this.scene.add(this.statueGlow);
      const statueLight = new THREE.PointLight(0xffe0a0, 30, 14, 1.5);
      statueLight.position.set(stp.x, this.world.pedestalTop + 4, stp.y + 1);
      this.scene.add(statueLight);
      // 聖像旁的商人
      for (const n of sim.map.npcs) {
        const unit = new BillboardUnit(NPC_SPRITE[n.shop], this.tex.shadow);
        unit.root.position.set(n.x, 0, n.y);
        this.scene.add(unit.root);
        this.npcUnits.push({ shop: n.shop, unit, facing: n.x < 0 ? 1 : -1 });
      }
      this.renderer.shadowMap.needsUpdate = true;
    }

    const player = sim.state.players.find((p) => p.id === localPlayerId);
    this.localHeroId = player?.heroId ?? 0;
    const h = sim.state.heroes.find((x) => x.id === this.localHeroId);
    if (h) this.camTarget.set(h.x, 0, h.y);
    this.camFree = false;
  }

  pushEvents(events: GameEvent[]): void {
    if (events.length === 0) return;
    this.queue.push(...events);
    this.queue.sort((a, b) => a.time - b.time);
  }

  private resize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    // 底部操作台蓋住的區域：把畫面中心往上移，英雄維持在可見區域正中央
    if (this.bottomInset > 0) this.camera.setViewOffset(w, h, 0, this.bottomInset / 2, w, h);
    else this.camera.clearViewOffset();
    const visibleAspect = w / Math.max(1, h - this.bottomInset);
    // 直向畫面：拉遠鏡頭，讓左右能看到的範圍不會太窄
    this.distance = BASE_DISTANCE * Math.max(1, Math.pow(1.25 / visibleAspect, 0.65)) * (h / Math.max(1, h - this.bottomInset * 0.5));
    this.camera.updateProjectionMatrix();
    const ph = h * this.renderer.getPixelRatio();
    this.additive.setViewportHeight(ph, CAMERA_FOV);
    this.smoke.setViewportHeight(ph, CAMERA_FOV);
  }

  // ------------------------------------------------------------
  frame(alpha: number, dt: number): void {
    if (!this.sim) return;
    const s = this.sim.state;
    this.vt += dt;
    const ended = s.wave.phase === 'victory' || s.wave.phase === 'defeat';
    this.displayTime = ended ? s.time : Math.max(0, s.time - DT + alpha * DT);
    const a = ended ? 1 : alpha;

    // 1. 播放到時間的事件
    while (this.queue.length > 0 && this.queue[0].time <= this.displayTime + 1e-6) {
      this.playEvent(this.queue.shift()!);
    }

    // 2. 同步單位
    this.syncHeroes(s, a, dt);
    this.syncEnemies(s, a, dt);
    this.syncProjectiles(s, a, dt);
    this.syncZones(s, a, dt);
    this.syncSummons(s, a, dt);
    this.fog?.update(s, dt, this.vt);
    this.updateStatue(dt);
    this.updateNpcs();

    // 3. 鏡頭
    this.updateCamera(dt);

    // 4. 特效
    if (this.timed.length > 0) {
      const due = this.timed.filter((t) => t.at <= this.vt);
      if (due.length > 0) {
        this.timed = this.timed.filter((t) => t.at > this.vt);
        for (const t of due) t.fn();
      }
    }
    this.effects = this.effects.filter((e) => {
      const keep = e.update(this.vt, dt);
      if (!keep) e.dispose();
      return keep;
    });
    this.additive.update(dt);
    this.smoke.update(dt);
    this.lights.update(this.vt);

    // 5. 連擊數：1.5 秒沒打中就歸零
    if (this.vt - this.comboLastHit > 1.5) this.combo = 0;

    // 6. 文字疊層
    this.updateOverlay(s);

    this.renderer.render(this.scene, this.camera);
  }

  // ------------------------------------------------------------
  private makeUnit(key: SpriteKey, isHero: boolean): UnitVis {
    const unit = new BillboardUnit(key, this.tex.shadow);
    this.scene.add(unit.root);
    return {
      unit, pos: new THREE.Vector3(), missingSince: -1, flashUntil: 0, act: null, actStart: 0, actDur: 0, actX: 0, actZ: 0,
      bob: Math.random() * 10, idlePhase: Math.random() * 4, stunUntil: 0, deadAt: -1, isHero, tint: new THREE.Color(1, 1, 1),
      baseTint: new THREE.Color(1, 1, 1), scale: 1,
    };
  }

  /** 開始一個攻擊／施法動作（正在做的會被打斷重來） */
  private playAct(v: UnitVis, act: 'attack' | 'cast' | 'roll' | 'ult', dur: number, dx = 0, dz = 0, impact = false): void {
    v.act = act;
    v.actImpact = impact;
    v.actStart = this.vt;
    v.actDur = dur;
    v.actX = dx;
    v.actZ = dz;
  }

  /** 頓格（新版動作）：只凍結這個角色的動畫，一個動作最多頓一次 */
  private hitStop(v: UnitVis): void {
    if (!v.smooth || !v.actImpact) return;
    v.actImpact = false;
    v.freezeUntil = this.vt + SMOOTH.hitStop;
  }

  /** 身上的持續狀態特效（燃燒、凍結、祝福、藥水狂熱）：on 時顯示並循環播放 */
  private statusFx(v: UnitVis, key: keyof typeof FX, on: boolean, height: number, y: number, fps = 10, dz = 0.05): void {
    v.status ??= {};
    let spr = v.status[key];
    if (!on) {
      if (spr) spr.visible = false;
      return;
    }
    if (!spr) {
      spr = this.fxSprite(key, height);
      this.scene.add(spr);
      v.status[key] = spr;
    }
    spr.visible = true;
    spr.position.set(v.pos.x, y, v.pos.z + dz);
    this.setFxFrame(spr, key, this.fxFrame(key, fps, v.idlePhase * 3));
  }

  private disposeUnit(v: UnitVis): void {
    v.model?.dispose();
    v.model = null;
    for (const spr of Object.values(v.status ?? {})) {
      spr.removeFromParent();
      spr.material.dispose();
      (spr.userData.tex as THREE.Texture).dispose();
    }
    v.unit.root.removeFromParent();
    v.unit.dispose();
  }

  private readonly zAxis = new THREE.Vector3(0, 0, 1);
  private readonly tmpQ = new THREE.Quaternion();

  /** 祖靈薩滿／咒幻師正在播的招式動作（出招預警時記下）：起點、長度（預警秒數）、出手後停在最後一格的秒數 */
  private orcAnim = new Map<number, { anim: UnitAnim; start: number; dur: number; hold: number }>();

  /**
   * 祖靈薩滿／咒幻師（批次029 動作圖，2026-12-08）：poseUnit 之後呼叫，蓋掉它選的圖。
   * 招式預警期間把該招 4 格依進度播完；夜影狼形態整組動作換成狼；撲擊預警伏低、衝刺用奔跑的騰空格。
   * 施法預警時身上冒該招顏色的光點；有護盾時身上藍光
   */
  private poseOrcBoss(v: UnitVis, e: Enemy, s: GameState, dt: number): void {
    const o = e.orcState!;
    const u = v.unit;
    if (o.wolf && !v.wolfForm) {
      v.wolfForm = true;
      u.setSheets(WOLF_ANIMS);
      this.orcAnim.delete(e.id);
      u.show('idle', 0);
    }
    const rec = this.orcAnim.get(e.id);
    if (rec) {
      const el = this.vt - rec.start;
      if (el >= rec.dur + rec.hold || (rec.anim === 'totem' && e.moving)) this.orcAnim.delete(e.id);
      else if (u.hasSheet(rec.anim)) {
        const n = u.sheetFrames(rec.anim);
        u.show(rec.anim, rec.anim === 'howl' ? 0 : Math.min(n - 1, Math.floor((el / Math.max(0.01, rec.dur)) * n)));
      }
    }
    if (o.act?.kind === 'pounce') {
      // 夜影撲擊：預警伏低（爪擊第 1 格）→ 衝刺時用奔跑的騰空格
      if (s.time < o.act.warnUntil) u.show('attack', 0);
      else u.show('walk', 3);
    }
    const hh = u.height * v.scale;
    const act = o.act;
    if (act && act.kind !== 'retreat' && s.time < act.warnUntil && Math.random() < dt * 30) {
      const col = ORC_WARN_COLOR[act.kind] ?? 0xffffff;
      const a = Math.random() * Math.PI * 2;
      this.additive.emit({
        x: v.pos.x + Math.cos(a) * 0.9, y: 0.2 + Math.random() * hh * 0.6, z: v.pos.z + Math.sin(a) * 0.5,
        vy: 1.4, life: 0.6, size: 0.4, sizeEnd: 0.05, color: col, colorEnd: col,
      });
    }
    // 魂盾／魂靈復甦護盾：藍色光點（暫代，之後換霓虹的光罩圖）
    const sh = (e.shield ?? 0) + (e.shield2 ?? 0);
    if (sh > 0 && Math.random() < dt * (6 + 30 * Math.min(1, sh / (e.maxHp * 0.15)))) {
      const a = Math.random() * Math.PI * 2;
      this.additive.emit({
        x: v.pos.x + Math.cos(a) * 1.1, y: 0.3 + Math.random() * hh * 0.8, z: v.pos.z + Math.sin(a) * 0.6,
        vy: 0.5, life: 0.7, size: 0.35, sizeEnd: 0.08, color: 0x7ac8ff, colorEnd: 0x2050ff,
      });
    }
  }

  private readonly totemZones = new Map<number, WarnZone>();
  /** 可被控場打斷的蓄力招（魂靈復甦、月嚎）預警圈：被打斷時一起收掉 */
  private readonly cutWarns = new Map<number, { skill: string; zone: WarnZone }>();
  private killCutWarn(enemyId: number, skill: string): void {
    const w = this.cutWarns.get(enemyId);
    if (!w || w.skill !== skill) return;
    w.zone.kill(this.vt);
    this.cutWarns.delete(enemyId);
    this.orcAnim.delete(enemyId);
  }

  /** 祖靈薩滿／咒幻師出手的畫面（2026-12-08）：全部是程式畫的暫代特效（光暈、法陣、粒子），之後換霓虹出的圖 */
  private orcBossFx(ev: Extract<GameEvent, { type: 'orcBossFx' }>, vt: number): void {
    const at = (y = 0.9) => new THREE.Vector3(ev.x, y, ev.y);
    const glow = (col: number, size: number, dur = 0.35, p = at()) => this.effects.push(new GlowBurst(this.scene, this.tex.glow, col, p, size, vt, dur));
    const ring = (col: number, r: number, dur: number, grow = 0.25) => this.effects.push(new MagicCircle(this.scene, this.tex.circle, col, at(0.05), r, vt, dur, grow));
    const ve = this.enemyVis.get(ev.enemyId);
    switch (ev.kind) {
      case 'soulFire':
        glow(0x6ac0ff, ev.r * 3.2);
        this.burst(at(0.6), 10, 3.5, 0xb0e0ff, 0x2050ff, 0.5);
        break;
      case 'hexBolt':
      case 'burst':
        glow(0x70ff50, ev.r * 3);
        this.burst(at(0.5), ev.kind === 'burst' ? 14 : 10, 4, 0xc0ff90, 0x10a030, 0.5);
        if (ev.kind === 'burst') this.shake(0.06);
        break;
      case 'curse':
        ring(0x30d060, ev.r, 0.7, 0.1);
        glow(0x40ff60, ev.r * 2.5);
        this.burst(at(0.4), 16, 3, 0x90ff90, 0x105020, 0.7);
        break;
      case 'tide':
        ring(0x50ff90, ev.r, 0.9, 0.5);
        for (const id of ev.ids ?? []) {
          const v = this.enemyVis.get(id);
          if (v) this.burst(new THREE.Vector3(v.pos.x, 1, v.pos.z), 5, 2, 0xb0ffb0, 0x20c050, 0.6);
        }
        break;
      case 'tideMiss':
        glow(0x9aa0a0, 3, 0.3);
        if (ve) this.overlay.spawnBanner(ev.enemyId, '潮汐落空', 'banner-stun', this.vt, 1.2);
        break;
      case 'link':
        glow(0x5dff9a, 4);
        break;
      case 'totem': {
        glow(0xff3030, 4, 0.4, at(1.2));
        this.burst(at(0.4), 14, 3, 0xff8080, 0x800000, 0.6, false);
        const z = new WarnZone(this.scene, at(0), ev.r, vt, vt + ((ev.until ?? ev.time) - ev.time), 0xff2a2a, undefined, 'danger');
        this.effects.push(z);
        this.totemZones.set(ev.enemyId, z);
        break;
      }
      case 'revive':
        ring(0xa080ff, ev.r, 1.2, 0.3);
        for (const id of ev.ids ?? []) {
          const v = this.enemyVis.get(id);
          const p = v ? new THREE.Vector3(v.pos.x, 0.8, v.pos.z) : at();
          this.burst(p, 8, 2.5, 0xd0c0ff, 0x6040ff, 0.8);
        }
        this.shake(0.2);
        break;
      case 'reviveCut':
        this.killCutWarn(ev.enemyId, 'revive');
        glow(0xffffff, 3, 0.25);
        this.overlay.spawnBanner(ev.enemyId, '打斷！', 'banner-stun', this.vt, 1.2);
        break;
      case 'wolfSpawn':
        this.burst(at(0.5), 10, 2, 0x60ff90, 0x103020, 0.6, false);
        break;
      case 'frenzy':
        ring(0xff4020, ev.r, 0.8, 0.4);
        glow(0xff5020, 5);
        break;
      case 'shift':
        for (let i = 0; i < 26; i++) {
          const a2 = (i / 26) * Math.PI * 2;
          this.smoke.emit({
            x: ev.x, y: 0.4, z: ev.y, vx: Math.cos(a2) * 4, vz: Math.sin(a2) * 4, vy: 1.2,
            life: 1.1, size: 1.2, sizeEnd: 2.6, color: 0x1a3a26, colorEnd: 0x050a08, alpha: 0.75,
          });
        }
        glow(0x40ff80, 7, 0.5, at(1.5));
        this.fx('orcJumpImpact', at(0.9), ev.r * 2 * 1.8, 0.55);
        this.shake(0.5);
        if (ve) this.overlay.spawnBanner(ev.enemyId, '幻化獸身', 'banner-stun', this.vt, 1.6);
        break;
      case 'claw': {
        const dx = (ev.tx ?? ev.x + 1) - ev.x;
        const dz = (ev.ty ?? ev.y) - ev.y;
        const p = new THREE.Vector3(ev.x + dx * ev.r * 0.6, 1, ev.y + dz * ev.r * 0.6);
        glow(0xff4060, 3, 0.2, p);
        this.burst(p, 8, 5, 0xffb0c0, 0xa01030, 0.3);
        break;
      }
      case 'pounce':
        this.burst(at(0.3), 12, 4, 0xb8a888, 0x6a5a40, 0.6, false);
        glow(0xa050ff, 3, 0.25);
        this.shake(0.2);
        break;
      case 'howl':
        ring(0x9a50ff, ev.r, 0.9, 0.5);
        glow(0xc080ff, 6, 0.5, at(2.5));
        this.shake(0.3);
        break;
      case 'breach':
        // 月嚎被控場打斷直接進破綻：預警圈收掉（正常放完的月嚎圈早已結束，kill 不影響）
        this.killCutWarn(ev.enemyId, 'howl');
        if (ve) this.overlay.spawnBanner(ev.enemyId, '破綻！', 'banner-stun', this.vt, Math.max(1, (ev.until ?? ev.time) - ev.time));
        break;
      case 'bolt': {
        const p = new THREE.Vector3(ev.tx ?? ev.x, 2, ev.ty ?? ev.y);
        glow(0x80ff80, 3, 0.3, p);
        if (ve) this.playAct(ve, 'attack', 0.3, (ev.tx ?? ev.x) - ev.x, (ev.ty ?? ev.y) - ev.y);
        break;
      }
      case 'linkEnd':
        break;
    }
  }

  private linkLines: THREE.LineSegments | null = null;
  private runeMesh: THREE.InstancedMesh | null = null;
  private readonly tmpM = new THREE.Matrix4();

  /** 每幀：靈魂連結綠色鎖鏈（薩滿 → 被連結的單位）、咒幻師奉獻印記（10 公尺內小兵腳下綠色符文）。程式畫暫代 */
  private orcBossFrame(s: GameState): void {
    const hexers = s.enemies.filter((e) => e.kind === 'orcHexer' && e.hp > 0);
    const linked = s.enemies.filter((e) => e.hp > 0 && e.linkBy);
    if (!this.linkLines && linked.length === 0 && hexers.length === 0) return;
    // 鎖鏈
    if (!this.linkLines) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(64 * 6), 3));
      this.linkLines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x5dff9a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
      this.linkLines.frustumCulled = false;
      this.linkLines.renderOrder = 4;
      this.scene.add(this.linkLines);
      const rg = new THREE.RingGeometry(0.55, 0.75, 6);
      rg.rotateX(-Math.PI / 2);
      this.runeMesh = new THREE.InstancedMesh(rg, new THREE.MeshBasicMaterial({ color: 0x40ff70, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }), 256);
      this.runeMesh.frustumCulled = false;
      this.runeMesh.renderOrder = 3;
      this.scene.add(this.runeMesh);
    }
    const pos = this.linkLines.geometry.getAttribute('position') as THREE.BufferAttribute;
    let n = 0;
    const wob = Math.sin(this.vt * 12) * 0.15;
    for (const e of linked) {
      if (n >= 64) break;
      const a = this.enemyVis.get(e.id);
      const b = this.enemyVis.get(e.linkBy!);
      if (!a || !b) continue;
      pos.setXYZ(n * 2, a.pos.x, a.pos.y + 1.1, a.pos.z);
      pos.setXYZ(n * 2 + 1, b.pos.x, b.pos.y + 2.2 + wob, b.pos.z);
      n++;
    }
    pos.needsUpdate = true;
    this.linkLines.geometry.setDrawRange(0, n * 2);
    // 奉獻符文
    let k = 0;
    if (hexers.length) {
      const spin = this.vt * 1.5;
      for (const m of s.enemies) {
        if (k >= 256) break;
        if (m.hp <= 0 || m.boss || m.camp || m.bossSummon) continue;
        if (!hexers.some((h) => Math.hypot(h.x - m.x, h.y - m.y) <= HEXER_BOSS.markRadius)) continue;
        const v = this.enemyVis.get(m.id);
        if (!v || !v.unit.root.visible) continue;
        this.tmpQ.setFromAxisAngle(this.yAxis, spin + m.id);
        this.tmpM.compose(new THREE.Vector3(v.pos.x, (v.pos.y ?? 0) + 0.05, v.pos.z), this.tmpQ, new THREE.Vector3(1, 1, 1));
        this.runeMesh!.setMatrixAt(k++, this.tmpM);
      }
    }
    this.runeMesh!.count = k;
    this.runeMesh!.instanceMatrix.needsUpdate = true;
  }

  private readonly yAxis = new THREE.Vector3(0, 1, 0);

  /** Boss 獸人戰士的動作圖：照規則層的招式狀態挑動作與格數（poseUnit 之後呼叫，蓋掉它選的圖） */
  private poseBoss(v: UnitVis, e: Enemy, s: GameState): void {
    const u = v.unit;
    const b = e.bossState!;
    const act = b.act;
    const t = s.time;
    const st = this.bossAnim.get(e.id) ?? { throwAt: -9, pickAt: -9, landAt: -9 };
    this.bossAnim.set(e.id, st);
    const since = (at: number) => this.vt - at;
    if (since(st.pickAt) < 0.45) {
      // 撿回紅斧：拔起來 → 備戰（第 2～4 格）
      u.show('pickup', 1 + Math.min(2, Math.floor((since(st.pickAt) / 0.45) * 3)));
      return;
    }
    if (since(st.landAt) < 0.35) {
      u.show('jump', 3); // 雙斧砸地
      return;
    }
    if (!act) {
      // 紅斧還插在地上、手上只有藍斧：沒有跑步圖，先用「衝刺撿斧」第 1 格
      if (b.axe && e.moving) u.show('pickup', 0);
      else if (since(st.throwAt) < 0.3) u.show('throw', 3);
      return;
    }
    switch (act.kind) {
      case 'throw': {
        // 預警期間舉斧蓄力 → 出手
        const k = Math.max(0, Math.min(0.999, 1 - (act.until - t) / 0.6));
        u.show('throw', Math.floor(k * 3));
        break;
      }
      case 'fetch':
        u.show('pickup', 0);
        break;
      case 'chain':
        u.show('chain', t < act.warnUntil ? 0 : Math.floor(this.vt / 0.09));
        break;
      case 'jump': {
        if (t < act.warnUntil) u.show('jump', 0);
        else {
          const k = (t - act.warnUntil) / Math.max(0.01, act.until - act.warnUntil);
          u.show('jump', k < 0.5 ? 1 : 2);
          u.root.position.y += Math.sin(Math.PI * Math.min(1, k)) * 3;
        }
        break;
      }
      case 'tornado':
        u.show('spin', t < act.warnUntil ? 0 : Math.floor(this.vt / 0.07));
        if (t >= act.warnUntil) u.material.uniforms.flip.value = 0; // 轉圈的 4 格自己會轉，不再左右翻
        break;
    }
  }

  /**
   * 角色腳下的地面高度（2026-12-08 小門平台與階梯）：只改畫面，規則層一直是平地。
   * 每階 0.1 公尺，直接跳上去會一頓一頓的，稍微平滑一下
   */
  private groundOf(v: UnitVis, dt: number): number {
    const target = this.sim ? posternGround(this.sim.map, v.pos.x, v.pos.z) : 0;
    v.gy = v.gy === undefined ? target : v.gy + (target - v.gy) * Math.min(1, dt * 18);
    return v.gy;
  }

  private poseUnit(v: UnitVis, facing: number, moving: boolean, dt: number, lie: number): void {
    const u = v.unit;
    u.root.position.copy(v.pos);
    const smooth = !!v.smooth;
    // 新版：頓格中整個動畫停住（動作進度往後推、步伐與待機時鐘不走）
    const frozen = smooth && this.vt < (v.freezeUntil ?? 0);
    if (frozen && v.act) v.actStart += dt;
    if (smooth && !frozen) v.clock = (v.clock ?? 0) + dt;
    // 走路：上下彈跳
    let hop = 0;
    const walking = moving && lie === 0;
    if (walking && smooth) {
      // 新版：依這一幀實際移動的距離推進步伐（步幅固定）；瞬移（復活、傳送）不算
      const d = v.lastX !== undefined && v.lastZ !== undefined ? Math.hypot(v.pos.x - v.lastX, v.pos.z - v.lastZ) : 0;
      if (!frozen && d < 1) v.bob += (d / SMOOTH.strideFrame) * 1.7;
      hop = Math.abs(Math.sin(v.bob)) * (u.hasSheet('walk') ? 0.05 : 0.2);
    } else if (walking) {
      v.bob += dt * 13;
      // 有走路動畫的只輕微起伏，沒有的整張圖彈跳
      hop = Math.abs(Math.sin(v.bob)) * (u.hasSheet('walk') ? 0.05 : 0.2);
    } else {
      v.bob = 0;
    }
    // 攻擊／施法動作
    let lx = 0;
    let lz = 0;
    let lean = 0; // 正＝往面向的方向前傾（弧度）
    let sx = 1;
    let sy = 1;
    // 背面：往畫面上方（遠離鏡頭）走時改用背面圖；停下來維持最後的朝向
    if (v.lastX !== undefined && v.lastZ !== undefined) {
      const dx = v.pos.x - v.lastX;
      const dz = v.pos.z - v.lastZ;
      const len = Math.hypot(dx, dz);
      if (walking && len > 1e-4) {
        v.faceX = dx / len;
        v.faceZ = dz / len;
        // 畫面往上的分量（鏡頭在南方，yaw 旋轉）
        const up = -(dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw)) / len;
        if (up > 0.55) v.back = true;
        else if (up < 0.3) v.back = false;
      }
    }
    v.lastX = v.pos.x;
    v.lastZ = v.pos.z;
    // 原地轉身（攻擊、施法換方向）：規則層只給左右，當成地圖上的左右
    if (v.lastFacing !== facing || v.faceX === undefined) {
      if (!(walking && v.lastFacing !== undefined)) {
        v.faceX = facing;
        v.faceZ = 0;
      }
      v.lastFacing = facing;
    }
    // 換算成目前視角的畫面左右；幾乎正對上下時維持原本的左右，不會一直翻
    {
      const sx = v.faceX! * Math.cos(this.yaw) - (v.faceZ ?? 0) * Math.sin(this.yaw);
      if (Math.abs(sx) > 0.2 || v.screenFace === undefined) v.screenFace = sx < 0 ? -1 : 1;
    }
    const useBack = !!v.back && u.hasSheet(walking ? 'walkBack' : 'idleBack');
    let anim: UnitAnim = walking ? (useBack ? 'walkBack' : 'walk') : useBack ? 'idleBack' : 'idle';
    // 走路動畫：每 0.13 秒換一格（v.bob 每秒 +13 → 一格約 1.7 單位）
    // 新版用小數格位置（交叉淡化用），待機用自己的動畫時鐘（頓格時會停）
    let framePos = walking ? v.bob / 1.7 : (smooth ? (v.clock ?? 0) : this.vt) / IDLE_FRAME_SEC + v.idlePhase;
    let blendWin = smooth ? (walking ? SMOOTH.walkBlend : SMOOTH.idleBlend) : 0;
    let loopAnim = true;
    // 新版：收招後半段一走動就取消動作（只取消畫面，規則層的傷害早就算完了）
    if (smooth && walking && v.act && v.actDur > 0 && (this.vt - v.actStart) / v.actDur >= SMOOTH.cancelAfter) v.act = null;
    if (v.act && lie === 0 && this.vt < v.actStart + v.actDur) {
      const t = (this.vt - v.actStart) / v.actDur;
      const frames = u.sheetFrames(v.act);
      // 有畫好的動作圖時，程式動作只留一點點輔助
      const k = frames > 0 ? 0.35 : 1;
      // 程式動作的「出手」區間：舊版攻擊 35～55%、施法 40～60%；新版對齊出手格（蓄力快、收招快）
      const a0 = smooth ? SMOOTH.windup : v.act === 'attack' ? 0.35 : 0.4;
      const a1 = smooth ? SMOOTH.windup + 0.14 : v.act === 'attack' ? 0.55 : 0.6;
      if (frames > 0) {
        anim = v.act;
        if (smooth) {
          const [pos, hitFrame] = pacedFrame(t, frames);
          framePos = pos;
          // 瞬發範圍技：進入出手格的那一刻頓格
          if (v.actImpact && pos >= hitFrame) this.hitStop(v);
        } else framePos = Math.min(frames - 1, Math.floor(t * frames));
        // 攻擊／施法不交叉淡化（姿勢差太多，混起來像殘影）
        blendWin = 0;
        loopAnim = false;
        hop = 0;
      } else if (smooth && v.actImpact && t >= a0) this.hitStop(v);
      if (v.act === 'attack') {
        // 0～35% 蓄力往後仰；35～55% 揮出前傾＋前衝＋壓扁；之後收回
        let push: number;
        let hit = 0;
        if (t < a0) {
          const p = t / a0;
          lean = -0.14 * p;
          push = -0.1 * p;
        } else if (t < a1) {
          const p = (t - a0) / (a1 - a0);
          lean = -0.14 + 0.4 * p;
          push = -0.1 + 0.5 * p;
          hit = p;
        } else {
          const p = (t - a1) / (1 - a1);
          lean = 0.26 * (1 - p);
          push = 0.4 * (1 - p);
          hit = 1 - p;
        }
        lx = v.actX * push;
        lz = v.actZ * push;
        lean *= k;
        sx = 1 + 0.09 * hit * k;
        sy = 1 - 0.07 * hit * k;
      } else {
        // 施法：0～40% 舉起（拉長、後仰）；40～60% 往前推；之後收回
        let up: number;
        if (t < a0) {
          const p = t / a0;
          lean = -0.1 * p;
          up = p;
        } else if (t < a1) {
          const p = (t - a0) / (a1 - a0);
          lean = -0.1 + 0.22 * p;
          up = 1 - 1.6 * p;
        } else {
          const p = (t - a1) / (1 - a1);
          lean = 0.12 * (1 - p);
          up = -0.6 * (1 - p);
        }
        lean *= k;
        sy = 1 + 0.07 * up * k;
        sx = 1 - 0.035 * up * k;
        hop = Math.max(hop, Math.max(0, up) * 0.08 * k);
      }
    } else if (v.act) {
      v.act = null;
    }
    let flipFace = v.screenFace!;
    if (smooth) {
      // 起步／停步（規則層 moving 要連續一小段才算，避免抖動）
      if (walking) {
        v.walkFor = (v.walkFor ?? 0) + dt;
        if (!v.wasWalking && (v.stillFor ?? 1) > 0.1) {
          v.moveEdgeAt = this.vt;
          v.moveEdgeStart = true;
        }
        v.stillFor = 0;
      } else {
        if (v.wasWalking && (v.walkFor ?? 0) > 0.15) {
          v.moveEdgeAt = this.vt;
          v.moveEdgeStart = false;
        }
        v.stillFor = (v.stillFor ?? 0) + dt;
        v.walkFor = 0;
      }
      v.wasWalking = walking;
      // 起步：往前傾一下再回正；停步：身體慣性往前一點＋微微壓扁（背面圖不傾，看起來會像側倒）
      const e = this.vt - (v.moveEdgeAt ?? -9);
      if (!v.act && lie === 0 && !useBack) {
        if (v.moveEdgeStart && e < SMOOTH.startSec) {
          lean += SMOOTH.startLean * Math.sin(Math.PI * (e / SMOOTH.startSec));
        } else if (!v.moveEdgeStart && e < SMOOTH.stopSec) {
          const p = e / SMOOTH.stopSec;
          lean += SMOOTH.stopLean * Math.sin(Math.PI * p) * (1 - p * 0.3);
          sy *= 1 - 0.035 * Math.sin(Math.PI * p);
          sx *= 1 + 0.02 * Math.sin(Math.PI * p);
        }
      }
      // 轉身：先縮成一條再展開（前半段維持舊朝向，過一半才翻面）
      if (v.turnFrom !== undefined && v.turnFrom !== v.screenFace && v.turnAt === undefined) v.turnAt = this.vt;
      if (v.turnAt !== undefined) {
        const p = (this.vt - v.turnAt) / SMOOTH.turnSec;
        if (p >= 1) {
          v.turnAt = undefined;
          v.turnFrom = v.screenFace;
        } else {
          const w = SMOOTH.turnMin + (1 - SMOOTH.turnMin) * Math.abs(1 - 2 * p);
          sx *= w;
          if (p < 0.5) flipFace = v.turnFrom!;
          // 轉到一半又轉回來：直接從現在的朝向重新算
          else if (v.turnFrom === v.screenFace) v.turnAt = undefined;
        }
      } else v.turnFrom = v.screenFace;
      u.showBlend(anim, framePos, blendWin, loopAnim);
    } else u.show(anim, Math.floor(framePos));
    u.body.position.set(lx, hop, lz);
    u.body.scale.set(sx, sy, 1);
    u.setShadowScale(1 - hop * 0.9);
    u.face(this.camera);
    if (lie !== 0) {
      this.tmpQ.setFromAxisAngle(this.zAxis, lie);
      u.body.quaternion.multiply(this.tmpQ);
    } else if (lean !== 0) {
      // 前傾：朝右時順時針（頭往右）
      this.tmpQ.setFromAxisAngle(this.zAxis, -lean * (flipFace < 0 ? -1 : 1));
      u.body.quaternion.multiply(this.tmpQ);
    }
    const m = u.material.uniforms;
    m.flip.value = flipFace < 0 ? 1 : 0;
    m.flash.value = this.vt < v.flashUntil ? 1 : 0;
    m.tint.value.copy(v.tint);
  }

  /**
   * 英雄 3D 模型（2026-12-08）：動作沿用 poseUnit 算好的狀態（走路、攻擊／施法進度、面向），
   * 位置跟著 billboard 的 root（含小門階梯高度）；倒地播 Death 後照常換墓碑
   */
  private poseModel(v: UnitVis, h: Hero, dt: number): void {
    const md = v.model!;
    let anim: ModelAnim = 'idle';
    let progress = -1;
    if (!h.alive) {
      anim = 'death';
      progress = Math.min(1, (this.vt - v.deadAt) / 0.9);
    } else if (v.act && this.vt < v.actStart + v.actDur) {
      anim = v.act;
      progress = (this.vt - v.actStart) / Math.max(0.01, v.actDur);
    } else if (h.moving) anim = 'walk';
    // 面向：走路時是移動方向，出手時是攻擊方向
    let fx = v.faceX ?? h.facing;
    let fz = v.faceZ ?? 0;
    if (v.act && (v.actX || v.actZ)) {
      fx = v.actX;
      fz = v.actZ;
    }
    const frozen = this.vt < (v.freezeUntil ?? 0);
    md.update(anim, progress, fx, fz, frozen ? 0 : dt);
    const m = v.unit.material.uniforms;
    md.setLook(m.grey.value, m.opacity.value, m.flash.value);
    // billboard 身體的上下彈跳、傾身不套到模型（模型有自己的動作）；跟著地面高度
    v.unit.body.visible = false;
  }

  /** 倒地後先播倒下（約 0.9 秒），再把角色換成墓碑；復活時墓碑消失 */
  private syncTomb(h: Hero, v: UnitVis): void {
    let t = this.tombs.get(h.id);
    if (h.alive) {
      if (t) {
        t.unit.root.removeFromParent();
        t.unit.dispose();
        this.tombs.delete(h.id);
      }
      v.unit.root.visible = true;
      return;
    }
    if (!t) {
      t = { unit: new BillboardUnit('tombstone', this.tex.shadow), downAt: this.vt };
      t.unit.setSheets({ attack: 'tombstoneRise' });
      t.unit.root.visible = false;
      this.scene.add(t.unit.root);
      this.tombs.set(h.id, t);
    }
    // 有倒地動作圖時多等一下，讓 6 格播完、躺一會兒再換墓碑
    const delay = v.unit.hasSheet('death') ? TOMB_DELAY_SHEET : TOMB_DELAY;
    const show = this.vt - t.downAt > delay;
    v.unit.root.visible = !show;
    t.unit.root.visible = show;
    if (show) {
      t.unit.root.position.copy(v.pos);
      t.unit.face(this.camera);
      // 升起 4 格（每格 0.1 秒）播一次，之後星紋明暗 2 格來回
      const el = this.vt - t.downAt - delay;
      if (el < 0.4) t.unit.show('attack', Math.floor(el / 0.1));
      else t.unit.show('idle', Math.floor((el - 0.4) / 0.6));
    }
  }

  private syncHeroes(s: GameState, a: number, dt: number): void {
    // 英雄走到樹後面時樹變半透明（批次009 森林）
    const live = s.heroes.filter((h) => h.hp > 0).map((h) => ({ x: h.x, z: h.y }));
    this.forest?.update(dt, this.yaw, live);
    // 英雄走到小門的拱後面時拱變半透明（2026-12-08）
    this.postern?.update(dt, this.yaw, live);
    for (const h of s.heroes) {
      let v = this.heroVis.get(h.id);
      if (!v) {
        v = this.makeUnit(heroSpriteOverride[h.kind] ?? SPRITE_OF_HERO[h.kind], true);
        const anims = heroAnimOverride[h.kind];
        if (anims) v.unit.setSheets(anims);
        // 動作流暢度試做（2026-12-08）：先只有火焰法師用新版
        // 開發版網址加 ?anim=old 可以看舊版（對照用）
        v.smooth = smoothAnim(h.kind) && !(import.meta.env.DEV && new URLSearchParams(location.search).get('anim') === 'old');
        // 騎士旋風迴旋斬的轉圈動作（批次008）
        if (h.kind === 'knightLeon') v.unit.setSheets({ spinStart: 'knightLeonWwStart', spin: 'knightLeonWwSpin' });
        // 3D 模型外觀：非同步載入，載好才換掉 2D 身體（期間照常顯示 2D 圖）
        const mk = heroModelOverride[h.kind];
        if (mk) {
          const vv = v;
          const def = HERO_MODELS[mk];
          void loadModel(def.url).then((g) => {
            if (!g || this.heroVis.get(h.id) !== vv) return;
            vv.model = new HeroModel(def, g);
            vv.unit.root.add(vv.model.root);
            vv.unit.body.visible = false;
          });
        }
        // 祭司的特效圖先載好（第一次放技能時才載會有一兩幀是空的）
        if (h.kind === 'priest') {
          for (const k of PRIEST_FX) this.fxt(k);
        }
        this.heroVis.set(h.id, v);
      }
      v.pos.set(h.px + (h.x - h.px) * a, 0, h.py + (h.y - h.py) * a);
      v.pos.y = this.groundOf(v, dt);
      const m = v.unit.material.uniforms;
      m.grey.value = h.alive ? 0 : 0.85;
      m.opacity.value = h.alive ? 1 : 0.65;
      // 翻滾射擊中：整個人轉一圈（翻滾時間約 0.3 秒）
      // 有倒地動作圖（祭司，批次015）時不把圖放倒，改播倒地 6 格（每格 0.14 秒，最後一格停住）
      const deathSheet = v.unit.hasSheet('death');
      if (h.alive) v.deadAt = -1;
      else if (v.deadAt < 0) v.deadAt = this.vt;
      this.poseUnit(v, h.facing, h.moving && h.alive, dt, h.alive || deathSheet ? 0 : (h.facing > 0 ? 1 : -1) * Math.PI * 0.5);
      if (!h.alive && deathSheet) {
        v.act = null;
        v.unit.body.position.set(0, 0, 0);
        v.unit.body.scale.set(1, 1, 1);
        const dt0 = this.vt - v.deadAt;
        v.unit.show('death', Math.min(v.unit.sheetFrames('death') - 1, Math.floor(dt0 / 0.14)));
        // 倒下過程保留原色，倒完才慢慢變灰、變淡
        const k = Math.max(0, Math.min(1, (dt0 - 0.7) / 0.4));
        m.grey.value = 0.85 * k;
        m.opacity.value = 1 - 0.35 * k;
      }
      this.syncTomb(h, v);
      if (v.model) this.poseModel(v, h, dt);
      // 藥水狂熱（批次003 HUM-S10）、光輝祝福（批次002 HUM-S06）：腳下持續光環
      this.statusFx(v, 'frenzyAura', h.alive && s.time < h.frenzyUntil, 2.2, 1.0, 10, -0.05);
      this.statusFx(v, 'blessAura', h.alive && s.time < h.blessUntil, 2.3, 1.05, 8, -0.06);
      // 溫泉（批次007 HUM-S12）：走進去濺水花；泡著回血時腳下綠色回復光
      const sp = this.sim?.map.spring;
      if (sp) {
        const inside = h.alive && Math.hypot(h.x - sp.x, h.y - sp.y) < sp.r;
        if (inside && !this.inSpring.get(h.id)) this.fx('springSplash', new THREE.Vector3(v.pos.x, 0.45, v.pos.z + 0.1), 2.2, 0.6);
        this.inSpring.set(h.id, inside);
        this.statusFx(v, 'springHeal', inside && h.hp < h.maxHp, 1.7, 0.7, 8, 0.06);
      }
      // Boss 造成的暈眩星星、流血（批次006 ORC-S03）
      this.statusFx(v, 'orcStun', h.alive && s.time < h.stunUntil, 0.6, 2.55, 10);
      this.statusFx(v, 'orcBleed', h.alive && s.time < h.bleedUntil && h.bleedStacks > 0, 1.0, 1.2, 8, 0.08);
      if (h.alive && h.roll && Math.random() < 0.7) {
        this.smoke.emit({ x: v.pos.x, y: 0.2, z: v.pos.z, vy: 0.4, life: 0.5, size: 0.5, sizeEnd: 1.1, color: 0xc8b490, colorEnd: 0x8a7a60, alpha: 0.5 });
      }
      // 祭司絕招・神聖祝福（批次017 HUM-S21～S22）：降臨 6 格播完後，頭頂小翅膀＋淡透明光罩循環；結束時播結束 4 格
      {
        const inv = h.alive && s.time < h.invulnUntil;
        const since = this.vt - (this.sanctAt.get(h.id) ?? -99);
        this.sanctuaryLoop(v, inv && since > 0.55, h.invulnUntil - s.time);
        if (this.sanctOn.get(h.id) && !inv) {
          const hv0 = v;
          this.anchoredFx('sanctuaryEnd', new THREE.Vector3(v.pos.x, 0.05, v.pos.z + 0.02), GameView.SANCT_RING / FX.sanctuaryEnd.ringW, 0.55,
            { follow: () => hv0.pos });
        }
        this.sanctOn.set(h.id, inv);
      }
      // 索命箭開啟中：暗紅紫色氣息
      if (h.alive && s.time < h.deathMarkUntil && Math.random() < 0.5) {
        const ang = Math.random() * Math.PI * 2;
        this.additive.emit({
          x: v.pos.x + Math.cos(ang) * 0.7, y: 0.2 + Math.random() * 0.4, z: v.pos.z + Math.sin(ang) * 0.7,
          vy: 1.8, life: 0.6, size: 0.4, sizeEnd: 0.05, color: 0xff3060, colorEnd: 0x400060,
        });
      }
      // 盾牌衝鋒中：身後拖著金色殘光與塵土
      if (h.alive && h.charge) {
        for (let i = 0; i < 3; i++) {
          this.additive.emit({
            x: v.pos.x + (Math.random() - 0.5) * 0.6, y: 0.4 + Math.random() * 1.4, z: v.pos.z + (Math.random() - 0.5) * 0.3,
            vy: 0.3, life: 0.3, size: 0.6, sizeEnd: 0.1, color: 0xfff0b0, colorEnd: 0xc89020,
          });
        }
        this.smoke.emit({ x: v.pos.x, y: 0.2, z: v.pos.z, vy: 0.5, life: 0.5, size: 0.5, sizeEnd: 1, color: 0xb0a080, colorEnd: 0x806a50, alpha: 0.5 });
      }
      // 旋風迴旋斬（批次008）：起手蓄力 0.3 秒 → 轉圈 8 格循環（一圈約 0.5 秒）；結束前保留面向
      if (h.alive && s.time < h.spinUntil && v.unit.hasSheet('spin')) {
        const since = KNIGHT_LEON.whirlwind.duration - (h.spinUntil - s.time);
        m.flip.value = 0;
        if (since < 0.3) v.unit.show('spinStart', Math.min(3, Math.floor((since / 0.3) * 4)));
        else v.unit.show('spin', Math.floor((since - 0.3) / 0.065));
        if (Math.random() < dt * 30) {
          const ang = Math.random() * Math.PI * 2;
          const r = KNIGHT_LEON.whirlwind.radius * (0.6 + Math.random() * 0.4);
          this.additive.emit({
            x: v.pos.x + Math.cos(ang) * r, y: 0.4 + Math.random() * 1.2, z: v.pos.z + Math.sin(ang) * r,
            vx: -Math.sin(ang) * 5, vz: Math.cos(ang) * 5, vy: 0.6, life: 0.4, size: 0.3, sizeEnd: 0.04,
            color: Math.random() < 0.25 ? 0x9cff70 : 0xfff0a0, colorEnd: 0xd89a20,
          });
        }
      }
      // 堅守之盾減傷中：腳下金色護盾光點
      if (h.alive && s.time < h.guardUntil && Math.random() < 0.5) {
        const ang = Math.random() * Math.PI * 2;
        this.additive.emit({
          x: v.pos.x + Math.cos(ang) * 0.75, y: 0.15 + Math.random() * 0.3, z: v.pos.z + Math.sin(ang) * 0.75,
          vy: 1.6, life: 0.5, size: 0.3, sizeEnd: 0.05, color: 0xfff0a0, colorEnd: 0x60c060,
        });
      }
      if (h.casting && h.alive) {
        // 詠唱中法杖發光
        if (Math.random() < 0.6) {
          const sx = v.pos.x + h.facing * 0.55;
          this.additive.emit({
            x: sx + (Math.random() - 0.5) * 0.3, y: 1.75 + Math.random() * 0.2, z: v.pos.z + 0.05,
            vy: 0.8, life: 0.35, size: 0.35, sizeEnd: 0.05, color: 0xffd070, colorEnd: 0xff4010,
          });
        }
      }
    }
  }

  private syncEnemies(s: GameState, a: number, dt: number): void {
    const alive = new Set<number>();
    for (const e of s.enemies) {
      alive.add(e.id);
      let v = this.enemyVis.get(e.id);
      if (!v) {
        v = this.makeUnit(SPRITE_OF_ENEMY[e.kind], false);
        v.unit.setSheets(ENEMY_ANIMS[e.kind]);
        v.smallDeath = !e.boss && !e.camp;
        // 菁英放大＋金紅色；Boss 更大＋深紅色
        if (e.boss) {
          // 獸人戰士有專用圖了（批次006），不再放大染紅
          v.scale = 1;
        } else if (e.kind === 'ghostWolf') {
          // 敵方幽魂狼（暫代）：苔狼縮小、染暗綠
          v.scale = 0.8;
          v.baseTint.setRGB(0.35, 0.95, 0.6);
        } else if (e.camp) {
          // 野區：中間的菁英放大並發金光，兩旁的跟班小一點
          v.scale = e.elite ? 1.3 : 0.8;
          if (e.elite) v.baseTint.setRGB(1.5, 1.28, 0.55);
        } else if (e.elite) {
          v.scale = 1.4;
          v.baseTint.setRGB(1, 0.82, 0.55);
        }
        v.tint.copy(v.baseTint);
        v.unit.root.scale.setScalar(v.scale);
        this.enemyVis.set(e.id, v);
      }
      if (v.deadAt >= 0) continue;
      v.pos.set(e.px + (e.x - e.px) * a, 0, e.py + (e.y - e.py) * a);
      v.pos.y = this.groundOf(v, dt);
      // 地圖迷霧：霧裡的敵人看不到（2026-12-04）
      const inFog = !!this.fog && !this.fog.isVisible(v.pos.x, v.pos.z);
      v.unit.root.visible = !inFog;
      if (inFog) continue;
      // 野區菁英：身上一直飄金色光點
      if (e.camp && e.elite && Math.random() < dt * 18) {
        const hh = v.unit.height * v.scale;
        this.additive.emit({
          x: v.pos.x + (Math.random() - 0.5) * 1.6, y: 0.3 + Math.random() * hh * 0.7, z: v.pos.z + (Math.random() - 0.5) * 0.6,
          vy: 0.7, life: 0.9, size: 0.28, sizeEnd: 0.04, color: 0xffe28a, colorEnd: 0xffa020,
        });
      }
      // 行軍衝刺：腳下揚起塵土
      if (e.sprinting && Math.random() < dt * 8) {
        this.smoke.emit({
          x: v.pos.x + (Math.random() - 0.5) * 0.6, y: 0.2, z: v.pos.z + (Math.random() - 0.5) * 0.3, vy: 0.4,
          life: 0.6, size: 0.5, sizeEnd: 1.1, color: 0xc8b490, colorEnd: 0x8a7a60, alpha: 0.45,
        });
      }
      // 元素石狀態：凍結＝冰藍色、Boss 緩速＝偏藍；燃燒＝身上冒小火
      if (s.time < e.frozenUntil) v.tint.setRGB(0.55, 0.85, 1.35);
      else if (s.time < e.slowUntil) v.tint.setRGB(v.baseTint.r * 0.75, v.baseTint.g * 0.9, v.baseTint.b * 1.2);
      else v.tint.copy(v.baseTint);
      // 咒幻師「熱血狂熱」：身上紅光；月嚎破綻：紫色
      if (s.time < (e.frenzyUntil ?? 0)) v.tint.setRGB(v.tint.r * 1.35, v.tint.g * 0.7, v.tint.b * 0.6);
      if (e.orcState && s.time < e.orcState.breachUntil) v.tint.setRGB(1.05, 0.6, 1.45);
      // 燃燒、凍結（批次003 HUM-S09）
      this.statusFx(v, 'burn', (s.time < e.burnUntil || (e.mburnStacks > 0 && s.time < e.mburnUntil)), 1.3 * v.scale, 0.55 * v.scale, 12);
      this.statusFx(v, 'frozen', s.time < e.frozenUntil, 1.9 * v.scale, 0.85 * v.scale, 1, 0.12);
      // 僵直時抖動
      const stunned = this.vt < v.stunUntil;
      if (stunned) v.pos.x += Math.sin(this.vt * 70) * 0.05;
      // Boss 旋風斧：快速左右翻轉看起來在轉
      // Boss 獸人戰士（批次006 動作圖）：依目前招式換動作；預警時擺起手式
      const act = e.bossState?.act;
      this.poseUnit(v, e.facing, e.moving && !stunned, dt, 0);
      if (e.boss && e.bossState) this.poseBoss(v, e, s);
      if (e.orcState) this.poseOrcBoss(v, e, s, dt);
      if (e.kind === 'ghostWolf') v.unit.material.uniforms.opacity.value = 0.78;
      if (act && act.kind === 'tornado' && s.time >= act.warnUntil && Math.random() < dt * 20) {
        this.smoke.emit({
          x: v.pos.x + (Math.random() - 0.5) * 4, y: 0.3, z: v.pos.z + (Math.random() - 0.5) * 4, vy: 1.5,
          life: 0.8, size: 0.9, sizeEnd: 1.8, color: 0xc8b490, colorEnd: 0x8a7a60, alpha: 0.45,
        });
      }
    }
    this.orcBossFrame(s);
    // 已從規則層移除的敵人：死亡事件播放前先停在原地，播放後倒下淡出
    for (const [id, v] of this.enemyVis) {
      if (alive.has(id) && v.deadAt < 0) continue;
      if (v.deadAt < 0) {
        // 保險：消失超過 0.5 秒還沒收到死亡事件（例如之後連線時被伺服器移除），也照死亡處理，避免殘留
        if (v.missingSince < 0) v.missingSince = this.vt;
        if (this.vt - v.missingSince < 0.5) {
          v.unit.face(this.camera);
          continue;
        }
        v.deadAt = this.vt;
      }
      const t = this.vt - v.deadAt;
      const m = v.unit.material.uniforms;
      if (v.unit.hasSheet('death')) {
        // Boss 獸人戰士（批次006）：4 格倒地 1.6 秒，躺 2 秒，再 1 秒淡出；野怪 6 格（每格 0.27 秒）
        // 一般小怪（批次027）：4 格每格 0.12 秒、最後一格躺 0.3 秒、0.4 秒淡出（一次死很多隻，要乾脆）
        const df = v.unit.sheetFrames('death');
        const small = !!v.smallDeath;
        v.unit.show('death', Math.min(df - 1, Math.floor(t / (small ? 0.12 : df > 4 ? 0.27 : 0.4))));
        const kk = small ? Math.max(0, Math.min(1, (t - 0.78) / 0.4)) : Math.max(0, Math.min(1, (t - 3.6) / 1));
        m.opacity.value = 1 - kk;
        m.flash.value = t < 0.07 ? 1 : 0;
        v.unit.root.position.y = v.pos.y;
        v.unit.setShadowScale(1 - kk);
        v.unit.face(this.camera);
        if (kk >= 1) {
          this.disposeUnit(v);
          this.enemyVis.delete(id);
          this.overlay.removeBar(id);
          this.bossAnim.delete(id);
          this.orcAnim.delete(id);
        }
        continue;
      }
      const k = Math.min(1, t / 0.6);
      m.opacity.value = 1 - k;
      m.flash.value = t < 0.07 ? 1 : 0;
      v.tint.setRGB(v.baseTint.r * (1 - k * 0.6), v.baseTint.g * (1 - k * 0.7), v.baseTint.b * (1 - k * 0.7));
      m.tint.value.copy(v.tint);
      v.unit.root.position.y = v.pos.y - k * 0.4;
      v.unit.setShadowScale(1 - k);
      v.unit.face(this.camera);
      this.tmpQ.setFromAxisAngle(this.zAxis, -Math.sign(m.flip.value - 0.5) * k * 0.9);
      v.unit.body.quaternion.multiply(this.tmpQ);
      if (k >= 1) {
        this.disposeUnit(v);
        this.enemyVis.delete(id);
        this.overlay.removeBar(id);
      }
    }
  }

  private syncProjectiles(s: GameState, a: number, dt: number): void {
    const alive = new Set<number>();
    for (const p of s.projectiles) {
      alive.add(p.id);
      let v = this.projVis.get(p.id);
      if (!v) {
        if (p.kind === 'fireball') {
          // 手繪火球 4 格循環，依飛行方向旋轉
          const t = this.tex.fireball.clone();
          t.repeat.set(1 / FX.fireball.frames, 1);
          const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
          spr.scale.set(1.7, 1.7, 1);
          spr.renderOrder = 6;
          spr.userData.tex = t;
          v = { obj: spr, kind: 'fireball' };
        } else if (p.kind === 'arrow' || p.kind === 'deathArrow') {
          // 手繪箭矢（批次003 HUM-S08）：索命箭／火／冰／普通
          // 2026-12-04 使用者：火＋冰同時裝時每一發兩種效果都有 → 同一支箭疊上火焰與冰霜兩層
          const owner = s.heroes.find((h) => h.id === p.ownerId);
          const keys: (keyof typeof FX)[] = [];
          // 2026-12-04 使用者：索命箭開啟時，索命箭特效蓋過原石特效（只顯示索命箭；燃燒／凍結效果照常）
          if (p.kind === 'deathArrow') keys.push('arrowDeath');
          else {
            if (owner?.elemFire) keys.push('arrowFire');
            if (owner?.elemIce) keys.push('arrowIce');
          }
          if (!keys.length) keys.push('arrow');
          // 2026-12-04 使用者：元素箭矢（火／冰）縮小 0.72→0.5；索命箭維持 0.72
          const ELEM_H = 0.5;
          const spr = this.fxSprite(keys[0], keys[0] === 'arrow' ? 0.27 : keys[0] === 'arrowDeath' ? 0.72 : ELEM_H);
          spr.userData.fxKey = keys[0];
          // 第二、三層：稍微錯開、略小，兩種光效都看得到
          spr.userData.layers = keys.slice(1).map((k, i) => {
            const l = this.fxSprite(k, ELEM_H * (0.9 - i * 0.08));
            l.userData.fxKey = k;
            l.userData.dy = (i + 1) * 0.07;
            l.renderOrder = 7 + i;
            this.scene.add(l);
            return l;
          });
          v = { obj: spr, kind: p.kind };
        } else if (p.kind === 'holyBolt') {
          // 女神聖光彈（批次002 HUM-S06）4 格循環，依飛行方向旋轉；
          // 祭司的聖光彈（批次017 HUM-S17 四芒星光彈）：發射者是英雄就用這個
          const priest = s.heroes.some((h) => h.id === p.ownerId);
          const key = priest ? 'priestBolt' : 'holyBolt';
          const spr = this.fxSprite(key, priest ? 1.0 : 0.85);
          spr.userData.fxKey = key;
          v = { obj: spr, kind: 'holyBolt' };
        } else if (p.kind === 'fireBomb') {
          const spr = new THREE.Sprite(new THREE.SpriteMaterial({
            map: this.tex.glow, color: 0xff5a18,
            transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
          }));
          spr.scale.set(1.1, 1.1, 1);
          spr.renderOrder = 6;
          v = { obj: spr, kind: p.kind };
        } else {
          const shield = p.kind === 'shield';
          const unit = new BillboardUnit(shield ? 'flyingShield' : 'throwAxe', this.tex.shadow);
          unit.body.renderOrder = 3;
          v = { obj: unit.root, kind: shield ? 'shield' : 'axe' };
          (v.obj as THREE.Object3D).userData.unit = unit;
        }
        this.scene.add(v.obj);
        this.projVis.set(p.id, v);
      }
      const x = p.px + (p.x - p.px) * a;
      const z = p.py + (p.y - p.py) * a;
      if (v.kind === 'holyBolt') {
        const bolt = v.obj as THREE.Sprite;
        const key = bolt.userData.fxKey as 'holyBolt' | 'priestBolt';
        if (key === 'priestBolt') {
          // 祭司：從杖頭的高度平飛
          v.obj.position.set(x, 1.5, z);
        } else {
          // 女神的聖光彈：從手上的高度往下飛
          const d = Math.hypot(x - s.statue.x, z - s.statue.y);
          v.obj.position.set(x, Math.max(1.1, 3.9 - d * 0.45), z);
        }
        this.setFxFrame(bolt, key, this.fxFrame(key, 12, p.id));
        bolt.material.rotation = this.screenAngle(p.x - p.px, p.y - p.py, bolt.material.rotation);
        this.additive.emit({
          x, y: v.obj.position.y, z, vy: 0.4, life: 0.35, size: 0.45, sizeEnd: 0.05, color: 0xffffff, colorEnd: 0xffc040,
        });
      } else if (v.kind === 'fireBomb') {
        // 燃燒彈：拋物線飛行，拖著火焰與黑煙
        const hv = this.heroVis.get(p.ownerId);
        const d0 = hv ? Math.hypot(x - hv.pos.x, z - hv.pos.z) : 0;
        const tgt = this.enemyVis.get(p.targetId);
        const d1 = tgt ? Math.hypot(tgt.pos.x - x, tgt.pos.z - z) : 0;
        const k = d0 + d1 > 0.01 ? d0 / (d0 + d1) : 1;
        const y = 1.2 + Math.sin(k * Math.PI) * Math.min(3, (d0 + d1) * 0.35);
        v.obj.position.set(x, y, z);
        const sc = 1.5 + Math.sin(this.vt * 30) * 0.2;
        v.obj.scale.set(sc, sc, 1);
        for (let i = 0; i < 2; i++) {
          this.additive.emit({
            x: x + (Math.random() - 0.5) * 0.3, y: y + (Math.random() - 0.5) * 0.3, z: z + (Math.random() - 0.5) * 0.3,
            vy: 0.8, life: 0.35, size: 0.6, sizeEnd: 0.1, color: 0xff9a30, colorEnd: 0xa01800,
          });
        }
        this.smoke.emit({ x, y, z, vy: 0.6, life: 0.6, size: 0.4, sizeEnd: 0.9, color: 0x302826, colorEnd: 0x181414, alpha: 0.5 });
      } else if (v.kind === 'fireball') {
        v.obj.position.set(x, 1.3, z);
        const spr = v.obj as THREE.Sprite;
        const t = spr.userData.tex as THREE.Texture;
        t.offset.x = (Math.floor(this.vt / 0.08) % FX.fireball.frames) / FX.fireball.frames;
        // 圖上火球朝右飛：轉到畫面上的飛行方向（往鏡頭方向的位移在畫面上會被壓扁）
        const dx = p.x - p.px;
        const dz = p.y - p.py;
        if (Math.abs(dx) + Math.abs(dz) > 1e-4) {
          const c = Math.cos(this.yaw);
          const s = Math.sin(this.yaw);
          spr.material.rotation = Math.atan2(-(dx * s + dz * c) * Math.sin(CAMERA_PITCH), dx * c - dz * s);
        }
        for (let i = 0; i < 1; i++) {
          this.additive.emit({
            x: x + (Math.random() - 0.5) * 0.2, y: 1.3 + (Math.random() - 0.5) * 0.2, z,
            vy: 0.6, life: 0.3, size: 0.6, sizeEnd: 0.1, color: 0xffb040, colorEnd: 0xc02000,
          });
        }
      } else if (v.kind === 'arrow' || v.kind === 'deathArrow') {
        v.obj.position.set(x, 1.25, z);
        const spr = v.obj as THREE.Sprite;
        const key = spr.userData.fxKey as keyof typeof FX;
        this.setFxFrame(spr, key, this.fxFrame(key, 14, p.id));
        spr.material.rotation = this.screenAngle(p.vx, p.vy, spr.material.rotation);
        // 索命箭殘影（2026-12-04 使用者）：每 0.03 秒在原地留一個同格的影子，0.22 秒內淡出縮小
        if (v.kind === 'deathArrow' && this.vt - ((spr.userData.ghostAt as number | undefined) ?? -1) >= 0.03) {
          spr.userData.ghostAt = this.vt;
          this.spawnGhost(spr, key, this.fxFrame(key, 14, p.id));
        }
        for (const l of (spr.userData.layers ?? []) as THREE.Sprite[]) {
          const lk = l.userData.fxKey as keyof typeof FX;
          l.position.set(x, 1.25 + (l.userData.dy as number), z);
          this.setFxFrame(l, lk, this.fxFrame(lk, 14, p.id + 2));
          l.material.rotation = spr.material.rotation;
        }
      } else if (v.kind === 'shield') {
        // 飛盾：高速旋轉，拖著藍白光
        const unit = v.obj.userData.unit as BillboardUnit;
        unit.root.position.set(x, 1.1, z);
        unit.shadow.position.y = -1.08;
        unit.face(this.camera);
        this.tmpQ.setFromAxisAngle(this.zAxis, -this.vt * 22);
        unit.body.quaternion.multiply(this.tmpQ);
        this.additive.emit({
          x, y: 1.1, z, vy: 0, life: 0.22, size: 0.7, sizeEnd: 0.1, color: 0xe0f0ff, colorEnd: 0x4080ff,
        });
        // 範圍傷害：盾牌兩側往外擴散的衝擊氣流（標示整條路線的打擊寬度）
        const sp = Math.hypot(p.vx, p.vy) || 1;
        const nx = -p.vy / sp;
        const nz = p.vx / sp;
        const w = KNIGHT_LEON.shieldThrow.hitRadius;
        for (const side of [1, -1]) {
          this.additive.emit({
            x, y: 0.5, z, vx: nx * side * w * 4, vz: nz * side * w * 4, vy: 0.2,
            life: 0.25, size: 0.55, sizeEnd: 0.9, color: 0xc8e4ff, colorEnd: 0x3060c0, alpha: 0.6,
          });
        }
      } else {
        const unit = v.obj.userData.unit as BillboardUnit;
        unit.root.position.set(x, 0.9, z);
        unit.shadow.position.y = -0.88;
        unit.face(this.camera);
        this.tmpQ.setFromAxisAngle(this.zAxis, -this.vt * 18 * Math.sign(p.vx || 1));
        unit.body.quaternion.multiply(this.tmpQ);
      }
    }
    for (const [id, v] of this.projVis) {
      if (alive.has(id)) continue;
      v.obj.removeFromParent();
      for (const l of (v.obj.userData.layers ?? []) as THREE.Sprite[]) {
        l.removeFromParent();
        l.material.dispose();
        (l.userData.tex as THREE.Texture).dispose();
      }
      const unit = v.obj.userData.unit as BillboardUnit | undefined;
      if (unit) unit.dispose();
      else {
        ((v.obj as THREE.Sprite).material as THREE.Material).dispose();
        (v.obj.userData.tex as THREE.Texture | undefined)?.dispose();
      }
      this.projVis.delete(id);
    }
    void dt;
  }

  private syncSummons(s: GameState, a: number, dt: number): void {
    const alive = new Set<number>();
    for (const sm of s.summons) {
      alive.add(sm.id);
      let v = this.summonVis.get(sm.id);
      if (!v) {
        v = { bird: new BillboardUnit('phoenix', this.tex.shadow), egg: new BillboardUnit('phoenixEgg', this.tex.shadow), flash: 0 };
        v.bird.body.renderOrder = 4;
        this.scene.add(v.bird.root, v.egg.root);
        this.summonVis.set(sm.id, v);
      }
      const x = sm.px + (sm.x - sm.px) * a;
      const z = sm.py + (sm.y - sm.py) * a;
      const egg = sm.phase === 'egg';
      const gy = this.sim ? posternGround(this.sim.map, x, z) : 0;
      v.bird.root.visible = !egg;
      v.egg.root.visible = egg;
      v.flash = Math.max(0, v.flash - dt * 6);
      if (egg) {
        // 鳳凰蛋：落在地上，越接近孵化抖得越厲害、越亮
        const left = Math.max(0, sm.phaseEndsAt - s.time);
        const k = 1 - left / FIRE_MAGE.phoenix.eggTime;
        v.egg.root.position.set(x + Math.sin(this.vt * (10 + k * 30)) * 0.04 * k, gy, z);
        v.egg.face(this.camera);
        v.egg.show('idle', Math.min(3, Math.floor(k * 4)));
        // 被打時閃白（2026-12-04 起敵人會打蛋）
        v.egg.material.uniforms.flash.value = Math.max(v.flash * 0.8, Math.max(0, Math.sin(this.vt * (4 + k * 12))) * k * 0.25);
        if (Math.random() < 0.3 + k * 0.6) {
          this.additive.emit({
            x: x + (Math.random() - 0.5) * 0.8, y: 0.2 + Math.random() * 0.4, z,
            vy: 1.5, life: 0.5, size: 0.35, sizeEnd: 0.05, color: 0xffd070, colorEnd: 0xd02000,
          });
        }
        continue;
      }
      // 飛行：上下起伏、拍翅（垂直壓扁）、拖著火焰尾巴
      const y = 2.1 + Math.sin(this.vt * 3) * 0.2 + gy;
      v.bird.root.position.set(x, y, z);
      v.bird.shadow.position.y = 0.02 + gy - y;
      v.bird.setShadowScale(0.8);
      v.bird.face(this.camera);
      // 拍翅 4 格循環
      v.bird.show('idle', Math.floor(this.vt / 0.09));
      const u = v.bird.material.uniforms;
      u.flip.value = this.sf(sm.facing) < 0 ? 1 : 0;
      u.flash.value = v.flash * 0.7;
      const hpK = sm.hp / sm.maxHp;
      u.opacity.value = 0.85 + 0.15 * hpK;
      for (let i = 0; i < 2; i++) {
        this.additive.emit({
          x: x - sm.facing * (0.5 + Math.random() * 0.4), y: y + 0.5 + (Math.random() - 0.5) * 0.4, z: z + (Math.random() - 0.5) * 0.3,
          vx: -sm.facing * 1.2, vy: 0.5, life: 0.45, size: 0.6, sizeEnd: 0.08, color: 0xffc040, colorEnd: 0xc01800,
        });
      }
    }
    for (const [id, v] of this.summonVis) {
      if (alive.has(id)) continue;
      this.disposeSummon(v);
      this.summonVis.delete(id);
    }
  }

  private disposeSummon(v: { bird: BillboardUnit; egg: BillboardUnit }): void {
    v.bird.root.removeFromParent();
    v.egg.root.removeFromParent();
    v.bird.dispose();
    v.egg.dispose();
  }

  private syncZones(s: GameState, a: number, dt: number): void {
    const alive = new Set<number>();
    for (const zn of s.zones) {
      alive.add(zn.id);
      let v = this.zoneVis.get(zn.id);
      if (!v) {
        const mat = new THREE.MeshBasicMaterial({
          map: this.tex.glow, color: zn.kind === 'fireStorm' ? 0xff6a20 : 0xd83a10, transparent: true,
          blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0,
        });
        const ground = new THREE.Mesh(new THREE.PlaneGeometry(zn.radius * 2.6, zn.radius * 2.6), mat);
        ground.rotation.x = -Math.PI / 2;
        ground.renderOrder = 2;
        this.scene.add(ground);
        v = { ground, born: this.vt, spin: 0, art: [] };
        this.zoneVis.set(zn.id, v);
        if (zn.kind !== 'fireStorm') {
          this.effects.push(new Decal(this.scene, this.tex.scorch, zn.x, zn.y, zn.radius * 2.4, this.vt, zn.endAt - s.time + 1.5));
          // 火海圖是斜看畫的：平貼地面，縱向拉長抵銷畫裡的透視，讓橢圓在地上變回圓形
          const bg = FX.burnGround;
          const w = (zn.radius * 2.1) / bg.ellipseW;
          const d = (w * bg.ellipseW) / (bg.ellipseRatio * bg.ellipseW * bg.aspect) * 1;
          const art = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({
            map: this.tex.burnGround, transparent: true, depthWrite: false, opacity: 0,
          }));
          art.rotation.x = -Math.PI / 2;
          art.renderOrder = 2;
          art.userData.dz = -(bg.centerY - 0.5) * d;
          this.scene.add(art);
          v.art.push(art);
        } else {
          // 2026-12-04 換成手繪旋轉 6 格（批次002 HUM-S04）＋腳下火焰漩渦 4 格：直立面向鏡頭，底部貼地
          const h = 4.6;
          const keys = ['fireStormSpin', 'fireStormGround'] as const;
          const zv = v;
          keys.forEach((key, i) => {
            const ww = i === 0 ? h * FX[key].aspect : zn.radius * 2.4;
            const hh = i === 0 ? h : ww / FX[key].aspect;
            const geo = new THREE.PlaneGeometry(ww, hh);
            geo.translate(0, i === 0 ? hh / 2 : 0, 0);
            const t = this.fxt(key).clone();
            t.repeat.set(1 / FX[key].frames, 1);
            const art = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, opacity: 0 }));
            art.renderOrder = i === 0 ? 5 : 4;
            art.userData.tex = t;
            art.userData.fxKey = key;
            this.scene.add(art);
            zv.art.push(art);
          });
        }
      }
      const x = zn.px + (zn.x - zn.px) * a;
      const z = zn.py + (zn.y - zn.py) * a;
      const left = zn.endAt - this.displayTime;
      const fade = Math.max(0, Math.min(1, (this.vt - v.born) / 0.25, left / 0.4));
      const mat = v.ground.material as THREE.MeshBasicMaterial;
      v.ground.position.set(x, 0.04, z);
      v.spin += dt;
      const rate = dt * 60;
      if (zn.kind === 'fireStorm') {
        // 火焰龍捲風：螺旋上升的火焰柱，越往上越寬
        mat.opacity = fade * (0.45 + Math.sin(this.vt * 12) * 0.1);
        // 本體旋轉 6 格＋腳下漩渦 4 格（面向鏡頭，輕微呼吸縮放）
        const t = this.vt - v.born;
        // 天賦「火焰龍捲」：半徑變大時整個跟著放大
        const r0 = (v.ground.userData.r0 ??= zn.radius) as number;
        const grow = Math.min(1, t / 0.3) * (zn.radius / r0);
        v.ground.scale.setScalar(zn.radius / r0);
        v.art.forEach((art, i) => {
          const m = art.material as THREE.MeshBasicMaterial;
          m.opacity = fade;
          const key = art.userData.fxKey as keyof typeof FX | undefined;
          if (key) (art.userData.tex as THREE.Texture).offset.x = this.fxFrame(key, i === 0 ? 14 : 10) / FX[key].frames;
          const sx = (1 + Math.sin(t * 13 + i * 2) * 0.04) * grow;
          art.scale.set(sx, grow, 1);
          art.quaternion.copy(this.camera.quaternion);
          if (i === 0) art.position.set(x, 0.02, z + 0.05);
          else art.position.set(x, 0.3, z - 0.05);
        });
        // 螺旋火星：從本體甩出去（數量比之前少，本體已經是主角）
        const n = Math.ceil(rate * 1.5 * fade);
        for (let i = 0; i < n; i++) {
          const hh = Math.random();
          const arm = (i % 3) * ((Math.PI * 2) / 3);
          const ang = v.spin * 8 + arm + hh * 5;
          const r = zn.radius * (0.15 + hh * hh * 0.85);
          this.additive.emit({
            x: x + Math.cos(ang) * r, y: 0.15 + hh * 3.8, z: z + Math.sin(ang) * r,
            vx: -Math.sin(ang) * 3.5, vy: 1.2, vz: Math.cos(ang) * 3.5,
            life: 0.45 + Math.random() * 0.15, size: 0.32 + hh * 0.3, sizeEnd: 0.05,
            color: hh < 0.2 ? 0xffc060 : 0xff6a18, colorEnd: 0x701000, drag: 1.5, alpha: 0.75,
          });
        }
        if (Math.random() < rate * 0.4 * fade) {
          const ang = Math.random() * Math.PI * 2;
          this.smoke.emit({
            x: x + Math.cos(ang) * zn.radius, y: 2.5 + Math.random(), z: z + Math.sin(ang) * zn.radius,
            vy: 1.2, life: 0.8, size: 0.6, sizeEnd: 1.4, color: 0x3a2a22, colorEnd: 0x161210, alpha: 0.4,
          });
        }
      } else {
        // 燃燒地面：紅光脈動＋地上冒小火苗
        mat.opacity = fade * (0.25 + Math.sin(this.vt * 7 + zn.id) * 0.08);
        for (const art of v.art) {
          // 火海：閃爍的亮度變化（兩個不同頻率疊在一起比較像火）
          (art.material as THREE.MeshBasicMaterial).opacity = fade * (0.85 + Math.sin(this.vt * 11 + zn.id) * 0.08 + Math.sin(this.vt * 17) * 0.07);
          art.position.set(x, 0.05, z + (art.userData.dz as number));
        }
        const want = rate * 0.5 * fade;
        const n = Math.floor(want) + (Math.random() < want % 1 ? 1 : 0);
        for (let i = 0; i < n; i++) {
          const ang = Math.random() * Math.PI * 2;
          const r = Math.sqrt(Math.random()) * zn.radius;
          this.additive.emit({
            x: x + Math.cos(ang) * r, y: 0.1, z: z + Math.sin(ang) * r,
            vy: 1.4 + Math.random(), life: 0.4 + Math.random() * 0.25, size: 0.42, sizeEnd: 0.05,
            color: 0xff8a20, colorEnd: 0x801000, alpha: 0.8,
          });
        }
      }
    }
    for (const [id, v] of this.zoneVis) {
      if (alive.has(id)) continue;
      for (const m of [v.ground, ...v.art]) {
        m.removeFromParent();
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
        (m.userData.tex as THREE.Texture | undefined)?.dispose();
      }
      this.zoneVis.delete(id);
    }
  }

  private updateStatue(dt: number): void {
    // 溫泉：手繪熱氣、波光、冒泡、泉水流、火盆火星（批次007）
    this.spring?.update(this.vt, dt, this.additive);
    this.statueUnit.face(this.camera);
    // 活體女神：緩緩漂浮
    this.statueUnit.body.position.y = 0.15 + Math.sin(this.vt * 1.4) * 0.12;
    // 待機呼吸循環；射聖光彈時播施法 4 格
    const castT = (this.vt - this.statueCastAt) / STATUE_CAST_DUR;
    if (castT >= 0 && castT < 1) this.statueUnit.show('cast', Math.floor(castT * 4));
    else this.statueUnit.show('idle', Math.floor(this.vt / IDLE_FRAME_SEC));
    this.statueFlash = Math.max(0, this.statueFlash - dt * 5);
    const m = this.statueUnit.material.uniforms;
    m.flash.value = this.statueFlash * 0.6;
    const hpRatio = this.sim ? this.sim.state.statue.hp / this.sim.state.statue.maxHp : 1;
    // 神像受損時染上一點紅
    m.tint.value.setRGB(1, 0.75 + hpRatio * 0.25, 0.75 + hpRatio * 0.25);
    this.statueGlow.material.opacity = (0.35 + Math.sin(this.vt * 2) * 0.08) * (0.4 + hpRatio * 0.6);
    // 2026-12-04 使用者：女神不再變半透明（前後遮擋交給腳底深度判斷）
    m.opacity.value = 1;
    this.statueUnit.material.depthWrite = true;
  }

  private updateCamera(dt: number): void {
    const hv = this.heroVis.get(this.localHeroId);
    const goal = this.camFree ? this.camGoal : hv?.pos;
    if (goal) {
      // 切換畫面時快一點滑過去（不瞬移，比較不暈）
      const k = 1 - Math.exp(-(this.camFree ? 14 : 8) * dt);
      this.camTarget.x += (goal.x - this.camTarget.x) * k;
      this.camTarget.z += (goal.z - this.camTarget.z) * k;
    }
    this.zoom += (this.zoomTarget - this.zoom) * Math.min(1, dt * 12);
    const d = this.distance * this.zoom;
    this.yaw += (this.yawTarget - this.yaw) * Math.min(1, dt * 16);
    this.camera.position.set(
      this.camTarget.x + Math.sin(this.yaw) * Math.cos(CAMERA_PITCH) * d,
      Math.sin(CAMERA_PITCH) * d,
      this.camTarget.z + Math.cos(this.yaw) * Math.cos(CAMERA_PITCH) * d,
    );
    this.camera.lookAt(this.camTarget.x, 0.8, this.camTarget.z);
    // 畫面震動：強度平方，衰減快
    this.trauma = Math.max(0, this.trauma - dt * 2.2);
    const sh = this.trauma * this.trauma;
    if (sh > 0) {
      const t = this.vt * 60;
      this.camera.position.x += (Math.sin(t * 1.3) + Math.sin(t * 2.9)) * 0.18 * sh;
      this.camera.position.y += (Math.sin(t * 1.7 + 1) + Math.sin(t * 3.1)) * 0.14 * sh;
      this.camera.rotation.z += Math.sin(t * 2.3) * 0.006 * sh;
    }
  }

  /** 掉落金幣圖案（2026-12-05 使用者：所有怪物都會掉金幣圖案）：從屍體彈出、落地彈一下，再飛向擊殺的英雄。
   *  2026-12-06：改用 HUM-I04 王國星紋金幣定稿圖（coin_spin 4 格旋轉；落地彈跳時短暫用 coin_ground 平躺） */
  private coinFrames: THREE.Texture[] | null = null;
  private coinGround: THREE.Texture | null = null;
  private dropCoins(x: number, z: number, killerId: number, gold: number): void {
    if (!this.coinFrames) {
      const dir = `${import.meta.env.BASE_URL}assets/shared/coin/`;
      const sheet = loadFxTexture(`${dir}coin_spin.webp`);
      // 4 格各一份（共用同一張圖），換格時只換 map，不用改 UV
      this.coinFrames = [0, 1, 2, 3].map((k) => {
        const t = sheet.clone();
        t.repeat.set(0.25, 1);
        t.offset.set(k * 0.25, 0);
        return t;
      });
      this.coinGround = loadFxTexture(`${dir}coin_ground.webp`);
    }
    const frames = this.coinFrames;
    const ground = this.coinGround!;
    /** 旋轉順序：正面→斜→側面→背面→側面→斜 */
    const SPIN = [0, 1, 2, 3, 2, 1];
    // 金幣數量：一般 1～2 枚、多的 3～6 枚（只是畫面，金幣在規則層已經加好了）
    const n = Math.min(6, 1 + Math.floor(Math.log10(1 + gold) * 1.3));
    const t0 = this.vt;
    for (let i = 0; i < n; i++) {
      const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: frames[0], transparent: true, depthWrite: false }));
      spr.scale.set(0.75, 0.75, 1);
      const phase = Math.floor(Math.random() * SPIN.length);
      spr.renderOrder = 7;
      this.scene.add(spr);
      const ang = Math.random() * Math.PI * 2;
      const sp = 1.2 + Math.random() * 1.6;
      const vx = Math.cos(ang) * sp;
      const vz = Math.sin(ang) * sp;
      const vy = 4 + Math.random() * 2;
      const delay = i * 0.04;
      // 落地躺一下（約 0.2 秒）再飛向英雄
      const flyAt = Math.max(0.75, (2 * vy) / 14 + (2 * vy * 0.3) / 14 + 0.2) + i * 0.06;
      let fx = 0, fy = 0, fz = 0;
      this.effects.push({
        update: (vt) => {
          const t = vt - t0 - delay;
          if (t < 0) { spr.visible = false; return true; }
          spr.visible = true;
          if (t < flyAt) {
            // 彈出：拋物線，落地後小彈一下
            const tb = 2 * vy / 14;
            let y: number;
            if (t < tb) y = 0.6 + vy * t - 7 * t * t;
            else { const u = t - tb; y = 0.6 + Math.max(0, vy * 0.3 * u - 7 * u * u); }
            const k = Math.min(t, tb * 1.3);
            fx = x + vx * k * 0.5;
            fz = z + vz * k * 0.5;
            fy = Math.max(0.3, y);
            // 第一次落地後、小彈跳結束（躺在地上）那段用平躺的圖，其餘時間 4 格循環轉動
            const flat = t >= tb + (2 * vy * 0.3) / 14;
            const map = flat ? ground : frames[SPIN[(phase + Math.floor(t * 14)) % SPIN.length]];
            if (spr.material.map !== map) spr.material.map = map;
            // 平躺圖的金幣在圖的下半部，放低一點才會貼地
            spr.position.set(fx, flat ? 0.42 : fy, fz);
            return true;
          }
          // 飛向擊殺的英雄
          const hv = this.heroVis.get(killerId);
          const k = Math.min(1, (t - flyAt) / 0.35);
          if (!hv || k >= 1) return false;
          const fm = frames[SPIN[(phase + Math.floor(t * 18)) % SPIN.length]];
          if (spr.material.map !== fm) spr.material.map = fm;
          const tx = hv.pos.x, ty = 1.2, tz = hv.pos.z;
          const e = k * k;
          spr.position.set(fx + (tx - fx) * e, fy + (ty - fy) * e + Math.sin(k * Math.PI) * 0.8, fz + (tz - fz) * e);
          spr.material.opacity = 1 - k * 0.5;
          return true;
        },
        dispose: () => {
          spr.removeFromParent();
          spr.material.dispose();
        },
      });
    }
  }

  /** 掉寶（2026-12-06 簡易掉寶）：裝備圖示從屍體彈高、落地發光一下，再飛向擊殺的英雄 */
  private readonly lootTex = new Map<string, THREE.Texture>();
  private dropLoot(x: number, z: number, killerId: number, itemId: string): void {
    let tex = this.lootTex.get(itemId);
    if (!tex) {
      tex = loadFxTexture(itemIcon(itemId));
      this.lootTex.set(itemId, tex);
    }
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    spr.renderOrder = 8;
    this.scene.add(spr);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.glow, color: 0xffd870, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.renderOrder = 7;
    this.scene.add(glow);
    const t0 = this.vt;
    const ang = Math.random() * Math.PI * 2;
    const vx = Math.cos(ang) * 0.8;
    const vz = Math.sin(ang) * 0.8;
    const vy = 6.5;
    const tb = (2 * vy) / 14;
    const flyAt = 1.25;
    let fx = x, fy = 0.6, fz = z;
    this.effects.push({
      update: (vt) => {
        const t = vt - t0;
        const S = 0.9;
        if (t < flyAt) {
          let y: number;
          if (t < tb) y = 0.6 + vy * t - 7 * t * t;
          else { const u = t - tb; y = 0.6 + Math.max(0, vy * 0.25 * u - 7 * u * u); }
          const k = Math.min(t, tb);
          fx = x + vx * k;
          fz = z + vz * k;
          fy = Math.max(0.55, y);
          spr.position.set(fx, fy, fz);
          spr.scale.set(S, S, 1);
          // 落地後光暈脈動
          const pulse = t > tb ? 0.75 + 0.25 * Math.sin((t - tb) * 14) : 0.55;
          glow.position.set(fx, fy, fz);
          glow.scale.set(2.2 * pulse, 2.2 * pulse, 1);
          glow.material.opacity = 0.85;
          return true;
        }
        const hv = this.heroVis.get(killerId);
        const k = Math.min(1, (t - flyAt) / 0.45);
        if (!hv || k >= 1) return false;
        const tx = hv.pos.x, ty = 1.3, tz = hv.pos.z;
        const e = k * k;
        const px = fx + (tx - fx) * e, py = fy + (ty - fy) * e + Math.sin(k * Math.PI) * 1.2, pz = fz + (tz - fz) * e;
        spr.position.set(px, py, pz);
        spr.scale.set(S * (1 - k * 0.5), S * (1 - k * 0.5), 1);
        glow.position.set(px, py, pz);
        glow.material.opacity = 0.85 * (1 - k);
        return true;
      },
      dispose: () => {
        spr.removeFromParent();
        spr.material.dispose();
        glow.removeFromParent();
        glow.material.dispose();
      },
    });
  }

  /** 野豬突擊：衝刺到什麼時候（揚塵用） */
  private readonly chargeTrail = new Map<number, number>();

  private shake(amount: number): void {
    // 設定「畫面震動」關閉
    if (!settings().shake) return;
    this.trauma = Math.min(0.8, this.trauma + amount);
  }

  private readonly proj = new THREE.Vector3();
  private toScreen(x: number, y: number, z: number): [number, number, boolean] {
    this.proj.set(x, y, z).project(this.camera);
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const vis = this.proj.z < 1 && Math.abs(this.proj.x) < 1.2 && Math.abs(this.proj.y) < 1.2;
    return [(this.proj.x * 0.5 + 0.5) * w, (-this.proj.y * 0.5 + 0.5) * h, vis];
  }

  private updateOverlay(s: GameState): void {
    const ov = this.overlay;
    const cfg = settings();
    const heroById = new Map(s.heroes.map((h) => [h.id, h]));
    for (const [id, v] of this.heroVis) {
      const [sx, sy, vis] = this.toScreen(v.pos.x, v.pos.y + v.unit.height * 0.75, v.pos.z);
      ov.setAnchor(id, sx, sy, vis);
      ov.markLive(id);
      // 2026-12-08 使用者：關卡內每位英雄頭上顯示血量（HP）；倒地時隱藏
      const h = heroById.get(id);
      const showBar = !!h && h.alive && (cfg.heroBar || cfg.heroName);
      if (showBar && h) {
        const [bx, by, bv] = this.toScreen(v.pos.x, v.pos.y + v.unit.height + 0.12, v.pos.z);
        ov.setHeroBar(id, bx, by, h.hp / h.maxHp, Math.ceil(h.hp), Math.round(h.maxHp), cfg.heroBar, cfg.heroBarNum,
          cfg.heroName ? this.heroLabel(h.kind, h.playerId) : '', id === this.localHeroId, bv && v.unit.root.visible);
      } else ov.hideHeroBar(id);
    }
    const byId = new Map(s.enemies.map((en) => [en.id, en]));
    for (const [id, v] of this.enemyVis) {
      const top = v.unit.height * 0.92 * v.scale;
      const [sx, sy, onScreen] = this.toScreen(v.pos.x, v.pos.y + top * 0.75, v.pos.z);
      const vis = onScreen && v.unit.root.visible;
      ov.setAnchor(id, sx, sy, vis);
      ov.markLive(id);
      const e = v.deadAt < 0 ? byId.get(id) : undefined;
      if (e) {
        const [bx, by] = this.toScreen(v.pos.x, v.pos.y + top + 0.15, v.pos.z);
        // 2026-12-08 設定頁：怪物頭上狀態（預設菁英／Boss／野怪，「一般怪物也顯示」打開才全部）
        const tags = cfg.enemyStatus && (cfg.enemyStatusAll || e.elite || e.boss || e.camp || e.linkBy || e.frenzyUntil) ? enemyStatusTags(e, s.time) : '';
        ov.setBar(id, bx, by, e.hp / e.maxHp, this.vt < v.stunUntil, vis, e.camp?.level, tags);
        // 野豬突擊：衝刺時腳下揚起塵土
        if (this.vt < (this.chargeTrail.get(id) ?? 0) && Math.random() < 0.7) {
          this.burst(new THREE.Vector3(v.pos.x, 0.25, v.pos.z), 3, 2.5, 0xb8a888, 0x6a5a40, 0.5, false);
        }
      } else {
        ov.removeBar(id);
      }
    }
    const st = s.statue;
    const [sx, sy, vis] = this.toScreen(st.x, this.world.pedestalTop + 3.2, st.y);
    ov.setAnchor(st.id, sx, sy, vis);
    ov.markLive(st.id);
    for (const n of this.npcUnits) {
      const p = n.unit.root.position;
      const [lx, ly, lv] = this.toScreen(p.x, n.unit.height + 0.35, p.z);
      ov.setLabel(`npc-${n.shop}`, SHOP_NAMES[n.shop], lx, ly, lv, this.hover === n.shop);
    }
    // 墓碑頭上的復活倒數
    for (const h of s.heroes) {
      const t = this.tombs.get(h.id);
      const key = `tomb-${h.id}`;
      if (!t || !t.unit.root.visible) {
        ov.setLabel(key, '', 0, 0, false, false);
        continue;
      }
      const p = t.unit.root.position;
      const [tx, ty, tv] = this.toScreen(p.x, t.unit.height + 0.3, p.z);
      ov.setLabel(key, `${Math.max(0, h.respawnAt - s.time).toFixed(0)} 秒`, tx, ty, tv, false);
    }
    const [gx, gy, gv] = this.toScreen(st.x, this.world.pedestalTop + 6, st.y);
    ov.setLabel('goddess', '光輝女神', gx, gy, gv && this.hover === 'goddess', true);
    ov.update(this.vt);
  }

  private bottomInset = 0;

  /** 設定底部被 UI 蓋住的高度（px） */
  setBottomInset(px: number): void {
    if (Math.abs(px - this.bottomInset) < 1) return;
    this.bottomInset = px;
    this.resize();
  }

  /** 給小地圖用：目前鏡頭看的地面中心 */
  cameraFocus(): [number, number] {
    return [this.camTarget.x, this.camTarget.z];
  }

  private readonly raycaster = new THREE.Raycaster();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private marker: THREE.Mesh | null = null;

  /** 螢幕座標 → 地面上的世界座標 [x, z]（滑鼠移動用） */
  groundPoint(sx: number, sy: number): [number, number] | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((sx - rect.left) / rect.width) * 2 - 1, -((sy - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.groundPlane, hit) ? [hit.x, hit.z] : null;
  }

  /** 本機英雄目前畫面上的位置 [x, z] */
  localHeroPos(): [number, number] | null {
    const v = this.heroVis.get(this.localHeroId);
    return v ? [v.pos.x, v.pos.z] : null;
  }

  /** 滑鼠移動的目標標記；傳 null 隱藏 */
  setMoveMarker(p: [number, number] | null): void {
    if (!this.marker) {
      this.marker = new THREE.Mesh(
        new THREE.RingGeometry(0.35, 0.5, 32),
        new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.8, depthWrite: false }),
      );
      this.marker.rotation.x = -Math.PI / 2;
      this.marker.renderOrder = 4;
      this.scene.add(this.marker);
    }
    this.marker.visible = p !== null;
    if (p) {
      this.marker.position.set(p[0], 0.05, p[1]);
      const s = 1 + Math.sin(this.vt * 10) * 0.12;
      this.marker.scale.set(s, s, s);
    }
  }

  /** 暫停時：畫面靜止，只重畫一次（例如視窗大小改變） */
  renderStatic(): void {
    this.renderer.render(this.scene, this.camera);
  }

  /** 右鍵拖曳轉動視角（像素） */
  rotateBy(dxPixels: number): void {
    this.yawTarget -= dxPixels * 0.006;
  }
  /** 視角轉回預設 */
  resetRotation(): void {
    // 轉最近的方向回到 0
    const tau = Math.PI * 2;
    const k = Math.round(this.yawTarget / tau);
    this.yaw -= k * tau;
    this.yawTarget = 0;
  }
  /** 鏡頭目前的水平角度（給方向鍵換算用） */
  cameraYaw(): number {
    return this.yaw;
  }
  /** 規則層的左右朝向（世界 x）→ 畫面上的左右（鏡頭轉到背面時左右相反） */
  private sf(facing: number): number {
    return Math.cos(this.yaw) >= 0 ? facing : -facing;
  }

  /** 滑鼠滾輪縮放視角；delta > 0 拉遠 */
  zoomBy(delta: number): void {
    this.zoomTarget = Math.max(0.55, Math.min(1.15, this.zoomTarget * Math.exp(delta * 0.0012)));
  }

  /** 雙指捏合縮放：ratio > 1 拉遠（範圍同滾輪） */
  zoomScale(ratio: number): void {
    this.zoomTarget = Math.max(0.55, Math.min(1.15, this.zoomTarget * ratio));
  }
  /** 雙指轉動：直接加角度（弧度），畫面跟著手指轉 */
  rotateRad(rad: number): void {
    this.yawTarget += rad;
  }

  /** 點選判定：游標下是女神、道具商人、武器鍛造師，或什麼都沒有 */
  pick(sx: number, sy: number): PickTarget {
    // 2026-12-04 使用者：滑鼠在倉庫、交易框等視窗上時，不能穿透去點到後面的 NPC／女神
    const top = document.elementFromPoint(sx, sy);
    if (top && top !== this.renderer.domElement && !top.closest('.overlay')) return null;
    // 點到 NPC 名牌也算（名牌比角色好點，手機特別需要）
    const lab = this.overlay.labelAt(sx, sy, 4);
    if (lab?.startsWith('npc-')) return lab.slice(4) as PickTarget;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((sx - rect.left) / rect.width) * 2 - 1, -((sy - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const targets: [THREE.Object3D, PickTarget][] = this.npcUnits.map((n) => [n.unit.body, n.shop]);
    if (this.statueUnit) targets.push([this.statueUnit.body, 'goddess']);
    const hits = this.raycaster.intersectObjects(targets.map((t) => t[0]), false);
    // 2026-12-03 使用者：只有指在角色本身（不透明的像素）上才算，圖片四周的透明區不算
    for (const h of hits) {
      if (!h.uv || !opaqueAt(h.object as THREE.Mesh, h.uv)) continue;
      return targets.find((t) => t[0] === h.object)?.[1] ?? null;
    }
    return null;
  }

  setHover(t: PickTarget): void {
    this.hover = t;
  }

  /** 商人或女神的地面位置（英雄自動走過去用） */
  targetPosition(t: Exclude<PickTarget, null>): [number, number] {
    if (t === 'goddess') return [this.statueUnit.root.position.x, this.statueUnit.root.position.z];
    const n = this.npcUnits.find((u) => u.shop === t)!;
    return [n.unit.root.position.x, n.unit.root.position.z];
  }

  private updateNpcs(): void {
    for (const n of this.npcUnits) {
      n.unit.face(this.camera);
      // 待機 4 格（批次004 HUM-N01），每位商人錯開節奏
      n.unit.show('idle', Math.floor(this.vt / 0.45 + n.unit.root.position.x * 0.37));
      const m = n.unit.material.uniforms;
      m.flip.value = this.sf(n.facing) < 0 ? 1 : 0;
      const hl = this.hover === n.shop ? 1.25 : 1;
      m.tint.value.setRGB(hl, hl, hl);
      // 待機時輕輕上下晃
      n.unit.body.position.y = Math.abs(Math.sin(this.vt * 1.6 + (n.facing > 0 ? 0 : 1.3))) * 0.06;
    }
    if (this.hover === 'goddess') {
      const m = this.statueUnit.material.uniforms;
      m.flash.value = Math.max(m.flash.value as number, 0.12 + Math.sin(this.vt * 6) * 0.06);
    }
  }

  /** 神像在螢幕上的位置（HUD 畫畫面外的指示箭頭用） */
  statueScreen(): [number, number, boolean] {
    const sp = this.statueUnit.root.position;
    let [x, y] = this.toScreen(sp.x, 2.5, sp.z);
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    // 女神在鏡頭後方（畫面下方很遠）時，投影結果會上下左右顛倒 → 以畫面中心翻回來，並推到很遠
    // （2026-12-05 使用者：女神在左下，指標卻指右上）
    if (this.proj.z > 1) {
      x = w / 2 - (x - w / 2) * 1000;
      y = h / 2 - (y - h / 2) * 1000;
    }
    return [x, y, x > 0 && x < w && y > 0 && y < h];
  }

  // ------------------------------------------------------------
  private targetPoint(id: number, fallback: THREE.Vector3): THREE.Vector3 {
    const v = this.enemyVis.get(id);
    if (v) fallback.set(v.pos.x, v.unit.height * 0.4, v.pos.z);
    return fallback;
  }

  private playEvent(ev: GameEvent): void {
    const vt = this.vt;
    try {
      this.onPlayEvent(ev);
    } catch (err) {
      console.error(err);
    }
    switch (ev.type) {
      case 'damage': {
        if (ev.targetKind === 'enemy') {
          const v = this.enemyVis.get(ev.targetId);
          if (v) v.flashUntil = vt + 0.07;
          // 旋風迴旋斬命中火花（批次008）
          if (ev.skill === 'whirlwind' && v && Math.random() < 0.6) this.fx('wwHit', new THREE.Vector3(v.pos.x, 1.0, v.pos.z + 0.1), 1.3, 0.3);
          this.overlay.spawnNumber(ev.targetId, ev.amount, ev.crit ? 'crit' : 'hero', vt);
          this.combo += 1;
          this.comboLastHit = vt;
          this.comboBumpAt = vt;
        } else if (ev.targetKind === 'summon') {
          const m = this.summonVis.get(ev.targetId);
          if (m) m.flash = 1;
        } else if (ev.targetKind === 'hero') {
          const v = this.heroVis.get(ev.targetId);
          if (v) v.flashUntil = vt + 0.07;
          this.overlay.spawnNumber(ev.targetId, ev.amount, 'hurt', vt);
          if (ev.targetId === this.localHeroId) this.onUiEvent(ev);
        } else {
          this.statueFlash = 1;
          this.overlay.spawnNumber(ev.targetId, ev.amount, 'statue', vt);
          this.onUiEvent(ev);
        }
        break;
      }
      case 'knock': {
        const v = this.enemyVis.get(ev.targetId);
        if (v && ev.stun > 0) v.stunUntil = Math.max(v.stunUntil, vt + ev.stun);
        break;
      }
      case 'castStart': {
        const fa = FIRE_MAGE.fireArrow;
        const total = ev.castTime + (ev.count - 1) * fa.interval + fa.flightTime;
        const hv = this.heroVis.get(ev.heroId);
        if (hv) this.playAct(hv, 'cast', Math.max(ACT_DUR.cast, ev.castTime + 0.15));
        const heroPos = () => (hv ? hv.pos : null);
        // 腳下法陣（跟著法師移動）
        this.effects.push(new MagicCircle(
          this.scene, this.tex.fireCircle, 0xffffff, new THREE.Vector3(hv?.pos.x ?? 0, 0.04, hv?.pos.z ?? 0),
          1.5, vt, ev.castTime + (ev.count - 1) * fa.interval + 0.25, 0.22, heroPos, false,
        ));
        // 目標上空法陣
        const sky = new THREE.Vector3(ev.tx, fa.skyHeight, ev.ty);
        this.effects.push(new MagicCircle(this.scene, this.tex.fireCircle, 0xffffff, sky, 2.3, vt, total + 0.3, ev.castTime * 0.9, undefined, false));
        // 目標地面預警圈
        this.effects.push(new MagicCircle(this.scene, this.tex.circle, 0x80200a, new THREE.Vector3(ev.tx, 0.05, ev.ty), 1.3, vt, total + 0.1, ev.castTime));
        // 聚氣：火星往法陣中心吸
        const end = vt + ev.castTime;
        this.effects.push(new CallbackEffect((t) => {
          if (t >= end) return false;
          for (let i = 0; i < 3; i++) {
            const ang = Math.random() * Math.PI * 2;
            const r = 2.4;
            this.additive.emit({
              x: sky.x + Math.cos(ang) * r, y: sky.y + (Math.random() - 0.5) * 0.4, z: sky.z + Math.sin(ang) * r,
              vx: -Math.cos(ang) * 4.5, vz: -Math.sin(ang) * 4.5, life: 0.45, size: 0.4, sizeEnd: 0.1,
              color: 0xffe080, colorEnd: 0xff3000,
            });
          }
          return true;
        }));
        this.lights.flash(ev.tx, fa.skyHeight - 1, ev.ty, 0xff6a20, 25, vt, total + 0.2);
        break;
      }
      case 'fireArrowLaunch': {
        const fa = FIRE_MAGE.fireArrow;
        if (ev.meteor) {
          this.launchMeteor(ev);
          break;
        }
        const from = new THREE.Vector3(ev.fromX, fa.skyHeight - 0.1, ev.fromY);
        const last = new THREE.Vector3(ev.fromX, 0.6, ev.fromY);
        const tp = this.enemyVis.get(ev.targetId);
        if (tp) last.set(tp.pos.x, tp.unit.height * 0.4, tp.pos.z);
        const flight = ev.hitTime - ev.time;
        this.effects.push(new FireArrowStreak(
          this.scene, this.tex.glow, this.camera, from,
          () => this.targetPoint(ev.targetId, last), vt, flight,
          (p) => {
            this.additive.emit({
              x: p.x + (Math.random() - 0.5) * 0.25, y: p.y, z: p.z + (Math.random() - 0.5) * 0.25,
              vx: (Math.random() - 0.5) * 1.5, vy: 1, vz: (Math.random() - 0.5) * 1.5,
              life: 0.3, size: 0.55, sizeEnd: 0.05, color: 0xffd060, colorEnd: 0xd02000,
            });
          },
          this.tex.fireArrow,
        ));
        this.effects.push(new GlowBurst(this.scene, this.tex.glow, 0xffa040, from, 1.8, vt, 0.15));
        break;
      }
      case 'fireArrowImpact':
        this.impactFireArrow(ev.x, ev.y, ev.hit);
        // 天賦「爆裂」小圈／「流星」落地爆炸（HUM-S16），大小跟著爆炸半徑
        if (ev.burst) this.anchoredFx('meteorImpact', new THREE.Vector3(ev.x, 0.02, ev.y + 0.05), ev.burst * 2.6 * (ev.meteor ? 1.15 : 0.9), ev.meteor ? 0.7 : 0.45);
        break;
      default:
        this.playOtherEvent(ev);
    }
  }

  private playOtherEvent(ev: GameEvent): void {
    const vt = this.vt;
    switch (ev.type) {
      case 'guardianAttack': {
        // 女神雙手聚光、播施法動作，並轉向目標
        this.statueCastAt = vt;
        const tv = this.enemyVis.get(ev.targetId);
        const stp = this.sim?.state.statue;
        const face = tv && stp && tv.pos.x < stp.x ? -1 : 1;
        this.statueUnit.material.uniforms.flip.value = this.sf(face) < 0 ? 1 : 0;
        this.effects.push(new GlowBurst(this.scene, this.tex.glow, 0xfff0a0, new THREE.Vector3((stp?.x ?? 0) + face * 0.9, this.world.pedestalTop + 2.4, (stp?.y ?? 0) + 0.3), 2.4, vt, 0.25));
        break;
      }
      case 'fireStormCast': {
        const sv = this.heroVis.get(ev.heroId);
        if (sv) this.playAct(sv, 'cast', ACT_DUR.cast, 0, 0, true);
        const p = new THREE.Vector3(ev.x, 1, ev.y);
        this.effects.push(new GlowBurst(this.scene, this.tex.glow, 0xff8030, p, 3.2, vt, 0.3));
        this.effects.push(new MagicCircle(this.scene, this.tex.circle, 0xff5018, new THREE.Vector3(ev.x, 0.05, ev.y), 2, vt, 0.5, 0.15));
        this.burst(p, 16, 5, 0xfff0a0, 0xff3000, 0.5);
        this.lights.flash(ev.x, 1.6, ev.y, 0xff7020, 20, vt, 0.3);
        this.shake(0.1);
        break;
      }
      case 'fireBombLaunch': {
        const hv = this.heroVis.get(ev.heroId);
        if (hv) {
          this.playAct(hv, 'cast', ACT_DUR.cast);
          const flip = hv.unit.material.uniforms.flip.value > 0.5 ? -1 : 1;
          this.effects.push(new GlowBurst(this.scene, this.tex.glow, 0xff6020,
            new THREE.Vector3(hv.pos.x + flip * 0.5 * Math.cos(this.yaw), 1.8, hv.pos.z - flip * 0.5 * Math.sin(this.yaw)), 1.8, vt, 0.18));
        }
        break;
      }
      case 'arrowLaunch': {
        const hv = this.heroVis.get(ev.heroId);
        if (hv && ev.skill === 'arrow') this.playAct(hv, 'attack', ACT_DUR.attack);
        break;
      }
      case 'arrowHit': {
        this.fx(ev.death ? 'deathHit' : 'arrowHit', new THREE.Vector3(ev.x, 1.2, ev.y + 0.1), ev.death ? 1.6 : 1.2, 0.3);
        break;
      }
      case 'archerRoll': {
        const hv = this.heroVis.get(ev.heroId);
        if (hv) this.playAct(hv, 'roll', Math.max(0.2, ev.endAt - ev.time));
        this.fx('rollDust', new THREE.Vector3(ev.fromX, 0.45, ev.fromY), 2.4, 0.45, 0, undefined, 0, this.screenLeft(ev.tx - ev.fromX, ev.ty - ev.fromY));
        break;
      }
      case 'frenzy': {
        const hv = this.heroVis.get(ev.heroId);
        if (hv) this.playAct(hv, 'cast', 0.8);
        break;
      }
      case 'deathMark': {
        const hv = this.heroVis.get(ev.heroId);
        if (hv) {
          this.fx('deathMark', new THREE.Vector3(hv.pos.x, 1.3, hv.pos.z), 3.0, 0.7, 0, () => hv.pos, 1.3);
          this.lights.flash(hv.pos.x, 1.6, hv.pos.z, 0xff2060, 30, vt, 0.35);
          this.shake(0.25);
        }
        break;
      }
      case 'freeze': {
        if (!ev.slow) {
          const v = this.enemyVis.get(ev.enemyId);
          if (v) this.burst(new THREE.Vector3(v.pos.x, 1, v.pos.z), 6, 2, 0xffffff, 0x60b8f0, 0.4);
        }
        break;
      }
      case 'shatter': {
        this.fx('shatter', new THREE.Vector3(ev.x, 1.0, ev.y + 0.15), 1.9, 0.4);
        break;
      }
      // ===== 祭司（批次017 HUM-S17～S22 手繪特效，2026-12-07） =====
      case 'priestBolt': {
        // 普攻聖光彈：有攻擊動作圖（批次015 6 格）就播攻擊，0.4 秒內播完（普攻間隔 0.45 秒）
        const hv = this.heroVis.get(ev.heroId);
        if (hv) {
          if (hv.unit.hasSheet('attack')) this.playAct(hv, 'attack', 0.4);
          else this.playAct(hv, 'cast', ACT_DUR.cast * 0.7);
        }
        break;
      }
      case 'holyBeam': {
        const hv = this.heroVis.get(ev.heroId);
        if (hv) {
          this.playAct(hv, 'cast', ACT_DUR.cast);
          // 祭司腳下的施放法陣（約 3 公尺寬）
          const hv0 = hv;
          this.anchoredFx('holyBeamCast', new THREE.Vector3(hv.pos.x, 0.05, hv.pos.z), 3 / FX.holyBeamCast.ringW, 0.6, { follow: () => hv0.pos });
        }
        // 範圍（半徑 7）不畫大圈：程式補一圈淡淡擴散的光
        this.effects.push(new GlowBurst(this.scene, this.tex.glow, 0xb0ffe0, new THREE.Vector3(ev.x, 0.6, ev.y), ev.radius * 1.6, vt, 0.45));
        // 每位被治療者身上：細碎光雨（腳下小光環約 1.2 公尺）
        for (const id of ev.targets) {
          const tv = this.heroVis.get(id);
          if (!tv) continue;
          this.anchoredFx('holyBeamRain', new THREE.Vector3(tv.pos.x, 0.05, tv.pos.z + 0.02), 1.3 / FX.holyBeamRain.ringW, 0.7, { follow: () => tv.pos });
        }
        if (ev.statue) {
          // 女神被補到：同一組光雨，縮小變淡
          const st = this.sim?.state.statue;
          if (st) this.anchoredFx('holyBeamRain', new THREE.Vector3(st.x, 0.05, st.y + 0.6), 1.0 / FX.holyBeamRain.ringW, 0.7).alphaMul = 0.55;
        }
        break;
      }
      case 'smite': {
        const hv = this.heroVis.get(ev.heroId);
        if (hv) this.playAct(hv, 'cast', ACT_DUR.cast);
        // 光之長釘從天上刺下（約 4 公尺高，尖端落在目標點）→ 落地衝擊 6 格（第 3～6 格外圈＝半徑）
        const at = new THREE.Vector3(ev.x, 0.05, ev.y);
        this.anchoredFx('smiteFall', at, 4 * FX.smiteFall.aspect, 0.26);
        const r = ev.radius;
        this.later(vt + 0.2, () => {
          this.anchoredFx('smiteImpact', at, (r * 2) / FX.smiteImpact.ringW, 0.7);
          this.lights.flash(at.x, 1.5, at.z, 0xffe090, 26, this.vt, 0.3);
          this.shake(0.12);
        });
        break;
      }
      case 'healWindCast': {
        const hv = this.heroVis.get(ev.heroId);
        if (hv) {
          this.playAct(hv, 'cast', ACT_DUR.cast);
          // 杖頭金色水旋（約 1.5 公尺）：朝面向那一邊甩出去
          const left = hv.unit.material.uniforms.flip.value > 0.5;
          const side = left ? -0.35 : 0.35;
          const hv0 = hv;
          const off = new THREE.Vector3(Math.cos(this.yaw) * side, 0, -Math.sin(this.yaw) * side);
          const fx = this.anchoredFx('healWindCast', new THREE.Vector3(hv.pos.x + off.x, 2.0, hv.pos.z + off.z), 1.7, 0.5,
            { flip: left, follow: () => hv0.pos.clone().add(off) });
          fx.mesh.renderOrder = 9;
        }
        break;
      }
      case 'healWindHop': {
        // 金色水流帶：從上一位拱到下一位（只有自己時繞一圈），到達時在對方身上濺起水花
        // 天賦「風之裁決」會跳到敵人身上：英雄找不到就找敵人
        const fromV = this.heroVis.get(ev.fromId) ?? this.enemyVis.get(ev.fromId);
        const toV = this.heroVis.get(ev.toId) ?? this.enemyVis.get(ev.toId);
        if (toV) {
          const a = fromV ?? toV;
          const ribbon = new FlowRibbon(this.scene, this.fxt('healWindFlow'), FX.healWindFlow.frames, FX.healWindFlow.aspect,
            () => new THREE.Vector3(a.pos.x, 1.4, a.pos.z), () => new THREE.Vector3(toV.pos.x, 1.2, toV.pos.z),
            this.camera, vt, 0.5, 0.6);
          this.effects.push(ribbon);
          this.later(vt + FlowRibbon.GROW, () => {
            this.anchoredFx('healWindSplash', new THREE.Vector3(toV.pos.x, 0.05, toV.pos.z + 0.03), 1.9, 0.5, { follow: () => toV.pos });
          });
        }
        break;
      }
      case 'sanctuary': {
        const hv = this.heroVis.get(ev.heroId);
        // 大招動作（批次015 HUM-H04-A2 第 2 列 4 格）；沒有圖就用施法動作
        if (hv) {
          if (hv.unit.hasSheet('ult')) this.playAct(hv, 'ult', 0.9);
          else this.playAct(hv, 'cast', ACT_DUR.cast * 1.2);
        }
        const tv = this.heroVis.get(ev.targetId);
        if (tv) {
          // 降臨 6 格（0.6 秒）→ 之後由英雄迴圈接頭頂小翅膀＋光罩循環
          this.sanctAt.set(ev.targetId, vt);
          this.anchoredFx('sanctuaryDescend', new THREE.Vector3(tv.pos.x, 0.05, tv.pos.z + 0.02), GameView.SANCT_RING / FX.sanctuaryDescend.ringW, 0.6,
            { follow: () => tv.pos });
          this.effects.push(new GlowBurst(this.scene, this.tex.glow, 0xfff6c0, new THREE.Vector3(tv.pos.x, 1.2, tv.pos.z), 5, vt, 0.6));
          this.lights.flash(tv.pos.x, 2, tv.pos.z, 0xfff0c0, 36, vt, 0.5);
        }
        break;
      }
      case 'fireballLaunch': {
        const hv = this.heroVis.get(ev.heroId);
        if (hv) {
          this.playAct(hv, 'cast', ACT_DUR.cast * 0.8);
          const flip = hv.unit.material.uniforms.flip.value > 0.5 ? -1 : 1;
          this.effects.push(new GlowBurst(this.scene, this.tex.glow, 0xffb050,
            new THREE.Vector3(hv.pos.x + flip * 0.5 * Math.cos(this.yaw), 1.8, hv.pos.z - flip * 0.5 * Math.sin(this.yaw)), 1.2, vt, 0.12));
        }
        break;
      }
      case 'explode': {
        const p = new THREE.Vector3(ev.x, ev.kind === 'axe' ? 0.8 : 1.1, ev.y);
        // 新版動作：自己的火球打中時，出手者還在出招就頓格
        if (ev.kind === 'fireball' && ev.ownerId !== undefined) {
          const ov = this.heroVis.get(ev.ownerId);
          if (ov?.smooth && ov.act) {
            ov.actImpact = true;
            this.hitStop(ov);
          }
        }
        if (ev.kind === 'holyBolt' && ev.ownerId !== undefined && this.heroVis.has(ev.ownerId)) {
          // 祭司聖光彈命中（批次017 HUM-S17 第 3 列）
          this.fx('priestBoltHit', p.clone().setZ(p.z + 0.1), 1.6, 0.3);
        } else if (ev.kind === 'holyBolt') {
          this.fx('holyBoltHit', p.clone().setZ(p.z + 0.1), 2.2, 0.35);
        } else if (ev.kind === 'fireBomb') {
          // 燃燒彈爆炸：大火球＋黑煙＋光＋震動
          // 手繪爆炸 6 格（0.5 秒播完）＋光暈與火星
          const size = 5.2;
          this.effects.push(new SheetFx(this.scene, this.tex.fireBombExplode, FX.fireBombExplode.frames,
            new THREE.Vector3(ev.x, 1.3, ev.y + 0.3), size, size, vt, 0.5));
          this.effects.push(new GlowBurst(this.scene, this.tex.glow, 0xff6018, p, 3.2, vt, 0.25));
          this.burst(p, 8, 7, 0xffc050, 0xc01800, 0.5);
          this.burst(new THREE.Vector3(ev.x, 0.6, ev.y), 8, 2, 0x3a3030, 0x181414, 1.1, false, -0.8);
          this.lights.flash(p.x, 1.6, p.z, 0xff6a20, 38, vt, 0.3);
          this.shake(0.3);
        } else if (ev.kind === 'fireball') {
          this.effects.push(new SheetFx(this.scene, this.tex.fireballHit, FX.fireballHit.frames, p.clone().setZ(p.z + 0.2), 2.4, 2.4, vt, 0.32));
          this.effects.push(new GlowBurst(this.scene, this.tex.glow, 0xff8a30, p, 1.8, vt, 0.15));
          this.burst(p, 5, 4, 0xffd070, 0xff3000, 0.4);
          this.lights.flash(p.x, 1.5, p.z, 0xff7020, 12, vt, 0.18);
        } else {
          this.burst(p, 6, 3, 0xd8d0c0, 0x605040, 0.3, false);
        }
        break;
      }
      case 'heroSlash': {
        const hv = this.heroVis.get(ev.heroId);
        if (hv) this.playAct(hv, 'attack', ACT_DUR.attack, ev.dirX, ev.dirY);
        // 手繪聖劍劍光（HUM-S03）：放在騎士前方，依方向左右翻轉；重擊更大
        const r = ev.range * 0.8;
        const ox = hv ? hv.pos.x : ev.x;
        const oz = hv ? hv.pos.z : ev.y;
        const sw = ev.range * (ev.heavy ? 2.3 : 1.9);
        this.sheetFx(this.tex.holySlash, 'holySlash', new THREE.Vector3(ox + ev.dirX * r * 0.45, 1.0, oz + ev.dirY * r * 0.45),
          sw, ev.heavy ? 0.3 : 0.24, 0, undefined, 0, this.screenLeft(ev.dirX, ev.dirY));
        if (ev.heavy) {
          const p = new THREE.Vector3(ox + ev.dirX * r * 0.7, 1, oz + ev.dirY * r * 0.7);
          this.effects.push(new GlowBurst(this.scene, this.tex.glow, 0xfff0b0, p, 2.6, vt, 0.16));
          this.shake(0.12);
        }
        break;
      }
      case 'shieldThrow': {
        const hv = this.heroVis.get(ev.heroId);
        if (hv) this.playAct(hv, 'attack', ACT_DUR.attack, ev.dirX, ev.dirY);
        break;
      }
      case 'fireNova': {
        const hv = this.heroVis.get(ev.heroId);
        // 瞬發範圍技：新版動作在出手格頓格
        if (hv) this.playAct(hv, 'cast', ACT_DUR.cast, 0, 0, true);
        const at = new THREE.Vector3(hv?.pos.x ?? ev.x, 0.05, hv?.pos.z ?? ev.y);
        // 手繪烈焰新星（批次002 HUM-S04），寬度對齊範圍
        this.fx('fireNova', new THREE.Vector3(at.x, 0.7, at.z), ev.radius * 2.3, 0.45);
        // 一圈往外噴的火焰
        // 範圍變大時火焰數量跟著增加，圈才不會稀疏（2026-12-04 半徑 3.2→6.5）
        const nFlames = Math.min(40, Math.round(16 * ev.radius / 3.2));
        for (let i = 0; i < nFlames; i++) {
          const ang = (i / nFlames) * Math.PI * 2;
          this.additive.emit({
            x: at.x + Math.cos(ang) * 0.5, y: 0.5 + Math.random() * 0.5, z: at.z + Math.sin(ang) * 0.5,
            vx: Math.cos(ang) * ev.radius * 2.6, vz: Math.sin(ang) * ev.radius * 2.6, vy: 0.6,
            life: 0.38, size: 0.9, sizeEnd: 0.2, color: 0xfff0a0, colorEnd: 0xd02000,
          });
        }
        this.lights.flash(at.x, 1.4, at.z, 0xff6a20, 30, vt, 0.3);
        this.shake(0.2);
        break;
      }
      case 'shieldChargeStart': {
        const hv = this.heroVis.get(ev.heroId);
        if (hv) {
          this.playAct(hv, 'cast', 0.3);
          // 手繪衝撞光（朝右，往左衝就翻轉）：跟著騎士，衝到目標為止
          const h = this.sim?.state.heroes.find((x) => x.id === ev.heroId);
          const dx = ev.tx - (h?.x ?? hv.pos.x);
          const dz = ev.ty - (h?.y ?? hv.pos.z);
          const dur = Math.max(0.15, Math.hypot(dx, dz) / KNIGHT_LEON.shieldCharge.speed);
          const left = this.screenLeft(dx, dz);
          const off = new THREE.Vector3();
          this.sheetFx(this.tex.chargeFront, 'chargeFront', new THREE.Vector3(hv.pos.x, 1.1, hv.pos.z), 2.4, dur + 0.05, 0.24,
            () => off.copy(hv.pos).add(new THREE.Vector3((left ? -0.5 : 0.5) * Math.cos(this.yaw), 0, -(left ? -0.5 : 0.5) * Math.sin(this.yaw))), 1.1, left);
        }
        break;
      }
      case 'hazardWarn': {
        // 地獄環境傷害預警（2026-12-07）：紅色圓圈／直線／甜甜圈，填滿的那一刻落下
        const st = ev.strike;
        const end = vt + (st.hitAt - ev.time);
        if (st.kind === 'line') this.effects.push(new WarnLine(this.scene, st.x, st.y, st.tx, st.ty, st.width, vt, end, 0xff2a1a));
        else this.effects.push(new WarnZone(this.scene, new THREE.Vector3(st.x, 0, st.y), st.r, vt, end, 0xff2a1a, undefined, 'warn', st.inner));
        // 落石／連環落石（批次027 HUM-S47）：落下前 0.5 秒石頭從高處翻滾砸下
        if (st.shape === 'rock' || st.shape === 'chain') this.later(Math.max(vt, end - GameView.ROCK_FALL), () => this.dropHazardRock(st.x, st.y, st.r, end));
        break;
      }
      case 'hazardHit': {
        // 落地特效（程式畫）：落石／地裂／震波的碎石與塵土、橘紅閃光
        const st = ev.strike;
        const pts: THREE.Vector3[] = [];
        if (st.kind === 'line') {
          for (let i = 0; i <= 6; i++) pts.push(new THREE.Vector3(st.x + ((st.tx - st.x) * i) / 6, 0.3, st.y + ((st.ty - st.y) * i) / 6));
        } else if (st.inner > 0) {
          const rr = (st.r + st.inner) / 2;
          for (let i = 0; i < 10; i++) pts.push(new THREE.Vector3(st.x + Math.cos((i / 10) * Math.PI * 2) * rr, 0.3, st.y + Math.sin((i / 10) * Math.PI * 2) * rr));
        } else pts.push(new THREE.Vector3(st.x, 0.3, st.y));
        const big = pts.length === 1;
        for (const p of pts) {
          this.burst(p, big ? 18 : 7, big ? 5 : 3.5, 0xb8a080, 0x5a4630, 0.7, false);
          this.burst(new THREE.Vector3(p.x, 0.6, p.z), big ? 10 : 4, 4, 0xffc070, 0xff3010, 0.35);
        }
        this.effects.push(new GlowBurst(this.scene, this.tex.glow, 0xff5020, new THREE.Vector3(st.x, 0.8, st.y), big ? st.r * 2.4 : 3, vt, 0.3));
        if (st.shape !== 'chain' || ev.hit.length) this.shake(ev.hit.includes(this.localHeroId) ? 0.35 : 0.15);
        // 手繪落地（批次027）：落石碎裂 6 格（地面橢圓對到半徑）、地裂俯視 4 格平貼、震波環沿用 Boss 跳砍衝擊圈（ORC-S02）
        if (st.shape === 'rock' || st.shape === 'chain') {
          this.anchoredFx('hazardRockImpact', new THREE.Vector3(st.x, 0.02, st.y + 0.05), (st.r * 2) / FX.hazardRockImpact.ringW, 0.9);
        } else if (st.shape === 'fissure') {
          const len = Math.hypot(st.tx - st.x, st.ty - st.y) * 1.04;
          this.effects.push(new GroundSheetFx(this.scene, this.hazardFissureTex(), HAZARD_FISSURE.frames,
            (st.x + st.tx) / 2, (st.y + st.ty) / 2, Math.atan2(st.ty - st.y, st.tx - st.x), len, len / HAZARD_FISSURE.aspect,
            vt, 1.8, [0.08, 0.4, 0.62], 0.3));
        } else if (st.shape === 'ring') {
          this.fx('orcJumpImpact', new THREE.Vector3(st.x, 0.9, st.y), st.r * 2 * 1.6, 0.55);
        }
        break;
      }
      case 'campChargeWarn': {
        // 野豬突擊預警（紅色直線，填滿就衝）
        this.effects.push(new WarnLine(this.scene, ev.fx, ev.fy, ev.tx, ev.ty, ev.width, vt, vt + (ev.until - ev.time), 0xff2a1a));
        break;
      }
      case 'campCharge': {
        this.chargeTrail.set(ev.enemyId, vt + (ev.until - ev.time));
        const ve = this.enemyVis.get(ev.enemyId);
        if (ve) this.burst(new THREE.Vector3(ve.pos.x, 0.3, ve.pos.z), 14, 4, 0xb8a888, 0x6a5a40, 0.6, false);
        this.shake(0.25);
        break;
      }
      case 'shieldChargeImpact': {
        const at = new THREE.Vector3(ev.x, 0.05, ev.y);
        // 手繪落地衝擊（HUM-S03）：寬度對齊衝擊範圍
        this.sheetFx(this.tex.chargeImpact, 'chargeImpact', new THREE.Vector3(at.x, 0.7, at.z), ev.radius * 2.3, 0.45);
        this.effects.push(new GlowBurst(this.scene, this.tex.glow, 0xfff0b0, new THREE.Vector3(ev.x, 1, ev.y), 4, vt, 0.25));
        this.burst(new THREE.Vector3(ev.x, 0.3, ev.y), 16, 5, 0xb8a888, 0x6a5a40, 0.6, false);
        this.burst(new THREE.Vector3(ev.x, 1, ev.y), 14, 6, 0xffffff, 0xffc040, 0.35);
        this.lights.flash(ev.x, 1.4, ev.y, 0xffd070, 24, vt, 0.25);
        this.shake(0.3);
        break;
      }
      case 'whirlwind': {
        // 批次008 聖光金色：起手爆發 → 劍氣環＋地面聖光圈循環（跟著騎士）→ 收招消散；寬度對齊攻擊範圍
        const hv = this.heroVis.get(ev.heroId);
        const follow = () => (hv ? hv.pos : null);
        const at = new THREE.Vector3(hv?.pos.x ?? 0, 0, hv?.pos.z ?? 0);
        const d = ev.radius * 2;
        this.fx('wwBurst', new THREE.Vector3(at.x, d * 0.9 / FX.wwBurst.aspect * 0.5, at.z), d * 0.9, 0.5);
        const gw = d * 1.15;
        this.fx('wwGround', new THREE.Vector3(at.x, 0.2, at.z), gw, ev.duration, 0.45, follow, 0.2);
        const rw = d * 1.25;
        // 劍氣環先畫、騎士後畫：騎士疊在光環上面才看得清楚
        this.fx('wwRing', new THREE.Vector3(at.x, 1.0, at.z), rw, ev.duration, 0.36, follow, 1.0).mesh.renderOrder = -1;
        this.later(vt + ev.duration - 0.1, () => {
          if (hv) this.fx('wwEnd', new THREE.Vector3(hv.pos.x, 1.0, hv.pos.z), d * 1.1, 0.55);
        });
        this.effects.push(new GlowBurst(this.scene, this.tex.glow, 0xfff0c0, new THREE.Vector3(at.x, 1.2, at.z), 5, vt, 0.35));
        this.shake(0.3);
        break;
      }
      case 'phoenixSummon': {
        const hv = this.heroVis.get(ev.heroId);
        if (hv) this.playAct(hv, 'cast', ACT_DUR.cast);
        const p = new THREE.Vector3(ev.x, 1.8, ev.y);
        // 手繪召喚現身（批次002 HUM-S05）
        this.fx('phoenixSummon', new THREE.Vector3(ev.x, 1.5, ev.y), 3.4, 0.7);
        this.lights.flash(p.x, 2, p.z, 0xff7020, 40, vt, 0.5);
        this.shake(0.25);
        break;
      }
      case 'phoenixBreath': {
        // 金色液態火焰流（2026-12-03 使用者定）：持續約 1.5 秒，跟著鳳凰嘴邊流向目標，不用粒子
        // 2026-12-04 使用者：每次固定噴三道；碰到怪物要有爆炸
        for (const old of this.breaths.get(ev.summonId) ?? []) {
          const i = this.effects.indexOf(old);
          if (i >= 0) this.effects.splice(i, 1);
          old.dispose();
        }
        const mouth = () => {
          const v = this.summonVis.get(ev.summonId);
          return v ? this.tmpMouth.copy(v.bird.root.position).setY(v.bird.root.position.y + 0.4) : null;
        };
        // 三道火焰流的落點由規則層決定（每道各自有傷害；hit＝末端有打到敵人）
        const ends = ev.targets.map((t) => ({ to: new THREE.Vector3(t.x, 0.9, t.y), hit: t.hit, id: t.targetId }));
        LiquidStream.breathTex ??= this.fxt('phoenixGoldBreath');
        // 有打到敵人的那道：末端跟著敵人走；敵人死了就停在最後位置，吐息照常播完
        // （2026-12-04 使用者：取消「敵人死亡吐息即消失」）
        const streams = ends.map((e) => new LiquidStream(this.scene, mouth, e.to, vt, BREATH_TIME, e.id ? () => {
          const ev2 = this.enemyVis.get(e.id);
          if (ev2 && ev2.deadAt < 0) e.to.set(ev2.pos.x, 0.9, ev2.pos.z);
          return true;
        } : undefined));
        this.breaths.set(ev.summonId, streams);
        this.effects.push(...streams);
        // 火焰流前端到達的那一刻才爆（LiquidStream 伸出去要 LiquidStream.GROW 秒）
        this.later(vt + LiquidStream.GROW, () => {
          let first = true;
          for (const e of ends) {
            if (e.hit) this.spawnBreathExplosion(e.to, first);
            else this.effects.push(new GlowBurst(this.scene, this.tex.glow, 0xffc040, e.to, 0.9, this.vt, 0.18));
            first = false;
          }
          // 多隻同時爆只震一次，而且很輕
          if (ev.targets.length > 0) this.shake(0.08);
        });
        break;
      }
      case 'phoenixEggBreak': {
        // 鳳凰蛋被打破：蛋殼碎片四散、火光熄滅
        const p = new THREE.Vector3(ev.x, 0.5, ev.y);
        this.effects.push(new GlowBurst(this.scene, this.tex.glow, 0xffa040, p, 2.2, vt, 0.25));
        this.burst(p, 16, 4, 0xfff0d0, 0x803010, 0.5);
        for (let i = 0; i < 8; i++) {
          const a2 = (i / 8) * Math.PI * 2;
          this.smoke.emit({
            x: ev.x, y: 0.4, z: ev.y, vx: Math.cos(a2) * 2, vz: Math.sin(a2) * 2, vy: 1.2,
            life: 0.5, size: 0.4, sizeEnd: 0.8, color: 0x806050, colorEnd: 0x403028, alpha: 0.5,
          });
        }
        this.shake(0.1);
        break;
      }
      case 'phoenixDeath': {
        const p = new THREE.Vector3(ev.x, 1.6, ev.y);
        this.effects.push(new GlowBurst(this.scene, this.tex.glow, 0xff7020, p, 3.5, vt, 0.3));
        this.burst(p, 20, 5, 0xffd070, 0xa01800, 0.6);
        break;
      }
      case 'phoenixRebirth': {
        const p = new THREE.Vector3(ev.x, 1.2, ev.y);
        this.effects.push(new MagicCircle(this.scene, this.tex.circle, 0xffb040, new THREE.Vector3(ev.x, 0.05, ev.y), ev.radius, vt, 0.5, 0.2));
        this.effects.push(new GlowBurst(this.scene, this.tex.glow, 0xfff0b0, p, 4, vt, 0.3));
        this.effects.push(new SheetFx(this.scene, this.tex.phoenixRebirth, FX.phoenixRebirth.frames,
          new THREE.Vector3(ev.x, 1.4, ev.y + 0.2), ev.radius * 2.6, ev.radius * 2.6, vt, 0.65));
        this.burst(p, 24, 9, 0xffffff, 0xff4000, 0.8);
        this.lights.flash(p.x, 1.8, p.z, 0xffa040, 50, vt, 0.5);
        this.shake(0.3);
        break;
      }
      case 'phoenixExpire': {
        const p = new THREE.Vector3(ev.x, 2.2, ev.y);
        this.effects.push(new GlowBurst(this.scene, this.tex.glow, 0xffa040, p, 3, vt, 0.4));
        this.burst(p, 18, 3, 0xffe0a0, 0xff5000, 0.9, true, -1.5);
        break;
      }
      case 'shieldTaunt': {
        const hv = this.heroVis.get(ev.heroId);
        if (hv) this.playAct(hv, 'cast', ACT_DUR.cast);
        const follow = () => (hv ? hv.pos : null);
        const at = new THREE.Vector3(hv?.pos.x ?? ev.x, 0.05, hv?.pos.z ?? ev.y);
        // 手繪嘲諷光波（擴散到嘲諷範圍）＋持續的減傷護盾光環（HUM-S03）
        this.sheetFx(this.tex.tauntWave, 'tauntWave', new THREE.Vector3(at.x, 0.5, at.z), ev.radius * 2.2, 0.5);
        this.sheetFx(this.tex.guardRing, 'guardRing', new THREE.Vector3(at.x, 0.45, at.z), 2.6, ev.duration, 0.5, follow, 0.45);
        this.effects.push(new GlowBurst(this.scene, this.tex.glow, 0xfff0a0, new THREE.Vector3(at.x, 1.3, at.z), 3.2, vt, 0.3));
        this.lights.flash(at.x, 1.5, at.z, 0xffd070, 14, vt, 0.3);
        this.shake(0.15);
        break;
      }
      case 'bossSpawn': {
        const v = this.enemyVis.get(ev.enemyId);
        if (v) this.effects.push(new MagicCircle(this.scene, this.tex.circle, 0xff2a10, new THREE.Vector3(v.pos.x, 0.05, v.pos.z), 3.5, vt, 1.5, 0.3, () => v.pos));
        this.shake(0.5);
        this.onUiEvent(ev);
        break;
      }
      case 'bossWarn': {
        // Boss 出招預警：填滿的那一刻出手（鎖鏈斧是藍色，其他紅色；祖靈薩滿／咒幻師各招見 ORC_WARN_COLOR）
        const ve = this.enemyVis.get(ev.enemyId);
        const col = ORC_WARN_COLOR[ev.skill] ?? (ev.skill === 'chain' ? 0x3a8aff : ev.skill === 'tornado' ? 0xffb030 : 0xff2a1a);
        const end = vt + (ev.until - ev.time);
        if (ev.arc !== undefined && ev.angle !== undefined) {
          this.effects.push(new WarnSector(this.scene, new THREE.Vector3(ev.x, 0, ev.y), ev.radius, ev.angle, ev.arc, vt, end, col, ve ? () => ve.pos : undefined));
        } else if (ev.tx !== undefined && ev.ty !== undefined && ev.width !== undefined) {
          this.effects.push(new WarnLine(this.scene, ev.x, ev.y, ev.tx, ev.ty, ev.width, vt, end, col));
        } else {
          const z = new WarnZone(this.scene, new THREE.Vector3(ev.x, 0, ev.y), ev.radius, vt, end, col,
            ev.follow && ve ? () => ve.pos : undefined);
          this.effects.push(z);
          if (ev.skill === 'revive' || ev.skill === 'howl') this.cutWarns.set(ev.enemyId, { skill: ev.skill, zone: z });
        }
        const own = ORC_SKILL_ANIM[ev.skill];
        if (ve && own) {
          this.orcAnim.set(ev.enemyId, { anim: own.anim, start: vt, dur: ev.until - ev.time, hold: own.hold });
        } else if (ve && ev.skill === 'claw') {
          // 狼爪：預警期間播爪擊 6 格，出手落在中段（傷害在預警結束時判定）
          this.playAct(ve, 'attack', (ev.until - ev.time) * 1.5, ev.x - ve.pos.x, ev.y - ve.pos.z);
        } else if (ve && ev.skill !== 'chain' && ev.skill !== 'burst' && ev.skill !== 'pounce') {
          this.playAct(ve, 'attack', Math.min(0.6, ev.until - ev.time), ev.x - ve.pos.x, ev.y - ve.pos.z);
        }
        break;
      }
      case 'orcBossFx':
        this.orcBossFx(ev, vt);
        break;
      case 'heroCursed':
        this.overlay.spawnBanner(ev.heroId, '詛咒', 'banner-curse', this.vt, Math.max(0.5, ev.until - ev.time));
        break;
      case 'bossThrow': {
        // 紅斧（批次006 ORC-S01）：旋轉飛出 4 格，落地後換成插在地上的紅斧
        const st = this.bossAnim.get(ev.enemyId);
        if (st) st.throwAt = vt;
        const spin = this.fxSprite('orcAxeSpin', 1.5);
        const stuck = this.fxSprite('orcAxeStuck', 1.7);
        stuck.visible = false;
        this.scene.add(spin, stuck);
        const old = this.bossAxe.get(ev.enemyId);
        if (old) {
          old.done = true;
          old.zone?.kill(vt);
          old.art?.kill(vt);
        }
        const rec = { done: false, until: vt + 30, zone: null as WarnZone | null, art: null as SheetFx | null };
        this.bossAxe.set(ev.enemyId, rec);
        const t0 = vt;
        const dur = Math.max(0.05, ev.landAt - ev.time);
        this.effects.push({
          update: (t) => {
            if (rec.done || t >= rec.until) return false;
            const k = Math.min(1, (t - t0) / dur);
            const x = ev.fx + (ev.tx - ev.fx) * k;
            const z = ev.fy + (ev.ty - ev.fy) * k;
            if (k < 1) {
              spin.position.set(x, 0.8 + Math.sin(Math.PI * k) * 2.5, z);
              this.setFxFrame(spin, 'orcAxeSpin', Math.floor(t * 18) % 4);
              this.additive.emit({ x, y: spin.position.y, z, life: 0.2, size: 0.6, sizeEnd: 0.1, color: 0xff8060, colorEnd: 0xa01010 });
            } else {
              spin.visible = false;
              stuck.visible = true;
              stuck.position.set(ev.tx, 0.75, ev.ty);
            }
            return true;
          },
          dispose: () => {
            for (const spr of [spin, stuck]) {
              spr.removeFromParent();
              spr.material.dispose();
              (spr.userData.tex as THREE.Texture).dispose();
            }
          },
        });
        break;
      }
      case 'bossAxeLand': {
        // 落地：紅色危險區（ORC-S01 4 格循環）＋保留預警外框，撿回時一起消失
        const rec = this.bossAxe.get(ev.enemyId);
        const p = new THREE.Vector3(ev.x, 0.3, ev.y);
        const left = ev.until - ev.time;
        this.effects.push(new GlowBurst(this.scene, this.tex.glow, 0xff4020, p, 3, vt, 0.35));
        const zone = new WarnZone(this.scene, p, ev.radius, vt, vt + left, 0xff2a1a, undefined, 'danger');
        const art = this.fx('orcDangerZone', new THREE.Vector3(ev.x, 0.15, ev.y), ev.radius * 2.3, left, 0.5);
        this.effects.push(zone);
        if (rec) {
          rec.zone = zone;
          rec.art = art;
          rec.until = vt + left;
        }
        this.shake(0.15);
        break;
      }
      case 'bossAxePick': {
        const rec = this.bossAxe.get(ev.enemyId);
        if (rec) {
          rec.done = true;
          rec.zone?.kill(vt);
          rec.art?.kill(vt);
        }
        const st = this.bossAnim.get(ev.enemyId);
        if (st) st.pickAt = vt;
        this.effects.push(new GlowBurst(this.scene, this.tex.glow, 0xffa080, new THREE.Vector3(ev.x, 1, ev.y), 2.5, vt, 0.3));
        break;
      }
      case 'bossChain': {
        // 鎖鏈藍斧甩轉弧光（ORC-S01 4 格，一格約 0.09 秒，跟著 Boss）
        const ve = this.enemyVis.get(ev.enemyId);
        if (ve) this.fx('orcChainArc', new THREE.Vector3(ve.pos.x, 0.6, ve.pos.z), ev.radius * 2.4, ev.until - ev.time, 0.36, () => ve.pos, 0.6);
        this.shake(0.12);
        break;
      }
      case 'bossJump':
        break;
      case 'bossJumpLand': {
        // 雙斧砸地（ORC-S02 4 格）
        const st = this.bossAnim.get(ev.enemyId);
        if (st) st.landAt = vt;
        this.fx('orcJumpImpact', new THREE.Vector3(ev.x, 0.9, ev.y), ev.radius * 2 * 2.2, 0.55);
        for (let i = 0; i < 10; i++) {
          const a2 = (i / 10) * Math.PI * 2;
          this.smoke.emit({
            x: ev.x, y: 0.3, z: ev.y, vx: Math.cos(a2) * 5, vz: Math.sin(a2) * 5, vy: 0.8,
            life: 0.6, size: 0.7, sizeEnd: 1.4, color: 0xc8b490, colorEnd: 0x8a7a60, alpha: 0.5,
          });
        }
        this.shake(0.5);
        break;
      }
      case 'bossTornado': {
        // 龍捲風（ORC-S02 4 格循環，跟著 Boss）
        const ve = this.enemyVis.get(ev.enemyId);
        const w = ev.radius * 2 * 0.75;
        if (ve) this.fx('orcTornado', new THREE.Vector3(ve.pos.x, w / FX.orcTornado.aspect / 2, ve.pos.z), w, ev.until - ev.time, 0.28, () => ve.pos, w / FX.orcTornado.aspect / 2 - 0.2);
        this.shake(0.3);
        break;
      }
      case 'heroEvade': {
        // 屬性點：閃避（敏捷）／完全迴避（幸運）跳字
        this.overlay.spawnNumber(ev.heroId, ev.kind === 'evade' ? '迴避' : '閃避', 'dodge', this.vt);
        break;
      }
      case 'heroStun': {
        this.overlay.spawnBanner(ev.heroId, '暈眩', 'banner-stun', this.vt, Math.max(0.5, ev.until - ev.time));
        break;
      }
      case 'bossSpin': {
        const v = this.enemyVis.get(ev.enemyId);
        if (v) {
          this.effects.push(new MagicCircle(this.scene, this.tex.circle, 0xff3a1a, new THREE.Vector3(v.pos.x, 0.05, v.pos.z), ev.radius, vt, ev.duration, 0.15, () => v.pos));
          this.shake(0.2);
        }
        break;
      }
      case 'meleeSwing': {
        const v = this.enemyVis.get(ev.enemyId);
        if (v) {
          const dx = ev.tx - v.pos.x;
          const dz = ev.ty - v.pos.z;
          const l = Math.hypot(dx, dz) || 1;
          // 野怪的攻擊圖有 6 格（衝撞、撲咬、人立踏地），放慢一點才看得清楚
          this.playAct(v, 'attack', v.unit.sheetFrames('attack') > 4 ? 0.6 : ACT_DUR.attack * 0.9, dx / l, dz / l);
        }
        break;
      }
      case 'enemyDeath': {
        // 血魄圖騰被打掉／到期：地上的危險圈一起收掉
        this.totemZones.get(ev.enemyId)?.kill(vt);
        this.totemZones.delete(ev.enemyId);
        if (ev.gold > 0) this.dropCoins(ev.x, ev.y, ev.killerId, ev.gold);
        const v = this.enemyVis.get(ev.enemyId);
        if (v) {
          v.deadAt = vt;
          v.pos.set(ev.x, this.sim ? posternGround(this.sim.map, ev.x, ev.y) : 0, ev.y);
        }
        const p = new THREE.Vector3(ev.x, 0.6, ev.y);
        if (ev.kind === 'earthElemental') this.burst(p, 18, 4, 0x9a7a55, 0x4a3420, 0.7, false, 9);
        else this.burst(p, 10, 2.5, 0xc8c0b0, 0x807060, 0.6, false, 3);
        // 金幣閃光往上飄
        for (let i = 0; i < 6; i++) {
          this.additive.emit({
            x: ev.x + (Math.random() - 0.5) * 0.6, y: 0.8, z: ev.y + (Math.random() - 0.5) * 0.6,
            vy: 2 + Math.random() * 1.5, life: 0.7, size: 0.35, sizeEnd: 0.1, color: 0xfff080, colorEnd: 0xffa000,
          });
        }
        this.onUiEvent(ev);
        break;
      }
      case 'heroRespawn': {
        const h = this.sim?.state.heroes.find((x) => x.id === ev.heroId);
        if (h) {
          this.fx('revive', new THREE.Vector3(h.x, 1.3, h.y), 3.2, 1.0);
          // 在溫泉復活：水柱（批次007 HUM-S12）
          this.fx('springRevive', new THREE.Vector3(h.x, 1.5, h.y), 3.0, 1.0);
        }
        this.onUiEvent(ev);
        break;
      }
      case 'heal': {
        const v = this.heroVis.get(ev.heroId);
        if (v) {
          this.overlay.spawnNumber(ev.heroId, ev.amount, 'heal', this.vt);
          // 喝藥水：手繪回復光（批次002 HUM-S07）；噴泉慢慢回只冒少量光點
          if (ev.source === 'potion') this.fx('heal', new THREE.Vector3(v.pos.x, 0.9, v.pos.z), 2.6, 0.8, 0, () => v.pos, 0.9);
          for (let i = 0; i < (ev.source === 'potion' ? 0 : 24); i++) {
            const ang = Math.random() * Math.PI * 2;
            this.additive.emit({
              x: v.pos.x + Math.cos(ang) * 0.6, y: 0.2 + Math.random(), z: v.pos.z + Math.sin(ang) * 0.6,
              vy: 1.5 + Math.random() * 1.5, life: 0.8, size: 0.35, sizeEnd: 0.05, color: 0x9affa0, colorEnd: 0x20c040,
            });
          }
        }
        break;
      }
      case 'levelUp': {
        const v = this.heroVis.get(ev.heroId);
        if (v) {
          const p = new THREE.Vector3(v.pos.x, 1.2, v.pos.z);
          this.effects.push(new GlowBurst(this.scene, this.tex.glow, 0xffe080, p, 5, this.vt, 0.6));
          this.fx('levelUp', new THREE.Vector3(v.pos.x, 1.15, v.pos.z), 3.0, 1.0, 0, () => v.pos, 1.15);
          this.overlay.spawnBanner(ev.heroId, 'LEVEL UP!', 'banner-levelup', this.vt);
          for (let i = 0; i < 8; i++) {
            const ang = (i / 8) * Math.PI * 2;
            this.additive.emit({
              x: v.pos.x + Math.cos(ang) * 0.8, y: 0.2, z: v.pos.z + Math.sin(ang) * 0.8,
              vy: 3 + Math.random() * 2, life: 0.8, size: 0.4, sizeEnd: 0.05, color: 0xfff6c0, colorEnd: 0xffb020,
            });
          }
        }
        break;
      }
      case 'buff': {
        const v = this.heroVis.get(ev.heroId);
        if (v) {
          const color = ev.kind === 'haste' ? 0x9ae8ff : 0xff6040;
          this.effects.push(new GlowBurst(this.scene, this.tex.glow, color, new THREE.Vector3(v.pos.x, 1.2, v.pos.z), 3.5, this.vt, 0.4));
          this.fx(ev.kind === 'haste' ? 'haste' : 'rage', new THREE.Vector3(v.pos.x, 1.1, v.pos.z), 1.9, 0.8, 0, () => v.pos, 1.1);
        }
        break;
      }
      case 'statueRegen': {
        // 自癒守護：只跳小小的綠色數字，不放大特效
        const st = this.sim?.state.statue;
        if (st) this.overlay.spawnNumber(st.id, ev.amount, 'heal', this.vt);
        break;
      }
      case 'statueRegenUp': {
        const st = this.sim?.state.statue;
        if (st) this.effects.push(new GlowBurst(this.scene, this.tex.glow, 0xa0ffb0, new THREE.Vector3(st.x, this.world.pedestalTop + 2.5, st.y), 7, this.vt, 0.6));
        this.onUiEvent(ev);
        break;
      }
      case 'statueRepair': {
        const st = this.sim?.state.statue;
        if (st) this.overlay.spawnNumber(st.id, ev.amount, 'heal', this.vt);
        this.effects.push(new GlowBurst(this.scene, this.tex.glow, 0xa0ffb0, new THREE.Vector3(st?.x ?? 0, this.world.pedestalTop + 2.5, st?.y ?? 0), 9, this.vt, 0.8));
        // 女神的休憩（批次002 HUM-S06）
        this.fx('goddessRest', new THREE.Vector3(st?.x ?? 0, this.world.pedestalTop + 1.6, (st?.y ?? 0) + 0.6), 6.5, 1.1);
        this.onUiEvent(ev);
        break;
      }
      case 'bless': {
        const v = this.heroVis.get(ev.heroId);
        if (v) {
          // 光輝祝福降下（批次002 HUM-S06）；之後腳下持續光環在 syncHeroes
          this.fx('blessCast', new THREE.Vector3(v.pos.x, 1.6, v.pos.z), 1.9, 0.8, 0, () => v.pos, 1.6);
        }
        this.onUiEvent(ev);
        break;
      }
      case 'trade':
      case 'campLoot':
        this.onUiEvent(ev);
        break;
      case 'lootDrop':
        this.dropLoot(ev.x, ev.y, ev.heroId, ev.itemId);
        this.onUiEvent(ev);
        break;
      case 'waveStart':
      case 'waveClear':
      case 'finalBossIncoming':
      case 'victory':
      case 'defeat':
      case 'heroDown':
        this.onUiEvent(ev);
        break;
      default:
        break;
    }
  }

  /** 爆散粒子 */
  private burst(
    p: THREE.Vector3, count: number, speed: number, c0: number, c1: number, life: number,
    additive = true, gravity = 6,
  ): void {
    const sys = additive ? this.additive : this.smoke;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const up = Math.random();
      const sp = speed * (0.4 + Math.random() * 0.8);
      sys.emit({
        x: p.x, y: p.y, z: p.z,
        vx: Math.cos(ang) * sp, vy: up * sp * 1.2, vz: Math.sin(ang) * sp,
        life: life * (0.6 + Math.random() * 0.6), size: additive ? 0.45 : 0.7, sizeEnd: additive ? 0.05 : 1.2,
        color: c0, colorEnd: c1, gravity, drag: 2, alpha: additive ? 1 : 0.6,
      });
    }
  }

  /** 排一個延遲執行的特效 */
  /** 地獄落石：石頭從天上掉下來的秒數（畫面） */
  private static readonly ROCK_FALL = 0.5;
  private fissureTex: THREE.Texture | null = null;
  private hazardFissureTex(): THREE.Texture {
    return (this.fissureTex ??= loadFxTexture(HAZARD_FISSURE.url));
  }
  /** 地獄落石本體（HUM-S47 第 1 列 4 格翻滾）：從右上高處斜斜砸到 (x,z)，hitAt（畫面時間）落地；直徑約半徑 1.6 → 1.5 公尺 */
  private dropHazardRock(x: number, z: number, r: number, hitAt: number): void {
    const vt = this.vt;
    const flight = Math.max(0.05, hitAt - vt);
    const size = ((1.5 * r) / 1.6) / FX.hazardRock.bodyW;
    const start = new THREE.Vector3(x + 1.2, 11, z - 0.6);
    const last = new THREE.Vector3(x, size * FX.hazardRock.bodyW * 0.45, z);
    const sheet = new SheetFx(this.scene, this.fxt('hazardRock'), FX.hazardRock.frames, start, size, size, vt, flight + 0.03, 0.28);
    const cur = new THREE.Vector3();
    this.effects.push({
      update: (t: number) => {
        const k = Math.min(1, Math.max(0, (t - vt) / flight));
        cur.copy(start).lerp(last, k * k);
        sheet.mesh.position.copy(cur);
        sheet.mesh.quaternion.copy(this.camera.quaternion);
        return sheet.update(t);
      },
      dispose: () => sheet.dispose(),
    });
  }
  private later(at: number, fn: () => void): void {
    this.timed.push({ at, fn });
  }

  /**
   * 鳳凰吐息的火焰流前端打到怪物的那一刻呼叫（2026-12-04 使用者：碰到怪物要有爆炸）。
   * 目前是暫時效果：小光暈＋少量火星＋一盞點光源。
   * 之後霓虹的「鳳凰金色爆炸特效總表」定稿後：manifest.ts 的 FX 加一筆、tex 載入，
   * 在這裡加一行 SheetFx 播那張圖即可（觸發時機不用動）。
   * withLight：同一次吐息只閃一盞點光源，避免多隻鳳凰把光源池搶光
   */
  private spawnBreathExplosion(p: THREE.Vector3, withLight: boolean): void {
    const vt = this.vt;
    // 手繪吐息命中爆炸（批次002 HUM-S05）
    this.fx('phoenixBreathHit', p.clone().setZ(p.z + 0.1), 2.0, 0.35);
    if (withLight) this.lights.flash(p.x, 1.5, p.z, 0xff8020, 20, vt, 0.2);
  }

  /** 天賦「流星」：從右上斜斜砸向目標（HUM-S15 4 格循環，頭在左下），沿路噴火星 */
  private launchMeteor(ev: Extract<GameEvent, { type: 'fireArrowLaunch' }>): void {
    const fa = FIRE_MAGE.fireArrow;
    const vt = this.vt;
    const flight = ev.hitTime - ev.time;
    const start = new THREE.Vector3(ev.fromX + 3.2, fa.skyHeight + 1.2, ev.fromY - 0.4);
    const last = new THREE.Vector3(ev.fromX, 0.6, ev.fromY);
    const tp = this.enemyVis.get(ev.targetId);
    if (tp) last.set(tp.pos.x, tp.unit.height * 0.4, tp.pos.z);
    const size = 2.6;
    const sheet = new SheetFx(this.scene, this.fxt('meteor'), FX.meteor.frames, start, size, size, vt, flight + 0.02, 0.24);
    // 圖裡的隕石頭在左下（約 22%、78%）：把頭對到位置上
    sheet.anchor(0.22, 0.78);
    const cur = new THREE.Vector3();
    this.effects.push({
      update: (t: number) => {
        const k = Math.min(1, Math.max(0, (t - vt) / flight));
        cur.copy(start).lerp(this.targetPoint(ev.targetId, last), k * k);
        sheet.mesh.position.copy(cur);
        sheet.mesh.quaternion.copy(this.camera.quaternion);
        this.additive.emit({
          x: cur.x + (Math.random() - 0.5) * 0.4, y: cur.y, z: cur.z + (Math.random() - 0.5) * 0.4,
          vx: (Math.random() - 0.5) * 1.5, vy: 1, vz: (Math.random() - 0.5) * 1.5,
          life: 0.35, size: 0.7, sizeEnd: 0.05, color: 0xffd060, colorEnd: 0xd02000,
        });
        return sheet.update(t);
      },
      dispose: () => sheet.dispose(),
    });
    this.effects.push(new GlowBurst(this.scene, this.tex.glow, 0xffa040, start, 2.2, vt, 0.2));
  }

  /** 火焰箭命中：閃光＋火花＋焦痕＋光源＋震動 */
  impactFireArrow(x: number, z: number, hit: boolean): void {
    const vt = this.vt;
    const p = new THREE.Vector3(x, hit ? 0.9 : 0.3, z);
    // 手繪落地衝擊 3 格（底部貼地）
    this.effects.push(new SheetFx(this.scene, this.tex.fireArrowImpact, FX.fireArrowImpact.frames, new THREE.Vector3(x, 1.0, z + 0.2), 3, 3, vt, 0.42));
    this.effects.push(new GlowBurst(this.scene, this.tex.glow, 0xffa040, p, hit ? 2.6 : 1.8, vt, 0.2));
    this.effects.push(new GlowBurst(this.scene, this.tex.glow, 0xffffff, p, hit ? 1.6 : 1, vt, 0.1));
    this.burst(p, 8, 7, 0xfff0a0, 0xff2a00, 0.45);
    this.burst(new THREE.Vector3(x, 0.4, z), 4, 1.5, 0x3a3030, 0x202020, 0.9, false, -0.5);
    this.effects.push(new Decal(this.scene, this.tex.scorch, x, z, 2.2, vt, 2.2));
    this.lights.flash(x, 1.6, z, 0xff7020, 35, vt, 0.22);
    this.shake(hit ? 0.28 : 0.15);
  }
}

// ---- 點選判定用：讀角色圖某一點的透明度 ----
const alphaCache = new WeakMap<object, { w: number; h: number; data: Uint8ClampedArray } | null>();
function alphaData(img: CanvasImageSource & { width: number; height: number }) {
  if (alphaCache.has(img)) return alphaCache.get(img)!;
  let out: { w: number; h: number; data: Uint8ClampedArray } | null = null;
  try {
    const cv = document.createElement('canvas');
    cv.width = img.width;
    cv.height = img.height;
    const g = cv.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, 0, 0);
    out = { w: cv.width, h: cv.height, data: g.getImageData(0, 0, cv.width, cv.height).data };
  } catch {
    out = null; // 讀不到就當整張都可以點
  }
  alphaCache.set(img, out);
  return out;
}
/** 和 billboard 著色器一樣換算 uv（翻轉、橫向多格），看那一點是不是角色本身 */
function opaqueAt(mesh: THREE.Mesh, uv: THREE.Vector2): boolean {
  const mat = mesh.material as THREE.ShaderMaterial;
  const u = mat.uniforms;
  const img = u?.map?.value?.image as (CanvasImageSource & { width: number; height: number }) | undefined;
  if (!img || !img.width) return true;
  const a = alphaData(img);
  if (!a) return true;
  const x = u.flip.value > 0.5 ? 1 - uv.x : uv.x;
  const fu = (Math.min(0.998, Math.max(0.002, x)) + u.frame.value) / u.frames.value;
  const px = Math.min(a.w - 1, Math.floor(fu * a.w));
  const py = Math.min(a.h - 1, Math.floor((1 - uv.y) * a.h));
  return a.data[(py * a.w + px) * 4 + 3] > 60;
}

/** 怪物頭上的狀態小標（HTML）：燃燒、凍結、緩速、破防、聖痕、印記…（2026-12-08 設定頁） */
function enemyStatusTags(e: Enemy, t: number): string {
  const out: string[] = [];
  const tag = (cls: string, text: string) => out.push(`<i class="st-${cls}">${text}</i>`);
  const mb = e.mburnStacks > 0 && t < e.mburnUntil;
  if (t < e.burnUntil || mb) tag('burn', mb && e.mburnStacks > 1 ? `燃燒×${e.mburnStacks}` : '燃燒');
  if (t < e.frozenUntil) tag('ice', '凍結');
  else if (t < e.slowUntil || t < e.zoneSlowUntil) tag('ice', '緩速');
  if (e.brkStacks > 0 && t < e.brkUntil) tag('brk', `破防×${e.brkStacks}`);
  if (e.hmStacks > 0 && t < e.hmUntil) tag('holy', `聖痕×${e.hmStacks}`);
  if (t < e.markUntil) tag('mark', '索命');
  if (t < e.gazeUntil) tag('mark', '凝視');
  if (t < e.tauntUntil) tag('taunt', '嘲諷');
  // 祖靈薩滿／咒幻師（2026-12-08）
  const sh = (e.shield ?? 0) + (e.shield2 ?? 0);
  if (sh > 0) tag('shield', `盾 ${Math.ceil(sh)}`);
  if (e.linkBy && t < (e.linkUntil ?? 0)) tag('link', '連結');
  if (t < (e.frenzyUntil ?? 0)) tag('frenzy', '狂熱');
  if (e.orcState && t < e.orcState.breachUntil) tag('breach', '破綻');
  if (e.orcState?.wolf && e.orcState.beast > 0) tag('frenzy', `獸狂熱 +${Math.round(e.orcState.beast * 100)}%`);
  return out.join('');
}
