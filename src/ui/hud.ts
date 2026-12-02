// HUD：神像血量、波數、英雄狀態、技能冷卻、連擊數、提示橫幅、結算畫面。
import { SPRITES } from '../assets/manifest';
import { HEROES } from '../core/data/heroes';
import type { GameEvent, GameState } from '../core/types';
import type { GameView } from '../render/view';

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, html?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.className = cls;
  if (html !== undefined) el.innerHTML = html;
  parent?.appendChild(el);
  return el;
}

export class Hud {
  readonly root: HTMLDivElement;
  private readonly statueFill: HTMLDivElement;
  private readonly statueText: HTMLSpanElement;
  private readonly waveText: HTMLDivElement;
  private readonly waveSub: HTMLDivElement;
  private readonly heroHpFill: HTMLDivElement;
  private readonly heroHpText: HTMLSpanElement;
  private readonly goldText: HTMLSpanElement;
  private readonly expText: HTMLSpanElement;
  private readonly killText: HTMLSpanElement;
  private readonly skillCd: HTMLDivElement;
  private readonly skillCdText: HTMLSpanElement;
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
  /** 按下暫停按鈕 */
  onPause: () => void = () => {};

  constructor(parent: HTMLElement) {
    this.root = h('div', 'hud', parent);
    this.vignette = h('div', 'vignette', this.root);
    this.statueAlarm = h('div', 'statue-alarm', this.root);

    const top = h('div', 'hud-top', this.root);
    const sb = h('div', 'statue-bar', top);
    h('div', 'statue-label', sb, '光輝之神聖像');
    const track = h('div', 'bar-track', sb);
    this.statueFill = h('div', 'bar-fill statue-fill', track);
    this.statueText = h('span', 'bar-text', track);
    this.waveText = h('div', 'wave-text', top);
    this.waveSub = h('div', 'wave-sub', top);

    const card = h('div', 'hero-card', this.root);
    const portrait = h('div', 'portrait', card);
    portrait.style.backgroundImage = `url(${SPRITES.fireMage.url})`;
    const info = h('div', 'hero-info', card);
    h('div', 'hero-name', info, HEROES.fireMage.name);
    const htrack = h('div', 'bar-track small', info);
    this.heroHpFill = h('div', 'bar-fill hero-fill', htrack);
    this.heroHpText = h('span', 'bar-text', htrack);
    const stats = h('div', 'hero-stats', info);
    this.goldText = h('span', 'stat gold', stats);
    this.expText = h('span', 'stat exp', stats);
    this.killText = h('span', 'stat kill', stats);

    const skill = h('div', 'skill', this.root);
    h('div', 'skill-icon', skill, '<svg viewBox="0 0 64 64"><path d="M32 4c6 12 18 18 18 34a18 18 0 0 1-36 0c0-9 5-14 9-19 0 7 3 11 7 12-3-9 0-19 2-27z" fill="#ffb02e"/><path d="M32 30c3 6 8 9 8 16a8 8 0 0 1-16 0c0-5 4-8 8-16z" fill="#fff2b0"/></svg>');
    this.skillCd = h('div', 'skill-cd', skill);
    this.skillCdText = h('span', 'skill-cd-text', skill);
    h('div', 'skill-name', skill, '火焰箭');

    this.combo = h('div', 'combo', this.root);
    this.comboNum = h('span', 'combo-num', this.combo);
    h('span', 'combo-hit', this.combo, 'HIT');

    const pause = h('button', 'pause-btn', this.root, '<span></span><span></span>');
    pause.type = 'button';
    pause.title = '暫停（Esc / P）';
    pause.setAttribute('aria-label', '暫停');
    pause.addEventListener('click', () => this.onPause());

    this.banner = h('div', 'banner', this.root);
    this.respawn = h('div', 'respawn', this.root);
    this.arrow = h('div', 'statue-arrow', this.root, '<div class="arrow-head"></div><div class="arrow-label">聖像</div>');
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
      default:
        break;
    }
  }

  update(s: GameState, view: GameView, localHeroId: number): void {
    const now = view.vt;
    const st = s.statue;
    const ratio = st.hp / st.maxHp;
    this.statueFill.style.width = `${ratio * 100}%`;
    this.statueFill.classList.toggle('danger', ratio < 0.3);
    this.statueText.textContent = `${Math.ceil(st.hp)} / ${st.maxHp}`;

    const w = s.wave;
    const waveNo = Math.min(w.index + 1, w.total);
    this.waveText.textContent = `第 ${waveNo} / ${w.total} 波`;
    if (w.phase === 'prepare' || w.phase === 'break') {
      const left = Math.max(0, Math.ceil(w.phaseEndsAt - s.time));
      this.waveSub.textContent = `${w.phase === 'prepare' ? '準備' : '休息'}中，${left} 秒後敵軍來襲`;
    } else if (w.phase === 'spawning' || w.phase === 'clearing') {
      const remain = s.enemies.length + w.queue.length;
      this.waveSub.textContent = `剩餘敵人 ${remain}`;
    } else {
      this.waveSub.textContent = '';
    }

    const hero = s.heroes.find((x) => x.id === localHeroId);
    if (hero) {
      this.heroHpFill.style.width = `${(hero.hp / hero.maxHp) * 100}%`;
      this.heroHpText.textContent = `${Math.ceil(hero.hp)} / ${hero.maxHp}`;
      this.goldText.textContent = `金 ${hero.gold}`;
      this.expText.textContent = `經驗 ${hero.exp}`;
      this.killText.textContent = `擊殺 ${hero.kills}`;
      const cdTotal = HEROES.fireMage.fireArrow.cooldown;
      const cdLeft = Math.max(0, (hero.skillReadyAt.fireArrow ?? 0) - view.displayTime);
      const k = cdLeft / cdTotal;
      this.skillCd.style.background = cdLeft > 0
        ? `conic-gradient(rgba(10,6,20,0.72) ${k * 360}deg, transparent 0deg)`
        : 'transparent';
      this.skillCdText.textContent = cdLeft > 0 ? cdLeft.toFixed(1) : '';
      this.skillCd.parentElement!.classList.toggle('ready', cdLeft <= 0 && hero.alive);
      if (!hero.alive) {
        this.respawn.style.display = 'block';
        this.respawn.innerHTML = `<div>${Math.max(0, hero.respawnAt - s.time).toFixed(1)}</div><span>秒後於聖像旁復活</span>`;
      } else {
        this.respawn.style.display = 'none';
      }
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

    // 受傷時畫面邊緣泛紅；神像被打時上方閃紅
    this.vignette.style.opacity = String(Math.max(0, 0.7 - (now - this.hurtAt) * 2));
    this.statueAlarm.style.opacity = String(Math.max(0, 0.6 - (now - this.statueHitAt) * 1.5));

    // 神像不在畫面內時，邊緣顯示指示箭頭
    const [sx, sy, onScreen] = view.statueScreen();
    if (onScreen || !hero) {
      this.arrow.style.display = 'none';
    } else {
      const W = this.root.clientWidth;
      const H = this.root.clientHeight;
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
  }
}
