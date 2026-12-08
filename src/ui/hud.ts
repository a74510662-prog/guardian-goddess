import { CRIT_CHANCE, CRIT_MULT } from '../core/constants';
// HUD：上方女神血量與波數；底部操作台（小地圖、頭像、角色資訊、物品欄、技能格）；
// 以及連擊數、提示橫幅、受傷泛紅、女神方向箭頭。
import { WAVE_TIME_LIMIT } from '../core/data/waves';
import { ENEMIES } from '../core/data/enemies';
import { makeDraggable, makeDropTarget } from './dnd';
import { ICONS, PORTRAITS, TOMBSTONE_ICON, itemIcon } from '../assets/manifest';
import {
  ITEMS, ELEMENT_STONE, BUFFS, GODDESS, describeItem, isConsumable,
} from '../core/data/items';
import { archerRangeOf, smiteMult } from '../core/systems/heroes';
import { CAMP } from '../core/data/enemies';

import { ARCHER, FIRE_MAGE, HEAL_WIND_HOP_RANGE, HEROES, KNIGHT_LEON, PRIEST, HERO_SKILLS, archerRange, frenzyBonus, ULT_UNLOCK_LEVEL, SKILL_MAX_LEVEL, ULT_MAX_LEVEL, SKILL_POINT_CAP, expForLevel, fireArrowCount, levelNeededFor, skillCdMult, skillLevelMult, tauntAt } from '../core/data/heroes';
import { MAP_ROYAL_CITY } from '../core/data/map';
import { MinimapPainter } from './minimap';
import { fmtGold } from './format';
import type { GameEvent, GameState, Hero, HeroKind } from '../core/types';
import type { GameView } from '../render/view';
import { getRebirths, heroName, loadSave } from '../save/storage';
import { borrowSlots } from '../core/systems/talents';
import { borrowSkillLevel } from '../core/data/talents';
import { skillPointsSpent } from '../core/systems/leveling';
import { loadAutoSkill } from './auto-skill-panel';
import { affixHtml, stackNameHtml } from './item-text';
import { skillTagBadges } from '../core/data/skill-tags';
import { atkFor } from '../core/data/attributes';
import { attrPointsHtml, derivedHtml } from './attr-text';
import { keyOf, settings, type KeyAction } from '../settings';
import { lockIcon } from './ui-icons';

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, html?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.className = cls;
  if (html !== undefined) el.innerHTML = html;
  parent?.appendChild(el);
  return el;
}

// 介面用的小圖示（原創）
const SVG = {
  guard: '<svg viewBox="0 0 32 32"><circle cx="16" cy="24" rx="10" r="0"/><ellipse cx="16" cy="25" rx="11" ry="4" fill="none" stroke="#ffd84a" stroke-width="2" stroke-dasharray="3 2.5"/><path d="M11 25V5" stroke="#d8dce4" stroke-width="2.4" stroke-linecap="round"/><path d="M12 6h13l-3.5 4.5L25 15H12z" fill="#d84a3a" stroke="#222" stroke-width="1.2" stroke-linejoin="round"/></svg>',
  auto: '<svg viewBox="0 0 32 32"><path d="M6 25L22 9l3 3L9 28z" fill="#d8dce4" stroke="#222" stroke-width="1.3"/><path d="M26 25L10 9l-3 3 16 16z" fill="#d8dce4" stroke="#222" stroke-width="1.3"/><circle cx="16" cy="18.5" r="3" fill="#ffd84a" stroke="#222" stroke-width="1.2"/></svg>',
  atk: '<svg viewBox="0 0 32 32"><path d="M26 3l3 3-15 15-3-3z" fill="#d8dce4" stroke="#222" stroke-width="1.5"/><path d="M8 17l7 7-3 3-2-2-4 4-2-2 4-4-2-2z" fill="#c9962e" stroke="#222" stroke-width="1.5"/></svg>',
  speed: '<svg viewBox="0 0 32 32"><path d="M8 4h9l-1 12 9 5v6H6l2-6z" fill="#8a5a2e" stroke="#222" stroke-width="1.5"/><path d="M6 27h19" stroke="#c9962e" stroke-width="3"/></svg>',
  // 2026-12-06：改用 HUM-I04 王國星紋金幣圖示（coin_icon.webp，見 style.css .coin-ic）
  gold: '<span class="coin-ic coin-fill"></span>',
  exp: '<svg viewBox="0 0 32 32"><path d="M16 3l3.5 8.5L28 13l-6.5 6 2 9L16 23.5 8.5 28l2-9L4 13l8.5-1.5z" fill="#9ad8ff" stroke="#222" stroke-width="1.5"/></svg>',
  kill: '<svg viewBox="0 0 32 32"><path d="M16 4c7 0 11 5 11 11 0 4-2 6-4 7v4h-4v-3h-2v3h-2v-3h-2v3H9v-4c-2-1-4-3-4-7C5 9 9 4 16 4z" fill="#e8e0d0" stroke="#222" stroke-width="1.5"/><circle cx="11.5" cy="15" r="3" fill="#222"/><circle cx="20.5" cy="15" r="3" fill="#222"/></svg>',
  // 暴擊率（準星）、暴擊傷害（爆裂星）
  crit: '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="10" fill="none" stroke="#ff8a3a" stroke-width="3"/><circle cx="16" cy="16" r="3.5" fill="#ffd27a" stroke="#222" stroke-width="1.2"/><path d="M16 2v7M16 23v7M2 16h7M23 16h7" stroke="#ff8a3a" stroke-width="2.5" stroke-linecap="round"/></svg>',
  critDmg: '<svg viewBox="0 0 32 32"><path d="M16 2l3.5 8.5 9-2-6 7 6 7-9-2L16 29l-3.5-8.5-9 2 6-7-6-7 9 2z" fill="#ff5a3a" stroke="#222" stroke-width="1.5" stroke-linejoin="round"/><path d="M16 10l1.8 4.2 4.4.3-3.4 2.9 1 4.3L16 19.4l-3.8 2.3 1-4.3-3.4-2.9 4.4-.3z" fill="#ffe08a"/></svg>',
  armor: '<svg viewBox="0 0 32 32"><path d="M16 3l11 4v8c0 7-5 12-11 14C10 27 5 22 5 15V7z" fill="#9aa8b8" stroke="#222" stroke-width="1.5"/><path d="M16 7v18" stroke="#5a6878" stroke-width="2"/></svg>',
  bag: '<svg viewBox="0 0 32 32"><path d="M8 12h16l2 15H6z" fill="#a8743a" stroke="#f2c25a" stroke-width="1.5"/><path d="M12 12V9a4 4 0 0 1 8 0v3" fill="none" stroke="#f2c25a" stroke-width="2"/><path d="M10 18h12" stroke="#5a3a1c" stroke-width="2"/></svg>',
  soundOn: '<svg viewBox="0 0 32 32"><path d="M6 12h5l7-6v20l-7-6H6z" fill="#f2c25a"/><path d="M21 11.5q3 4.5 0 9M24 8.5q5.5 7.5 0 15" stroke="#f2c25a" stroke-width="2.2" fill="none" stroke-linecap="round"/></svg>',
  soundOff: '<svg viewBox="0 0 32 32"><path d="M6 12h5l7-6v20l-7-6H6z" fill="#8a7a5a"/><path d="M21 12l7 8M28 12l-7 8" stroke="#e06040" stroke-width="2.6" stroke-linecap="round"/></svg>',
  pause: '<svg viewBox="0 0 32 32"><rect x="9" y="7" width="5" height="18" rx="1" fill="#f2c25a"/><rect x="18" y="7" width="5" height="18" rx="1" fill="#f2c25a"/></svg>',
  fullscreen: '<svg viewBox="0 0 32 32" fill="none" stroke="#f2c25a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M6 12V6h6M26 12V6h-6M6 20v6h6M26 20v6h-6"/></svg>',
  exitFullscreen: '<svg viewBox="0 0 32 32" fill="none" stroke="#f2c25a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 6v6H6M20 6v6h6M12 26v-6H6M20 26v-6h6"/></svg>',
  cast: '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="12" fill="none" stroke="#ff8a30" stroke-width="3"/><circle cx="16" cy="16" r="5" fill="#ffd060"/></svg>',
  down: '<svg viewBox="0 0 32 32"><path d="M16 4v24M8 12h16" stroke="#aaa" stroke-width="4"/></svg>',
};

const STATUS_SVG = {
  stun: '<svg viewBox="0 0 32 32"><ellipse cx="16" cy="16" rx="12" ry="5" fill="none" stroke="#ffd84a" stroke-width="2"/><path d="M8 13l1.5-3 1.5 3-3-1.5h3zM22 21l1.5-3 1.5 3-3-1.5h3z" fill="#fff4a0" stroke="#fff4a0" stroke-width="1.2"/></svg>',
  bleed: '<svg viewBox="0 0 32 32"><path d="M16 3c5 8 9 12 9 18a9 9 0 0 1-18 0c0-6 4-10 9-18z" fill="#c8202a" stroke="#3a0008" stroke-width="1.5"/><path d="M12 21a4 4 0 0 0 4 4" stroke="#ff8a8a" stroke-width="2" fill="none"/></svg>',
  loot: '<svg viewBox="0 0 32 32"><path d="M5 13h22v14H5z" fill="#8a5a2e" stroke="#222" stroke-width="1.5"/><path d="M5 13l3-7h16l3 7" fill="#a8743a" stroke="#222" stroke-width="1.5"/><path d="M14 13h4v5h-4z" fill="#ffd84a" stroke="#222"/><path d="M24 4l1 2 2 1-2 1-1 2-1-2-2-1 2-1z" fill="#fff4a0"/></svg>',
  heavy: '<svg viewBox="0 0 32 32"><path d="M24 3l5 5-15 15-5-5z" fill="#d8dce4" stroke="#222" stroke-width="1.5"/><path d="M7 19l6 6-3 3-6-6z" fill="#c9962e" stroke="#222" stroke-width="1.5"/><path d="M3 8l4 2M6 3l2 4M2 14h4" stroke="#ffd84a" stroke-width="2" stroke-linecap="round"/></svg>',
};

/** 狀態列的一項：增益／減益／被動／技能效果 */
interface StatusEntry {
  id: string;
  type: 'buff' | 'debuff' | 'passive' | 'skill';
  /** 圖片網址或 SVG 字串 */
  icon: string;
  name: string;
  /** 效果說明（提示框用，可含 HTML） */
  desc: string;
  /** 剩餘秒數；undefined＝沒有時間限制 */
  left?: number;
  /** 圖示上的文字（不填就顯示剩餘時間） */
  label?: string;
}

function fmtLeft(sec: number): string {
  if (sec >= 60) return `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
  return sec < 10 ? `${Math.max(0, sec).toFixed(1)}` : `${Math.ceil(sec)}`;
}

const pct = (v: number) => `${+(v * 100).toFixed(1)}%`;

/** 整理英雄目前所有狀態（減益在前、再來技能效果與增益、最後被動） */
function collectStatuses(hero: Hero, t: number): StatusEntry[] {
  const out: StatusEntry[] = [];
  const timed = (id: string, type: StatusEntry['type'], icon: string, name: string, desc: string, until: number) => {
    if (until > t) out.push({ id, type, icon, name, desc, left: until - t });
  };
  // 減益
  if (!hero.alive) {
    out.push({ id: 'down', type: 'debuff', icon: SVG.down, name: '倒地', desc: '時間到會在溫泉復活', left: Math.max(0, hero.respawnAt - t) });
  } else {
    timed('stun', 'debuff', STATUS_SVG.stun, '暈眩', '不能移動、攻擊、施放技能', hero.stunUntil);
    if (hero.bleedStacks > 0) {
      timed('bleed', 'debuff', STATUS_SVG.bleed, `流血（${hero.bleedStacks} 層）`,
        `每秒受到 ${Math.round(hero.bleedDmg * hero.bleedStacks)} 點傷害（每層 ${Math.round(hero.bleedDmg)}）`, hero.bleedUntil);
      const b = out.find((e) => e.id === 'bleed');
      if (b) b.label = `${hero.bleedStacks}層`;
    }
  }
  // 技能效果
  if (hero.alive && hero.casting) out.push({ id: 'cast', type: 'skill', icon: SVG.cast, name: '詠唱中', desc: '正在施放技能', label: '詠唱' });
  if (hero.alive) {
    timed('guard', 'skill', ICONS.shieldTaunt, KNIGHT_LEON.taunt.name, `受到的傷害減少 ${pct(hero.guardReduce)}`, hero.guardUntil);
    timed('spin', 'skill', ICONS.whirlwind, '旋風迴旋斬', '旋轉揮劍，持續傷害周圍的敵人', hero.spinUntil);
  }
  // 2026-12-06 使用者：技能持續只顯示作用在自己身上的效果（火鳳凰等召喚物不算）
  timed('frenzy', 'skill', ICONS.frenzy, '藥水狂熱', `普攻攻擊速度 +${pct(hero.frenzyBonus)}`, hero.frenzyUntil);
  timed('deathMark', 'skill', ICONS.deathArrow, '索命箭', `每支箭自動追蹤，並造成 ${ARCHER.deathArrow.hits} 次傷害；元素石的燃燒／凍結暫停（+傷害照算）`, hero.deathMarkUntil);
  timed('invuln', 'buff', ICONS.sanctuary, '神聖祝福', '不受任何傷害', hero.invulnUntil);
  // 增益
  const bless = GODDESS.bless;
  timed('bless', 'buff', itemIcon('svcBless'), bless.name, `攻擊力 +${pct(bless.atkMult - 1)}（女神服務）`, hero.blessUntil);
  timed('haste', 'buff', itemIcon('elixirHaste'), BUFFS.haste.name, `${BUFFS.haste.text}（疾風藥劑）`, hero.hasteUntil);
  timed('fury', 'buff', itemIcon('elixirFury'), BUFFS.fury.name, `${BUFFS.fury.text}（狂怒藥劑）`, hero.furyUntil);
  // 被動
  const eagle = hero.skillLevels.eagleEye ?? 0;
  if (hero.kind === 'archer' && eagle > 0) {
    out.push({ id: 'eagleEye', type: 'passive', icon: ICONS.eagleEye, name: `鷹眼 Lv${eagle}`,
      desc: `攻擊範圍 +${+(ARCHER.eagleEye.rangePerLevel * eagle).toFixed(1)}（目前射程 ${+archerRangeOf(hero).toFixed(1)}）`, label: `Lv${eagle}` });
  }
  if (hero.kind === 'knightLeon') {
    const sl = KNIGHT_LEON.slash;
    const n = hero.swingCount % sl.heavyEvery;
    out.push({ id: 'heavy', type: 'passive', icon: STATUS_SVG.heavy, name: '聖劍重擊',
      desc: `每第 ${sl.heavyEvery} 下聖劍橫斬是重擊：傷害 ×${sl.heavyMult}，並擊退＋僵直 ${sl.stun} 秒<br>目前累積 ${n} / ${sl.heavyEvery} 下`, label: `${n}/${sl.heavyEvery}` });
  }
  const stoneDesc = hero.physBonus > 0 ? `<br>元素石合計：物理技能每次傷害 +${hero.physBonus}` : '';
  if (hero.elemFire) {
    const E = ELEMENT_STONE;
    out.push({ id: 'stoneFire', type: 'passive', icon: itemIcon('stoneFire'), name: '火原石・燃燒',
      desc: `物理攻擊附帶燃燒：每秒造成攻擊力 ${pct(E.burnAtkRatio)} 的傷害，持續 ${E.burnDuration} 秒（再中只刷新時間）${stoneDesc}`, label: '' });
  }
  if (hero.elemIce) {
    const E = ELEMENT_STONE;
    out.push({ id: 'stoneIce', type: 'passive', icon: itemIcon('stoneIce'), name: '冰原石・凍結',
      desc: `物理攻擊附帶凍結：定住 ${E.freezeDuration} 秒，再受到傷害就解凍且那一下 ×${E.shatterMult}；解凍後 ${E.freezeImmune} 秒內不會再被凍結（Boss 改成緩速）${hero.elemFire ? '' : stoneDesc}`, label: '' });
  }
  if (hero.lootBonus > 0) {
    const stacks = Math.round(hero.lootBonus / CAMP.lootPerKill);
    out.push({ id: 'loot', type: 'passive', icon: STATUS_SVG.loot, name: `掉寶增益（${stacks} 層）`,
      desc: `打野怪累積，本場有效：掉落品質與詞條的稀有機率 +${pct(hero.lootBonus)}`, label: `${stacks}層` });
  }
  return out;
}

export interface SkillDef {
  key: string;
  icon: string;
  name: string;
  tag: string;
  /** 置頂的目前數值（傷害、冷卻）；lv＝要顯示的技能等級 */
  stats: (hero: Hero, lv: number) => string;
  /** 簡短說明 */
  desc: () => string;
  cooldown: (hero: Hero, now: number) => [number, number]; // [剩餘, 總長]
  /** 招牌技：頭像下方的充能條顯示它的冷卻 */
  signature?: boolean;
}

/** 各英雄在操作台顯示的技能 */
/** 配點按鈕在技能格的位置（4 欄：第二列最後一格） */
const ALLOCATE_SLOT = 7;
/** 第一列技能的快捷鍵（2026-12-03 取消 WASD 移動後改成 QWER；2026-12-08 可在設定頁改鍵） */
const SKILL_KEY_ACTIONS: KeyAction[] = ['skill1', 'skill2', 'skill3', 'skill4'];
/** 天賦欄（副職專精天賦格）4 格的快捷鍵動作（2026-12-08） */
const TALENT_KEY_ACTIONS: KeyAction[] = ['talent1', 'talent2', 'talent3', 'talent4'];
const ALLOCATE_ICON = `${import.meta.env.BASE_URL}assets/shared/ui/allocate.svg`;

export function skillDefs(kind: HeroKind): SkillDef[] {
  // 2026-12-03 使用者：說明簡化，最上面標示目前傷害與冷卻
  const n = (hero: Hero, mult: number, lv: number) => Math.round(hero.atk * mult * skillLevelMult(Math.max(1, lv)));
  const cdOf = (base: number) => (hero: Hero, lv: number) => +(base * (1 - hero.cdr) * skillCdMult(Math.max(1, lv))).toFixed(1);
  const ready = (key: string, base: number) => (hero: Hero, now: number): [number, number] =>
    [Math.max(0, (hero.skillReadyAt[key] ?? 0) - now), base * (1 - hero.cdr) * skillCdMult(hero.skillLevels[key] ?? hero.borrowed?.[key] ?? 1)];
  if (kind === 'knightLeon') {
    const K = KNIGHT_LEON;
    return [
      {
        key: 'slash', icon: ICONS.holySlash, name: K.slash.name, tag: '普攻',
        stats: (hero) => `傷害 <b>${n(hero, K.slash.damageMult, 1)}</b>｜重擊 <b>${n(hero, K.slash.damageMult * K.slash.heavyMult, 1)}</b>｜間隔 <b>${K.slash.interval}</b> 秒`,
        desc: () => `朝最近的敵人揮出扇形斬擊，每第 ${K.slash.heavyEvery} 下是重擊並擊退。`,
        cooldown: (hero, now) => [Math.max(0, hero.attackReadyAt - now), K.slash.interval],
      },
      {
        key: 'taunt', icon: ICONS.shieldTaunt, name: K.taunt.name, tag: '招牌技', signature: true,
        stats: (hero, lv) => { const t = tauntAt(Math.max(1, lv)); return `持續 <b>${t.duration}</b> 秒｜減傷 <b>${Math.round(t.reduce * 100)}%</b>｜冷卻 <b>${cdOf(K.taunt.cooldown)(hero, lv)}</b> 秒`; },
        desc: () => `周圍 ${K.taunt.radius} 公尺內有敵人時舉盾，減少自己受到的傷害。`,
        cooldown: ready('taunt', K.taunt.cooldown),
      },
      {
        key: 'shieldThrow', icon: ICONS.shieldThrow, name: K.shieldThrow.name, tag: '技能',
        stats: (hero, lv) => `傷害 <b>${n(hero, K.shieldThrow.damageMult, lv)}</b>（去回各一次）｜冷卻 <b>${cdOf(K.shieldThrow.cooldown)(hero, lv)}</b> 秒`,
        desc: () => `盾牌直線飛出 ${K.shieldThrow.range} 公尺再飛回，路線寬 ${K.shieldThrow.hitRadius * 2} 公尺內的敵人都受傷。`,
        cooldown: ready('shieldThrow', K.shieldThrow.cooldown),
      },
      {
        key: 'shieldCharge', icon: ICONS.shieldCharge, name: K.shieldCharge.name, tag: '技能',
        stats: (hero, lv) => `衝撞 <b>${n(hero, K.shieldCharge.pathMult, lv)}</b>｜落地 <b>${n(hero, K.shieldCharge.impactMult, lv)}</b>｜冷卻 <b>${cdOf(K.shieldCharge.cooldown)(hero, lv)}</b> 秒`,
        desc: () => `衝向敵群，路上的敵人受傷，落地時造成範圍傷害。`,
        cooldown: ready('shieldCharge', K.shieldCharge.cooldown),
      },
      {
        key: 'whirlwind', icon: ICONS.whirlwind, name: K.whirlwind.name, tag: '大招',
        stats: (hero, lv) => `每下 <b>${n(hero, K.whirlwind.damageMult, lv)}</b>（${K.whirlwind.duration} 秒內每 ${K.whirlwind.tick} 秒）｜冷卻 <b>${cdOf(K.whirlwind.cooldown)(hero, lv)}</b> 秒`,
        desc: () => `邊走邊旋轉，打周圍 ${K.whirlwind.radius} 公尺所有敵人。角色 ${ULT_UNLOCK_LEVEL} 級可學，每 ${ULT_UNLOCK_LEVEL} 級可再升，最高 ${ULT_MAX_LEVEL} 級。`,
        cooldown: ready('whirlwind', K.whirlwind.cooldown),
      },
    ];
  }
  if (kind === 'priest') {
    const P = PRIEST;
    const heal = (hero: Hero, mult: number, lv: number) => Math.round(hero.atk * mult * skillLevelMult(Math.max(1, lv)));
    return [
      {
        key: 'priestBolt', icon: ICONS.priestBolt, name: P.basic.name, tag: '普攻',
        stats: (hero) => `傷害 <b>${n(hero, P.basic.damageMult, 1)}</b>｜間隔 <b>${P.basic.interval}</b> 秒｜射程 <b>${P.basic.range}</b>`,
        desc: () => `射向最近的敵人（單體，聖屬性）。`,
        cooldown: (hero, now) => [Math.max(0, hero.attackReadyAt - now), P.basic.interval],
      },
      {
        key: 'holyBeam', icon: ICONS.holyBeam, name: P.holyBeam.name, tag: '招牌技', signature: true,
        stats: (hero, lv) => `治療 <b>${heal(hero, P.holyBeam.healMult, lv)}</b>｜女神 <b>${Math.max(1, Math.round(heal(hero, P.holyBeam.healMult, lv) * P.holyBeam.goddessRatio))}</b>｜冷卻 <b>${cdOf(P.holyBeam.cooldown)(hero, lv)}</b> 秒`,
        desc: () => `治療周圍 ${P.holyBeam.radius} 公尺內的友方（附近有敵人時施放）；女神只回一般角色的 ${P.holyBeam.goddessRatio * 100}%。`,
        cooldown: ready('holyBeam', P.holyBeam.cooldown),
      },
      {
        key: 'smite', icon: ICONS.smite, name: P.smite.name, tag: '技能',
        stats: (hero, lv) => `傷害 <b>${Math.round(hero.atk * smiteMult({ skillLevels: { ...hero.skillLevels, smite: Math.max(1, lv) } }))}</b>｜冷卻 <b>${cdOf(P.smite.cooldown)(hero, lv)}</b> 秒`,
        desc: () => `聖光落在 ${P.smite.range} 公尺內敵人最多的地方，打半徑 ${P.smite.radius} 公尺內所有敵人。`,
        cooldown: ready('smite', P.smite.cooldown),
      },
      {
        key: 'healWind', icon: ICONS.healWind, name: P.healWind.name, tag: '技能',
        stats: (hero, lv) => `每跳治療 <b>${heal(hero, P.healWind.healMult, lv)}</b> × ${P.healWind.hops}｜冷卻 <b>${cdOf(P.healWind.cooldown)(hero, lv)}</b> 秒`,
        desc: () => `金色光流在友方之間連鎖跳 ${P.healWind.hops} 次（跳躍範圍 ${HEAL_WIND_HOP_RANGE} 公尺），先跳最缺血的人；只有自己時只治療自己一次。`,
        cooldown: ready('healWind', P.healWind.cooldown),
      },
      {
        key: 'sanctuary', icon: ICONS.sanctuary, name: P.sanctuary.name, tag: '大招',
        stats: (hero, lv) => `補滿生命＋無敵 <b>${P.sanctuary.duration}</b> 秒｜冷卻 <b>${cdOf(P.sanctuary.cooldown)(hero, lv)}</b> 秒`,
        desc: () => `自動：放在範圍內生命比例最低的隊友身上（沒有隊友就放自己）。手動：按 R 放在滑鼠位置最近的角色身上。角色 ${ULT_UNLOCK_LEVEL} 級可學，每 ${ULT_UNLOCK_LEVEL} 級可再升，最高 ${ULT_MAX_LEVEL} 級。`,
        cooldown: ready('sanctuary', P.sanctuary.cooldown),
      },
    ];
  }
  if (kind === 'archer') {
    const A = ARCHER;
    const rangeOf = (hero: Hero) => +archerRange(hero.skillLevels.eagleEye ?? 0).toFixed(1);
    return [
      {
        key: 'arrow', icon: ICONS.archerArrow, name: A.basic.name, tag: '普攻',
        stats: (hero) => `傷害 <b>${n(hero, A.basic.damageMult, 1)}</b>${hero.physBonus ? `＋${hero.physBonus}` : ''}｜間隔 <b>${A.basic.interval}</b> 秒｜射程 <b>${rangeOf(hero)}</b>`,
        desc: (hero?: Hero) => `射向最近的敵人（單體）。裝備元素石時箭會帶火焰燃燒／冰霜凍結${hero && (hero.elemFire || hero.elemIce) ? `（目前：${[hero.elemFire ? '火' : '', hero.elemIce ? '冰' : ''].filter(Boolean).join('＋')}）` : ''}。`,
        cooldown: (hero, now) => [Math.max(0, hero.attackReadyAt - now), A.basic.interval],
      },
      {
        key: 'eagleEye', icon: ICONS.eagleEye, name: A.eagleEye.name, tag: '被動',
        stats: (hero, lv) => `射程 <b>${+archerRange(lv).toFixed(1)}</b>（每級 +${+A.eagleEye.rangePerLevel.toFixed(2)}）｜目前 <b>${rangeOf(hero)}</b>`,
        desc: () => `被動：提高攻擊範圍，最高 ${SKILL_MAX_LEVEL} 級。`,
        cooldown: () => [0, 1],
      },
      {
        key: 'frenzy', icon: ICONS.frenzy, name: A.frenzy.name, tag: '增益',
        stats: (hero, lv) => `攻速 <b>+${Math.round(frenzyBonus(Math.max(1, lv)) * 100)}%</b>｜持續 <b>${A.frenzy.duration}</b> 秒｜冷卻 <b>${+(A.frenzy.cooldown * (1 - hero.cdr)).toFixed(1)}</b> 秒`,
        desc: () => `喝下特製藥水提升攻擊速度（1 級 +${Math.round(A.frenzy.bonus[0] * 100)}%，${A.frenzy.bonus.length} 級 +${Math.round(A.frenzy.bonus[A.frenzy.bonus.length - 1] * 100)}%），最高 ${SKILL_MAX_LEVEL} 級。`,
        cooldown: (hero, now) => [Math.max(0, (hero.skillReadyAt.frenzy ?? 0) - now), A.frenzy.cooldown * (1 - hero.cdr)],
      },
      {
        key: 'tumble', icon: ICONS.tumble, name: A.tumble.name, tag: '技能', signature: true,
        stats: (hero, lv) => `每支 <b>${n(hero, A.tumble.damageMult, lv)}</b> × ${A.tumble.arrows}｜冷卻 <b>${cdOf(A.tumble.cooldown)(hero, lv)}</b> 秒`,
        desc: () => `翻滾 ${A.tumble.distance} 公尺後射出 ${A.tumble.arrows} 支箭（敵人多就分散射）。自動施放時翻向最近的敵人，但落點和牠保持約射程一半的距離（已經更近就往遠離牠的方向翻）；按 E 往滑鼠位置翻。`,
        cooldown: ready('tumble', A.tumble.cooldown),
      },
      {
        key: 'deathArrow', icon: ICONS.deathArrow, name: A.deathArrow.name, tag: '大招',
        stats: (hero, lv) => `每次 <b>${n(hero, A.deathArrow.damageMult, lv)}</b> × ${A.deathArrow.hits}｜持續 <b>${A.deathArrow.duration}</b> 秒｜冷卻 <b>${cdOf(A.deathArrow.cooldown)(hero, lv)}</b> 秒`,
        desc: () => `${A.deathArrow.duration} 秒內射出的箭都會追蹤敵人並造成 ${A.deathArrow.hits} 次傷害（目標死了就找附近的敵人）。開啟期間元素石的燃燒／凍結不會觸發（每顆 +5 傷害照算）。角色 ${ULT_UNLOCK_LEVEL} 級可學，每 ${ULT_UNLOCK_LEVEL} 級可再升，最高 ${ULT_MAX_LEVEL} 級。`,
        cooldown: ready('deathArrow', A.deathArrow.cooldown),
      },
    ];
  }
  const fm = FIRE_MAGE;
  return [
    {
      key: 'fireball', icon: ICONS.fireball, name: fm.basic.name, tag: '普攻',
      stats: (hero) => `傷害 <b>${n(hero, fm.basic.damageMult, 1)}</b>｜間隔 <b>${fm.basic.interval}</b> 秒`,
      desc: () => `射向 ${fm.basic.range} 公尺內最近的敵人，命中小範圍爆炸。`,
      cooldown: (hero, now) => [Math.max(0, hero.attackReadyAt - now), fm.basic.interval],
    },
    {
      key: 'fireArrow', icon: ICONS.fireArrow, name: fm.fireArrow.name, tag: '招牌技', signature: true,
      stats: (hero, lv) => `每支 <b>${n(hero, fm.fireArrow.damageMult, lv)}</b> × ${fireArrowCount(Math.max(1, lv))}｜冷卻 <b>${cdOf(fm.fireArrow.cooldown)(hero, lv)}</b> 秒`,
      desc: () => `在 ${fm.fireArrow.range} 公尺內血最多的敵人頭上降下火焰箭（3 支），擊退並僵直。`,
      cooldown: ready('fireArrow', fm.fireArrow.cooldown),
    },
    {
      key: 'fireStorm', icon: ICONS.fireStorm, name: fm.fireStorm.name, tag: '技能',
      stats: (hero, lv) => `每下 <b>${n(hero, fm.fireStorm.damageMult, lv)}</b>（${fm.fireStorm.duration} 秒內每 ${fm.fireStorm.tickInterval} 秒）｜冷卻 <b>${cdOf(fm.fireStorm.cooldown)(hero, lv)}</b> 秒`,
      desc: () => `召喚追著敵人跑的火焰龍捲風，持續灼燒範圍內的敵人。`,
      cooldown: ready('fireStorm', fm.fireStorm.cooldown),
    },
    {
      key: 'fireNova', icon: ICONS.fireNova, name: fm.fireNova.name, tag: '技能',
      stats: (hero, lv) => `傷害 <b>${n(hero, fm.fireNova.damageMult, lv)}</b>｜冷卻 <b>${cdOf(fm.fireNova.cooldown)(hero, lv)}</b> 秒`,
      desc: () => `以自己為中心爆出火焰圈，擊退周圍 ${fm.fireNova.radius} 公尺的敵人。`,
      cooldown: ready('fireNova', fm.fireNova.cooldown),
    },
    {
      key: 'phoenix', icon: ICONS.phoenix, name: fm.phoenix.name, tag: '大招',
      stats: (hero, lv) => `吐息 <b>${n(hero, fm.phoenix.breathMult, lv)}</b> × ${fm.phoenix.breathTargets} 隻／秒｜復活爆炸 <b>${n(hero, fm.phoenix.rebirthMult, lv)}</b>｜冷卻 <b>${cdOf(fm.phoenix.cooldown)(hero, lv)}</b> 秒`,
      desc: () => `召喚火鳳凰 ${fm.phoenix.duration} 秒，可同時多隻；被打倒變蛋，${fm.phoenix.eggTime} 秒後復活。角色 ${ULT_UNLOCK_LEVEL} 級可學，每 ${ULT_UNLOCK_LEVEL} 級可再升，最高 ${ULT_MAX_LEVEL} 級。`,
      cooldown: ready('phoenix', fm.phoenix.cooldown),
    },
  ];
}

function brickTexture(): string {
  const c = document.createElement('canvas');
  c.width = 192;
  c.height = 96;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2a2622';
  g.fillRect(0, 0, c.width, c.height);
  let seed = 9;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const bh = 24;
  for (let r = 0; r < 4; r++) {
    const off = r % 2 ? -32 : 0;
    for (let x = off; x < c.width; x += 64) {
      const l = 30 + rnd() * 12;
      g.fillStyle = `hsl(${25 + rnd() * 15}, ${8 + rnd() * 8}%, ${l}%)`;
      g.fillRect(x + 2, r * bh + 2, 60, bh - 4);
      g.fillStyle = 'rgba(255,255,255,0.08)';
      g.fillRect(x + 2, r * bh + 2, 60, 3);
      g.fillStyle = 'rgba(0,0,0,0.18)';
      g.fillRect(x + 2, r * bh + bh - 6, 60, 4);
      if (off && x + 64 > c.width) {
        g.fillStyle = `hsl(28, 12%, ${l}%)`;
        g.fillRect(x + 2 - c.width, r * bh + 2, 60, bh - 4);
      }
    }
  }
  return c.toDataURL();
}

/** 操作台左右裝飾面板：原創女神徽記（光環＋雙翼＋菱形寶石） */
const DECO_SVG = `<svg viewBox="0 0 120 120" aria-hidden="true">
<defs><linearGradient id="dg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe9a8"/><stop offset="1" stop-color="#9a6a1e"/></linearGradient></defs>
<circle cx="60" cy="52" r="30" fill="none" stroke="url(#dg)" stroke-width="3"/>
<circle cx="60" cy="52" r="22" fill="none" stroke="#c9a24a" stroke-width="1.2" stroke-dasharray="3 4"/>
<path d="M54 52 C40 40 22 40 8 50 C24 50 34 56 40 64 C30 62 20 66 14 72 C30 70 42 68 54 60Z" fill="url(#dg)"/>
<path d="M66 52 C80 40 98 40 112 50 C96 50 86 56 80 64 C90 62 100 66 106 72 C90 70 78 68 66 60Z" fill="url(#dg)"/>
<path d="M60 32 L72 52 L60 74 L48 52Z" fill="#7fd8ff" stroke="url(#dg)" stroke-width="3"/>
<path d="M60 38 L66 52 L60 50 Z" fill="#e8fbff" opacity=".8"/>
<path d="M60 82 L60 112 M48 96 L72 96" stroke="url(#dg)" stroke-width="3" stroke-linecap="round"/>
</svg>`;

export class Hud {
  readonly root: HTMLDivElement;
  readonly console: HTMLDivElement;
  private readonly statueFill: HTMLDivElement;
  private readonly bossBar: HTMLDivElement;
  private readonly bossName: HTMLDivElement;
  private readonly bossFill: HTMLDivElement;
  private readonly bossText: HTMLSpanElement;
  private readonly statueText: HTMLSpanElement;
  private readonly waveText: HTMLSpanElement;
  /** 下一波倒數（m:ss） */
  private readonly waveTimer: HTMLSpanElement;
  private readonly waveSub: HTMLDivElement;
  private readonly minimap: HTMLCanvasElement;
  private readonly portrait: HTMLDivElement;
  private readonly hpFill: HTMLDivElement;
  private readonly hpText: HTMLSpanElement;
  private readonly statAtk: HTMLSpanElement;
  private readonly statSpeed: HTMLSpanElement;
  private readonly statGold: HTMLSpanElement;
  private readonly statExp: HTMLSpanElement;
  private readonly statKill: HTMLSpanElement;
  private readonly statCrit: HTMLSpanElement;
  private readonly statCritDmg: HTMLSpanElement;
  private readonly statusIcons: HTMLDivElement;
  private readonly skillEls: { def: SkillDef; cd: HTMLDivElement; text: HTMLSpanElement; btn: HTMLDivElement; tag: HTMLSpanElement; plus: HTMLSpanElement; leveled: boolean }[] = [];
  private cmdGrid!: HTMLDivElement;
  private infoName!: HTMLDivElement;
  private readonly expBar: HTMLDivElement;
  private readonly expFill: HTMLDivElement;
  private readonly expText: HTMLSpanElement;
  private expFlashLevel = 0;
  private heroKind: HeroKind | null = null;
  private readonly tooltip: HTMLDivElement;
  private readonly combo: HTMLDivElement;
  private readonly comboNum: HTMLSpanElement;
  private readonly banner: HTMLDivElement;
  private readonly respawn: HTMLDivElement;
  private readonly arrow: HTMLDivElement;
  private readonly vignette: HTMLDivElement;
  private mapWrap!: HTMLDivElement;
  private readonly statueAlarm: HTMLDivElement;
  private bannerUntil = 0;
  /** 最後一波三隻 Boss 同時出場，「最終決戰」字樣只播一次 */
  private finalBannerAt = -99;
  /** 波次倒數：大數字與上一次顯示的秒數 */
  private countdown!: HTMLDivElement;
  private lastCount = 0;
  private lastComboShown = 0;
  private hurtAt = -99;
  private statueHitAt = -99;
  private lastMinimap = -1;
  private painter!: MinimapPainter;
  private portraitUrl: string | undefined;
  private localHeroId = 0;
  private readonly heroPortraits = new Map<number, string>();
  private tipOwner: HTMLElement | null = null;
  /** 按下暫停／說明按鈕 */
  onToggleMute: () => void = () => {};
  private muteBtn!: HTMLButtonElement;
  muted = false;
  setMuted(m: boolean): void {
    this.muted = m;
    this.muteBtn.innerHTML = m ? SVG.soundOff : SVG.soundOn;
    this.muteBtn.classList.toggle('off', m);
  }
  onPause: () => void = () => {};
  /** 點物品欄（或按 1～6）使用物品 */
  onUseItem: (slot: number) => void = () => {};
  /** 臨時包包 → 裝備欄 */
  onEquip: (bagIndex: number, slot?: number) => void = () => {};
  /** 裝備欄 → 臨時包包 */
  onUnequip: (slot: number) => void = () => {};
  /** 裝備欄格子之間拖曳換位置 */
  onMoveItem: (from: number, to: number) => void = () => {};
  /** 開關臨時包包面板 */
  onToggleBag: () => void = () => {};
  /** 開關自動尋敵戰鬥 */
  onToggleAutoHunt: () => void = () => {};
  /** 點小地圖：前往該地圖座標（2026-12-04 使用者要求） */
  onMinimapClick: (x: number, y: number) => void = () => {};
  /** 小地圖按右鍵：鏡頭切到那一點 */
  onMinimapLook: (x: number, y: number) => void = () => {};
  onToggleFullscreen: () => void = () => {};
  onCycleSpeed: () => void = () => {};
  private speedBtn!: HTMLButtonElement;
  /** 加速按鈕顯示目前倍數 */
  setSpeed(n: number): void {
    this.speedBtn.innerHTML = `<span class="speed-arrows">${'▶'.repeat(Math.min(n, 3))}</span><b>${n}x</b>`;
    this.speedBtn.classList.toggle('on', n > 1);
  }
  private fsBtn!: HTMLButtonElement;
  /** 全螢幕狀態改變時換圖示 */
  setFullscreen(on: boolean): void {
    this.fsBtn.innerHTML = on ? SVG.exitFullscreen : SVG.fullscreen;
    this.fsBtn.classList.toggle('on', on);
  }
  /** 小地圖上要標示的目的地 */
  minimapTarget: [number, number] | null = null;
  /** 自動戰鬥／原地警戒按鈕（在技能格普攻旁邊，換英雄時重建） */
  private autoBtn: HTMLDivElement | null = null;
  private guardBtn: HTMLDivElement | null = null;
  private autoOn = false;
  private guardOn = false;
  onToggleGuard: () => void = () => {};
  /** 手動施放某個技能 */
  onCast: (skill: string) => void = () => {};
  /** 切換某個技能自動／手動 */
  onSetAuto: (skill: string, auto: boolean) => void = () => {};

  private toggleAuto(key: string): void {
    const hero = this.curHero;
    if (!hero) return;
    const auto = hero.autoCast[key] === false;
    // 先改本地顯示（規則層下一個 tick 才會收到指令）
    if (auto) delete hero.autoCast[key];
    else hero.autoCast[key] = false;
    this.onSetAuto(key, auto);
  }

  /** 快捷鍵 Q/W/E/R 對應第一列第 i 格 */
  /** 改鍵後重畫技能格上的按鍵字（2026-12-08） */
  refreshKeys(): void {
    const k = this.heroKind;
    if (!k) return;
    this.heroKind = null;
    this.setHero(k);
  }

  castSlot(i: number): void {
    const s = this.skillEls.find((x) => x.leveled && x.btn === this.cmdGrid.children[i]);
    if (!s) return;
    // 2026-12-08 使用者：按 K 配點時，QWER（技能 1～4 快捷鍵）直接升級該格技能
    if (this.learnMode) {
      if (s.btn.classList.contains('learnable')) this.onLearn(s.def.key);
      return;
    }
    this.onCast(s.def.key);
  }

  /** 配點模式按下某個技能（2026-12-03 使用者：配點改成技能欄切換，不另外跳視窗） */
  onLearn: (skill: string) => void = () => {};
  private allocBadge: HTMLElement | null = null;
  private allocBtn: HTMLElement | null = null;
  /** 配點按鈕左上角的「自動」小鈕（2026-12-08 自動配點） */
  private allocAuto: HTMLElement | null = null;
  /** 打開自動配點設定 */
  onOpenAutoSkill: () => void = () => {};
  /** 配點模式：技能欄切換成「點技能升級」 */
  learnMode = false;

  toggleLearn(on = !this.learnMode): void {
    if (on && (this.curHero?.skillPoints ?? 0) <= 0) on = false;
    this.learnMode = on;
    this.cmdGrid.classList.toggle('learning', on);
    this.allocBtn?.classList.toggle('active', on);
    this.hideTip();
  }

  /** 配點按鈕右上角的未分配點數（0 就隱藏） */
  /** canSpend＝現在有技能可以升（全部升滿時點數照樣累積顯示，但不再閃爍催配點） */
  setUnspentPoints(n: number, canSpend = n > 0): void {
    if (!this.allocBadge) return;
    this.allocBadge.textContent = n > 0 ? `${n}` : '';
    this.allocBadge.style.display = n > 0 ? 'flex' : 'none';
    this.allocBadge.parentElement?.classList.toggle('ready', n > 0 && canSpend);
  }
  private statArmor!: HTMLSpanElement;
  private readonly invSlots: { el: HTMLDivElement; charges: HTMLSpanElement }[] = [];
  private curHero: Hero | null = null;
  /** 關卡內的屬性面板（2026-12-07 使用者：關卡 UI 也要看得到屬性點與衍生數值）；按 C 或「屬性」按鈕開關 */
  private attrPop!: HTMLDivElement;
  private attrBody!: HTMLDivElement;
  private attrBtn!: HTMLButtonElement;
  private attrHtml = '';
  get attrOpen(): boolean {
    return this.attrPop.classList.contains('open');
  }
  toggleAttrs(on = !this.attrOpen): void {
    this.attrPop.classList.toggle('open', on);
    this.attrBtn.classList.toggle('on', on);
    this.attrHtml = '';
    if (on && this.curHero) this.updateAttrPop(this.curHero);
  }
  private updateAttrPop(hero: Hero): void {
    // 貼在操作台上方，不蓋到操作台；高度不夠就捲動
    const b = this.console.offsetHeight + 8;
    this.attrPop.style.bottom = `${b}px`;
    this.attrPop.style.maxHeight = `calc(100% - ${b + 70}px)`;
    const html = `<div class="attr-pop-sec">屬性點 <small>轉生素質</small></div><div class="attr-pts">${attrPointsHtml(hero.attrs)}</div>
      <div class="attr-pop-sec">衍生數值 <small>含裝備、祝福、藥劑</small></div><div class="attr-dvs">${derivedHtml(hero)}</div>`;
    if (html !== this.attrHtml) {
      this.attrHtml = html;
      this.attrBody.innerHTML = html;
    }
  }
  private lastInvKey = '';
  private statusNone!: HTMLSpanElement;
  private readonly statusEls = new Map<string, { el: HTMLDivElement; txt: HTMLElement }>();
  private statusOrder = "";
  private curStatuses = new Map<string, StatusEntry>();
  private toastEl!: HTMLDivElement;
  private toastTimer = 0;

  constructor(parent: HTMLElement) {
    this.root = h('div', 'hud', parent);
    this.vignette = h('div', 'vignette', this.root);
    this.statueAlarm = h('div', 'statue-alarm', this.root);

    // ---- 上方：女神血量＋波數 ----
    const top = h('div', 'hud-top', this.root);
    const sb = h('div', 'statue-bar', top);
    this.statueBarEl = sb;
    h('div', 'statue-label', sb, '光輝女神');
    const track = h('div', 'bar-track', sb);
    this.statueFill = h('div', 'bar-fill statue-fill', track);
    this.statueText = h('span', 'bar-text', track);
    // Boss 出現時才顯示
    this.bossBar = h('div', 'boss-bar', top);
    this.bossName = h('div', 'boss-name', this.bossBar);
    const bt = h('div', 'bar-track', this.bossBar);
    this.bossFill = h('div', 'bar-fill boss-fill', bt);
    this.bossText = h('span', 'bar-text', bt);
    this.bossBar.style.display = 'none';
    const waveRow = h('div', 'wave-text', top);
    this.waveText = h('span', '', waveRow);
    this.waveTimer = h('span', 'wave-timer', waveRow);
    this.waveSub = h('div', 'wave-sub', top);

    // ---- 底部操作台 ----
    this.console = h('div', 'console', this.root);
    this.console.style.setProperty('--brick', `url(${brickTexture()})`);
    h('div', 'c-merlons', this.console);
    // 2026-12-03 使用者：操作台橫向切七等分，左右裝飾面板各佔一分，中間五分放功能區
    const body = h('div', 'c-body', this.console);
    h('div', 'c-deco left', body, DECO_SVG);
    const main = h('div', 'c-main', body);

    // 小地圖＋側邊按鈕
    const mapWrap = h('div', 'c-map c-recess', main);
    this.mapWrap = mapWrap;
    this.minimap = h('canvas', 'minimap', mapWrap);
    // 2026-12-04 使用者：小地圖放大、少露磚牆 → 畫布照地圖長寬比（不再是正方形）
    {
      const B = MAP_ROYAL_CITY.bounds;
      // 2026-12-05 使用者：小地圖更精細 → 畫布解析度加倍
      this.minimap.height = 600;
      this.minimap.width = Math.round((600 * (B.x1 - B.x0 + 3)) / (B.y1 - B.y0 + 3));
      mapWrap.style.aspectRatio = `${this.minimap.width} / ${this.minimap.height}`;
    }
    this.painter = new MinimapPainter(this.minimap);
    this.painter.heroPortrait = (id) => (id === this.localHeroId ? this.portraitUrl : undefined) ?? this.heroPortraits.get(id);
    const mapPoint = (e: PointerEvent): [number, number] => {
      const r = this.minimap.getBoundingClientRect();
      return this.minimapToWorld(
        ((e.clientX - r.left) / r.width) * this.minimap.width,
        ((e.clientY - r.top) / r.height) * this.minimap.height,
      );
    };
    this.minimap.addEventListener('pointerdown', (e) => {
      // 右鍵：鏡頭切到那裡（按住拖曳可以一路看過去）；左鍵：英雄走過去
      if (e.button === 2) {
        e.stopPropagation();
        e.preventDefault();
        this.minimap.setPointerCapture(e.pointerId);
        this.onMinimapLook(...mapPoint(e));
        return;
      }
      if (e.button !== 0) return;
      e.stopPropagation();
      this.onMinimapClick(...mapPoint(e));
    });
    this.minimap.addEventListener('pointermove', (e) => {
      if (e.buttons & 2) this.onMinimapLook(...mapPoint(e));
    });
    this.minimap.addEventListener('contextmenu', (e) => e.preventDefault());
    this.minimap.title = '左鍵：前往　右鍵：切換畫面（F1 回到角色）';
    // 2026-12-05 使用者：手機、平板的小地圖移到右上角，可放大縮小、隱藏（電腦版不變）
    if (matchMedia('(pointer: coarse)').matches) this.floatMinimap(mapWrap);
    const side = h('div', 'c-side', main);
    const pauseBtn = h('button', 'c-sidebtn', side, SVG.pause);
    pauseBtn.type = 'button';
    pauseBtn.setAttribute('aria-label', '暫停');
    pauseBtn.addEventListener('click', () => this.onPause());
    this.bindTip(pauseBtn, () => `<b>暫停</b><div class="tip-desc">快捷鍵：Esc 或 ${keyOf('pause')}</div>`);
    const bagBtn = h('button', 'c-sidebtn', side, SVG.bag);
    bagBtn.type = 'button';
    bagBtn.setAttribute('aria-label', '臨時包包');
    bagBtn.addEventListener('click', () => this.onToggleBag());
    this.bindTip(bagBtn, () => `<b>臨時包包</b><div class="tip-desc">快捷鍵：${keyOf('bag')}<br>本場掉落、卸下的東西放這裡（不生效），可以裝上或直接賣出</div>`);
    // 2026-12-04 使用者：移除操作說明按鈕，原位置改成全螢幕切換
    const fsBtn = h('button', 'c-sidebtn', side, SVG.fullscreen);
    fsBtn.type = 'button';
    fsBtn.setAttribute('aria-label', '全螢幕');
    fsBtn.addEventListener('click', () => this.onToggleFullscreen());
    this.bindTip(fsBtn, () => `<b>${document.fullscreenElement ? '離開全螢幕' : '全螢幕'}</b><div class="tip-desc">快捷鍵：${keyOf('fullscreen')}</div>`);
    this.fsBtn = fsBtn;
    // 2026-12-04 使用者：全螢幕下面加速按鈕（1 → 2 → 3 倍速循環）
    const speedBtn = h('button', 'c-sidebtn speed', side);
    speedBtn.type = 'button';
    speedBtn.setAttribute('aria-label', '遊戲速度');
    speedBtn.addEventListener('click', () => this.onCycleSpeed());
    this.bindTip(speedBtn, () => '<b>遊戲速度</b><div class="tip-desc">點一下切換 1 倍／2 倍／3 倍速</div>');
    this.speedBtn = speedBtn;
    this.setSpeed(1);
    // 2026-12-05 使用者：加靜音按鈕（快捷鍵 M）
    const muteBtn = h('button', 'c-sidebtn', side);
    muteBtn.type = 'button';
    muteBtn.setAttribute('aria-label', '靜音');
    muteBtn.addEventListener('click', () => this.onToggleMute());
    this.bindTip(muteBtn, () => `<b>${this.muted ? '取消靜音' : '靜音'}</b><div class="tip-desc">快捷鍵：${keyOf('mute')}<br>音量在暫停畫面的「設定」調整</div>`);
    this.muteBtn = muteBtn;

    // 頭像
    const pWrap = h('div', 'c-portrait', main);
    const frame = h('div', 'portrait-frame', pWrap);
    this.portrait = h('div', 'portrait-img', frame);
    this.portrait.style.backgroundImage = `url(${PORTRAITS.fireMage})`;
    // 倒下時蓋在頭像上的墓碑（2026-12-06）
    h('div', 'portrait-tomb', frame).style.backgroundImage = `url(${TOMBSTONE_ICON})`;
    const hpTrack = h('div', 'c-bar hp', pWrap);
    this.hpFill = h('div', 'c-bar-fill', hpTrack);
    this.hpText = h('span', 'c-bar-text', hpTrack);

    // 角色資訊
    const info = h('div', 'c-info c-recess', main);
    this.infoName = h('div', 'info-name', info);
    // 角色名下面：經驗條（升級時閃一下）
    this.expBar = h('div', 'info-exp', info);
    this.expFill = h('div', 'info-exp-fill', this.expBar);
    this.expText = h('span', 'info-exp-text', this.expBar);
    this.bindTip(this.expBar, () => `<b>等級／經驗</b><div class="tip-desc">擊敗敵人獲得經驗，升級時攻擊力、生命上限提高，並得到 1 技能點（一場最多 ${SKILL_POINT_CAP} 點）。每一關從 1 級開始，等級沒有上限。</div>`);
    const grid = h('div', 'info-grid', info);
    const stat = (icon: string, label: string, tip: string) => {
      const row = h('div', 'info-stat', grid);
      h('div', 'info-icon', row, icon);
      const txt = h('div', 'info-txt', row);
      h('div', 'info-label', txt, label);
      const val = h('span', 'info-val', txt);
      this.bindTip(row, () => tip);
      return val;
    };
    this.statAtk = stat(SVG.atk, '攻擊力', '<b>攻擊力</b><div class="tip-desc">技能傷害＝攻擊力 × 技能倍率 × 0.9～1.1</div>');
    this.statGold = stat(SVG.gold, '金錢', '<b>金錢（場內）</b><div class="tip-desc">擊敗敵人獲得，可在商人處購買裝備，或請女神服務。每場從 0 開始。<br>本場打怪拿到的金幣，結算後會存進倉庫金幣。</div>');
    this.statSpeed = stat(SVG.speed, '移動速度', '<b>移動速度</b><div class="tip-desc">每秒移動的距離（公尺）</div>');
    this.statExp = stat(SVG.exp, '技能點', `<b>技能點</b><div class="tip-desc">每升 1 級得到 1 點，按 K 或點技能欄的配點按鈕，用來學習或升級技能。技能最高 ${SKILL_MAX_LEVEL} 級、絕招最高 ${ULT_MAX_LEVEL} 級。<br>一場最多拿到 ${SKILL_POINT_CAP} 點（含已花掉的），三個技能點不滿、要取捨；拿滿後升級只加素質。</div>`);
    this.statArmor = stat(SVG.armor, '護甲', '<b>護甲</b><div class="tip-desc">受到的傷害 × 60 ÷ (60 + 護甲)<br>例如護甲 40 時，受到的傷害減少 40%</div>');
    this.statKill = stat(SVG.kill, '擊殺', '<b>擊殺數</b>');
    this.statCrit = stat(SVG.crit, '暴擊率', '<b>暴擊率</b><div class="tip-desc">每次造成傷害時暴擊的機率（所有技能都算）</div>');
    this.statCritDmg = stat(SVG.critDmg, '暴擊傷害', '<b>暴擊傷害</b><div class="tip-desc">暴擊時傷害變成原本的幾倍</div>');
    // 2026-12-06 使用者：狀態列顯示被動增益、技能持續時間、所有增／減益（含剩餘時間），滑鼠移上或點一下看效果；不再顯示武器
    const status = h('div', 'info-status', info);
    h('span', 'info-label', status, '狀態：');
    this.statusIcons = h('div', 'status-icons', status);
    this.statusNone = h('span', 'status-none', this.statusIcons, '正常');
    // 屬性面板按鈕（狀態列右邊）
    this.attrBtn = h('button', 'attr-btn', status, '屬性');
    this.attrBtn.type = 'button';
    this.attrBtn.addEventListener('click', () => this.toggleAttrs());
    this.bindTip(this.attrBtn, () => `<b>屬性</b><div class="tip-desc">六項屬性點與衍生數值（物理／法術攻擊、閃避、迴避、異常抗性…）<br>快捷鍵：${keyOf('attrs')}</div>`);
    this.attrPop = h('div', 'attr-pop', this.root);
    const head = h('div', 'attr-pop-head', this.attrPop, '<b>屬性</b><small>快捷鍵 C</small>');
    const close = h('button', 'attr-pop-close', head, '×');
    close.type = 'button';
    close.setAttribute('aria-label', '關閉');
    close.addEventListener('click', () => this.toggleAttrs(false));
    this.attrBody = h('div', 'attr-pop-body', this.attrPop);

    h('div', 'c-break', main);

    // 物品欄（M2 商店開放）
    const inv = h('div', 'c-inv c-recess', main);
    h('div', 'c-title', inv, '裝備');
    const invGrid = h('div', 'inv-grid', inv);
    for (let i = 0; i < 6; i++) {
      const slot = h('div', 'slot inv empty', invGrid);
      h('span', 'slot-key', slot, String(i + 1));
      const charges = h('span', 'slot-charges', slot);
      slot.addEventListener('pointerenter', (e) => {
        if (e.pointerType === 'mouse' && matchMedia('(hover: hover)').matches) this.showTip(slot, () => this.itemTip(i));
      });
      slot.addEventListener('pointerleave', (e) => {
        if (e.pointerType === 'mouse') this.hideTip();
      });
      // 2026-12-06 使用者第三輪（手機平板）：長按＝看裝備說明；快點兩下＝卸下放進臨時包包；點一下＝使用藥水等消耗品。
      // 只用 pointer 事件判斷觸控（iOS 的 click 事件不一定帶 pointerType，會被當成滑鼠而直接使用）。滑鼠照舊（點擊使用、右鍵卸下）
      let pressTimer = 0;
      let singleTimer = 0;
      let longPressed = false;
      let lastTouchAt = -1e9;
      let lastTapAt = -1e9;
      let down: { x: number; y: number } | null = null;
      let secondTap = false;
      slot.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse') return;
        lastTouchAt = performance.now();
        longPressed = false;
        down = { x: e.clientX, y: e.clientY };
        // 第二下按下時離上一下放開不到 350ms → 這是「點兩下」，取消等待中的單擊
        secondTap = lastTouchAt - lastTapAt < 350;
        if (secondTap) window.clearTimeout(singleTimer);
        window.clearTimeout(pressTimer);
        pressTimer = window.setTimeout(() => {
          longPressed = true;
          window.clearTimeout(singleTimer);
          this.showTip(slot, () => this.itemTip(i, true));
        }, 450);
      });
      slot.addEventListener('pointermove', (e) => {
        if (down && e.pointerType !== 'mouse' && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12) {
          window.clearTimeout(pressTimer);
          down = null;
        }
      });
      slot.addEventListener('pointerup', (e) => {
        if (e.pointerType === 'mouse') return;
        lastTouchAt = performance.now();
        window.clearTimeout(pressTimer);
        if (longPressed || !down) { down = null; return; }
        down = null;
        const now = performance.now();
        if (secondTap) {
          secondTap = false;
          // 快點兩下：卸下
          lastTapAt = -1e9;
          window.clearTimeout(singleTimer);
          if (this.curHero?.items[i]) { this.hideTip(); this.onUnequip(i); }
          return;
        }
        lastTapAt = now;
        window.clearTimeout(singleTimer);
        // 等一下確定不是點兩下，才算點一下（只有消耗品會使用）
        singleTimer = window.setTimeout(() => {
          const it = this.curHero?.items[i];
          if (it && isConsumable(ITEMS[it.id])) this.onUseItem(i);
        }, 350);
      });
      slot.addEventListener('pointercancel', () => { window.clearTimeout(pressTimer); down = null; });
      slot.addEventListener('dragstart', () => window.clearTimeout(pressTimer));
      slot.addEventListener('click', () => {
        if (performance.now() - lastTouchAt < 900) return; // 觸控已在 pointerup 處理
        if (this.curHero?.items[i]) this.onUseItem(i);
      });
      slot.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (this.curHero?.items[i]) this.onUnequip(i);
      });
      slot.draggable = true;
      makeDraggable(slot, () => (this.curHero?.items[i] ? { from: 'slot', index: i } : null));
      // 臨時包包（關卡內唯一的包包）→ 拖到裝備欄某格（有東西就互換）
      // 裝備欄格子之間拖曳：搬過去或互換（2026-12-07 使用者）
      makeDropTarget(slot, (s) => (s.from === 'bag' && this.curHero?.bag[s.index] !== undefined) || (s.from === 'slot' && s.index !== i),
        (s) => (s.from === 'bag' ? this.onEquip(s.index, i) : this.onMoveItem(s.index, i)));
      this.invSlots.push({ el: slot, charges });
    }

    // 技能格 4×2＋天賦 2×2
    const cmd = h('div', 'c-cmd c-recess', main);
    // 2026-12-04 使用者：跟裝備欄一樣上方標示「技能」「天賦」
    const skillSec = h('div', 'cmd-sec', cmd);
    h('div', 'c-title', skillSec, '技能');
    const cmdGrid = h('div', 'cmd-grid', skillSec);
    this.cmdGrid = cmdGrid;
    // 2026-12-04 使用者：技能框右邊切出 2×2 天賦欄（天賦內容等人類四英雄完成後再定，先放空格）
    // 天賦：獨立一個框，和技能框之間留間隔（同裝備與技能）
    const talentSec = h('div', 'c-talent c-recess', main);
    h('div', 'c-title', talentSec, '天賦');
    const talentGrid = h('div', 'talent-grid', talentSec);
    // 2026-12-07 使用者改版：4 格都是借用格（放其他職業已精通的路線），轉生 1／2／3 次解鎖第 2／3／4 格。
    // 2026-12-08 關卡內副職專精天賦：放技能 1～3 路線的格子＝那招技能（點＝施放、右鍵／長按＝自動／手動、快捷鍵 talent1～4）
    for (let i = 0; i < 4; i++) {
      const t = h('div', 'slot empty talent', talentGrid);
      this.talentEls.push(t);
      this.bindTalentSlot(t, i);
    }
    h('div', 'c-deco right', body, DECO_SVG);
    this.setHero('fireMage');

    this.tooltip = h('div', 'c-tooltip', this.root);
    this.toastEl = h('div', 'toast', this.root);

    // ---- 其他提示 ----
    this.combo = h('div', 'combo', this.root);
    this.comboNum = h('span', 'combo-num', this.combo);
    h('span', 'combo-hit', this.combo, 'HIT');
    this.banner = h('div', 'banner', this.root);
    this.countdown = h('div', 'countdown', this.root);
    this.respawn = h('div', 'respawn', this.root);
    this.arrow = h('div', 'statue-arrow', this.root, '<div class="arrow-head"><svg viewBox="0 0 48 28" width="48" height="28"><path d="M2 10 H28 V2 L46 14 L28 26 V18 H2 Z" fill="#ffd66a" stroke="#5a3a00" stroke-width="2" stroke-linejoin="round"/></svg></div><div class="arrow-label">女神</div>');

    document.addEventListener('pointerdown', (e) => {
      if (this.tipOwner && !this.tipOwner.contains(e.target as Node)) this.hideTip();
    });
  }

  /** 滑鼠移上去顯示說明；觸控則點一下顯示 */
  private bindTip(el: HTMLElement, html: () => string): void {
    el.addEventListener('pointerenter', (e) => {
      // 只有真的能懸停的裝置（滑鼠）才用移上去顯示；觸控裝置改用點一下
      if (e.pointerType === 'mouse' && matchMedia('(hover: hover)').matches) this.showTip(el, html);
    });
    el.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') this.hideTip();
    });
    el.addEventListener('click', (e) => {
      // 滑鼠點擊是操作（配點、施放），提示保留並在 update 裡即時更新；觸控才用點一下開關提示
      if ((e as PointerEvent).pointerType === 'mouse') return;
      if (this.tipOwner === el) this.hideTip();
      else this.showTip(el, html);
    });
  }

  /** 提示內容的產生函式：每幀重算，內容變了（配點升級、冷卻、換裝）就更新（2026-12-04 使用者回報配點後提示沒變） */
  private tipFn: (() => string) | null = null;
  private tipHtml = '';
  private showTip(el: HTMLElement, html: string | (() => string)): void {
    this.tipOwner = el;
    this.tipFn = typeof html === 'function' ? html : null;
    this.tipHtml = typeof html === 'function' ? html() : html;
    this.tooltip.innerHTML = this.tipHtml;
    this.tooltip.style.display = 'block';
    const r = el.getBoundingClientRect();
    const tw = this.tooltip.offsetWidth;
    const consoleTop = this.console.getBoundingClientRect().top;
    const x = Math.max(6, Math.min(window.innerWidth - tw - 6, r.left + r.width / 2 - tw / 2));
    this.tooltip.style.left = `${x}px`;
    this.tooltip.style.bottom = `${window.innerHeight - Math.min(r.top, consoleTop) + 8}px`;
  }

  private refreshTip(): void {
    if (!this.tipOwner || !this.tipFn) return;
    if (!this.tipOwner.isConnected) return this.hideTip();
    const html = this.tipFn();
    if (html === this.tipHtml) return;
    this.tipHtml = html;
    this.tooltip.innerHTML = html;
  }

  private hideTip(): void {
    this.tipOwner = null;
    this.tipFn = null;
    this.tooltip.style.display = 'none';
  }

  /** 狀態列：依 id 保留圖示元素（提示才不會每秒重建而消失），只更新時間文字 */
  private updateStatus(list: StatusEntry[]): void {
    this.curStatuses = new Map(list.map((e) => [e.id, e]));
    for (const [id, s] of this.statusEls) {
      if (!this.curStatuses.has(id)) { s.el.remove(); this.statusEls.delete(id); }
    }
    for (const e of list) {
      let s = this.statusEls.get(e.id);
      if (!s) {
        const el = h('div', `status-chip ${e.type}`);
        h('div', 'status-art', el, e.icon.startsWith('<') ? e.icon : '').style.backgroundImage = e.icon.startsWith('<') ? '' : `url(${e.icon})`;
        const txt = h('em', 'status-time', el);
        this.bindTip(el, () => this.statusTip(e.id));
        s = { el, txt };
        this.statusEls.set(e.id, s);
      }
      const label = e.label ?? (e.left !== undefined ? fmtLeft(e.left) : '');
      if (s.txt.textContent !== label) s.txt.textContent = label;
      s.el.classList.toggle('ending', e.left !== undefined && e.left < 3);
    }
    const order = list.map((e) => e.id).join(',');
    if (order !== this.statusOrder) {
      this.statusOrder = order;
      for (const e of list) this.statusIcons.appendChild(this.statusEls.get(e.id)!.el);
      this.statusNone.style.display = list.length === 0 ? '' : 'none';
      if (list.length === 0) this.statusIcons.appendChild(this.statusNone);
    }
  }

  private statusTip(id: string): string {
    const e = this.curStatuses.get(id);
    if (!e) return '<b>效果已結束</b>';
    const tag = { buff: '增益', debuff: '減益', passive: '被動', skill: '技能效果' }[e.type];
    const time = e.left !== undefined ? `<br><span class="tip-time">剩餘 ${Math.max(0, e.left).toFixed(1)} 秒</span>` : e.type === 'passive' ? '<br><span class="tip-time">常駐效果</span>' : '';
    return `<b>${e.name}</b><span class="tip-tag">${tag}</span><div class="tip-desc">${e.desc}${time}</div>`;
  }

  /** 換頭像（外觀） */
  /** 切換操作台顯示的英雄（名稱、稱號、技能格） */
  /** 操作台天賦欄（副職專精天賦格）4 格 */
  private readonly talentEls: HTMLElement[] = [];
  /** 每格放的副職技能（技能 1～3 路線才有；共用路線、空格＝null）與它的技能說明 */
  private readonly talentSkill: ({ def: SkillDef; cd: HTMLElement; text: HTMLElement; tag: HTMLElement } | null)[] = [null, null, null, null];

  /** 副職技能這一場能不能用（借出角色洗點等＝失效，關卡開始時就不會放進 hero.borrowed） */
  private talentUsable(i: number): boolean {
    const t = this.talentSkill[i];
    return !!t && !!this.curHero && t.def.key in this.curHero.borrowed;
  }

  /** 天賦欄第 i 格的操作：點＝施放、右鍵／長按＝切換自動／手動；配點模式不能升級（固定等級） */
  private bindTalentSlot(el: HTMLElement, i: number): void {
    const tip = () => this.talentTip(i);
    el.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse' && matchMedia('(hover: hover)').matches) this.showTip(el, tip);
    });
    el.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') this.hideTip();
    });
    let pressTimer = 0;
    let longPressed = false;
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      longPressed = false;
      pressTimer = window.setTimeout(() => {
        longPressed = true;
        if (this.talentUsable(i) && this.talentSkill[i]!.def.key !== 'eagleEye') this.toggleAuto(this.talentSkill[i]!.def.key);
        this.showTip(el, tip);
      }, 450);
    });
    const cancel = () => window.clearTimeout(pressTimer);
    el.addEventListener('pointerup', cancel);
    el.addEventListener('pointercancel', cancel);
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (this.learnMode || !this.talentUsable(i) || this.talentSkill[i]!.def.key === 'eagleEye') return;
      this.toggleAuto(this.talentSkill[i]!.def.key);
      this.showTip(el, tip);
    });
    el.addEventListener('click', (e) => {
      if (longPressed) {
        longPressed = false;
        return;
      }
      // 觸控：沒有技能的格子點一下看說明
      if ((e as PointerEvent).pointerType !== 'mouse' && !this.talentUsable(i)) {
        if (this.tipOwner === el) this.hideTip();
        else this.showTip(el, tip);
        return;
      }
      this.castTalent(i);
    });
  }

  /** 快捷鍵 talent1～4：施放天賦欄第 i 格的副職技能（配點模式不動作：副職技能固定等級不能升） */
  castTalent(i: number): void {
    if (this.learnMode || !this.talentUsable(i)) return;
    const key = this.talentSkill[i]!.def.key;
    if (key === 'eagleEye') return;
    this.hideTip();
    this.onCast(key);
  }

  private talentTip(i: number): string {
    const save = loadSave();
    const kind = this.heroKind;
    if (!kind) return '';
    const b = borrowSlots(kind, save.talents, getRebirths(save, kind))[i];
    const lv = borrowSkillLevel(getRebirths(save, kind));
    const rule = `<div class="tip-desc">副職專精天賦格：放其他職業已精通的技能 1～3 或共用路線（在主選單「天賦」設定）。副職技能固定 ${lv} 級、用自己的攻擊力、保留原本的標籤。</div>`;
    if (b.locked) return `<b>副職專精天賦格 ${i + 1}</b><span class="tip-tag">${b.locked}</span>${rule}`;
    if (!b.tree) return `<b>副職專精天賦格 ${i + 1}</b><span class="tip-tag">空</span>${rule}`;
    const sk = this.talentSkill[i];
    const cur = this.curHero;
    if (sk && cur && !b.inactive && sk.def.key in cur.borrowed) {
      // 副職技能：跟技能欄一樣的說明（數值用自己的攻擊力、固定等級）
      const key = sk.def.key;
      const flv = cur.borrowed[key];
      const hero: Hero = { ...cur, atk: atkFor(cur, key) };
      const passive = key === 'eagleEye';
      const auto = hero.autoCast[key] !== false;
      const how = passive ? '<div class="tip-key">被動：借用後提高自己用到弓箭手射程的技能範圍</div>'
        : `<div class="tip-key">${auto ? '自動施放中' : `手動施放：點這格或按 ${keyOf(TALENT_KEY_ACTIONS[i])}`}｜右鍵／長按切換${auto ? '手動' : '自動'}</div>`;
      return `<b>${sk.def.name}</b><span class="tip-tag">副職專精・${heroName(save, b.tree.hero)}・固定 Lv ${flv}</span>${skillTagBadges(hero, key)}<div class="tip-now">${sk.def.stats(hero, flv)}</div><div class="tip-desc">${sk.def.desc()}</div>${how}`;
    }
    return `<b>${b.tree.name}</b><span class="tip-tag">${heroName(save, b.tree.hero)}${b.inactive ? '・失效' : ''}</span>${b.inactive ? `<div class="tip-desc">${b.inactive}</div>` : b.tree.slot === 'common' ? '<div class="tip-desc">共用路線：天賦效果在關卡裡直接生效（沒有可施放的技能）。</div>' : ''}${rule}`;
  }

  /** 依存檔更新天賦欄（副職專精天賦格）的顯示 */
  private refreshTalentSlots(kind: HeroKind): void {
    const save = loadSave();
    const list = borrowSlots(kind, save.talents, getRebirths(save, kind));
    this.talentEls.forEach((el, i) => {
      const b = list[i];
      el.classList.toggle('locked', !!b.locked);
      el.classList.toggle('empty', !b.tree);
      el.style.backgroundImage = '';
      el.classList.remove('skill', 'ready', 'disabled', 'manual', 'inactive');
      this.talentSkill[i] = null;
      // 技能 1～3 路線且生效：顯示成技能格（圖示、冷卻、自動／手動、快捷鍵），特效與邏輯沿用原技能
      const def = b.tree && !b.locked && !b.inactive && b.tree.skill && b.tree.slot !== 'common'
        ? skillDefs(b.tree.hero).find((d) => d.key === b.tree!.skill) : undefined;
      if (def) {
        el.innerHTML = '';
        el.classList.add('skill');
        el.style.backgroundImage = `url(${def.icon})`;
        const cd = h('div', 'slot-cd', el);
        const text = h('span', 'slot-cd-text', el);
        const tag = h('span', 'slot-tag', el);
        if (def.key !== 'eagleEye') h('span', 'slot-key', el, keyOf(TALENT_KEY_ACTIONS[i]));
        this.talentSkill[i] = { def, cd, text, tag };
        return;
      }
      el.classList.toggle('inactive', !!b.inactive);
      el.innerHTML = b.locked ? `<span class="talent-lock">${lockIcon()}</span>` : b.tree ? `<span class="talent-name">${b.tree.name}</span>` : '';
    });
  }

  setHero(kind: HeroKind): void {
    this.infoName.textContent = heroName(loadSave(), kind);
    this.refreshTalentSlots(kind);
    if (this.heroKind === kind) return;
    this.heroKind = kind;
    this.cmdGrid.innerHTML = '';
    this.skillEls.length = 0;
    const skills = skillDefs(kind);
    // 第一列：3 個普通技能＋大招；普攻往下移到第二列第一格（2026-12-03 使用者要求）
    const basic = skills[0];
    const others = skills.slice(1);
    // 2026-12-04 使用者：技能區改 4×2（右邊另外切 2×2 天賦欄）
    for (let i = 0; i < 8; i++) {
      const def = i < 4 ? others[i] : i === 4 ? basic : undefined;
      if (i === ALLOCATE_SLOT) {
        // 配點：第二列最後一格
        const btn = h('div', 'slot skill alloc', this.cmdGrid);
        btn.style.backgroundImage = `url(${ALLOCATE_ICON})`;
        this.allocBadge = h('span', 'alloc-badge', btn);
        this.allocBtn = btn;
        // 2026-12-08 使用者：自動配點；左上角小鈕打開設定（開啟時亮綠）
        this.allocAuto = h('span', 'alloc-auto', btn, '自動');
        this.allocAuto.addEventListener('click', (e) => { e.stopPropagation(); this.onOpenAutoSkill(); });
        btn.addEventListener('contextmenu', (e) => { e.preventDefault(); this.onOpenAutoSkill(); });
        btn.addEventListener('click', () => this.toggleLearn());
        this.bindTip(btn, () => this.learnMode
          ? `<b>配點中</b><span class="tip-tag">按 ${keyOf('learn')}</span><div class="tip-desc">點有「＋」的技能升級，或按 ${keyOf('skill1')}／${keyOf('skill2')}／${keyOf('skill3')}／${keyOf('skill4')} 升級對應格；再點一次這裡結束配點。</div>`
          : `<b>技能配點</b><span class="tip-tag">按 ${keyOf('learn')}</span><div class="tip-desc">有技能點時點這裡，技能欄會切換成配點模式，直接點技能升級。<br>左上角「自動」（或按右鍵）：自動配點設定${this.curHero && loadAutoSkill(this.curHero.kind).on ? '（<b>已開啟</b>）' : ''}。</div>`);
        continue;
      }
      // 2026-12-04 使用者：自動戰鬥移到普攻旁邊，再旁邊是原地警戒
      if (i === 5 || i === 6) {
        const auto = i === 5;
        const btn = h('div', `slot mode ${auto ? 'auto' : 'guard'}`, this.cmdGrid, auto ? SVG.auto : SVG.guard);
        btn.dataset.label = auto ? '自動' : '警戒';
        if (auto) {
          h('span', 'slot-key', btn, keyOf('autoHunt'));
          btn.addEventListener('click', () => this.onToggleAutoHunt());
          this.bindTip(btn, () => `<b>自動戰鬥</b><div class="tip-desc">快捷鍵：${keyOf('autoHunt')}</div>`);
          this.autoBtn = btn;
          btn.classList.toggle('on', this.autoOn);
        } else {
          btn.addEventListener('click', () => this.onToggleGuard());
          this.bindTip(btn, () => '<b>原地警戒</b><div class="tip-desc">以開啟時的位置為中心，只在 10 公尺內迎擊敵人；沒有敵人就回到原地。</div>');
          this.guardBtn = btn;
          btn.classList.toggle('on', this.guardOn);
        }
        continue;
      }
      const btn = h('div', def ? 'slot skill' : 'slot empty', this.cmdGrid);
      if (!def) continue;
      btn.style.backgroundImage = `url(${def.icon})`;
      const cd = h('div', 'slot-cd', btn);
      const text = h('span', 'slot-cd-text', btn);
      const tag = h('span', 'slot-tag', btn, '自動');
      const plus = h('span', 'slot-plus', btn, '＋');
      const slotDef = HERO_SKILLS[kind].find((sk) => sk.key === def.key);
      const leveled = slotDef !== undefined;
      // 第一列四個技能的快捷鍵
      const hotkey = leveled && i < 4 ? keyOf(SKILL_KEY_ACTIONS[i]) : '';
      if (hotkey) h('span', 'slot-key', btn, hotkey);
      const tipHtml = () => {
        const cur = this.curHero;
        if (!cur) return '';
        // 說明裡的傷害／治療量用這個技能的有效攻擊力（屬性點依傷害類型加成，見 data/attributes.ts atkFor）
        const hero: Hero = { ...cur, atk: atkFor(cur, def.key) };
        const lv = hero.skillLevels[def.key] ?? 0;
        const lvText = leveled && slotDef ? (lv > 0 ? `Lv ${lv}/${slotDef.maxLevel}` : '未學') : '';
        // 置頂：目前傷害與冷卻（還沒學就顯示學了之後的數值）
        // 配點模式下還沒學的技能，只顯示「升到 Lv 1」那行（避免重複）
        let top = this.learnMode && leveled && lv === 0 ? '' : `<div class="tip-now">${lv === 0 && leveled ? '學習後：' : ''}${def.stats(hero, lv)}</div>`;
        if (this.learnMode && leveled && slotDef) {
          const need = levelNeededFor(slotDef, lv);
          top += lv >= slotDef.maxLevel
            ? '<div class="tip-key">已滿級</div>'
            : hero.level < need
            ? `<div class="tip-key">角色 ${need} 級才能${lv > 0 ? '升級' : '學'}</div>`
            : `<div class="tip-next">升到 Lv ${lv + 1}：${def.stats(hero, lv + 1)}</div>`;
        }
        const auto = hero.autoCast[def.key] !== false;
        const how = leveled && !this.learnMode
          ? `<div class="tip-key">${auto ? '自動施放中' : '手動施放：點技能或按 ' + hotkey}｜右鍵／長按切換${auto ? '手動' : '自動'}</div>`
          : '';
        return `<b>${def.name}</b><span class="tip-tag">${def.tag}${lvText ? `・${lvText}` : ''}</span>${skillTagBadges(hero, def.key)}${top}<div class="tip-desc">${def.desc()}</div>${how}`;
      };
      if (!leveled) {
        // 普攻：一直自動，點一下只看說明
        this.bindTip(btn, tipHtml);
      } else {
        // 技能：點一下＝施放（配點模式＝升級）；右鍵或長按＝切換自動／手動；滑鼠移上去看說明
        btn.addEventListener('pointerenter', (e) => {
          if (e.pointerType === 'mouse' && matchMedia('(hover: hover)').matches) this.showTip(btn, tipHtml);
        });
        btn.addEventListener('pointerleave', () => this.hideTip());
        let pressTimer = 0;
        let longPressed = false;
        btn.addEventListener('pointerdown', (e) => {
          if (e.pointerType === 'mouse') return;
          longPressed = false;
          pressTimer = window.setTimeout(() => {
            longPressed = true;
            this.toggleAuto(def.key);
            this.showTip(btn, tipHtml);
          }, 450);
        });
        const cancel = () => window.clearTimeout(pressTimer);
        btn.addEventListener('pointerup', cancel);
        btn.addEventListener('pointercancel', cancel);
        btn.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          if (this.learnMode) return;
          this.toggleAuto(def.key);
          this.showTip(btn, tipHtml);
        });
        btn.addEventListener('click', () => {
          if (longPressed) {
            longPressed = false;
            return;
          }
          if (this.learnMode) {
            if (btn.classList.contains('learnable')) this.onLearn(def.key);
            return;
          }
          this.hideTip();
          this.onCast(def.key);
        });
      }
      this.skillEls.push({ def, cd, text, btn, tag, plus, leveled });
    }
  }

  setPortrait(url: string): void {
    this.portraitUrl = url;
    this.portrait.style.backgroundImage = `url(${url})`;
  }

  /** 底部操作台高度（px），畫面層用來把鏡頭中心往上移 */
  /** 自動戰鬥按鈕亮／暗 */
  setAutoHunt(on: boolean): void {
    this.autoOn = on;
    this.autoBtn?.classList.toggle('on', on);
  }
  /** 原地警戒按鈕亮／暗 */
  setGuard(on: boolean): void {
    this.guardOn = on;
    this.guardBtn?.classList.toggle('on', on);
  }

  consoleHeight(): number {
    return this.root.style.display === 'none' ? 0 : this.console.offsetHeight;
  }

  showBanner(html: string, now: number, seconds = 2.2): void {
    this.banner.innerHTML = html;
    this.banner.classList.remove('show');
    void this.banner.offsetWidth; // 重新觸發動畫
    this.banner.classList.add('show');
    this.bannerUntil = now + seconds;
  }

  handleEvent(ev: GameEvent, view: GameView, localHeroId: number): void {
    const now = view.vt;
    switch (ev.type) {
      case 'waveStart':
        this.showBanner(`<div class="b-small">敵軍來襲</div><div class="b-big">第 ${ev.index + 1} 波</div>`, now);
        break;
      case 'waveClear':
        if (ev.index < 5) this.showBanner(`<div class="b-big">波次清除！</div><div class="b-small">稍作喘息，下一波即將到來</div>`, now);
        break;
      case 'damage':
        if (ev.targetKind === 'hero' && ev.targetId === localHeroId) this.hurtAt = now;
        if (ev.targetKind === 'statue') this.statueHitAt = now;
        break;
      case 'heroDown':
        if (ev.heroId === localHeroId) this.showBanner('<div class="b-big down">你倒下了</div>', now, 1.6);
        break;
      case 'bossSpawn':
        // 最後一波三路同時出場：只顯示一次「最終決戰」（三隻同一 tick，後兩隻不重播動畫）
        if (ev.final) {
          if (now - this.finalBannerAt > 1) this.showBanner(`<div class="b-small">最終決戰</div><div class="b-big boss">${ev.name} ×3</div><div class="b-small">三路同時來襲！</div>`, now, 3.2);
          this.finalBannerAt = now;
        } else this.showBanner(`<div class="b-small">敵方英雄出現</div><div class="b-big boss">${ev.name}</div>`, now, 2.6);
        break;
      case 'finalBossIncoming':
        this.showBanner(`<div class="b-big">小怪全滅！</div><div class="b-small">最終決戰即將開始</div>`, now, Math.max(1.5, ev.at - ev.time));
        break;
      case 'levelUp':
        if (ev.heroId === localHeroId) this.showBanner(`<div class="b-big levelup">升級！Lv ${ev.level}</div><div class="b-small">獲得 1 技能點，按 K 或點配點按鈕分配</div>`, now, 1.6);
        break;
      default:
        break;
    }
  }

  update(s: GameState, view: GameView, localHeroId: number): void {
    const now = view.vt;
    const st = s.statue;
    const ratio = st.hp / st.maxHp;
    this.statueFill.style.width = `${ratio * 100}%`;
    // 2026-12-08 起 Boss 波三路各一隻：血條顯示離自己最近的那隻，名字後面標場上還有幾隻
    const bosses = s.enemies.filter((e) => e.boss && e.hp > 0);
    const me = s.heroes.find((x) => x.id === localHeroId);
    const boss = me && bosses.length > 1
      ? bosses.reduce((a, b) => (Math.hypot(a.x - me.x, a.y - me.y) <= Math.hypot(b.x - me.x, b.y - me.y) ? a : b))
      : bosses[0];
    this.bossBar.style.display = boss ? '' : 'none';
    if (boss) {
      const br = boss.hp / boss.maxHp;
      this.bossFill.style.width = `${br * 100}%`;
      this.bossText.textContent = `${Math.max(0, Math.ceil(boss.hp))} / ${Math.round(boss.maxHp)}`;
      // 半血以下：絕招「龍捲風」解放（血條變紅）
      const enraged = br < 0.5;
      this.bossName.textContent = `${ENEMIES[boss.kind].name}${enraged ? '（龍捲風解放）' : ''}${bosses.length > 1 ? `　場上 ${bosses.length} 隻` : ''}`;
      this.bossBar.classList.toggle('enraged', enraged);
    }
    this.statueFill.classList.toggle('danger', ratio < 0.3);
    this.statueText.textContent = `${Math.ceil(st.hp)} / ${Math.round(st.maxHp)}`;

    const w = s.wave;
    const waveNo = Math.min(w.index + 1, w.total);
    this.waveText.textContent = `第 ${waveNo} / ${w.total} 波`;
    // 下一波倒數：休息中看 phaseEndsAt；打怪中看「這波開始＋60 秒」（最後一波沒有下一波）
    const fighting = w.phase === 'spawning' || w.phase === 'clearing';
    const nextIdx = fighting ? w.index + 1 : w.index;
    // 2026-12-08：Boss 在場時限時暫停（limitPaused 累計暫停秒數）
    const nextAt = fighting ? (w.index < w.total - 1 ? w.waveStartTime + (w.limitPaused ?? 0) + WAVE_TIME_LIMIT : NaN) : w.phaseEndsAt;
    // 2026-12-04 使用者：「第 N / 10 波」後面顯示下一波倒數（打怪中 1 分鐘、提前清完 10 秒）
    if (Number.isFinite(nextAt) && w.phase !== 'victory' && w.phase !== 'defeat') {
      const sec = Math.max(0, Math.ceil(nextAt - s.time));
      this.waveTimer.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
      this.waveTimer.classList.toggle('hurry', sec <= 10);
      this.waveTimer.style.display = '';
    } else {
      this.waveTimer.style.display = 'none';
    }
    if (fighting && Number.isFinite(nextAt)) {
      this.waveSub.textContent = `剩餘敵人 ${s.enemies.filter((e) => !e.camp).length + w.queue.length}${bosses.length ? '（Boss 在場，倒數暫停）' : ''}`;
    }
    if (w.phase === 'prepare' || w.phase === 'break' || (fighting && Number.isFinite(nextAt))) {
      const left = Math.max(0, Math.ceil(nextAt - s.time));
      if (!fighting) this.waveSub.textContent = `${w.phase === 'prepare' ? '準備' : w.prepBreak ? '整備' : '休息'}中，${left} 秒後敵軍來襲`;
      // 最後 5 秒：畫面中央大字倒數 5 4 3 2 1，倒數完由 waveStart 顯示「第 N 波」
      if (left > 5) this.lastCount = 0;
      if (left >= 1 && left <= 5 && left !== this.lastCount) {
        this.lastCount = left;
        this.countdown.innerHTML = `<small>第 ${nextIdx + 1} 波即將來襲</small>${left}`;
        this.countdown.classList.toggle('last', left === 1);
        this.countdown.classList.remove('tick');
        void this.countdown.offsetWidth; // 重新觸發動畫
        this.countdown.classList.add('tick');
      }
    } else if (this.lastCount) {
      this.lastCount = 0;
      this.countdown.classList.remove('tick');
    }
    if (fighting && !Number.isFinite(nextAt)) {
      // 最後一波：小怪清完才出 Boss（2026-12-08）
      const fb = w.finalBoss;
      const left = s.enemies.filter((e) => !e.camp).length + w.queue.length;
      this.waveSub.textContent = fb === 'pending' ? `最終決戰 ${Math.max(0, Math.ceil((w.finalBossAt ?? s.time) - s.time))} 秒後開始`
        : fb === 'spawned' ? `最終決戰　剩餘敵人 ${left}`
        : `剩餘敵人 ${left}${fb === 'waiting' ? '（清完後 Boss 出場）' : ''}`;
    } else if (!fighting && w.phase !== 'prepare' && w.phase !== 'break') {
      this.waveSub.textContent = '';
    }

    const hero = s.heroes.find((x) => x.id === localHeroId);
    if (hero) this.updateConsole(hero, view);
    this.refreshTip();
    if (now - this.lastMinimap > 0.08) {
      this.lastMinimap = now;
      this.drawMinimap(s, view, localHeroId);
    }

    const cfg = settings();
    // 設定「面板」：小地圖（2026-12-08）
    const mapDisp = cfg.showMinimap ? '' : 'none';
    if (this.mapWrap.style.display !== mapDisp) this.mapWrap.style.display = mapDisp;
    // 連擊數
    if (view.combo >= 2 && cfg.showCombo) {
      this.combo.style.display = 'flex';
      if (view.combo !== this.lastComboShown) {
        this.comboNum.textContent = String(view.combo);
        this.combo.classList.remove('bump');
        void this.combo.offsetWidth;
        this.combo.classList.add('bump');
      }
      const fade = Math.min(1, 1.5 - (now - view.comboLastHit));
      this.combo.style.opacity = String(Math.max(0, fade * 1.5));
    } else {
      this.combo.style.display = 'none';
    }
    this.lastComboShown = view.combo;

    if (now > this.bannerUntil) this.banner.classList.remove('show');

    // 設定「無閃光」：受傷紅框、女神受擊紅框都不顯示
    this.vignette.style.opacity = cfg.noFlash ? '0' : String(Math.max(0, 0.7 - (now - this.hurtAt) * 2));
    this.statueAlarm.style.opacity = cfg.noFlash ? '0' : String(Math.max(0, 0.6 - (now - this.statueHitAt) * 1.5));

    // 神像不在可見區域內時，邊緣顯示指示箭頭（避開底部操作台）
    const ch = this.consoleHeight();
    const W = this.root.clientWidth;
    const H = this.root.clientHeight - ch;
    const [sx, sy] = view.statueScreen();
    const onScreen = sx > 0 && sx < W && sy > 0 && sy < H;
    if (onScreen || !hero || !cfg.showStatueArrow) {
      this.arrow.style.display = 'none';
    } else {
      const cx = W / 2;
      const cy = H / 2;
      const ang = Math.atan2(sy - cy, sx - cx);
      const m = 46;
      const tx = Math.cos(ang);
      const ty = Math.sin(ang);
      const scale = Math.min((W / 2 - m) / Math.abs(tx || 1e-6), (H / 2 - m) / Math.abs(ty || 1e-6));
      this.arrow.style.display = 'block';
      this.arrow.style.transform = `translate(${cx + tx * scale}px, ${cy + ty * scale}px)`;
      (this.arrow.firstElementChild as HTMLElement).style.transform = `translate(-50%, -50%) rotate(${ang}rad)`;
    }
    this.respawn.style.top = `${H * 0.55}px`;
  }

  private updateConsole(hero: Hero, view: GameView): void {
    const t = view.displayTime;
    this.hpFill.style.width = `${(hero.hp / hero.maxHp) * 100}%`;
    this.hpText.textContent = `${Math.ceil(hero.hp)} / ${Math.round(hero.maxHp)}`;
    this.curHero = hero;
    this.setHero(hero.kind);
    this.portrait.classList.toggle('dead', !hero.alive);

    const base = HEROES[hero.kind];
    const bonus = (v: number, b: number, digits = 0) => (v > b + 1e-6 ? ` <em class="bonus">+${(v - b).toFixed(digits)}</em>` : '');
    this.statAtk.innerHTML = `${hero.atk}${bonus(hero.atk, base.atk)}`;
    this.statSpeed.innerHTML = `${+hero.speed.toFixed(1)}${bonus(hero.speed, base.speed, 1)}`;
    this.statArmor.innerHTML = hero.armor > 0 ? `${+hero.armor.toFixed(1)} <em class="bonus">-${Math.round((1 - 60 / (60 + hero.armor)) * 100)}%</em>` : '0';
    this.updateInventory(hero);
    // 金錢旁的掉落倍率（×2.50）2026-12-08 使用者：拿掉；倍率機制不變
    const gtxt = fmtGold(hero.gold);
    if (this.statGold.innerHTML !== gtxt) this.statGold.innerHTML = gtxt;
    const expCur = expForLevel(hero.level);
    const expNext = expForLevel(hero.level + 1);
    this.expFill.style.width = `${Math.min(1, (hero.exp - expCur) / (expNext - expCur)) * 100}%`;
    this.expText.textContent = `Lv${hero.level}　${hero.exp - expCur} / ${expNext - expCur}`;
    if (this.expFlashLevel !== hero.level) {
      // 升級（或換關重來）時閃一下；第一次顯示不閃
      if (this.expFlashLevel > 0 && hero.level > this.expFlashLevel) {
        this.expBar.classList.remove('flash');
        void this.expBar.offsetWidth;
        this.expBar.classList.add('flash');
      }
      this.expFlashLevel = hero.level;
    }
    // 2026-12-07：技能點一場最多 SKILL_POINT_CAP，顯示「已用 x/36」讓玩家知道還能拿幾點
    const spUsed = skillPointsSpent(hero);
    const spTxt = `${hero.skillPoints > 0 ? `<b class="sp-has">${hero.skillPoints}</b> 未配・` : ''}已用 ${spUsed}/${SKILL_POINT_CAP}`;
    if (this.statExp.innerHTML !== spTxt) this.statExp.innerHTML = spTxt;
    this.statKill.textContent = String(hero.kills);
    this.statCrit.textContent = `${+((CRIT_CHANCE + hero.critBonus) * 100).toFixed(1)}%`;
    this.statCritDmg.textContent = `×${CRIT_MULT}（${Math.round(CRIT_MULT * 100)}%）`;
    if (this.attrOpen) this.updateAttrPop(hero);

    for (const s of this.skillEls) {
      const [left, total] = s.def.cooldown(hero, t);
      const k = total > 0 ? left / total : 0;
      s.cd.style.background = left > 0 ? `conic-gradient(rgba(0,0,0,0.7) ${k * 360}deg, transparent 0deg)` : 'transparent';
      s.text.textContent = left > 0.15 && total >= 2 ? left.toFixed(1) : '';
      const lv = s.leveled ? hero.skillLevels[s.def.key] ?? 0 : -1;
      s.btn.classList.toggle('ready', left <= 0 && hero.alive && lv !== 0);
      s.btn.classList.toggle('disabled', !hero.alive || lv === 0);
      const manual = s.leveled && hero.autoCast[s.def.key] === false;
      s.btn.classList.toggle('manual', manual);
      // 配點模式：可以升級的技能顯示「＋」；升滿的顯示「已滿級」
      const sd = s.leveled ? HERO_SKILLS[hero.kind].find((x) => x.key === s.def.key) : undefined;
      const maxed = !!sd && lv >= sd.maxLevel;
      // 技能欄等級：x/10（絕招 x/6）
      const tagText = lv < 0 ? '自動' : lv === 0 ? '未學' : `${manual ? '手動' : '自動'} ${lv}/${sd?.maxLevel ?? '?'}`;
      if (s.tag.textContent !== tagText) s.tag.textContent = tagText;
      const canLearn = this.learnMode && !!sd && hero.skillPoints > 0 && hero.level >= levelNeededFor(sd, Math.max(0, lv))
        && lv < sd.maxLevel;
      s.btn.classList.toggle('learnable', canLearn);
      s.btn.classList.toggle('maxed', maxed);
    }
    // 天賦欄的副職技能：冷卻、自動／手動、固定等級
    this.talentSkill.forEach((sk, i) => {
      if (!sk) return;
      const el = this.talentEls[i];
      const usable = sk.def.key in hero.borrowed;
      const passive = sk.def.key === 'eagleEye';
      const [left, total] = usable && !passive ? sk.def.cooldown(hero, t) : [0, 1];
      const k = total > 0 ? left / total : 0;
      sk.cd.style.background = left > 0 ? `conic-gradient(rgba(0,0,0,0.7) ${k * 360}deg, transparent 0deg)` : 'transparent';
      sk.text.textContent = left > 0.15 && total >= 2 ? left.toFixed(1) : '';
      const manual = usable && !passive && hero.autoCast[sk.def.key] === false;
      el.classList.toggle('ready', usable && !passive && left <= 0 && hero.alive);
      el.classList.toggle('disabled', !usable || !hero.alive || this.learnMode);
      el.classList.toggle('manual', manual);
      const tagText = !usable ? '失效' : passive ? `被動 ${hero.borrowed[sk.def.key]}` : `${manual ? '手動' : '自動'} ${hero.borrowed[sk.def.key]}`;
      if (sk.tag.textContent !== tagText) sk.tag.textContent = tagText;
    });
    if (this.learnMode && hero.skillPoints <= 0) this.toggleLearn(false);
    const canSpend = HERO_SKILLS[hero.kind].some((sd) => {
      const l = hero.skillLevels[sd.key] ?? 0;
      return l < sd.maxLevel && hero.level >= levelNeededFor(sd, l);
    });
    this.setUnspentPoints(hero.skillPoints, canSpend);
    this.allocAuto?.classList.toggle('on', loadAutoSkill(hero.kind).on);

    this.updateStatus(collectStatuses(hero, t));

    if (!hero.alive) {
      this.respawn.style.display = 'block';
      this.respawn.innerHTML = `<div>${Math.max(0, hero.respawnAt - t).toFixed(1)}</div><span>秒後於溫泉復活</span>`;
    } else {
      this.respawn.style.display = 'none';
    }
  }

  private updateInventory(hero: Hero): void {
    const key = hero.items.map((i) => (i ? `${i.id}:${i.charges}:${i.q ?? 0}` : '-')).join(',');
    if (key === this.lastInvKey) return;
    this.lastInvKey = key;
    hero.items.forEach((it, i) => {
      const s = this.invSlots[i];
      if (!s) return;
      s.el.classList.toggle('empty', !it);
      for (const q of [1, 2, 3]) s.el.classList.toggle(`q${q}`, (it?.q ?? 0) === q);
      s.el.classList.toggle('usable', !!it && isConsumable(ITEMS[it.id]));
      s.el.style.backgroundImage = it ? `url(${itemIcon(it.id)})` : '';
      s.charges.textContent = it && it.charges > 1 ? String(it.charges) : '';
    });
    if (this.tipOwner && this.invSlots.some((s) => s.el === this.tipOwner)) {
      const i = this.invSlots.findIndex((s) => s.el === this.tipOwner);
      const fn = this.tipFn;
      this.showTip(this.tipOwner, fn ?? (() => this.itemTip(i)));
    }
  }

  private itemTip(i: number, touch = false): string {
    const it = this.curHero?.items[i];
    if (!it) return '<b>空的裝備欄</b><div class="tip-desc">道具、防具、武器共用 6 格，同一件可以重複裝。到商人處購買，或從臨時包包（B）拖過來，擺在這裡才會生效</div>';
    const def = ITEMS[it.id];
    const eff = describeItem(def);
    const use = touch
      ? (isConsumable(def) ? `<div class="tip-key">點一下使用（剩 ${it.charges} 個）</div>` : '<div class="tip-key">被動效果，擺在物品欄即生效</div>')
        + '<div class="tip-key">快點兩下：卸下放進臨時包包</div>'
      : (isConsumable(def) ? `<div class="tip-key">點一下或按 ${i + 1} 使用（剩 ${it.charges} 個）</div>` : '<div class="tip-key">被動效果，擺在物品欄即生效</div>')
        + '<div class="tip-key">右鍵：卸下放進臨時包包</div>';
    return `<b>${stackNameHtml(it)}</b><div class="tip-desc">${eff}${affixHtml(it) || '<br>'}<span class="tip-flavor">${def.desc}</span></div>${use}`;
  }

  /** 交易結果等短訊息 */
  toast(msg: string, ok: boolean): void {
    this.toastEl.textContent = msg;
    this.toastEl.className = `toast show ${ok ? 'ok' : 'bad'}`;
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('show'), 2200);
  }

  // ------------------------------------------------------------
  /** 小地圖畫布座標 ↔ 地圖座標（drawMinimap 用同一組換算） */
  private mmFloat: HTMLDivElement | null = null;
  private statueBarEl: HTMLDivElement | null = null;
  /** 觸控裝置：小地圖浮在右上角，＋／－調大小、可收起（設定記在 localStorage） */
  private floatMinimap(mapWrap: HTMLElement): void {
    const box = h('div', 'mm-float', this.root);
    this.mmFloat = box;
    box.appendChild(mapWrap);
    const bar = h('div', 'mm-bar', box);
    const KEY = 'gg-mm';
    let st = { size: 30, hidden: false };
    try { st = { ...st, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { /* 忽略 */ }
    const toggle = h('button', 'mm-btn mm-toggle', box);
    toggle.type = 'button';
    const apply = () => {
      st.size = Math.max(18, Math.min(60, st.size));
      box.style.setProperty('--mm', `${st.size}vmin`);
      box.classList.toggle('hidden', st.hidden);
      toggle.innerHTML = st.hidden ? '地圖' : '✕';
      toggle.setAttribute('aria-label', st.hidden ? '顯示地圖' : '隱藏地圖');
      localStorage.setItem(KEY, JSON.stringify(st));
    };
    const btn = (txt: string, label: string, fn: () => void) => {
      const b = h('button', 'mm-btn', bar, txt);
      b.type = 'button';
      b.setAttribute('aria-label', label);
      b.addEventListener('click', (e) => { e.stopPropagation(); fn(); apply(); });
    };
    btn('－', '縮小地圖', () => (st.size -= 6));
    btn('＋', '放大地圖', () => (st.size += 6));
    toggle.addEventListener('click', (e) => { e.stopPropagation(); st.hidden = !st.hidden; apply(); });
    apply();
  }

  private minimapScale(): { k: number; cx: number; cy: number; W: number; H: number } {
    const B = MAP_ROYAL_CITY.bounds;
    const W = this.minimap.width;
    const H = this.minimap.height;
    return {
      W, H, cx: (B.x0 + B.x1) / 2, cy: (B.y0 + B.y1) / 2,
      k: Math.min(W / (B.x1 - B.x0 + 3), H / (B.y1 - B.y0 + 3)),
    };
  }
  private minimapToWorld(px: number, py: number): [number, number] {
    const { k, cx, cy, W, H } = this.minimapScale();
    const B = MAP_ROYAL_CITY.bounds;
    const x = Math.max(B.x0 + 0.5, Math.min(B.x1 - 0.5, cx + (px - W / 2) / k));
    const y = Math.max(B.y0 + 0.5, Math.min(B.y1 - 0.5, cy + (py - H / 2) / k));
    return [x, y];
  }

  private drawMinimap(s: GameState, view: GameView, localHeroId: number): void {
    this.localHeroId = localHeroId;
    for (const hh of s.heroes) if (!this.heroPortraits.has(hh.id)) this.heroPortraits.set(hh.id, (PORTRAITS as Record<string, string>)[hh.kind]);
    this.painter.statueHit = Math.max(0, 1 - (this.lastMinimap - this.statueHitAt) * 0.8);
    this.painter.draw(s, view, localHeroId, this.minimapTarget);
    // 測試面板也在右上角：浮動地圖排在它下面
    if (this.mmFloat) {
      const tp = document.querySelector('.test-panel') as HTMLElement | null;
      let y = tp && tp.offsetParent ? tp.getBoundingClientRect().bottom + 6 : 0;
      // 2026-12-06 使用者：直向手機的地圖擋到女神血量 → 跟血條左右重疊時排到血條下面（左邊 40px＝縮放按鈕）
      const sbr = this.statueBarEl?.getBoundingClientRect();
      const mr = this.mmFloat.getBoundingClientRect();
      if (sbr && sbr.width > 0 && mr.left - 40 < sbr.right) y = Math.max(y, sbr.bottom + 6);
      const top = y > 0 ? `${Math.round(y)}px` : '';
      if (this.mmFloat.style.top !== top) this.mmFloat.style.top = top;
    }
  }
}
