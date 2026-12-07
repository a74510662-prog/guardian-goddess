// 天賦樹資料（2026-12-07，依《天賦草案_火焰法師.md》《天賦草案_騎士團長.md》，12 棵樹全部暫時定案）。
// 規格：開發指令七之四「天賦」。這一版只有資料＋配點／天賦格／方案，效果還沒接進戰鬥（fx 是預留欄位）。
// 規則層：不可 import three 或 DOM。
import type { HeroKind, SkillTag } from '../types';

// ---------- 可調整的常數（之後改數字改這裡就好） ----------
/** 排數門檻：第 1～4 排要在該路線「上面幾排」已投入幾點（暫定 0／5／10／20，各職業統一） */
export const TALENT_ROW_GATES = [0, 5, 10, 20] as const;
/** 精通門檻：技能 1～3 路線 30 點、共用路線 20 點；普攻、絕招不能精通（null） */
export const TALENT_MASTERY: Record<TalentRouteSlot, number | null> = {
  basic: null, skill1: 30, skill2: 30, skill3: 30, ult: null, common: 20,
};
/** 可用天賦點數總上限 */
export const TALENT_POINT_CAP = 90;
/** 每個角色的天賦方案組數 */
export const TALENT_PRESETS = 5;
/** 天賦格 4 格：本職 2、副職專精 1、共用 1（＝操作台的天賦 2×2） */
export const TALENT_SLOT_KINDS = ['own', 'own', 'offjob', 'common'] as const;
export type TalentSlotKind = (typeof TALENT_SLOT_KINDS)[number];
export const TALENT_SLOT_NAMES: Record<TalentSlotKind, string> = { own: '本職', offjob: '副職專精', common: '共用' };
/** 這一版還沒開放的天賦格種類（副職專精格，2026-12-07 先上鎖） */
export const TALENT_SLOT_LOCKED: Partial<Record<TalentSlotKind, string>> = { offjob: '之後開放' };

/** 6 條路線 */
export type TalentRouteSlot = 'basic' | 'skill1' | 'skill2' | 'skill3' | 'ult' | 'common';
export const ROUTE_SLOTS: TalentRouteSlot[] = ['basic', 'skill1', 'skill2', 'skill3', 'ult', 'common'];
export const ROUTE_SLOT_NAMES: Record<TalentRouteSlot, string> = {
  basic: '普攻', skill1: '技能 1', skill2: '技能 2', skill3: '技能 3', ult: '絕招', common: '共用',
};

export interface TalentNode {
  /** 樹內唯一代號（存檔用，不要改名） */
  id: string;
  name: string;
  /** 欄 0～2、排 0～3 */
  col: number;
  row: number;
  /** 最高級數 */
  max: number;
  /** 前置節點（要點滿才能點這個） */
  req?: string;
  /** 草案括號裡的類型（增傷、暴擊、範圍…），顯示用 */
  kind: string;
  /** 效果說明（照草案） */
  desc: string;
  /** 第 4 排終極節點 */
  ultimate?: boolean;
  /** 預留：效果參數（下一階段接戰鬥時填，例如 { dmgPerLv: 0.03 }） */
  fx?: Record<string, number | number[]>;
  /** 預留：點了之後技能多出的標籤（技能標籤總表登記的；這一版不套用） */
  addTags?: { skill: string; tags: SkillTag[] }[];
  /** 預留：之後換成 GPT 節點圖示（批次019）的圖片網址；沒有就用程式替代圖 */
  icon?: string;
}

export interface TalentTree {
  /** 例：fireMage.basic */
  id: string;
  hero: HeroKind;
  slot: TalentRouteSlot;
  /** 路線名稱（技能名或共用路線名） */
  name: string;
  /** 對應的技能代號（共用路線沒有） */
  skill?: string;
  nodes: TalentNode[];
}

// ---------- 建樹小工具 ----------
/**
 * 樹的固定版面（2026-12-06 使用者手繪概念圖，各職業統一）：
 *   第 1 欄 1→2 排、3→4 排；第 2 欄 1→2 排、第 3 排獨立；第 3 欄 1→3 排、第 4 排獨立。
 * 草案的節點順序：第1排 3 個、第2排 2 個（第 1、2 欄）、第3排 3 個、第4排 2 個（第 1、3 欄）。
 */
const LAYOUT: { col: number; row: number; req?: number }[] = [
  { col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 },
  { col: 0, row: 1, req: 0 }, { col: 1, row: 1, req: 1 },
  { col: 0, row: 2 }, { col: 1, row: 2 }, { col: 2, row: 2, req: 2 },
  { col: 0, row: 3, req: 5 }, { col: 2, row: 3 },
];

type NodeSpec = [id: string, name: string, max: number, kind: string, desc: string, extra?: Partial<TalentNode>];

function tree(hero: HeroKind, slot: TalentRouteSlot, name: string, skill: string | undefined, specs: NodeSpec[]): TalentTree {
  if (specs.length !== LAYOUT.length) throw new Error(`天賦樹 ${hero}.${slot} 節點數不是 ${LAYOUT.length}`);
  const nodes = specs.map(([id, nm, max, kind, desc, extra], i): TalentNode => {
    const pos = LAYOUT[i];
    return {
      id, name: nm, col: pos.col, row: pos.row, max, kind, desc,
      ...(pos.req !== undefined ? { req: specs[pos.req][0] } : {}),
      ...(pos.row === 3 ? { ultimate: true } : {}),
      ...extra,
    };
  });
  return { id: `${hero}.${slot}`, hero, slot, name, skill, nodes };
}

const tag = (skill: string, ...tags: SkillTag[]) => ({ addTags: [{ skill, tags }] });

// ---------- 火焰法師（2026-12-06 暫時定案） ----------
const MAGE: TalentTree[] = [
  tree('fireMage', 'basic', '火球術', 'fireball', [
    ['ignite', '點燃', 1, '持續', '火球命中讓敵人燃燒（燃燒持續 3 秒、每秒攻擊力 10%，重複命中刷新時間）', tag('fireball', 'duration')],
    ['searing', '熾熱', 5, '增傷', '火球傷害每級 +3%'],
    ['burst', '爆裂', 5, '範圍', '濺射範圍每級 +10%'],
    ['deepBurn', '深度燃燒', 5, '增傷', '燃燒傷害每級 +10%（強化法師所有來源的燃燒）', tag('fireball', 'duration')],
    ['sharpFlame', '銳利火焰', 5, '暴擊', '火球暴擊率每級 +2%'],
    ['burnStack', '燃燒疊層', 4, '增傷', '燃燒可疊層，每級最多多疊 1 層', tag('fireball', 'duration')],
    ['chainBall', '連珠火球', 3, '投射物', '每第 3 發多射 1 顆打別隻，每級 +1 顆', tag('fireball', 'projectile')],
    ['splashIgnite', '濺射點燃', 1, '範圍', '被濺射到的敵人也燃燒'],
    ['wildfire', '野火', 3, '範圍', '燃燒中的敵人死亡時爆炸，把燃燒傳給周圍；每級爆炸範圍＋傷害提高'],
    ['longBurn', '長燃', 5, '持續', '燃燒時間每級 +0.6 秒', tag('fireball', 'duration')],
  ]),
  tree('fireMage', 'skill1', '火焰箭', 'fireArrow', [
    ['hotTip', '灼熱箭頭', 5, '增傷', '每級傷害 +3%'],
    ['precise', '精準', 5, '暴擊', '每級暴擊率 +2%'],
    ['burst', '爆裂', 5, '範圍', '每支落地炸一小圈（該支傷害 30%），每級半徑 +0.3（5 級＝1.5）', tag('fireArrow', 'area')],
    ['chaseBurn', '燃燒追擊', 5, '增傷', '打燃燒中的敵人每級傷害 +4%'],
    ['deadlyFlame', '致命火焰', 5, '暴擊', '每級暴擊傷害 +10%（5 級 ×1.5→×2.0）'],
    ['multiArrow', '多重火箭', 3, '投射物', '每級多 1 支'],
    ['scorch', '焦土', 5, '持續', '落點留下燃燒地面，每級 +0.5 秒；焦土造成的燃燒算法師燃燒（受普攻樹強化）', tag('fireArrow', 'duration')],
    ['shock', '震波', 3, '範圍', '爆裂的小圈也擊退＋僵直，每級僵直 +0.1 秒'],
    ['secondVolley', '第二輪', 1, '波數', '1 秒後再落一輪，傷害 50%', tag('fireArrow', 'wave')],
    ['meteor', '流星', 3, '增傷', '點了之後每一支都變成流星，每級傷害 +20%，且每支都必定有爆裂範圍（沒點爆裂時基礎半徑 1.2）', tag('fireArrow', 'area')],
  ]),
  tree('fireMage', 'skill2', '火風暴', 'fireStorm', [
    ['stormPower', '風暴之力', 5, '增傷', '每級傷害 +3%'],
    ['longStorm', '長燃旋風', 5, '持續', '每級持續 +0.4 秒'],
    ['scorchWind', '灼風', 5, '暴擊', '每級暴擊率 +2%'],
    ['flameVortex', '烈焰漩渦', 5, '增傷', '打燃燒中的敵人每級傷害 +4%'],
    ['kindle', '引火', 1, '持續', '被風暴碰到的敵人燃燒'],
    ['twinStorm', '雙子風暴', 2, '投射物', '每級多 1 道風暴'],
    ['expand', '擴大', 5, '範圍', '每級半徑 +8%'],
    ['blazeHeart', '熾焰之心', 3, '增傷', '風暴裡的敵人受到全隊任何來源的傷害每級 +5%'],
    ['infernoVortex', '炎獄漩渦', 3, '控制', '風暴把周圍敵人往中心吸，並讓風暴內敵人緩速；每級吸力 50／75／100%（原本 1.6）、緩速 15／22／30%'],
    ['tornado', '火焰龍捲', 3, '範圍', '風暴越久越大，每級每秒半徑 +4%'],
  ]),
  tree('fireMage', 'skill3', '烈焰新星', 'fireNova', [
    ['blast', '爆炎', 5, '增傷', '每級傷害 +3%'],
    ['spread', '擴散', 5, '範圍', '每級半徑 +0.2（5 級 5.5→6.5）'],
    ['searPain', '灼痛', 5, '暴擊', '每級暴擊率 +2%'],
    ['detonate', '引爆', 5, '增傷', '打燃燒中的敵人每級傷害 +6%'],
    ['ringOfFire', '點火之環', 1, '燃燒', '被打中的敵人燃燒', tag('fireNova', 'duration')],
    ['secondBurst', '二段爆發', 3, '波數', '0.6 秒後再爆一次，傷害每級 30／40／50%'],
    ['ripple', '烈焰漣漪', 5, '範圍', '第二波起每波比上一波大，每級半徑 +5%'],
    ['shockwave', '衝擊波', 3, '範圍', '被擊退的敵人撞到別隻時兩隻都受傷，每級 30% 傷害'],
    ['tripleBurst', '三連爆', 1, '波數', '再多爆第三波'],
    ['aftershock', '餘震', 3, '波數', '爆完後 2 秒內地面再震出小波，每級 +1 次（每次攻擊力 ×0.3，有擊退）'],
  ]),
  tree('fireMage', 'ult', '火鳳凰', 'phoenix', [
    ['bloodline', '鳳凰血脈', 5, '召喚物', '每級鳳凰生命上限 +10%（法師生命上限的 60%→90%）'],
    ['undyingEgg', '不滅之卵', 5, '重生', '每級蛋的生命上限 +10%（鳳凰的 50%→100%）'],
    ['flameBreath', '烈焰吐息', 5, '增傷', '每級吐息傷害 +3%'],
    ['longevity', '長壽', 5, '持續', '每級持續 +1 秒（15→20）'],
    ['quickHatch', '速孵', 3, '重生', '每級孵化 −0.5 秒（5→3.5）'],
    ['blazeFeather', '熾羽', 3, '召喚物', '每級鳳凰受到的傷害 −10%'],
    ['rebirthBlast', '浴火爆炸', 5, '範圍', '破殼爆炸每級半徑 +0.2、傷害 +15%', tag('phoenix', 'area')],
    ['burnBreath', '焚燒吐息', 1, '燃燒', '被吐息打到的敵人燃燒'],
    ['twinPhoenix', '雙鳳', 1, '召喚物', '每次召喚 2 隻；可和裝備「召喚物 +1」疊加'],
    ['fourthBreath', '第四道', 2, '次數', '每級吐息 +1 道（3→5）', tag('phoenix', 'times')],
  ]),
  tree('fireMage', 'common', '學者之道', undefined, [
    ['tome', '學院典籍', 5, '經驗', '每級經驗 +2%'],
    ['fireAffinity', '火焰親和', 5, '增傷', '每級火系傷害 +3%'],
    ['meditate', '冥想', 5, '冷卻', '每級冷卻 −2%'],
    ['insight', '元素洞察', 5, '暴擊', '每級暴擊率 +1.5%'],
    ['refined', '精煉詠唱', 5, '暴擊', '每級暴擊傷害 +6%'],
    ['weakness', '弱點解析', 3, '增傷', '每級無視敵人 7% 抗性'],
    ['resonance', '元素共振', 5, '持續', '每級所有技能持續 +4%'],
    ['inspiration', '靈感', 3, '冷卻', '每級 3% 機率施放技能後冷卻立刻轉好'],
    ['erudite', '博學多聞', 1, '技能等級', '所有技能等級 +1（關卡內技能等級）'],
    ['attune', '順應元素', 3, '範圍', '每級所有技能範圍 +4%'],
  ]),
];

// ---------- 騎士團長（2026-12-07 暫時定案） ----------
const KNIGHT: TalentTree[] = [
  tree('knightLeon', 'basic', '聖劍橫斬', 'slash', [
    ['armorBreak', '破防', 1, '核心', '普攻每打中一隻，給牠 +1 破防層數；每層護甲 −8%，持續 4 秒（再打中刷新）', tag('slash', 'duration')],
    ['holyEdge', '聖劍鋒芒', 5, '增傷', '每級普攻傷害 +3%'],
    ['sweep', '橫掃', 3, '目標', '每級普攻多打 1 隻'],
    ['shatter', '碎甲', 5, '增傷', '每級讓每 1 破防層數多削 1% 護甲（5 級＝每層 −13%）', tag('slash', 'duration')],
    ['swordMomentum', '劍勢', 5, '攻速', '每級普攻攻速 +3%'],
    ['breakStack', '破防疊層', 4, '增傷', '每級破防層數上限 +1（4 級＝最多 5 層＝護甲 −40%～−65%）', tag('slash', 'duration')],
    ['heavyBlow', '沉重一擊', 3, '增傷', '每級重擊傷害 +15%；重擊打中時給 +2 破防層數（一般揮砍 +1）'],
    ['seeThrough', '看破', 5, '暴擊', '打破防中的敵人，每級暴擊率 +2%'],
    ['crush', '粉碎', 1, '終極', '敵人的破防層數達到上限（5 層）時，護甲直接歸零，且受到的傷害 +15%'],
    ['breakFormation', '破陣', 3, '範圍', '破防中的敵人死亡時，周圍 2 公尺的敵人 +1 破防層數；每級範圍 +0.5 公尺'],
  ]),
  tree('knightLeon', 'skill1', '堅守之盾', 'taunt', [
    ['taunt', '嘲諷', 1, '嘲諷', '舉盾時嘲諷 6.5 公尺內的敵人，嘲諷時間＝舉盾時間'],
    ['shieldGuard', '盾衛', 5, '減傷', '每級舉盾減傷 +2%（上限 70%）'],
    ['enduring', '持久', 5, '持續', '每級舉盾時間 +0.3 秒（嘲諷時間跟著變長）'],
    ['roar', '怒吼', 3, '範圍', '每級嘲諷範圍 +1 公尺', tag('taunt', 'area')],
    ['ironWall', '鐵壁', 5, '護甲', '每級舉盾期間護甲 +8%'],
    ['retaliate', '以牙還牙', 5, '轉換', '舉盾期間被近戰攻擊時反擊，每級傷害＝護甲 ×40%（5 級＝護甲 ×2）', tag('taunt', 'physical', 'area')],
    ['toughHeart', '堅韌之心', 5, '生命恢復', '舉盾期間每級每秒恢復生命上限的 0.4%'],
    ['shieldQuake', '盾震', 3, '轉換', '舉盾瞬間震擊周圍 3 公尺，每級傷害＝生命上限 ×2%', tag('taunt', 'physical', 'area')],
    ['immovable', '不動如山', 1, '轉換・終極', '舉盾期間受到的傷害累積 30%，盾放下時對周圍 3 公尺爆發', tag('taunt', 'physical', 'area')],
    ['guardianWrath', '守護者之怒', 3, '轉換', '盾放下後，下一次飛盾或衝鋒的傷害每級額外加上生命上限 ×3%（效果留到下一次飛盾或衝鋒用掉為止）'],
  ]),
  tree('knightLeon', 'skill2', '飛盾投擲', 'shieldThrow', [
    ['steelRim', '精鋼盾緣', 5, '轉換', '每級每次命中額外加上護甲 ×10% 的傷害'],
    ['concuss', '震盪', 1, '控制', '去程擊退＋僵直 0.5 秒'],
    ['multiShield', '多重飛盾', 3, '投射物', '每級多丟 1 面盾（左右各偏 20°）'],
    ['heavyShield', '重盾', 5, '暴擊', '每級暴擊率 +2%'],
    ['stun', '暈眩', 3, '持續', '每級僵直 +0.2 秒'],
    ['steelWeight', '鋼鐵重量', 5, '轉換', '每級每次命中額外加上護甲 ×30% 的傷害'],
    ['armorSmash', '破甲重擊', 5, '轉換', '打破防中的敵人，每 1 破防層數、每級再加上護甲 ×2% 的傷害（5 級、5 層＝護甲 ×50%）'],
    ['ricochet', '彈射', 3, '投射物', '盾牌飛回來時，每級多彈向附近 1 隻敵人'],
    ['shieldSoul', '重盾之魂', 1, '轉換・終極', '護甲每 10 點，路線寬度 +5%，最多 2 倍（7.2 公尺）', tag('shieldThrow', 'area')],
    ['wallEcho', '鐵壁迴響', 5, '護甲', '盾回到手上時，每級護甲 +3%，持續 4 秒'],
  ]),
  tree('knightLeon', 'skill3', '盾牌衝鋒', 'shieldCharge', [
    ['ram', '衝撞', 1, '控制', '路線上的敵人往兩側撞開', tag('shieldCharge', 'duration')],
    ['rush', '猛衝', 5, '轉換', '每級路線與落地傷害額外加上生命上限 ×0.5%'],
    ['quake', '震地', 5, '範圍', '每級落地半徑 +8%'],
    ['landStun', '落地暈眩', 3, '持續', '落地暈眩 0.7／1.4／2 秒', tag('shieldCharge', 'duration')],
    ['gallop', '疾馳', 5, '冷卻', '每級冷卻 −4%'],
    ['giantRam', '巨體衝撞', 5, '轉換', '每級路線傷害額外加上生命上限 ×2%'],
    ['heavyLanding', '重量落地', 5, '轉換', '每級落地傷害額外加上生命上限 ×3%'],
    ['aftershock', '餘震', 3, '次數', '落地 0.5 秒後再震一次（傷害 50%），每級多 1 次', tag('shieldCharge', 'times')],
    ['mountainFall', '泰山壓頂', 1, '轉換・終極', '生命上限每 500，落地半徑 +10%，最多 2 倍'],
    ['shieldFormation', '盾陣', 3, '減傷', '落地後 3 秒內每級受到的傷害 −6%'],
  ]),
  tree('knightLeon', 'ult', '旋風迴旋斬', 'whirlwind', [
    ['whirlEdge', '旋鋒', 5, '增傷', '每級旋風傷害 +4%'],
    ['longSpin', '長旋', 5, '持續', '每級旋轉 +0.3 秒'],
    ['hurricane', '颶風', 5, '範圍', '每級旋轉半徑 +6%'],
    ['breakSpin', '破防旋斬', 3, '破防', '旋風命中也給破防層數：1 級每 3 下 +1 層、2 級每 2 下、3 級每下', tag('whirlwind', 'duration')],
    ['quickSpin', '急旋', 5, '冷卻', '每級冷卻 −4%'],
    ['steelWhirl', '鋼鐵旋風', 5, '轉換', '旋轉期間每級犧牲 10% 護甲；每犧牲 1% 護甲，旋風傷害 +1%（只加旋風）'],
    ['fleshWhirl', '血肉旋風', 5, '轉換', '每級每下額外加上生命上限 ×0.4%'],
    ['focusSpin', '凝聚旋斬', 3, '增傷', '每級旋轉半徑 −10%、旋風傷害 +15%（先點滿颶風才能點）'],
    ['undyingWhirl', '不滅旋風', 1, '終極', '旋轉期間受到的傷害 −30%，且不會被暈眩或擊退（霸體）'],
    ['finalWave', '終結劍氣', 3, '次數', '旋轉結束時放出劍氣衝擊波（半徑 5 公尺，×2），每級多 1 道'],
  ]),
  tree('knightLeon', 'common', '騎士之誓', undefined, [
    ['ironBody', '鋼鐵之軀', 5, '生命上限', '每級生命上限 +4%'],
    ['steadfast', '堅毅', 5, '減傷', '每級受到的傷害 −2%'],
    ['unyielding', '不屈意志', 5, '生命恢復', '每級生命恢復 +（每秒生命上限的 0.2%）'],
    ['heavyArmor', '厚重鎧甲', 5, '減傷', '每級護甲 +6%'],
    ['shieldWall', '盾牆', 5, '持續', '每級所有減傷效果的持續時間 +6%（例：堅守之盾）'],
    ['lifeSpring', '生命湧泉', 3, '生命恢復', '血量（HP）低於生命上限 35% 時，每級生命恢復 +30%'],
    ['perseverance', '堅忍不拔', 5, '減傷', '血量（HP）低於生命上限 30% 時，每級受到的傷害再 −3%'],
    ['fieldCare', '戰地療護', 3, '生命恢復', '每級受到的治療 +8%（祭司、女神、溫泉都算）'],
    ['neverFall', '不倒誓言', 1, '終極', '受到致命傷害時保留 1 點血量（HP）並無敵 2 秒，冷卻 90 秒'],
    ['guardAura', '守護光環', 3, '團隊', '附近隊友每級受到的傷害 −3%'],
  ]),
];

/** 所有天賦樹（祭司、弓箭手還沒設計：沒有資料＝天賦頁顯示「天賦設計中」） */
export const TALENT_TREES: TalentTree[] = [...MAGE, ...KNIGHT];
export const TALENT_TREE_BY_ID: Record<string, TalentTree> = Object.fromEntries(TALENT_TREES.map((t) => [t.id, t]));

/** 角色的 6 棵樹（依路線順序）；還沒設計回傳空陣列 */
export function heroTrees(hero: HeroKind): TalentTree[] {
  return ROUTE_SLOTS.map((s) => TALENT_TREE_BY_ID[`${hero}.${s}`]).filter(Boolean);
}

export function heroHasTalents(hero: HeroKind): boolean {
  return heroTrees(hero).length > 0;
}

/** 一棵樹全部點滿要幾點 */
export function treeMaxPoints(t: TalentTree): number {
  return t.nodes.reduce((s, n) => s + n.max, 0);
}
