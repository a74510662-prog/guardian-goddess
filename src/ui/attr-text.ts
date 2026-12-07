// 屬性點的顯示（2026-12-07）：裝備頁（角色介面）與關卡內的屬性面板共用同一份文字。
import { ARMOR_K, CDR_CAP, CRIT_CHANCE } from '../core/constants';
import {
  ATTR_CAPS, ATTR_INFO, ATTR_KEYS, ATTR_PER_POINT, RANGED_PHYSICAL_SKILLS, type Attrs,
} from '../core/data/attributes';
import { skillDisplayName } from '../core/data/skill-names';

/** 衍生數值需要的欄位（Hero 與 computeStats 的結果都有） */
export interface AttrView {
  atk: number;
  physAtk: number;
  spellAtk: number;
  rangedAtk: number;
  physDmg: number;
  skillDmg: number;
  atkSpeed: number;
  cdr: number;
  dodge: number;
  evade: number;
  critBonus: number;
  statusResist: number;
  armor: number;
  mdef: number;
  procBonus: number;
}

const pct = (n: number) => `${+(n * 100).toFixed(1)}%`;
const P = ATTR_PER_POINT;

/** 每項屬性每點效果的說明（滑鼠提示用） */
export function attrPerPointText(k: keyof Attrs): string {
  switch (k) {
    case 'str': return `每點：物理攻擊 +${P.str.physAtk}、物理技能傷害 +${pct(P.str.physDmg)}`;
    case 'agi': return `每點：攻擊速度 +${pct(P.agi.atkSpeed)}、閃避率 +${pct(P.agi.dodge)}、技能冷卻 −${pct(P.agi.cdr)}`;
    case 'vit': return `每點：生命上限 +${P.vit.maxHp}、護甲 +${P.vit.armor}、異常抗性 +${pct(P.vit.statusResist)}`;
    case 'int': return `每點：法術攻擊 +${P.int.spellAtk}（治療量也吃）、魔法防禦 +${P.int.mdef}、異常抗性 +${pct(P.int.statusResist)}`;
    case 'dex': return `每點：遠程物理攻擊 +${P.dex.rangedAtk}、技能傷害 +${pct(P.dex.skillDmg)}、技能冷卻 −${pct(P.dex.cdr)}`;
    case 'luk': return `每點：暴擊率 +${pct(P.luk.crit)}、完全迴避率 +${pct(P.luk.evade)}、特殊效果觸發機率 +${pct(P.luk.procBonus)}（相對）`;
  }
}

/** 衍生數值的列：[名稱, 數值, 說明] */
export function derivedRows(v: AttrView): [string, string, string][] {
  const ranged = RANGED_PHYSICAL_SKILLS.map(skillDisplayName).join('、');
  const red = (d: number) => (d > 0 ? `（−${Math.round((1 - ARMOR_K / (ARMOR_K + d)) * 100)}%）` : '');
  return [
    ['物理攻擊', `${v.atk + v.physAtk}`, '物理類型技能用的攻擊力＝攻擊力＋力量加成'],
    ['法術攻擊', `${v.atk + v.spellAtk}`, '法術類型技能用的攻擊力＝攻擊力＋智力加成；祭司的治療暫時也用這個（暫定）'],
    ['遠程物理攻擊', `${v.atk + v.physAtk + v.rangedAtk}`, `遠程物理技能用的攻擊力＝物理攻擊＋靈巧加成（${ranged}）`],
    ['物理技能傷害', pct(v.physDmg), '物理類型技能的傷害加成（含普攻；力量＋裝備詞條）'],
    ['技能傷害', pct(v.skillDmg), '所有技能的傷害加成（含普攻；靈巧）'],
    ['攻擊速度', `+${pct(v.atkSpeed)}`, '普攻攻速加成（敏捷＋裝備詞條）'],
    ['冷卻縮短', pct(v.cdr), `技能冷卻縮短（敏捷、靈巧、裝備、之後的天賦；合計最多 ${Math.round(CDR_CAP * 100)}%）`],
    ['暴擊率', pct(CRIT_CHANCE + v.critBonus), '基礎 20%＋幸運＋裝備詞條'],
    ['閃避率', pct(v.dodge), `躲開敵人的一般攻擊（普攻、投射物）；最高 ${pct(ATTR_CAPS.dodge)}`],
    ['完全迴避率', pct(v.evade), `躲開所有傷害（含 Boss 招式）；最高 ${pct(ATTR_CAPS.evade)}`],
    ['異常抗性', pct(v.statusResist), `縮短身上異常狀態的時間（暈眩、流血）；最高 ${pct(ATTR_CAPS.statusResist)}`],
    ['護甲', `${+v.armor.toFixed(1)}${red(v.armor)}`, `物理防禦：受到的傷害 × ${ARMOR_K} ÷ (${ARMOR_K} + 護甲)`],
    ['魔法防禦', `${+v.mdef.toFixed(1)}${red(v.mdef)}`, '減少敵人法術類型的傷害（公式比照護甲）；目前還沒有敵人使用法術攻擊'],
    ['特殊效果觸發', `+${pct(v.procBonus)}`, '機率觸發效果（含天賦的機率效果，例如靈感、連續翻滾）的機率 ×（1＋這個值）；天賦效果接進戰鬥後生效'],
  ];
}

/** 六項屬性的點數列（唯讀） */
export function attrPointsHtml(a: Attrs): string {
  return ATTR_KEYS.map((k) => `<div class="attr-pt" title="${ATTR_INFO[k].name}：${ATTR_INFO[k].desc}。${attrPerPointText(k)}">
    <span class="attr-abbr">${ATTR_INFO[k].abbr}</span><span class="attr-name">${ATTR_INFO[k].name}</span><b>${a[k]}</b></div>`).join('');
}

/** 衍生數值表（唯讀） */
export function derivedHtml(v: AttrView): string {
  return derivedRows(v).map(([n, val, tip]) => `<div class="attr-dv" title="${tip}"><span>${n}</span><b>${val}</b></div>`).join('');
}
