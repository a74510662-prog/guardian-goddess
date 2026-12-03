// HUD：上方女神血量與波數；底部操作台（小地圖、頭像、角色資訊、物品欄、技能格）；
// 以及連擊數、提示橫幅、受傷泛紅、女神方向箭頭。
import { ENEMIES } from '../core/data/enemies';
import { makeDraggable, makeDropTarget } from './dnd';
import { ICONS, PORTRAITS, itemIcon } from '../assets/manifest';
import {
  ITEMS, describeStats, weaponSlot, describeItem, isConsumable,
} from '../core/data/items';
import { FIRE_MAGE, HEROES, KNIGHT_LEON, HERO_SKILLS, ULT_UNLOCK_LEVEL, expForLevel, skillLevelMult } from '../core/data/heroes';
import { MAP_ROYAL_CITY } from '../core/data/map';
import type { GameEvent, GameState, Hero, HeroKind } from '../core/types';
import type { GameView } from '../render/view';

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, html?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.className = cls;
  if (html !== undefined) el.innerHTML = html;
  parent?.appendChild(el);
  return el;
}

// 介面用的小圖示（原創）
const SVG = {
  atk: '<svg viewBox="0 0 32 32"><path d="M26 3l3 3-15 15-3-3z" fill="#d8dce4" stroke="#222" stroke-width="1.5"/><path d="M8 17l7 7-3 3-2-2-4 4-2-2 4-4-2-2z" fill="#c9962e" stroke="#222" stroke-width="1.5"/></svg>',
  speed: '<svg viewBox="0 0 32 32"><path d="M8 4h9l-1 12 9 5v6H6l2-6z" fill="#8a5a2e" stroke="#222" stroke-width="1.5"/><path d="M6 27h19" stroke="#c9962e" stroke-width="3"/></svg>',
  gold: '<svg viewBox="0 0 32 32"><ellipse cx="16" cy="22" rx="11" ry="5" fill="#b8860b" stroke="#222" stroke-width="1.5"/><ellipse cx="16" cy="17" rx="11" ry="5" fill="#e0b030" stroke="#222" stroke-width="1.5"/><ellipse cx="16" cy="12" rx="11" ry="5" fill="#ffd84a" stroke="#222" stroke-width="1.5"/></svg>',
  exp: '<svg viewBox="0 0 32 32"><path d="M16 3l3.5 8.5L28 13l-6.5 6 2 9L16 23.5 8.5 28l2-9L4 13l8.5-1.5z" fill="#9ad8ff" stroke="#222" stroke-width="1.5"/></svg>',
  kill: '<svg viewBox="0 0 32 32"><path d="M16 4c7 0 11 5 11 11 0 4-2 6-4 7v4h-4v-3h-2v3h-2v-3h-2v3H9v-4c-2-1-4-3-4-7C5 9 9 4 16 4z" fill="#e8e0d0" stroke="#222" stroke-width="1.5"/><circle cx="11.5" cy="15" r="3" fill="#222"/><circle cx="20.5" cy="15" r="3" fill="#222"/></svg>',
  armor: '<svg viewBox="0 0 32 32"><path d="M16 3l11 4v8c0 7-5 12-11 14C10 27 5 22 5 15V7z" fill="#9aa8b8" stroke="#222" stroke-width="1.5"/><path d="M16 7v18" stroke="#5a6878" stroke-width="2"/></svg>',
  bag: '<svg viewBox="0 0 32 32"><path d="M8 12h16l2 15H6z" fill="#a8743a" stroke="#f2c25a" stroke-width="1.5"/><path d="M12 12V9a4 4 0 0 1 8 0v3" fill="none" stroke="#f2c25a" stroke-width="2"/><path d="M10 18h12" stroke="#5a3a1c" stroke-width="2"/></svg>',
  pause: '<svg viewBox="0 0 32 32"><rect x="9" y="7" width="5" height="18" rx="1" fill="#f2c25a"/><rect x="18" y="7" width="5" height="18" rx="1" fill="#f2c25a"/></svg>',
  help: '<svg viewBox="0 0 32 32"><text x="16" y="24" text-anchor="middle" font-size="22" font-weight="900" fill="#f2c25a" font-family="serif">?</text></svg>',
  cast: '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="12" fill="none" stroke="#ff8a30" stroke-width="3"/><circle cx="16" cy="16" r="5" fill="#ffd060"/></svg>',
  bless: '<svg viewBox="0 0 32 32"><path d="M16 2l3 10 10 4-10 4-3 10-3-10-10-4 10-4z" fill="#ffe680" stroke="#a07010" stroke-width="1.5"/></svg>',
  down: '<svg viewBox="0 0 32 32"><path d="M16 4v24M8 12h16" stroke="#aaa" stroke-width="4"/></svg>',
};

export interface SkillDef {
  key: string;
  icon: string;
  name: string;
  tag: string;
  desc: () => string;
  cooldown: (hero: Hero, now: number) => [number, number]; // [剩餘, 總長]
  /** 招牌技：頭像下方的充能條顯示它的冷卻 */
  signature?: boolean;
}

/** 各英雄在操作台顯示的技能 */
/** 配點按鈕在技能格的位置（4 欄：第二列最後一格） */
const ALLOCATE_SLOT = 7;
const ALLOCATE_ICON = `${import.meta.env.BASE_URL}assets/shared/ui/allocate.svg`;

export function skillDefs(kind: HeroKind): SkillDef[] {
  if (kind === 'knightLeon') {
    const sl = KNIGHT_LEON.slash;
    const tt = KNIGHT_LEON.taunt;
    return [
      {
        key: 'slash', icon: ICONS.holySlash, name: sl.name, tag: '普攻・自動',
        desc: () => `自動朝身邊最近的敵人揮出扇形斬擊，${sl.range} 公尺內、前方扇形範圍的敵人都會被砍中。每第 ${sl.heavyEvery} 下是重擊：傷害 ×${sl.heavyMult}，並擊退＋${sl.stun} 秒僵直。<br>傷害：攻擊力 × ${sl.damageMult}　間隔 ${sl.interval} 秒`,
        cooldown: (hero, now) => [Math.max(0, hero.attackReadyAt - now), sl.interval],
      },
      {
        key: 'taunt', icon: ICONS.shieldTaunt, name: tt.name, tag: '招牌技・自動', signature: true,
        desc: () => `${tt.radius} 公尺內有敵人時自動舉盾：嘲諷範圍內所有敵人 ${tt.duration} 秒（只會追打你），期間自己受到的傷害減少 ${tt.reduce * 100}%。<br>用來把敵人從女神身邊拉開。冷卻 ${tt.cooldown} 秒`,
        cooldown: (hero, now) => [Math.max(0, (hero.skillReadyAt.taunt ?? 0) - now), tt.cooldown * (1 - hero.cdr)],
      },
      {
        key: 'shieldThrow', icon: ICONS.shieldThrow, name: KNIGHT_LEON.shieldThrow.name, tag: '技能・自動',
        desc: () => { const st = KNIGHT_LEON.shieldThrow; return `${st.range} 公尺內有敵人時，朝「一直線上敵人最多」的方向丟出盾牌。盾牌飛到 ${st.range} 公尺遠再飛回來，去程和回程各打一次路徑上的所有敵人；去程會擊退並讓敵人僵直 ${st.stun} 秒。<br>傷害：攻擊力 × ${st.damageMult}（每趟）　冷卻 ${st.cooldown} 秒`; },
        cooldown: (hero, now) => [Math.max(0, (hero.skillReadyAt.shieldThrow ?? 0) - now), KNIGHT_LEON.shieldThrow.cooldown * (1 - hero.cdr)],
      },
      {
        key: 'shieldCharge', icon: ICONS.shieldCharge, name: KNIGHT_LEON.shieldCharge.name, tag: '技能・自動',
        desc: () => { const c = KNIGHT_LEON.shieldCharge; return `${c.minRange}～${c.range} 公尺內有敵人時，舉盾朝敵人最密集的地方高速衝撞，路線上的敵人被撞開（攻擊力 × ${c.pathMult}）。抵達時落地衝擊，周圍 ${c.impactRadius} 公尺的敵人受到攻擊力 × ${c.impactMult} 的傷害並暈眩 ${c.impactStun} 秒。<br>冷卻 ${c.cooldown} 秒`; },
        cooldown: (hero, now) => [Math.max(0, (hero.skillReadyAt.shieldCharge ?? 0) - now), KNIGHT_LEON.shieldCharge.cooldown * (1 - hero.cdr)],
      },
      {
        key: 'whirlwind', icon: ICONS.whirlwind, name: KNIGHT_LEON.whirlwind.name, tag: '大招・自動',
        desc: () => { const w = KNIGHT_LEON.whirlwind; return `角色 ${ULT_UNLOCK_LEVEL} 級才能學，之後每 ${ULT_UNLOCK_LEVEL} 級（${ULT_UNLOCK_LEVEL * 2}、${ULT_UNLOCK_LEVEL * 3}……）才能再升 1 級。周圍 ${w.radius} 公尺內有 ${w.minEnemies} 隻以上敵人（或 Boss 在身邊）時，以自己為中心揮劍旋轉 ${w.duration} 秒，可以邊轉邊走。每 ${w.tick} 秒打中周圍所有敵人並往外推。旋轉中不普攻。<br>每次傷害：攻擊力 × ${w.damageMult}　冷卻 ${w.cooldown} 秒`; },
        cooldown: (hero, now) => [Math.max(0, (hero.skillReadyAt.whirlwind ?? 0) - now), KNIGHT_LEON.whirlwind.cooldown * (1 - hero.cdr)],
      },
    ];
  }
  const fm = FIRE_MAGE;
  return [
    {
      key: 'fireball', icon: ICONS.fireball, name: fm.basic.name, tag: '普攻・自動',
      desc: () => `自動向 ${fm.basic.range} 公尺內最近的敵人發射火球，命中後爆炸，周圍 ${fm.basic.splash} 公尺的敵人受到 60% 濺射傷害。<br>傷害：攻擊力 × ${fm.basic.damageMult}　間隔 ${fm.basic.interval} 秒`,
      cooldown: (hero, now) => [Math.max(0, hero.attackReadyAt - now), fm.basic.interval],
    },
    {
      key: 'fireArrow', icon: ICONS.fireArrow, name: fm.fireArrow.name, tag: '招牌技・自動',
      desc: () => `詠唱 ${fm.fireArrow.castTime} 秒，在 ${fm.fireArrow.range} 公尺內血量最多的敵人上空展開法陣，降下 ${fm.fireArrow.count} 發火焰箭。每發獨立計算傷害，並造成擊退與 ${fm.fireArrow.stun} 秒僵直。<br>每發傷害：攻擊力 × ${fm.fireArrow.damageMult}　冷卻 ${fm.fireArrow.cooldown} 秒`,
      cooldown: (hero, now) => [Math.max(0, (hero.skillReadyAt.fireArrow ?? 0) - now), fm.fireArrow.cooldown * (1 - hero.cdr)],
      signature: true,
    },
    {
      key: 'fireStorm', icon: ICONS.fireStorm, name: fm.fireStorm.name, tag: '技能・自動',
      desc: () => `${fm.fireStorm.range} 公尺內有敵人時，在身前捲起火焰龍捲風，持續 ${fm.fireStorm.duration} 秒。龍捲風會自己追向附近的敵人，把周圍的敵人往中心吸，每 ${fm.fireStorm.tickInterval} 秒燒傷範圍內所有敵人。<br>每次傷害：攻擊力 × ${fm.fireStorm.damageMult}　冷卻 ${fm.fireStorm.cooldown} 秒`,
      cooldown: (hero, now) => [Math.max(0, (hero.skillReadyAt.fireStorm ?? 0) - now), fm.fireStorm.cooldown * (1 - hero.cdr)],
    },
    {
      key: 'fireNova', icon: ICONS.fireNova, name: fm.fireNova.name, tag: '技能・自動',
      desc: () => { const n = fm.fireNova; return `被包圍時（周圍 ${n.radius} 公尺內有 ${n.minEnemies} 隻以上敵人，或有敵人貼到 ${n.closeRange} 公尺內），以自己為中心爆出一圈火焰，燒傷並擊退周圍所有敵人，讓牠們僵直 ${n.stun} 秒。<br>傷害：攻擊力 × ${n.damageMult}　冷卻 ${n.cooldown} 秒`; },
      cooldown: (hero, now) => [Math.max(0, (hero.skillReadyAt.fireNova ?? 0) - now), fm.fireNova.cooldown * (1 - hero.cdr)],
    },
    {
      key: 'phoenix', icon: ICONS.phoenix, name: fm.phoenix.name, tag: '大招・自動',
      desc: () => { const p = fm.phoenix; return `角色 ${ULT_UNLOCK_LEVEL} 級才能學，之後每 ${ULT_UNLOCK_LEVEL} 級（${ULT_UNLOCK_LEVEL * 2}、${ULT_UNLOCK_LEVEL * 3}……）才能再升 1 級。${p.range} 公尺內有敵人時召喚火鳳凰，持續 ${p.duration} 秒。鳳凰飛得比法師慢一些，會自己飛向敵群，每 ${p.breathInterval} 秒噴出火焰吐息，燒傷 ${p.breathRange} 公尺內最多 ${p.breathTargets} 個敵人。攻擊距離內的敵人會反擊它。<br>被打倒會變成鳳凰蛋，${p.eggTime} 秒後破殼復活（周圍爆炸），持續時間重新計算 ${p.duration} 秒，可以無限次復活。鳳凰消失後才開始冷卻。<br>吐息：每個敵人攻擊力 × ${p.breathMult}　復活爆炸：攻擊力 × ${p.rebirthMult}　冷卻 ${p.cooldown} 秒`; },
      cooldown: (hero, now) => {
        const ready = hero.skillReadyAt.phoenix ?? 0;
        // 鳳凰在場上時（冷卻還沒開始）顯示為滿的冷卻
        if (!Number.isFinite(ready)) return [fm.phoenix.cooldown, fm.phoenix.cooldown];
        return [Math.max(0, ready - now), fm.phoenix.cooldown * (1 - hero.cdr)];
      },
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

export class Hud {
  readonly root: HTMLDivElement;
  readonly console: HTMLDivElement;
  private readonly statueFill: HTMLDivElement;
  private readonly bossBar: HTMLDivElement;
  private readonly bossName: HTMLDivElement;
  private readonly bossFill: HTMLDivElement;
  private readonly bossText: HTMLSpanElement;
  private readonly statueText: HTMLSpanElement;
  private readonly waveText: HTMLDivElement;
  private readonly waveSub: HTMLDivElement;
  private readonly minimap: HTMLCanvasElement;
  private readonly mm: CanvasRenderingContext2D;
  private readonly portrait: HTMLDivElement;
  private readonly hpFill: HTMLDivElement;
  private readonly hpText: HTMLSpanElement;
  private readonly statAtk: HTMLSpanElement;
  private readonly statSpeed: HTMLSpanElement;
  private readonly statGold: HTMLSpanElement;
  private readonly statExp: HTMLSpanElement;
  private readonly statKill: HTMLSpanElement;
  private readonly statusIcons: HTMLDivElement;
  private readonly skillEls: { def: SkillDef; cd: HTMLDivElement; text: HTMLSpanElement; btn: HTMLDivElement; tag: HTMLSpanElement; leveled: boolean }[] = [];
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
  private readonly statueAlarm: HTMLDivElement;
  private bannerUntil = 0;
  private lastComboShown = 0;
  private hurtAt = -99;
  private statueHitAt = -99;
  private lastMinimap = -1;
  private lastStatusKey = '';
  private tipOwner: HTMLElement | null = null;
  /** 按下暫停／說明按鈕 */
  onPause: () => void = () => {};
  /** 點物品欄（或按 1～6）使用物品 */
  onUseItem: (slot: number) => void = () => {};
  /** 倉庫 → 裝備欄 */
  onEquip: (bagIndex: number, slot?: number) => void = () => {};
  /** 裝備欄 → 倉庫 */
  onUnequip: (slot: number) => void = () => {};
  /** 開關倉庫面板 */
  onToggleBag: () => void = () => {};
  /** 點配點按鈕 */
  onAllocate: () => void = () => {};
  private allocBadge: HTMLElement | null = null;

  /** 配點按鈕右上角的未分配點數（0 就隱藏） */
  setUnspentPoints(n: number): void {
    if (!this.allocBadge) return;
    this.allocBadge.textContent = n > 0 ? `${n}` : '';
    this.allocBadge.style.display = n > 0 ? 'flex' : 'none';
    this.allocBadge.parentElement?.classList.toggle('ready', n > 0);
  }
  private statArmor!: HTMLSpanElement;
  private readonly invSlots: { el: HTMLDivElement; charges: HTMLSpanElement }[] = [];
  private curHero: Hero | null = null;
  private lastInvKey = '';
  private weaponEl!: HTMLDivElement;
  private toastEl!: HTMLDivElement;
  private toastTimer = 0;

  constructor(parent: HTMLElement) {
    this.root = h('div', 'hud', parent);
    this.vignette = h('div', 'vignette', this.root);
    this.statueAlarm = h('div', 'statue-alarm', this.root);

    // ---- 上方：女神血量＋波數 ----
    const top = h('div', 'hud-top', this.root);
    const sb = h('div', 'statue-bar', top);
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
    this.waveText = h('div', 'wave-text', top);
    this.waveSub = h('div', 'wave-sub', top);

    // ---- 底部操作台 ----
    this.console = h('div', 'console', this.root);
    this.console.style.setProperty('--brick', `url(${brickTexture()})`);
    h('div', 'c-merlons', this.console);
    const body = h('div', 'c-body', this.console);

    // 小地圖＋側邊按鈕
    const mapWrap = h('div', 'c-map c-recess', body);
    this.minimap = h('canvas', 'minimap', mapWrap);
    this.minimap.width = 240;
    this.minimap.height = 240;
    this.mm = this.minimap.getContext('2d')!;
    const side = h('div', 'c-side', body);
    const pauseBtn = h('button', 'c-sidebtn', side, SVG.pause);
    pauseBtn.type = 'button';
    pauseBtn.setAttribute('aria-label', '暫停');
    pauseBtn.addEventListener('click', () => this.onPause());
    this.bindTip(pauseBtn, () => '<b>暫停</b><div class="tip-desc">快捷鍵：Esc 或 P</div>');
    const bagBtn = h('button', 'c-sidebtn', side, SVG.bag);
    bagBtn.type = 'button';
    bagBtn.setAttribute('aria-label', '倉庫');
    bagBtn.addEventListener('click', () => this.onToggleBag());
    this.bindTip(bagBtn, () => '<b>倉庫</b><div class="tip-desc">快捷鍵：B<br>放在倉庫的東西不生效，要拖到裝備欄才會生效</div>');
    const helpBtn = h('button', 'c-sidebtn', side, SVG.help);
    helpBtn.type = 'button';
    helpBtn.setAttribute('aria-label', '操作說明');
    helpBtn.addEventListener('click', () => this.onPause());
    this.bindTip(helpBtn, () => '<b>操作說明</b><div class="tip-desc">WASD／方向鍵，或按住滑鼠左鍵朝游標移動。滾輪縮放視角。<br>點女神或商人交易；B 開倉庫；1～6 使用物品。<br>攻擊與技能都會自動施放。</div>');

    // 頭像
    const pWrap = h('div', 'c-portrait', body);
    const frame = h('div', 'portrait-frame', pWrap);
    this.portrait = h('div', 'portrait-img', frame);
    this.portrait.style.backgroundImage = `url(${PORTRAITS.fireMage})`;
    const hpTrack = h('div', 'c-bar hp', pWrap);
    this.hpFill = h('div', 'c-bar-fill', hpTrack);
    this.hpText = h('span', 'c-bar-text', hpTrack);

    // 角色資訊
    const info = h('div', 'c-info c-recess', body);
    this.infoName = h('div', 'info-name', info);
    // 角色名下面：經驗條（升級時閃一下）
    this.expBar = h('div', 'info-exp', info);
    this.expFill = h('div', 'info-exp-fill', this.expBar);
    this.expText = h('span', 'info-exp-text', this.expBar);
    this.bindTip(this.expBar, () => '<b>等級／經驗</b><div class="tip-desc">擊敗敵人獲得經驗，升級時攻擊力、生命上限提高，並得到 1 技能點。每一關從 1 級開始，等級沒有上限。</div>');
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
    this.statAtk = stat(SVG.atk, '攻擊力', '<b>攻擊力</b><div class="tip-desc">技能傷害＝攻擊力 × 技能倍率 × 0.9～1.1<br>暴擊率 20%，暴擊傷害 ×1.5</div>');
    this.statGold = stat(SVG.gold, '金錢', '<b>金錢</b><div class="tip-desc">擊敗敵人獲得，可在商人處購買裝備，或請女神休憩回復。每場結算後保留。</div>');
    this.statSpeed = stat(SVG.speed, '移動速度', '<b>移動速度</b><div class="tip-desc">每秒移動的距離（公尺）</div>');
    this.statExp = stat(SVG.exp, '技能點', '<b>技能點</b><div class="tip-desc">每升 1 級得到 1 點，按 K 或點技能欄的配點按鈕，用來學習或升級技能。技能等級沒有上限。</div>');
    this.statArmor = stat(SVG.armor, '護甲', '<b>護甲</b><div class="tip-desc">受到的傷害 × 60 ÷ (60 + 護甲)<br>例如護甲 40 時，受到的傷害減少 40%</div>');
    this.statKill = stat(SVG.kill, '擊殺', '<b>擊殺數</b>');
    const status = h('div', 'info-status', info);
    h('span', 'info-label', status, '狀態：');
    this.statusIcons = h('div', 'status-icons', status);
    this.weaponEl = h('div', 'info-weapon', status);
    this.bindTip(this.weaponEl, () => {
      const h = this.curHero;
      const ws = h ? h.items.filter((it) => it && ITEMS[it.id]?.slot === 'weapon').map((it) => ITEMS[it!.id]) : [];
      return ws.length > 0
        ? ws.map((w) => `<b>${w.name}</b><span class="tip-tag">武器</span><div class="tip-desc">${describeStats(w.stats)}<br><span class="tip-flavor">${w.desc}</span></div>`).join('')
        : '<b>目前沒有武器</b><div class="tip-desc">武器和道具、防具共用 6 格裝備欄，可以裝好幾把、效果疊加</div>';
    });

    h('div', 'c-break', body);

    // 物品欄（M2 商店開放）
    const inv = h('div', 'c-inv c-recess', body);
    h('div', 'c-title', inv, '裝備');
    const invGrid = h('div', 'inv-grid', inv);
    for (let i = 0; i < 6; i++) {
      const slot = h('div', 'slot inv empty', invGrid);
      h('span', 'slot-key', slot, String(i + 1));
      const charges = h('span', 'slot-charges', slot);
      slot.addEventListener('pointerenter', (e) => {
        if (e.pointerType === 'mouse' && matchMedia('(hover: hover)').matches) this.showTip(slot, this.itemTip(i));
      });
      slot.addEventListener('pointerleave', () => this.hideTip());
      slot.addEventListener('click', () => {
        if (this.curHero?.items[i]) this.onUseItem(i);
      });
      slot.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (this.curHero?.items[i]) this.onUnequip(i);
      });
      slot.draggable = true;
      makeDraggable(slot, () => (this.curHero?.items[i] ? { from: 'slot', index: i } : null));
      makeDropTarget(slot, (s) => s.from === 'bag' && this.curHero?.bag[s.index] !== undefined
, (s) => this.onEquip(s.index, i));
      this.invSlots.push({ el: slot, charges });
    }

    // 技能格 4×3
    const cmd = h('div', 'c-cmd c-recess', body);
    const cmdGrid = h('div', 'cmd-grid', cmd);
    this.cmdGrid = cmdGrid;
    this.setHero('fireMage');

    this.tooltip = h('div', 'c-tooltip', this.root);
    this.toastEl = h('div', 'toast', this.root);

    // ---- 其他提示 ----
    this.combo = h('div', 'combo', this.root);
    this.comboNum = h('span', 'combo-num', this.combo);
    h('span', 'combo-hit', this.combo, 'HIT');
    this.banner = h('div', 'banner', this.root);
    this.respawn = h('div', 'respawn', this.root);
    this.arrow = h('div', 'statue-arrow', this.root, '<div class="arrow-head"></div><div class="arrow-label">女神</div>');

    document.addEventListener('pointerdown', (e) => {
      if (this.tipOwner && !this.tipOwner.contains(e.target as Node)) this.hideTip();
    });
  }

  /** 滑鼠移上去顯示說明；觸控則點一下顯示 */
  private bindTip(el: HTMLElement, html: () => string): void {
    el.addEventListener('pointerenter', (e) => {
      // 只有真的能懸停的裝置（滑鼠）才用移上去顯示；觸控裝置改用點一下
      if (e.pointerType === 'mouse' && matchMedia('(hover: hover)').matches) this.showTip(el, html());
    });
    el.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') this.hideTip();
    });
    el.addEventListener('click', () => {
      if (this.tipOwner === el) this.hideTip();
      else this.showTip(el, html());
    });
  }

  private showTip(el: HTMLElement, html: string): void {
    this.tipOwner = el;
    this.tooltip.innerHTML = html;
    this.tooltip.style.display = 'block';
    const r = el.getBoundingClientRect();
    const tw = this.tooltip.offsetWidth;
    const consoleTop = this.console.getBoundingClientRect().top;
    const x = Math.max(6, Math.min(window.innerWidth - tw - 6, r.left + r.width / 2 - tw / 2));
    this.tooltip.style.left = `${x}px`;
    this.tooltip.style.bottom = `${window.innerHeight - Math.min(r.top, consoleTop) + 8}px`;
  }

  private hideTip(): void {
    this.tipOwner = null;
    this.tooltip.style.display = 'none';
  }

  /** 換頭像（外觀） */
  /** 切換操作台顯示的英雄（名稱、稱號、技能格） */
  setHero(kind: HeroKind): void {
    if (this.heroKind === kind) return;
    this.heroKind = kind;
    this.infoName.textContent = HEROES[kind].name;
    this.cmdGrid.innerHTML = '';
    this.skillEls.length = 0;
    const skills = skillDefs(kind);
    // 第一列：3 個普通技能＋大招；普攻往下移到第二列第一格（2026-12-03 使用者要求）
    const basic = skills[0];
    const others = skills.slice(1);
    for (let i = 0; i < 12; i++) {
      const def = i < 4 ? others[i] : i === 4 ? basic : undefined;
      if (i === ALLOCATE_SLOT) {
        // 配點：第二列最後一格
        const btn = h('div', 'slot skill alloc', this.cmdGrid);
        btn.style.backgroundImage = `url(${ALLOCATE_ICON})`;
        this.allocBadge = h('span', 'alloc-badge', btn);
        btn.addEventListener('click', () => this.onAllocate());
        this.bindTip(btn, () => `<b>技能配點</b><span class="tip-tag">按 K</span><div class="tip-desc">每升 1 級得到 1 技能點，點這裡分配。有點數時按鈕會發光並顯示剩餘點數。</div>`);
        continue;
      }
      const btn = h('div', def ? 'slot skill' : 'slot empty', this.cmdGrid);
      if (!def) continue;
      btn.style.backgroundImage = `url(${def.icon})`;
      const cd = h('div', 'slot-cd', btn);
      const text = h('span', 'slot-cd-text', btn);
      const tag = h('span', 'slot-tag', btn, '自動');
      const leveled = HERO_SKILLS[kind].some((sk) => sk.key === def.key);
      this.bindTip(btn, () => {
        const lv = this.curHero?.skillLevels[def.key] ?? 0;
        const lvLine = leveled ? `<div class="tip-key">${lv > 0 ? `技能等級 ${lv}（傷害等效果 ×${skillLevelMult(lv).toFixed(2)}）` : '還沒學：用配點按鈕學習'}</div>` : '';
        return `<b>${def.name}</b><span class="tip-tag">${def.tag}</span><div class="tip-desc">${def.desc()}</div>${lvLine}`;
      });
      this.skillEls.push({ def, cd, text, btn, tag, leveled });
    }
  }

  setPortrait(url: string): void {
    this.portrait.style.backgroundImage = `url(${url})`;
  }

  /** 底部操作台高度（px），畫面層用來把鏡頭中心往上移 */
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
        this.showBanner(`<div class="b-small">敵方英雄出現</div><div class="b-big boss">${ev.name}</div>`, now, 2.6);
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
    const boss = s.enemies.find((e) => e.boss && e.hp > 0);
    this.bossBar.style.display = boss ? '' : 'none';
    if (boss) {
      const br = boss.hp / boss.maxHp;
      this.bossFill.style.width = `${br * 100}%`;
      this.bossText.textContent = `${Math.max(0, Math.ceil(boss.hp))} / ${boss.maxHp}`;
      const enraged = br < 0.5;
      this.bossName.textContent = `${ENEMIES[boss.kind].name}${enraged ? '（狂暴）' : ''}`;
      this.bossBar.classList.toggle('enraged', enraged);
    }
    this.statueFill.classList.toggle('danger', ratio < 0.3);
    this.statueText.textContent = `${Math.ceil(st.hp)} / ${st.maxHp}`;

    const w = s.wave;
    const waveNo = Math.min(w.index + 1, w.total);
    this.waveText.textContent = `第 ${waveNo} / ${w.total} 波`;
    if (w.phase === 'prepare' || w.phase === 'break') {
      const left = Math.max(0, Math.ceil(w.phaseEndsAt - s.time));
      this.waveSub.textContent = `${w.phase === 'prepare' ? '準備' : '休息'}中，${left} 秒後敵軍來襲`;
    } else if (w.phase === 'spawning' || w.phase === 'clearing') {
      this.waveSub.textContent = `剩餘敵人 ${s.enemies.length + w.queue.length}`;
    } else {
      this.waveSub.textContent = '';
    }

    const hero = s.heroes.find((x) => x.id === localHeroId);
    if (hero) this.updateConsole(hero, view);
    if (now - this.lastMinimap > 0.08) {
      this.lastMinimap = now;
      this.drawMinimap(s, view, localHeroId);
    }

    // 連擊數
    if (view.combo >= 2) {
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

    this.vignette.style.opacity = String(Math.max(0, 0.7 - (now - this.hurtAt) * 2));
    this.statueAlarm.style.opacity = String(Math.max(0, 0.6 - (now - this.statueHitAt) * 1.5));

    // 神像不在可見區域內時，邊緣顯示指示箭頭（避開底部操作台）
    const ch = this.consoleHeight();
    const W = this.root.clientWidth;
    const H = this.root.clientHeight - ch;
    const [sx, sy] = view.statueScreen();
    const onScreen = sx > 0 && sx < W && sy > 0 && sy < H;
    if (onScreen || !hero) {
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
    this.hpText.textContent = `${Math.ceil(hero.hp)} / ${hero.maxHp}`;
    this.curHero = hero;
    this.setHero(hero.kind);
    this.portrait.classList.toggle('dead', !hero.alive);

    const base = HEROES[hero.kind];
    const bonus = (v: number, b: number, digits = 0) => (v > b + 1e-6 ? ` <em class="bonus">+${(v - b).toFixed(digits)}</em>` : '');
    this.statAtk.innerHTML = `${hero.atk}${bonus(hero.atk, base.atk)}`;
    this.statSpeed.innerHTML = `${+hero.speed.toFixed(1)}${bonus(hero.speed, base.speed, 1)}`;
    this.statArmor.innerHTML = hero.armor > 0 ? `${hero.armor} <em class="bonus">-${Math.round((1 - 60 / (60 + hero.armor)) * 100)}%</em>` : '0';
    this.updateInventory(hero);
    this.statGold.textContent = String(hero.gold);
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
    this.statExp.innerHTML = hero.skillPoints > 0 ? `<b class="sp-has">${hero.skillPoints}</b> 點未配` : '0';
    this.statKill.textContent = String(hero.kills);

    for (const s of this.skillEls) {
      const [left, total] = s.def.cooldown(hero, t);
      const k = total > 0 ? left / total : 0;
      s.cd.style.background = left > 0 ? `conic-gradient(rgba(0,0,0,0.7) ${k * 360}deg, transparent 0deg)` : 'transparent';
      s.text.textContent = left > 0.15 && total >= 2 ? left.toFixed(1) : '';
      const lv = s.leveled ? hero.skillLevels[s.def.key] ?? 0 : -1;
      s.btn.classList.toggle('ready', left <= 0 && hero.alive && lv !== 0);
      s.btn.classList.toggle('disabled', !hero.alive || lv === 0);
      const tagText = lv < 0 ? '自動' : lv === 0 ? '未學' : `Lv${lv}`;
      if (s.tag.textContent !== tagText) s.tag.textContent = tagText;
    }
    this.setUnspentPoints(hero.skillPoints);

    // 狀態圖示
    const status: string[] = [];
    if (!hero.alive) status.push('down');
    else if (hero.casting) status.push('cast');
    const guardLeft = Math.ceil(Math.max(0, hero.guardUntil - t));
    if (hero.alive && guardLeft > 0) status.push(`guard:${guardLeft}`);
    const blessLeft = Math.ceil(Math.max(0, hero.blessUntil - t));
    if (blessLeft > 0) status.push(`bless:${blessLeft}`);
    const hasteLeft = Math.ceil(Math.max(0, hero.hasteUntil - t));
    if (hasteLeft > 0) status.push(`haste:${hasteLeft}`);
    const furyLeft = Math.ceil(Math.max(0, hero.furyUntil - t));
    if (furyLeft > 0) status.push(`fury:${furyLeft}`);
    const key = status.join(',');
    if (key !== this.lastStatusKey) {
      this.lastStatusKey = key;
      this.statusIcons.innerHTML = status.length === 0
        ? '<span class="status-none">正常</span>'
        : status.map((st) => {
          if (st.startsWith('guard')) return `<span class="status-icon">${SVG.armor}<em class="gold">減傷 ${st.split(':')[1]}s</em></span>`;
          if (st.startsWith('haste')) return `<span class="status-icon">${SVG.speed}<em class="gold">疾風 ${st.split(':')[1]}s</em></span>`;
          if (st.startsWith('fury')) return `<span class="status-icon">${SVG.atk}<em class="gold">狂怒 ${st.split(':')[1]}s</em></span>`;
          if (st.startsWith('bless')) return `<span class="status-icon">${SVG.bless}<em class="gold">祝福 ${st.split(':')[1]}s</em></span>`;
          return `<span class="status-icon">${SVG[st as 'cast' | 'down']}<em>${st === 'cast' ? '詠唱中' : '倒地'}</em></span>`;
        }).join('');
    }

    if (!hero.alive) {
      this.respawn.style.display = 'block';
      this.respawn.innerHTML = `<div>${Math.max(0, hero.respawnAt - t).toFixed(1)}</div><span>秒後於女神身旁復活</span>`;
    } else {
      this.respawn.style.display = 'none';
    }
  }

  private updateInventory(hero: Hero): void {
    const key = hero.items.map((i) => (i ? `${i.id}:${i.charges}` : '-')).join(',');
    if (key === this.lastInvKey) return;
    this.lastInvKey = key;
    hero.items.forEach((it, i) => {
      const s = this.invSlots[i];
      if (!s) return;
      s.el.classList.toggle('empty', !it);
      s.el.classList.toggle('usable', !!it && isConsumable(ITEMS[it.id]));
      s.el.style.backgroundImage = it ? `url(${itemIcon(it.id)})` : '';
      s.charges.textContent = it && it.charges > 1 ? String(it.charges) : '';
    });
    const ws = weaponSlot(hero.items);
    const w = ws >= 0 ? ITEMS[hero.items[ws]!.id] : null;
    const more = hero.items.filter((it) => it && ITEMS[it.id]?.slot === 'weapon').length - 1;
    this.weaponEl.innerHTML = w
      ? `<span class="weapon-icon" style="background-image:url(${itemIcon(w.id)})"></span><span>${w.name}${more > 0 ? ` 等 ${more + 1} 把` : ''}</span>`
      : '<span class="weapon-none">未裝備武器</span>';
    if (this.tipOwner && this.invSlots.some((s) => s.el === this.tipOwner)) {
      const i = this.invSlots.findIndex((s) => s.el === this.tipOwner);
      this.showTip(this.tipOwner, this.itemTip(i));
    }
  }

  private itemTip(i: number): string {
    const it = this.curHero?.items[i];
    if (!it) return '<b>空的裝備欄</b><div class="tip-desc">道具、防具、武器共用 6 格，同一件可以重複裝。到商人處購買，或從倉庫（B）拖過來，擺在這裡才會生效</div>';
    const def = ITEMS[it.id];
    const eff = describeItem(def);
    const use = (isConsumable(def) ? `<div class="tip-key">點一下或按 ${i + 1} 使用（剩 ${it.charges} 個）</div>` : '<div class="tip-key">被動效果，擺在物品欄即生效</div>')
      + '<div class="tip-key">右鍵：卸下放回倉庫</div>';
    return `<b>${def.name}</b><div class="tip-desc">${eff}<br><span class="tip-flavor">${def.desc}</span></div>${use}`;
  }

  /** 交易結果等短訊息 */
  toast(msg: string, ok: boolean): void {
    this.toastEl.textContent = msg;
    this.toastEl.className = `toast show ${ok ? 'ok' : 'bad'}`;
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('show'), 2200);
  }

  // ------------------------------------------------------------
  private drawMinimap(s: GameState, view: GameView, localHeroId: number): void {
    const g = this.mm;
    const size = this.minimap.width;
    const map = MAP_ROYAL_CITY;
    const R = map.half + 5;
    const k = size / 2 / R;
    const X = (x: number) => size / 2 + x * k;
    const Y = (y: number) => size / 2 + y * k;

    g.clearRect(0, 0, size, size);
    // 城外草地
    g.fillStyle = '#34482a';
    g.fillRect(0, 0, size, size);
    // 城內樹林
    g.fillStyle = '#2c4a24';
    g.fillRect(X(-map.half), Y(-map.half), map.half * 2 * k, map.half * 2 * k);
    // 三條路（出怪中的路閃紅）
    const active = s.wave.phase === 'spawning' ? new Set(s.wave.queue.map((q) => q.gate)) : new Set<number>();
    const pulse = 0.5 + Math.sin(view.vt * 8) * 0.5;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    map.lanes.forEach((lane, li) => {
      g.strokeStyle = active.has(li) ? `rgba(255,${120 - pulse * 60},80,1)` : '#a09276';
      g.lineWidth = map.laneWidth * k;
      g.beginPath();
      g.moveTo(X(map.spawns[li].x), Y(map.spawns[li].y));
      for (const p of lane) g.lineTo(X(p.x), Y(p.y));
      g.lineTo(X(map.statue.x), Y(map.statue.y));
      g.stroke();
    });
    // 女神廣場、溫泉區
    g.fillStyle = '#7a705e';
    g.beginPath();
    g.arc(X(map.statue.x), Y(map.statue.y), 8.5 * k, 0, Math.PI * 2);
    g.fill();
    g.fillRect(X(-map.half), Y(map.springYard.y0), (map.springYard.x1 + map.half) * k, (map.half - map.springYard.y0) * k);
    // 溫泉
    g.fillStyle = '#6ad8e8';
    g.beginPath();
    g.arc(X(map.spring.x), Y(map.spring.y), map.spring.r * k, 0, Math.PI * 2);
    g.fill();
    // 城牆（右上角城門留空）
    g.strokeStyle = '#d8d0c0';
    g.lineWidth = 3;
    const w = map.half + 0.9;
    // 沿著城牆一小段一小段畫，城門處留空
    const corners = [[-w, -w], [w, -w], [w, w], [-w, w], [-w, -w]];
    for (let c = 0; c < 4; c++) {
      const [ax, ay] = corners[c];
      const [bx, by] = corners[c + 1];
      for (let t = 0; t < 1; t += 0.02) {
        const x0 = ax + (bx - ax) * t;
        const y0 = ay + (by - ay) * t;
        const x1 = ax + (bx - ax) * (t + 0.02);
        const y1 = ay + (by - ay) * (t + 0.02);
        if (map.gates.some((gt) => Math.hypot(gt.x - (x0 + x1) / 2, gt.y - (y0 + y1) / 2) < map.gateHalf + 1)) continue;
        g.beginPath();
        g.moveTo(X(x0), Y(y0));
        g.lineTo(X(x1), Y(y1));
        g.stroke();
      }
    }
    // 三個敵營
    g.fillStyle = `rgba(200,60,40,${s.wave.phase === 'spawning' ? 0.5 + pulse * 0.5 : 0.7})`;
    for (const sp of map.spawns) {
      g.beginPath();
      g.arc(X(sp.x), Y(sp.y), 5, 0, Math.PI * 2);
      g.fill();
    }
    // 樹林、石柱
    for (const o of map.obstacles) {
      if (o.kind === 'fence') continue;
      g.fillStyle = o.kind === 'tree' ? '#1e3418' : '#c8c0b0';
      g.beginPath();
      g.arc(X(o.x), Y(o.y), Math.max(1.5, o.r * k), 0, Math.PI * 2);
      g.fill();
    }
    // 商人
    g.fillStyle = '#5ac8ff';
    g.strokeStyle = '#002a40';
    g.lineWidth = 1.5;
    for (const n of map.npcs) {
      g.fillRect(X(n.x) - 3.5, Y(n.y) - 3.5, 7, 7);
      g.strokeRect(X(n.x) - 3.5, Y(n.y) - 3.5, 7, 7);
    }
    // 聖像
    const st = s.statue;
    const sr = st.hp / st.maxHp;
    g.fillStyle = sr > 0.3 ? '#ffd860' : '#ff6a40';
    g.strokeStyle = '#3a2a00';
    g.lineWidth = 2;
    star(g, X(st.x), Y(st.y), 9, 4.5);
    // 敵人
    for (const e of s.enemies) {
      const big = e.kind === 'earthElemental';
      g.fillStyle = big ? '#ff8a3a' : '#ff3a2a';
      g.strokeStyle = '#000';
      g.lineWidth = 1;
      g.beginPath();
      g.arc(X(e.x), Y(e.y), big ? 4.5 : 3, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    // 英雄
    for (const hh of s.heroes) {
      const me = hh.id === localHeroId;
      g.fillStyle = hh.alive ? (me ? '#5cff5a' : '#5ab0ff') : '#888';
      g.strokeStyle = '#fff';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(X(hh.x), Y(hh.y), 5, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
  }
}

function star(g: CanvasRenderingContext2D, x: number, y: number, r1: number, r2: number): void {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? r1 : r2;
    if (i === 0) g.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    else g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  g.closePath();
  g.fill();
  g.stroke();
}
