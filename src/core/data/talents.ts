// 天賦樹資料（2026-12-07，依《天賦草案_火焰法師.md》《天賦草案_騎士團長.md》《天賦草案_弓箭手.md》《天賦草案_祭司.md》，24 棵樹全部暫時定案）。
// 規格：開發指令七之四「天賦」。戰鬥效果在 systems/talent-fx.ts（2026-12-07 起一棵一棵接；24 棵全部已接）。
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
/**
 * 天賦格（2026-12-07 使用者改版）：自己的 6 條路線不用戴，有點就生效（只靠總點數 90 限制）；
 * 天賦格 4 格全部是「借用格」，放其他職業已精通的技能 1～3 路線或共用路線（普攻、絕招不能借）。
 */
export const TALENT_SLOT_COUNT = 4;
/** 第 1～4 格要轉生幾次才解鎖（第 1 格一開始就有） */
export const TALENT_SLOT_UNLOCK_REBIRTHS = [0, 1, 2, 3] as const;
/** 能借的路線 */
export const BORROWABLE_ROUTES: readonly TalentRouteSlot[] = ['skill1', 'skill2', 'skill3', 'common'];
/** 借來的技能固定等級（不用技能點、不能升級、博學多聞也不影響） */
export const BORROW_SKILL_LEVEL = 5;
/** 突破（2026-12-07 使用者定）：轉生 10 次獲得，借用格的副職技能固定等級 5 → 10 */
export const BREAKTHROUGH_REBIRTHS = 10;
export const BORROW_SKILL_LEVEL_BREAKTHROUGH = 10;

/** 依轉生次數，借來的技能固定幾級 */
export function borrowSkillLevel(rebirths: number): number {
  return rebirths >= BREAKTHROUGH_REBIRTHS ? BORROW_SKILL_LEVEL_BREAKTHROUGH : BORROW_SKILL_LEVEL;
}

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
    // 2026-12-07 使用者選 B：取代「靈感」（代號沿用 inspiration，舊存檔的點數直接轉過來）
    ['inspiration', '睿智之思', 3, '轉換', '智力每 10 點，法術傷害每級 +1%'],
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
    ['retaliate', '以牙還牙', 5, '轉換', '舉盾期間被近戰攻擊時，反擊正在攻擊騎士的敵人（不限隻數），每級傷害＝護甲 ×40%（5 級＝護甲 ×2）', tag('taunt', 'physical', 'area')],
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
    ['guardAura', '守護光環', 3, '團隊', '附近隊友（含自己）每級受到的傷害 −3%'],
  ]),
];

// ---------- 弓箭手（2026-12-07 暫時定案，依《天賦草案_弓箭手.md》；普攻樹用第二版） ----------
const ARCHER: TalentTree[] = [
  tree('archer', 'basic', '元素箭矢', 'arrow', [
    ['elemPower', '元素強化', 5, '強度', '所有元素效果的強度每級 +6%'],
    ['elemInfuse', '元素灌注', 5, '增傷', '元素石傷害每級 +10%'],
    ['forgedArrow', '精鍛箭矢', 5, '增傷', '普攻傷害每級 +3%（沒有元素石也有效）'],
    ['elemExtend', '元素延長', 5, '持續', '所有元素效果的持續時間每級 +8%'],
    ['elemPierce', '元素穿透', 5, '穿透', '普攻無視敵人元素抗性每級 4%'],
    ['elemMark', '元素印記', 3, '增傷', '敵人身上每有 1 種元素效果，受到弓箭手普攻傷害每級 +4%'],
    ['multiElem', '多重元素', 3, '增傷', '裝備 2 種以上不同的元素石時，普攻傷害每級 +5%'],
    ['assaultArrow', '強襲箭矢', 3, '增傷', '對身上沒有元素效果的敵人，普攻傷害每級 +6%'],
    ['elemBurst', '元素爆發', 1, '範圍・終極', '帶元素效果的敵人死亡時，把身上的元素效果擴散到周圍 2 公尺的敵人', tag('arrow', 'area')],
    ['stubbornElem', '頑強元素', 3, '強度', '對 Boss 的元素效果強度每級 +10%'],
  ]),
  tree('archer', 'skill1', '鷹眼', 'eagleEye', [
    ['lethal', '致命', 1, '致命', '獲得致命狀態：連續 10 次物理命中沒暴擊（普攻、翻滾的箭、索命箭每次追蹤都算），第 10 次必定暴擊，暴擊傷害 ×1.5；任何暴擊都讓層數歸零'],
    ['keenEye', '銳眼', 5, '暴擊', '暴擊率每級 +2%'],
    ['farSight', '遠望', 5, '射程', '普攻射程每級 +0.3'],
    ['lethalRhythm', '致命節奏', 5, '致命', '致命需要的層數每級 −1（10 → 5）'],
    ['hunterInstinct', '獵人直覺', 5, '暴擊', '對血量（HP）高於生命上限 80% 的敵人，暴擊率每級 +4%'],
    ['lethalStrike', '致命一擊', 5, '暴擊傷害', '致命觸發時的暴擊傷害倍率每級 +0.15（1.5 → 2.25）'],
    ['eagleGaze', '鷹眼凝視', 3, '暴擊', '被弓箭手暴擊的敵人 3 秒內，弓箭手對牠的暴擊率每級 +3%'],
    // 2026-12-07 使用者選 B：取代「鷹之視野」（代號沿用 eagleVision，舊存檔的點數直接轉過來）
    ['eagleVision', '神射之心', 3, '轉換', '靈巧每 10 點，暴擊傷害每級 +2%'],
    ['killerEye', '必殺之眼', 1, '終極', '致命觸發後 1 秒內所有攻擊必定暴擊'],
    ['clairvoyance', '千里眼', 3, '射程', '普攻射程每級 +0.5'],
  ]),
  tree('archer', 'skill2', '藥水狂熱', 'frenzy', [
    ['frenzyBrew', '狂熱藥劑', 5, '攻速', '藥水狂熱的攻速每級再 +8%（本體 60%＋40%＝100%）'],
    ['windBrew', '疾風藥劑', 5, '移動速度', '藥效期間移動速度每級 +4%'],
    ['fierceBrew', '烈性藥劑', 5, '暴擊傷害', '藥效期間暴擊傷害每級 +8%'],
    ['longBrew', '藥效延長', 5, '持續', '持續時間每級 +1 秒（15 → 20）'],
    ['quickMix', '快速調配', 5, '冷卻', '冷卻每級 −1 秒（30 → 25）'],
    ['braveFight', '越戰越勇', 3, '持續', '藥效期間每擊殺 1 隻敵人，持續時間每級 +0.2 秒（每次施放最多延長 5 秒）'],
    ['afterglow', '餘勁', 3, '移動速度', '藥效結束後 3 秒內，移動速度每級 +10%'],
    ['lethalDose', '致死劑量', 3, '暴擊傷害', '藥效期間攻速每 +10%，暴擊傷害每級 +2%'],
    ['brewBurst', '藥效爆發', 1, '終極', '施放藥水狂熱時，翻滾射擊的冷卻立刻重置'],
    ['galeFierce', '疾風烈性', 3, '暴擊傷害', '移動速度每比基礎高 1%，暴擊傷害每級 +0.5%'],
  ]),
  tree('archer', 'skill3', '翻滾射擊', 'tumble', [
    ['multiShot', '多重射擊', 3, '投射物', '箭數每級 +1（3 → 6）'],
    ['swiftRoll', '迅捷翻滾', 5, '冷卻', '冷卻每級 −0.5 秒（8 → 5.5）'],
    ['impactArrow', '衝擊箭', 3, '擊退', '翻滾射擊的箭擊退敵人 1／1.5／2 公尺（Boss 免疫擊退，改成短暫緩速）'],
    ['preciseVolley', '精準連射', 5, '增傷', '翻滾射擊每支箭傷害每級 +8%'],
    ['turnSnipe', '回身狙擊', 5, '暴擊傷害', '翻滾後 2 秒內，普攻暴擊傷害每級 +8%'],
    ['focusFire', '集火', 3, '增傷', '同一次翻滾射擊有多支箭打同一隻敵人時，每多 1 支，該敵人受到的傷害每級 +4%'],
    ['lethalRoll', '致命翻滾', 5, '暴擊傷害', '翻滾射擊的暴擊傷害每級 +10%'],
    ['knockShock', '震退', 3, '暴擊傷害', '被擊退的敵人 2 秒內，受到弓箭手的暴擊傷害每級 +10%'],
    ['arrowStorm', '萬箭齊發', 1, '目標・終極', '翻滾射擊的箭可以穿透，每支最多打 2 隻', tag('tumble', 'target')],
    ['chainRoll', '連續翻滾', 3, '冷卻', '翻滾後每級 10% 機率立刻重置冷卻'],
  ]),
  tree('archer', 'ult', '索命箭', 'deathArrow', [
    ['soulChase', '追魂', 3, '次數', '每支箭追蹤次數每級 +1（3 → 6）'],
    ['elemAwaken', '元素覺醒', 1, '元素', '索命箭期間元素效果恢復觸發'],
    ['huntTime', '獵殺時刻', 5, '持續', '持續時間每級 +2 秒（30 → 40）'],
    ['deathChain', '索命連環', 5, '增傷', '每次追蹤傷害倍率每級 +0.06（0.8 → 1.1）'],
    ['elemCorrode', '元素蝕骨', 5, '強度', '索命箭追蹤命中觸發的元素效果強度每級 +8%'],
    ['relentless', '不死不休', 5, '範圍', '目標死後找下一隻的搜尋範圍每級 +0.6 公尺'],
    ['elemEntangle', '元素纏身', 3, '持續', '每次追蹤命中，目標身上元素效果的持續時間每級 +0.3 秒'],
    ['coldHunter', '冷酷獵手', 5, '冷卻', '冷卻每級 −2.4 秒（60 → 48）'],
    ['endlessHunt', '無盡追獵', 1, '終極', '追蹤的箭每擊殺 1 隻敵人，追蹤次數 +1（每支最多 +3）'],
    ['deathMark', '索命印記', 3, '增傷', '被索命箭打中的敵人 3 秒內，受到弓箭手所有傷害每級 +4%'],
  ]),
  tree('archer', 'common', '開拓者之路', undefined, [
    ['swiftPace', '疾行', 5, '移動速度', '每級移動速度 +3%'],
    ['scavenger', '拾荒者', 5, '掉落率', '每級掉落率 +4%'],
    ['wildWalker', '荒野行者', 5, '移動速度', '在城牆外時，每級移動速度 +4%'],
    ['killDash', '獵殺衝刺', 5, '移動速度', '擊殺敵人後 3 秒內每級移動速度 +4%（再擊殺刷新時間）'],
    ['treasureHunter', '獵寶人', 5, '掉落率', '菁英與野怪據點敵人的掉落率每級再 +6%'],
    ['freeStep', '不羈步伐', 3, '異常抗性', '每級異常抗性 +10%（受到的緩速、暈眩、擊退持續時間縮短）'],
    ['fullLoad', '滿載而歸', 2, '掉落', '每級過關可免費帶回的裝備 +1 件'],
    ['lightRun', '輕裝疾走', 3, '移動速度', '血量（HP）高於生命上限 80% 時，每級移動速度 +4%'],
    ['pioneerWay', '開拓者之道', 1, '終極', '移動速度每比基礎高 1%，掉落率 +0.5%'],
    ['vanguard', '開路先鋒', 3, '團隊', '附近隊友每級移動速度 +3%'],
  ]),
];

// ---------- 祭司・米拉（2026-12-07 暫時定案，依《天賦草案_祭司.md》；數值暫定，實作後再調） ----------
const PRIEST: TalentTree[] = [
  tree('priest', 'basic', '聖光彈', 'holyBolt', [
    ['holyMark', '聖痕', 1, '核心・持續', '聖光彈每打中一隻，給牠 +1 聖痕層數；每層受到的傷害 +3%（全隊任何來源），持續 4 秒（再打中刷新）', tag('holyBolt', 'duration')],
    ['lightPower', '聖光之力', 5, '增傷', '每級普攻傷害 +3%'],
    ['lightShard', '光之碎片', 3, '投射物', '每第 3 發多射 1 顆打別隻，每級 +1 顆', tag('holyBolt', 'projectile')],
    ['markDeepen', '聖痕深化', 5, '增傷', '每級每 1 聖痕層數再 +0.6%（5 級＝每層 +6%）', tag('holyBolt', 'duration')],
    ['swiftChant', '詠唱迅捷', 5, '攻速', '每級普攻攻速 +3%'],
    ['markStack', '聖痕疊層', 4, '增傷', '每級聖痕層數上限 +1（4 級＝最多 5 層＝受到的傷害 +15%～+30%）', tag('holyBolt', 'duration')],
    ['holyWisdom', '神聖智慧', 5, '轉換', '智力每 10 點，每級普攻傷害 +1%（智力 60、5 級＝+30%）'],
    ['boltBounce', '聖光彈跳', 3, '次數', '聖光彈命中後彈到附近 1 隻敵人（傷害 50%、也給聖痕層數），每級 +1 次', tag('holyBolt', 'times')],
    ['judgment', '審判', 1, '終極', '敵人聖痕層數達到上限時，下一發聖光彈引爆：對牠造成普攻傷害 ×3，並治療周圍 3 公尺友方（法術攻擊 ×0.5）；層數不歸零，同一隻每 4 秒最多引爆 1 次', tag('holyBolt', 'area')],
    ['restLight', '安息之光', 3, '治療', '帶聖痕的敵人死亡時，治療周圍 3 公尺友方，每級 法術攻擊 ×10% × 聖痕層數', tag('holyBolt', 'area')],
  ]),
  tree('priest', 'skill1', '聖光束', 'holyBeam', [
    ['lightSpring', '聖光之泉', 5, '治療', '每級治療量 +4%'],
    ['radiance', '光輝擴散', 5, '範圍', '每級半徑 +8%（5 級 7→9.8）'],
    ['purgeLight', '淨光', 5, '增傷', '聖光束同時對範圍內敵人造成聖屬性傷害，每級 法術攻擊 ×0.2', tag('holyBeam', 'spell')],
    ['lingerLight', '持續聖光', 5, '持續', '被治療的友方之後 4 秒每秒再回復，每級 法術攻擊 ×4%', tag('holyBeam', 'duration')],
    ['devotion', '虔誠祈禱', 5, '冷卻', '每級冷卻 −0.3 秒（8→6.5）'],
    ['lightBarrier', '光之屏障', 3, '護盾', '聖光束給友方護盾，每級 法術攻擊 ×0.3，持續 4 秒（給女神只有 2%）', tag('holyBeam', 'duration')],
    ['holyResonance', '神聖共鳴', 5, '轉換', '智力每 10 點，聖光束治療量與傷害每級 +1%'],
    ['lightBrand', '聖光烙印', 3, '聖痕', '被淨光打到的敵人，每級 +1 聖痕層數', tag('holyBeam', 'duration')],
    ['secondBeam', '二度聖光', 1, '波數', '1.5 秒後再放一次（治療量、傷害 50%）', tag('holyBeam', 'wave')],
    ['judgeLight', '審判之光', 3, '取捨', '每級治療量 −15%、淨光傷害 +40%（3 級＝治療 −45%、淨光 ×2.2）'],
  ]),
  tree('priest', 'skill2', '懲戒術', 'smite', [
    ['smitePower', '懲戒之力', 5, '增傷', '每級傷害 +3%'],
    ['wrathArea', '神罰範圍', 5, '範圍', '每級半徑 +8%（5 級 2.8→3.9）'],
    ['awe', '震懾', 1, '控制', '命中僵直 0.2 秒', tag('smite', 'duration')],
    ['beamLink', '聖光聯動', 5, '聯動', '聖光束每 1 級，懲戒術傷害每級 +2.4%（點滿＝聖光束每級 +12%）'],
    ['swiftSmite', '迅捷懲戒', 5, '冷卻', '每級冷卻 −0.2 秒（5→4）'],
    ['markBurst', '聖痕引爆', 3, '聖痕', '打到帶聖痕的敵人，每 1 聖痕層數每級額外造成 法術攻擊 ×4%（3 級 5 層＝×0.6），層數保留'],
    ['wiseVerdict', '睿智裁決', 5, '轉換', '智力每 10 點，懲戒術傷害每級 +1%'],
    ['divineMight', '神威', 3, '持續', '僵直每級 +0.2 秒（最多 0.8 秒）', tag('smite', 'duration')],
    ['doom', '天譴', 1, '聖痕・終極', '被懲戒術打中的敵人，聖痕層數直接疊到上限'],
    ['chainSmite', '連續懲戒', 3, '波數', '0.5 秒後在同一處再落一次（傷害 40%），每級 +1 次', tag('smite', 'wave')],
  ]),
  tree('priest', 'skill3', '治癒之風', 'healWind', [
    ['breeze', '清風', 5, '治療', '每級每跳治療 +4%'],
    ['endless', '連綿', 3, '次數', '每級 +1 跳（5→8）'],
    ['windVerdict', '風之裁決', 3, '取捨', '每級 1 跳改跳到敵人身上，造成 法術攻擊 ×1.0 聖屬性傷害；只有自己一人時，剩下的跳數全部跳敵人', tag('healWind', 'spell')],
    ['lifeFlow', '生命之流', 5, '轉換', '每跳額外治療目標生命上限的 0.6%（5 級＝3%），補坦克特別有效'],
    ['gale', '疾風', 5, '冷卻', '每級冷卻 −0.6 秒（12→9）'],
    ['ceaseless', '源源不絕', 3, '治療', '同一位友方在同一次治癒之風被跳到第 2 次起，每次治療量每級 +10%'],
    ['blessWind', '護佑之風', 5, '減傷', '被跳到的友方 3 秒內，每級受到的傷害 −2%', tag('healWind', 'duration')],
    ['markWind', '聖痕之風', 3, '聖痕', '跳到敵人時，每級給 +1 聖痕層數', tag('healWind', 'duration')],
    ['sweetRain', '甘霖', 1, '範圍・終極', '最後一跳落下時，治療周圍 4 公尺所有友方一次', tag('healWind', 'area')],
    ['storm', '狂風', 3, '範圍', '每跳落點周圍每級 0.5 公尺也一起治療（跳敵人時一起傷害）', tag('healWind', 'area')],
  ]),
  tree('priest', 'ult', '神聖祝福', 'sanctuary', [
    ['graceExtend', '恩典延長', 5, '持續', '每級無敵時間 +0.6 秒（3→6，上限 6 秒）'],
    ['swiftGrace', '迅捷恩典', 5, '冷卻', '每級冷卻 −2.4 秒（60→48）'],
    ['afterglow', '神聖餘輝', 5, '範圍', '祝福結束時光爆，治療周圍 3 公尺友方，並對敵人造成同量聖屬性傷害，每級 法術攻擊 ×0.3', tag('sanctuary', 'area', 'spell')],
    ['guardWings', '守護之翼', 5, '減傷', '祝福期間，目標周圍 3 公尺的其他友方每級受到的傷害 −3%'],
    ['inspire', '神聖激勵', 5, '增益', '祝福期間，目標造成的傷害每級 +4%'],
    ['sanctum', '聖域', 3, '範圍', '守護之翼的範圍每級 +1 公尺', tag('sanctuary', 'area')],
    ['faithPower', '信仰之力', 5, '轉換', '智力每 10 點，神聖祝福冷卻每級 −0.5%（智力 60、5 級＝−15%）'],
    ['burstSpread', '光爆擴散', 3, '範圍', '光爆半徑每級 +1 公尺，打到的敵人每級 +1 聖痕層數', tag('sanctuary', 'area')],
    ['doubleBless', '雙重祝福', 1, '終極', '同時祝福 2 位友方（第 2 位＝範圍內生命比例次低的友方；手動時第 1 位照指定）'],
    ['miracle', '神蹟', 1, '終極', '神聖祝福可以放在倒地的友方身上，立刻復活並補滿血量（HP）；自動施放時倒地的友方最優先'],
  ]),
  tree('priest', 'common', '慈悲之道', undefined, [
    ['lovingHand', '慈愛之手', 5, '治療', '每級治療量 +3%、受到的治療 +3%'],
    ['faith', '信仰', 5, '異常抗性', '每級異常抗性 +4%'],
    ['prayer', '祈禱', 5, '冷卻', '每級冷卻 −2%'],
    ['deepCare', '深切關懷', 5, '治療', '對血量（HP）低於生命上限 50% 的友方，每級治療量 +6%'],
    ['purify', '淨化', 3, '異常抗性', '治療友方時，每級 15% 機率移除目標身上 1 個異常狀態（暈眩、緩速、流血…；機率吃幸運）'],
    ['mercyShield', '慈悲護盾', 3, '護盾', '過量治療的每級 20% 轉成護盾（最多目標生命上限 10%，持續 4 秒）'],
    ['wisdomLight', '智慧之光', 5, '轉換', '智力每 10 點，每級治療量 +1%（智力 60、5 級＝+30%）'],
    ['echoPrayer', '迴響祈禱', 3, '治療', '施放治療技能後，每級 4% 機率再施放一次（治療量 50%；機率吃幸運）'],
    ['bloodlessOath', '不流血之誓', 1, '終極', '被你治療的友方 3 秒內受到的傷害 −10%'],
    ['guardHymn', '守護聖歌', 3, '團隊', '附近隊友每級生命恢復 +（每秒生命上限的 0.2%）'],
  ]),
];

/** 所有天賦樹（四職業 24 棵；還沒設計的職業沒有資料＝天賦頁顯示「天賦設計中」） */
export const TALENT_TREES: TalentTree[] = [...MAGE, ...KNIGHT, ...ARCHER, ...PRIEST];
export const TALENT_TREE_BY_ID: Record<string, TalentTree> = Object.fromEntries(TALENT_TREES.map((t) => [t.id, t]));

/**
 * 已有 GPT 節點圖示的樹（批次019，2026-12-08 接上）：scripts/talent-icons.py 切成
 * public/assets/packs/human/talents/<英雄>_<路線>_<節點代號>.webp。
 * 法師、騎士 12 棵全部有圖；弓箭手、祭司還沒出圖（交圖後在 scripts/talent-icons.py 的 SHEETS 加編號、這裡加樹代號）。
 */
const TALENT_ICON_TREES = new Set([
  'fireMage.basic', 'fireMage.skill1', 'fireMage.skill2', 'fireMage.skill3', 'fireMage.ult', 'fireMage.common',
  'knightLeon.basic', 'knightLeon.skill1', 'knightLeon.skill2', 'knightLeon.skill3', 'knightLeon.ult', 'knightLeon.common',
]);
const ASSET_BASE: string = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
for (const t of TALENT_TREES) {
  if (!TALENT_ICON_TREES.has(t.id)) continue;
  for (const n of t.nodes) n.icon ??= `${ASSET_BASE}assets/packs/human/talents/${t.hero}_${t.slot}_${n.id}.webp`;
}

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
