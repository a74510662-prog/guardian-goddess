// 技能配點面板（點操作台的配點按鈕或按 K 開關）：升級得到的技能點在這裡分配，遊戲不暫停。
import { skillPointsEarned, skillPointsSpent } from '../core/systems/leveling';
import { HERO_SKILLS, SKILL_MAX_LEVEL, SKILL_POINT_CAP, ULT_MAX_LEVEL, expForLevel, levelNeededFor, skillLevelMult, tauntAt } from '../core/data/heroes';
import type { Hero } from '../core/types';
import { skillDefs } from './hud';

/** 某個技能在某個等級的效果說明 */
function levelEffect(key: string, lv: number): string {
  if (lv <= 0) return '還沒學';
  if (key === 'taunt') {
    const t = tauntAt(lv);
    return `舉盾 ${t.duration} 秒、減傷 ${Math.round(t.reduce * 100)}%`;
  }
  return `傷害 ×${skillLevelMult(lv).toFixed(2)}`;
}

export class SkillPanel {
  readonly el: HTMLDivElement;
  private readonly body: HTMLDivElement;
  private readonly head: HTMLDivElement;
  private lastKey = '';
  /** 按下某個技能的「＋」 */
  onLearn: (skill: string) => void = () => {};

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'skill-panel';
    this.el.style.display = 'none';
    this.el.innerHTML = `
      <div class="sp-head"></div>
      <button type="button" class="trade-close sp-close" aria-label="關閉">×</button>
      <div class="sp-tip">每升 1 級得到 1 技能點，一場最多 ${SKILL_POINT_CAP} 點（拿滿後升級只加素質）。技能每升 1 級，傷害 +15%、冷卻縮短約 3.6%（${SKILL_MAX_LEVEL} 級剛好縮到一半）；技能最高 ${SKILL_MAX_LEVEL} 級、絕招最高 ${ULT_MAX_LEVEL} 級，三個技能點不滿，點數要投在哪個技能，決定你的流派。</div>
      <div class="sp-body"></div>`;
    parent.appendChild(this.el);
    this.head = this.el.querySelector('.sp-head')!;
    this.body = this.el.querySelector('.sp-body')!;
    this.el.querySelector('.sp-close')!.addEventListener('click', () => this.toggle(false));
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.body.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.sp-plus');
      if (b && !b.disabled) this.onLearn(b.dataset.skill!);
    });
  }

  get isOpen(): boolean {
    return this.el.style.display !== 'none';
  }

  toggle(open = !this.isOpen): void {
    this.el.style.display = open ? '' : 'none';
    this.lastKey = '';
  }

  update(hero: Hero | undefined, bottomPx: number): void {
    if (!this.isOpen || !hero) return;
    this.el.style.bottom = `${bottomPx + 14}px`;
    const key = `${hero.kind}|${hero.level}|${hero.skillPoints}|${JSON.stringify(hero.skillLevels)}|${hero.exp}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.render(hero);
  }

  private render(h: Hero): void {
    const cur = expForLevel(h.level);
    const next = expForLevel(h.level + 1);
    const ratio = (h.exp - cur) / (next - cur);
    this.head.innerHTML = `
      <span class="sp-title">技能配點</span>
      <span class="sp-level">Lv ${h.level}</span>
      <span class="sp-points ${h.skillPoints > 0 ? 'has' : ''}">剩餘 <b>${h.skillPoints}</b> 點</span>
      <span class="sp-cap" title="一場最多拿到 ${SKILL_POINT_CAP} 技能點（含已花掉的），拿滿後升級只加素質">已用 <b>${skillPointsSpent(h)}</b> / ${SKILL_POINT_CAP}${skillPointsEarned(h) >= SKILL_POINT_CAP ? '・已拿滿' : ''}</span>
      <div class="sp-exp"><div style="width:${Math.round(ratio * 100)}%"></div><span>經驗 ${h.exp - cur} / ${next - cur}</span></div>`;
    const defs = skillDefs(h.kind);
    this.body.innerHTML = HERO_SKILLS[h.kind].map((sk) => {
      const d = defs.find((x) => x.key === sk.key);
      const lv = h.skillLevels[sk.key] ?? 0;
      const need = levelNeededFor(sk, lv);
      const locked = h.level < need;
      const capped = lv >= sk.maxLevel;
      const canLearn = h.skillPoints > 0 && !capped && !locked;
      const pips = `<b class="sp-lvnum">${lv > 0 ? `Lv ${lv}/${sk.maxLevel}` : `未學（上限 ${sk.maxLevel}）`}</b>`;
      const nextText = capped ? '已滿級' : locked ? `角色 ${need} 級才能${lv > 0 ? '升級' : '學'}` : `下一級：${levelEffect(sk.key, lv + 1)}`;
      return `
        <div class="sp-row ${lv === 0 ? 'unlearned' : ''}">
          <div class="sp-icon" style="background-image:url(${d?.icon ?? ''})"></div>
          <div class="sp-info">
            <div class="sp-name">${d?.name ?? sk.key}<span class="sp-pips">${pips}</span></div>
            <div class="sp-now">目前：${levelEffect(sk.key, lv)}</div>
            <div class="sp-next">${nextText}</div>
          </div>
          ${capped
            ? '<button type="button" class="sp-plus sp-maxed" disabled aria-label="已滿級">已滿級</button>'
            : `<button type="button" class="sp-plus" data-skill="${sk.key}" ${canLearn ? '' : 'disabled'} aria-label="升級">＋</button>`}
        </div>`;
    }).join('');
  }
}
