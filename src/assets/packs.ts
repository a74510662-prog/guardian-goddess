// 各種族的素材模組包：每族一個資料夾 public/assets/packs/<種族>/，裡面分成
//   heroes/     可操作英雄的全身圖（朝右、去背）
//   portraits/  英雄頭像（正方形）
//   skills/     技能圖示（正方形）
//   talents/    天賦節點圖示（正方形，<英雄>_<路線>_<節點代號>.webp；scripts/talent-icons.py 從批次019 切，talents.ts 自動帶網址）
//   monsters/   這一族當敵人時的怪物圖（朝右、去背）
//   guardian/   這一族要守護的活體守護神
//   npcs/       這一族關卡裡的商人等 NPC
// 這份清單是唯一來源：素材清單（manifest.ts）和各資料夾的 README 都從這裡產生／對照。
// status：done＝已有替代圖可用；planned＝規劃中、還沒有圖。

export type RaceId = 'human' | 'elf' | 'orc' | 'undead' | 'elemental' | 'naga';
export type Role = '坦' | '補' | '打';
export type Status = 'done' | 'planned';

export interface PackEntry {
  /** 檔名（不含資料夾），放在對應子資料夾裡 */
  file: string;
  name: string;
  status: Status;
  note?: string;
}

export interface HeroEntry extends PackEntry {
  role: Role;
}

export interface RacePack {
  id: RaceId;
  name: string;
  chapter: number;
  heroes: HeroEntry[];
  guardian: PackEntry;
  monsters: PackEntry[];
  npcs: PackEntry[];
}

export const RACE_PACKS: RacePack[] = [
  {
    id: 'human', name: '人類', chapter: 1,
    heroes: [
      { file: 'knight_leon_idle.webp', name: '騎士團長・雷歐恩', role: '坦', status: 'done', note: 'AI 畫圖（GPT）；正面待機 6 格＝批次031 HUM-H02-A9（scripts/batch029-031.py，縮圖 knight_leon_thumb.webp；舊單張 knight_leon.webp 留作備用）；舉盾動作 knight_leon_shield.webp（4 格）；技能：聖劍橫斬、堅守之盾、飛盾投擲、盾牌衝鋒、大招旋風迴旋斬' },
      { file: 'priest_idle.webp', name: '祭司・米拉', role: '補', status: 'done', note: 'AI 畫圖（GPT）批次015 HUM-H04-A1～A3，scripts/priest-sheets.sh 切成 priest_{walk,attack,cast,ult,death,back_walk,back_idle}.webp；正面待機 6 格 priest_idle.webp＝批次031 HUM-H04-A4（scripts/batch029-031.py；舊 4 格改名 priest_idle_old4.webp）；選角縮圖 priest_thumb.webp＝待機第 1 格；立繪 HUM-H04 去背成頭像 portraits/priest.webp（2026-12-07 替代圖 priest.svg 下架）。技能圖示與特效：批次017 HUM-S17～S22（2026-12-07），scripts/skill-sheet-priest.py 切成 skills/{priest_bolt,holy_beam,smite,heal_wind,sanctuary}_icon.webp 與 fx_priest_bolt*／fx_holy_beam_*／fx_smite_*／fx_heal_wind_*／fx_sanctuary_*.webp（5 個 svg 替代圖下架）。技能：聖光彈｜聖光束、懲戒術、治癒之風｜神聖祝福' },
      { file: 'fire_mage.svg', name: '火焰法師・艾琳', role: '打', status: 'done' },
      { file: 'fire_mage_idle.webp', name: '火焰法師・艾琳（手繪插畫，預設）', role: '打', status: 'done', note: 'AI 畫圖（GPT），已去背對齊；正面待機 6 格＝批次031 HUM-H01-A6（scripts/batch029-031.py，縮圖 fire_mage_thumb.webp；舊單張 fire_mage_painted.webp 留作備用）；技能特效與圖示在 skills/（scripts/skill-sheet-mage.py 切）' },
      { file: 'fire_mage_flame.webp', name: '火焰法師・艾琳（3D 火焰外觀）', role: '打', status: 'done', note: 'Blender 渲染：tools/blender/models/mage.py' },
      { file: 'fire_mage_arcane.webp', name: '火焰法師・艾琳（3D 秘法外觀）', role: '打', status: 'done', note: 'Blender 渲染：tools/blender/models/mage.py' },
      { file: 'archer.webp', name: '弓箭手', role: '打', status: 'done', note: 'AI 畫圖（GPT），定稿圖/英雄/弓箭手/archer_{walk,draw_attack,death}.png（黑底 6 格）經 scripts/action-sheet.py 切成 archer*.webp；正面待機 6 格 archer_idle.webp＝批次031 HUM-H03-A3（scripts/batch029-031.py；舊 4 格改名 archer_idle_old4.webp），縮圖 archer_thumb.webp＝第 1 格。技能：元素箭矢｜鷹眼、藥水狂熱、翻滾射擊｜索命箭' },
    ],
    guardian: { file: 'radiance_goddess_idle.webp', name: '光輝女神的化身', status: 'done', note: 'AI 畫圖（GPT）：待機＋施法（_cast）各 4 格；舊的 radiance_goddess.svg 留作備用' },
    monsters: [
      { file: 'lumberjack.svg', name: '人類伐木軍', status: 'planned', note: '第 2 章敵人' },
      { file: 'settler.svg', name: '人類拓荒軍', status: 'planned', note: '第 3 章敵人' },
      { file: 'holy_knight.svg', name: '聖騎士團', status: 'planned', note: '第 4 章敵人' },
      { file: 'navy_sailor.svg', name: '人類艦隊水兵', status: 'planned', note: '第 6 章敵人' },
    ],
    npcs: [
      { file: 'npc_item.svg', name: '道具商人', status: 'done' },
      { file: 'npc_weapon.svg', name: '武器鍛造師', status: 'done' },
      { file: 'npc_armor.svg', name: '防具商人', status: 'done' },
      { file: 'npc_accessory.svg', name: '飾品商人', status: 'done' },
    ],
  },
  {
    id: 'elf', name: '妖精', chapter: 2,
    heroes: [
      { file: 'treant_guard.svg', name: '樹人守衛', role: '坦', status: 'planned', note: '技能未設計' },
      { file: 'druid.svg', name: '德魯伊', role: '補', status: 'planned' },
      { file: 'ranger.svg', name: '遊俠', role: '打', status: 'planned' },
      { file: 'blade_dancer.svg', name: '劍舞者', role: '打', status: 'planned' },
    ],
    guardian: { file: 'forest_mother.svg', name: '森林母神的樹靈化身', status: 'planned' },
    monsters: [
      { file: 'elf_archer.svg', name: '妖精弓手', status: 'planned' },
    ],
    npcs: [],
  },
  {
    id: 'orc', name: '獸人族', chapter: 3,
    heroes: [
      { file: 'iron_chief.svg', name: '鐵皮酋長', role: '坦', status: 'planned', note: '技能未設計' },
      { file: 'shaman.svg', name: '薩滿', role: '補', status: 'planned' },
      { file: 'berserker.svg', name: '狂戰士', role: '打', status: 'planned' },
      { file: 'beastmaster.svg', name: '馴獸師', role: '打', status: 'planned' },
    ],
    guardian: { file: 'ancestor_spirit.svg', name: '先祖之魂的巨靈化身', status: 'planned' },
    monsters: [
      { file: 'orc_grunt_idle.webp', name: '獸人戰士', status: 'done', note: '第 1 章敵人；AI 畫圖：待機／走路（_walk）／攻擊（_attack）各 4 格；倒地（_death）4 格＝批次027 ORC-M01-A2 第 1 列（scripts/batch026-027.py）' },
      { file: 'orc_axe_idle.webp', name: '獸人投斧手', status: 'done', note: '第 1 章敵人；AI 畫圖：待機／走路（_walk）／攻擊（_attack）各 4 格；倒地（_death）4 格＝批次027 ORC-M01-A2 第 2 列' },
      { file: 'throw_axe.webp', name: '投擲斧（投射物）', status: 'done', note: 'AI 畫圖：批次026 ORC-S04 洋紅去背（scripts/batch026-027.py），旋轉由程式做；舊 throw_axe.svg 已下架' },
      { file: 'orc_shaman_idle.webp', name: '祖靈薩滿（第 10 波 Boss，放 heroes/）', status: 'done', note: 'AI 畫圖（GPT）批次029 ORC-H02-A1～A4，scripts/batch029-031.py 切成 orc_shaman_{idle,walk,attack,tide,link,totem,revive,death,back_walk,back_idle}.webp' },
      { file: 'orc_hexer_idle.webp', name: '咒幻師（第 15 波 Boss，放 heroes/）', status: 'done', note: 'AI 畫圖（GPT）批次029 ORC-H03-A1～A3 → orc_hexer_{idle,walk,attack,frenzy,shift,death,back_walk,back_idle}.webp；夜影狼 ORC-H03-W1-A1～A2 → orc_wolf_{idle,run,claw,death,back_run,back_idle}.webp（scripts/batch029-031.py）' },
      { file: 'orc_blood_totem.webp', name: '血魄圖騰・敵人版（放 heroes/）', status: 'done', note: '暫代：ORC-H02 法杖頂面具＋程式畫木樁、染血紅；之後請霓虹出圖' },
    ],
    npcs: [],
  },
  {
    id: 'undead', name: '不死族', chapter: 4,
    heroes: [
      { file: 'death_knight.svg', name: '死亡騎士', role: '坦', status: 'planned' },
      { file: 'soul_ferryman.svg', name: '靈魂引渡者', role: '補', status: 'planned', note: '技能未設計' },
      { file: 'necromancer.svg', name: '亡靈法師', role: '打', status: 'planned' },
      { file: 'wraith.svg', name: '怨靈', role: '打', status: 'planned' },
    ],
    guardian: { file: 'moon_goddess.svg', name: '冥月女神的化身', status: 'planned' },
    monsters: [
      { file: 'skeleton.svg', name: '骷髏兵', status: 'planned', note: '第 2、5 章敵人' },
      { file: 'ghoul.svg', name: '食屍鬼', status: 'planned' },
    ],
    npcs: [],
  },
  {
    id: 'elemental', name: '元素精靈', chapter: 5,
    heroes: [
      { file: 'earth_spirit.svg', name: '土元素', role: '坦', status: 'planned' },
      { file: 'water_spirit.svg', name: '水元素', role: '補', status: 'planned' },
      { file: 'fire_spirit.svg', name: '火元素', role: '打', status: 'planned' },
      { file: 'wind_spirit.svg', name: '風元素', role: '打', status: 'planned' },
    ],
    guardian: { file: 'earth_will.svg', name: '大地意志（女神本體）', status: 'planned' },
    monsters: [
      { file: 'earth_elemental_idle.webp', name: '土元素（敵人）', status: 'done', note: '第 1 章敵人；AI 畫圖：待機／走路（_walk）／攻擊（_attack）各 4 格；崩解倒地（_death）4 格＝批次027 ORC-M01-A2 第 3 列（scripts/batch026-027.py）' },
      { file: 'wind_elemental.svg', name: '風元素（敵人）', status: 'planned', note: '第 3 章敵人' },
      { file: 'fire_elemental.svg', name: '火元素（敵人）', status: 'planned', note: '第 4 章敵人' },
    ],
    npcs: [],
  },
  {
    id: 'naga', name: '海妖', chapter: 6,
    heroes: [
      { file: 'tide_warrior.svg', name: '潮汐戰士', role: '坦', status: 'planned' },
      { file: 'siren.svg', name: '歌姬', role: '補', status: 'planned' },
      { file: 'abyss_hunter.svg', name: '深淵獵手', role: '打', status: 'planned' },
      { file: 'eel_sorcerer.svg', name: '雷鰻術士', role: '打', status: 'planned', note: '技能未設計' },
    ],
    guardian: { file: 'deep_mother.svg', name: '深海之母的化身', status: 'planned' },
    monsters: [
      { file: 'mutant_beast.svg', name: '變異海獸', status: 'planned', note: '第 6 章敵人' },
    ],
    npcs: [],
  },
];

const base = import.meta.env?.BASE_URL ?? '/';

/** 模組包裡某個檔案的網址 */
export function packUrl(race: RaceId, sub: 'heroes' | 'portraits' | 'skills' | 'monsters' | 'guardian' | 'npcs' | 'scene', file: string): string {
  return `${base}assets/packs/${race}/${sub}/${file}`;
}
