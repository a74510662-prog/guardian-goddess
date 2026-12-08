// 素材清單：遊戲裡用到的圖片都從這裡載入。
// 圖片依種族放在 public/assets/packs/<種族>/ 的模組包裡（說明見 packs.ts 與各資料夾的 README）。
// 換美術時只要把新圖放進對應資料夾、檔名相同就會直接替換；尺寸不同時調整這裡的 height / footY。
// 角色圖一律畫「朝右」，朝左時程式自動翻轉。
import type { HeroKind } from '../core/types';
import { packUrl } from './packs';

export interface SpriteAsset {
  url: string;
  /** 在遊戲世界中顯示的高度（單位：公尺） */
  height: number;
  /** 圖片中「腳底」的位置（0 = 圖片最下緣，0.1 = 往上 10%） */
  footY: number;
  /** 影子半徑 */
  shadow: number;
  /** 橫向排列的動畫格數（走路圖等；不填＝單張圖） */
  frames?: number;
}

const base = import.meta.env.BASE_URL;

export const SPRITES = {
  // 人類模組包
  // AI 畫圖（GPT）去背版：目前的預設外觀
  // 正面待機 6 格（批次031 HUM-H01-A6／HUM-H02-A9，scripts/batch029-031.py 切；選角縮圖＝第 1 格 *_thumb.webp）。
  // 舊的單張立繪 fire_mage_painted.webp／knight_leon.webp 留作備用
  fireMagePainted: { url: packUrl('human', 'heroes', 'fire_mage_idle.webp'), height: 2.439, footY: 0.04, shadow: 0.6, frames: 6 },
  knightLeon: { url: packUrl('human', 'heroes', 'knight_leon_idle.webp'), height: 2.694, footY: 0.04, shadow: 0.75, frames: 6 },
  // 走路 4 格（AI 畫圖，scripts/walk-sheet.py 切格對齊）；height 依角色在圖中佔的比例換算，和待機圖一樣大
  fireMagePaintedWalk: { url: packUrl('human', 'heroes', 'fire_mage_painted_walk.webp'), height: 2.4, footY: 0.04, shadow: 0.6, frames: 4 },
  knightLeonWalk: { url: packUrl('human', 'heroes', 'knight_leon_walk.webp'), height: 3.22, footY: 0.04, shadow: 0.75, frames: 4 },
  // 攻擊／施法（AI 畫圖，scripts/action-sheet.py 切格對齊）；height 以「和待機圖同一個人一樣大」換算
  knightLeonAttack: { url: packUrl('human', 'heroes', 'knight_leon_attack.webp'), height: 2.75, footY: 0.04, shadow: 0.75, frames: 4 },
  /** 2026-12-03 新定稿「騎士指揮官四連戰鬥姿態」：舉盾怒吼（挑釁、盾牌衝鋒用）。高度讓第 1 格站姿和待機圖一樣大 */
  knightLeonShield: { url: packUrl('human', 'heroes', 'knight_leon_shield.webp'), height: 2.78, footY: 0.043, shadow: 0.75, frames: 4 },
  // 旋風迴旋斬（批次008 HUM-H02-A7）：起手蓄力 4、轉一整圈 8
  knightLeonWwStart: { url: packUrl('human', 'heroes', 'knight_leon_ww_start.webp'), height: 4.3, footY: 0.04, shadow: 0.75, frames: 4 },
  knightLeonWwSpin: { url: packUrl('human', 'heroes', 'knight_leon_ww_spin.webp'), height: 4.0, footY: 0.04, shadow: 0.75, frames: 8 },
  knightLeonCast: { url: packUrl('human', 'heroes', 'knight_leon_cast.webp'), height: 3.0, footY: 0.04, shadow: 0.75, frames: 4 },
  // 弓箭手（GPT 黑底 6 格長條，scripts/action-sheet.py 黑底模式切；身體約 2.2 公尺，各動作同比例）
  /** 弓箭手正面待機 6 格（批次031 HUM-H03-A3，取代批次003 的 4 格＝archer_idle_old4.webp）；喝藥水、翻滾各 4 格 */
  archer: { url: packUrl('human', 'heroes', 'archer_idle.webp'), height: 2.439, footY: 0.04, shadow: 0.6, frames: 6 },
  archerPotion: { url: packUrl('human', 'heroes', 'archer_potion.webp'), height: 2.45, footY: 0.04, shadow: 0.6, frames: 4 },
  archerRoll: { url: packUrl('human', 'heroes', 'archer_roll.webp'), height: 2.78, footY: 0.04, shadow: 0.6, frames: 4 },
  archerWalk: { url: packUrl('human', 'heroes', 'archer_walk.webp'), height: 2.44, footY: 0.04, shadow: 0.6, frames: 6 },
  archerAttack: { url: packUrl('human', 'heroes', 'archer_draw_attack.webp'), height: 2.57, footY: 0.04, shadow: 0.6, frames: 6 },
  archerDeath: { url: packUrl('human', 'heroes', 'archer_death.webp'), height: 2.43, footY: 0.04, shadow: 0.6, frames: 6 },
  // 祭司・米拉（批次015 HUM-H04-A1～A3，洋紅底 action-sheet.py 切，見 scripts/priest-sheets.sh）
  // height 以「頭頂到腳底」和待機圖一樣高換算（約 2.1 公尺，含法杖頂 2.2，和其他英雄相近）
  /** 正面待機 6 格（批次031 HUM-H04-A4，取代批次015 的 4 格＝priest_idle_old4.webp）；選角縮圖 priest_thumb.webp 是待機第 1 格 */
  priest: { url: packUrl('human', 'heroes', 'priest_idle.webp'), height: 2.383, footY: 0.04, shadow: 0.55, frames: 6 },
  priestWalk: { url: packUrl('human', 'heroes', 'priest_walk.webp'), height: 2.4, footY: 0.04, shadow: 0.55, frames: 6 },
  /** 普攻・聖光彈 6 格 */
  priestAttack: { url: packUrl('human', 'heroes', 'priest_attack.webp'), height: 2.43, footY: 0.04, shadow: 0.55, frames: 6 },
  /** 舉杖施法 4 格（聖光束、懲戒術、治癒之風共用） */
  priestCast: { url: packUrl('human', 'heroes', 'priest_cast.webp'), height: 2.62, footY: 0.04, shadow: 0.55, frames: 4 },
  /** 大招・神聖祝福 4 格（跪地祈禱→起身→舉杖→指向） */
  priestUlt: { url: packUrl('human', 'heroes', 'priest_ult.webp'), height: 3.25, footY: 0.04, shadow: 0.55, frames: 4 },
  priestDeath: { url: packUrl('human', 'heroes', 'priest_death.webp'), height: 2.6, footY: 0.04, shadow: 0.55, frames: 6 },
  priestBackWalk: { url: packUrl('human', 'heroes', 'priest_back_walk.webp'), height: 2.5, footY: 0.04, shadow: 0.55, frames: 4 },
  priestBackIdle: { url: packUrl('human', 'heroes', 'priest_back_idle.webp'), height: 2.44, footY: 0.04, shadow: 0.55, frames: 4 },
  fireMagePaintedCast: { url: packUrl('human', 'heroes', 'fire_mage_painted_cast.webp'), height: 2.65, footY: 0.04, shadow: 0.6, frames: 4 },
  /** 守護對象：光輝女神的化身（活體） */
  // 待機 4 格（呼吸循環）＋施法 4 格（AI 畫圖，一張總表用 scripts/action-sheet.py 切格）；舊的 SVG 留著當備用
  statueRadiance: { url: packUrl('human', 'guardian', 'radiance_goddess_idle.webp'), height: 5.48, footY: 0.04, shadow: 0, frames: 4 },
  statueRadianceCast: { url: packUrl('human', 'guardian', 'radiance_goddess_cast.webp'), height: 5.74, footY: 0.04, shadow: 0, frames: 4 },
  // 技能召喚物／投射物（GPT 畫的總表，scripts/skill-sheet-phoenix.py 切格；舊的 SVG 替代圖留著備用）
  /** 火鳳凰拍翅 4 格：鳥身約佔格子 43%、下緣在 28.5% 處 */
  phoenix: { url: packUrl('human', 'skills', 'phoenix_fly.webp'), height: 4.2, footY: 0.285, shadow: 0.9, frames: 4 },
  /** 鳳凰蛋 4 格（越來越亮→裂開），依孵化進度播放 */
  phoenixEgg: { url: packUrl('human', 'skills', 'phoenix_egg.webp'), height: 3.0, footY: 0.289, shadow: 0.5, frames: 4 },
  // 英雄倒地後的墓碑（批次013 HUM-E15）：升起 4 格播一次，之後待機 2 格（星紋明暗）來回
  tombstone: { url: packUrl('human', 'scene', 'tombstone_idle.webp'), height: 1.5, footY: 0.04, shadow: 0.5, frames: 2 },
  tombstoneRise: { url: packUrl('human', 'scene', 'tombstone_rise.webp'), height: 1.5, footY: 0.04, shadow: 0.5, frames: 4 },
  flyingShield: { url: packUrl('human', 'skills', 'flying_shield.webp'), height: 1.0, footY: 0.5, shadow: 0.3 },
  // 商人待機 4 格（批次004 HUM-N01，洋紅底用 MAGENTA_EDGE_ONLY=1 切）；舊 SVG 留著備用
  npcItem: { url: packUrl('human', 'npcs', 'npc_item_idle.webp'), height: 2.3, footY: 0.04, shadow: 0.6, frames: 4 },
  npcWeapon: { url: packUrl('human', 'npcs', 'npc_weapon_idle.webp'), height: 2.3, footY: 0.04, shadow: 0.6, frames: 4 },
  npcArmor: { url: packUrl('human', 'npcs', 'npc_armor_idle.webp'), height: 2.3, footY: 0.04, shadow: 0.6, frames: 4 },
  npcAccessory: { url: packUrl('human', 'npcs', 'npc_accessory_idle.webp'), height: 2.3, footY: 0.04, shadow: 0.6, frames: 4 },
  // 獸人族模組包（第 1 章的敵人）
  // 怪物：待機／走路／攻擊各 4 格（AI 畫圖，一隻一張總表切格）；height 依同一張總表的像素比例換算，三種動作的角色一樣大
  // 獸人戰士（第 10 波 Boss；批次006 ORC-H01-A1～A3，action-sheet.py 切），站姿身高約 4 公尺
  orcWarrior: { url: packUrl('orc', 'heroes', 'orc_warrior_idle.webp'), height: 4.52, footY: 0.04, shadow: 0.9, frames: 6 },
  orcWarriorRun: { url: packUrl('orc', 'heroes', 'orc_warrior_run.webp'), height: 6.10, footY: 0.04, shadow: 0.9, frames: 6 },
  orcWarriorAttack: { url: packUrl('orc', 'heroes', 'orc_warrior_attack.webp'), height: 4.43, footY: 0.04, shadow: 0.9, frames: 6 },
  orcWarriorThrow: { url: packUrl('orc', 'heroes', 'orc_warrior_throw.webp'), height: 6.97, footY: 0.04, shadow: 0.9, frames: 4 },
  orcWarriorChain: { url: packUrl('orc', 'heroes', 'orc_warrior_chain.webp'), height: 6.22, footY: 0.04, shadow: 0.9, frames: 4 },
  orcWarriorJump: { url: packUrl('orc', 'heroes', 'orc_warrior_jump.webp'), height: 4.56, footY: 0.04, shadow: 0.9, frames: 4 },
  orcWarriorSpin: { url: packUrl('orc', 'heroes', 'orc_warrior_spin.webp'), height: 5.25, footY: 0.04, shadow: 0.9, frames: 4 },
  orcWarriorPickup: { url: packUrl('orc', 'heroes', 'orc_warrior_pickup.webp'), height: 6.73, footY: 0.04, shadow: 0.9, frames: 4 },
  orcWarriorDeath: { url: packUrl('orc', 'heroes', 'orc_warrior_death.webp'), height: 6.45, footY: 0.04, shadow: 0.9, frames: 4 },
  // 第 10 波 Boss 祖靈薩滿、第 15 波 Boss 咒幻師（批次029 ORC-H02-A1～A4、ORC-H03-A1～A3、ORC-H03-W1-A1～A2，
  // scripts/batch029-031.py 切；height＝每格世界高度，同一角色各動作同比例：薩滿站姿約 4.1、咒幻師駝背約 3.6、夜影狼約 2.9 公尺）
  orcShaman: { url: packUrl('orc', 'heroes', 'orc_shaman_idle.webp'), height: 4.473, footY: 0.04, shadow: 0.9, frames: 6 },
  orcShamanWalk: { url: packUrl('orc', 'heroes', 'orc_shaman_walk.webp'), height: 4.293, footY: 0.04, shadow: 0.9, frames: 6 },
  /** 普攻・魂體轉換 6 格 */
  orcShamanAttack: { url: packUrl('orc', 'heroes', 'orc_shaman_attack.webp'), height: 4.611, footY: 0.04, shadow: 0.9, frames: 6 },
  orcShamanTide: { url: packUrl('orc', 'heroes', 'orc_shaman_tide.webp'), height: 4.79, footY: 0.04, shadow: 0.9, frames: 4 },
  orcShamanLink: { url: packUrl('orc', 'heroes', 'orc_shaman_link.webp'), height: 4.638, footY: 0.04, shadow: 0.9, frames: 4 },
  orcShamanTotem: { url: packUrl('orc', 'heroes', 'orc_shaman_totem.webp'), height: 4.638, footY: 0.04, shadow: 0.9, frames: 4 },
  orcShamanRevive: { url: packUrl('orc', 'heroes', 'orc_shaman_revive.webp'), height: 5.288, footY: 0.04, shadow: 0.9, frames: 4 },
  orcShamanDeath: { url: packUrl('orc', 'heroes', 'orc_shaman_death.webp'), height: 4.166, footY: 0.04, shadow: 0.9, frames: 4 },
  orcShamanBackWalk: { url: packUrl('orc', 'heroes', 'orc_shaman_back_walk.webp'), height: 4.584, footY: 0.04, shadow: 0.9, frames: 4 },
  orcShamanBackIdle: { url: packUrl('orc', 'heroes', 'orc_shaman_back_idle.webp'), height: 4.509, footY: 0.04, shadow: 0.9, frames: 4 },
  orcHexer: { url: packUrl('orc', 'heroes', 'orc_hexer_idle.webp'), height: 4.008, footY: 0.04, shadow: 0.9, frames: 6 },
  orcHexerWalk: { url: packUrl('orc', 'heroes', 'orc_hexer_walk.webp'), height: 3.984, footY: 0.04, shadow: 0.9, frames: 6 },
  /** 普攻・靈魂奉獻 6 格（詛咒也用這張） */
  orcHexerAttack: { url: packUrl('orc', 'heroes', 'orc_hexer_attack.webp'), height: 3.996, footY: 0.04, shadow: 0.9, frames: 6 },
  orcHexerFrenzy: { url: packUrl('orc', 'heroes', 'orc_hexer_frenzy.webp'), height: 5.136, footY: 0.04, shadow: 0.9, frames: 4 },
  /** 變身前段 4 格（人形 → 開始獸化），播完接變身煙霧、換成夜影狼 */
  orcHexerShift: { url: packUrl('orc', 'heroes', 'orc_hexer_shift.webp'), height: 4.716, footY: 0.04, shadow: 0.9, frames: 4 },
  orcHexerDeath: { url: packUrl('orc', 'heroes', 'orc_hexer_death.webp'), height: 4.812, footY: 0.04, shadow: 0.9, frames: 4 },
  orcHexerBackWalk: { url: packUrl('orc', 'heroes', 'orc_hexer_back_walk.webp'), height: 4.191, footY: 0.04, shadow: 0.9, frames: 4 },
  orcHexerBackIdle: { url: packUrl('orc', 'heroes', 'orc_hexer_back_idle.webp'), height: 3.927, footY: 0.04, shadow: 0.9, frames: 4 },
  /** 咒幻師半血後永久的夜影狼形態（整組動作換掉；view.ts WOLF_ANIMS） */
  orcWolfIdle: { url: packUrl('orc', 'heroes', 'orc_wolf_idle.webp'), height: 5.286, footY: 0.04, shadow: 1.3, frames: 4 },
  orcWolfRun: { url: packUrl('orc', 'heroes', 'orc_wolf_run.webp'), height: 8.293, footY: 0.04, shadow: 1.3, frames: 6 },
  orcWolfClaw: { url: packUrl('orc', 'heroes', 'orc_wolf_claw.webp'), height: 7.551, footY: 0.04, shadow: 1.3, frames: 6 },
  /** 倒地 4 格；第 1 格是仰頭長嚎，月嚎也用這格 */
  orcWolfDeath: { url: packUrl('orc', 'heroes', 'orc_wolf_death.webp'), height: 5.106, footY: 0.04, shadow: 1.3, frames: 4 },
  orcWolfBackRun: { url: packUrl('orc', 'heroes', 'orc_wolf_back_run.webp'), height: 6.777, footY: 0.04, shadow: 1.3, frames: 4 },
  orcWolfBackIdle: { url: packUrl('orc', 'heroes', 'orc_wolf_back_idle.webp'), height: 5.401, footY: 0.04, shadow: 1.3, frames: 4 },
  /** 敵人版血魄圖騰（暫代：薩滿法杖頂面具＋程式畫木樁，染血紅） */
  bloodTotem: { url: packUrl('orc', 'heroes', 'orc_blood_totem.webp'), height: 2.6, footY: 0.01, shadow: 0.5 },
  orcGrunt: { url: packUrl('orc', 'monsters', 'orc_grunt_idle.webp'), height: 2.13, footY: 0.04, shadow: 0.6, frames: 4 },
  orcGruntWalk: { url: packUrl('orc', 'monsters', 'orc_grunt_walk.webp'), height: 2.13, footY: 0.04, shadow: 0.6, frames: 4 },
  orcGruntAttack: { url: packUrl('orc', 'monsters', 'orc_grunt_attack.webp'), height: 2.4, footY: 0.04, shadow: 0.6, frames: 4 },
  orcAxe: { url: packUrl('orc', 'monsters', 'orc_axe_idle.webp'), height: 2.0, footY: 0.04, shadow: 0.5, frames: 4 },
  orcAxeWalk: { url: packUrl('orc', 'monsters', 'orc_axe_walk.webp'), height: 2.03, footY: 0.04, shadow: 0.5, frames: 4 },
  orcAxeAttack: { url: packUrl('orc', 'monsters', 'orc_axe_attack.webp'), height: 2.43, footY: 0.04, shadow: 0.5, frames: 4 },
  // 投斧手的飛斧（批次026 ORC-S04，scripts/batch026-027.py 去背；旋轉由程式做）
  throwAxe: { url: packUrl('orc', 'monsters', 'throw_axe.webp'), height: 0.7, footY: 0.5, shadow: 0.2 },
  // 一般敵人倒地（批次027 ORC-M01-A2，scripts/batch026-027.py 切；4 格、高度對齊各自待機圖的身高）
  orcGruntDeath: { url: packUrl('orc', 'monsters', 'orc_grunt_death.webp'), height: 2.015, footY: 0.04, shadow: 0.6, frames: 4 },
  orcAxeDeath: { url: packUrl('orc', 'monsters', 'orc_axe_death.webp'), height: 1.949, footY: 0.04, shadow: 0.5, frames: 4 },
  // 元素精靈模組包（第 1 章的敵人）
  earthElemental: { url: packUrl('elemental', 'monsters', 'earth_elemental_idle.webp'), height: 3.71, footY: 0.04, shadow: 1.1, frames: 4 },
  earthElementalWalk: { url: packUrl('elemental', 'monsters', 'earth_elemental_walk.webp'), height: 3.38, footY: 0.04, shadow: 1.1, frames: 4 },
  earthElementalAttack: { url: packUrl('elemental', 'monsters', 'earth_elemental_attack.webp'), height: 3.82, footY: 0.04, shadow: 1.1, frames: 4 },
  earthElementalDeath: { url: packUrl('elemental', 'monsters', 'earth_elemental_death.webp'), height: 2.893, footY: 0.04, shadow: 1.1, frames: 4 },
  // 背面走路、背面待機（批次010，2026-12-04；高度對齊側面走路的身高）
  fireMageBackWalk: { url: packUrl('human', 'heroes', 'fire_mage_back_walk.webp'), height: 2.44, footY: 0.04, shadow: 0.6, frames: 4 },
  fireMageBackIdle: { url: packUrl('human', 'heroes', 'fire_mage_back_idle.webp'), height: 2.42, footY: 0.04, shadow: 0.6, frames: 4 },
  knightLeonBackWalk: { url: packUrl('human', 'heroes', 'knight_leon_back_walk.webp'), height: 2.7, footY: 0.04, shadow: 0.75, frames: 4 },
  knightLeonBackIdle: { url: packUrl('human', 'heroes', 'knight_leon_back_idle.webp'), height: 2.61, footY: 0.04, shadow: 0.75, frames: 4 },
  archerBackWalk: { url: packUrl('human', 'heroes', 'archer_back_walk.webp'), height: 2.44, footY: 0.04, shadow: 0.6, frames: 4 },
  archerBackIdle: { url: packUrl('human', 'heroes', 'archer_back_idle.webp'), height: 2.43, footY: 0.04, shadow: 0.6, frames: 4 },
  orcGruntBackWalk: { url: packUrl('orc', 'monsters', 'orc_grunt_back_walk.webp'), height: 2.1, footY: 0.04, shadow: 0.6, frames: 4 },
  orcGruntBackIdle: { url: packUrl('orc', 'monsters', 'orc_grunt_back_idle.webp'), height: 2.06, footY: 0.04, shadow: 0.6, frames: 4 },
  orcAxeBackWalk: { url: packUrl('orc', 'monsters', 'orc_axe_back_walk.webp'), height: 2.05, footY: 0.04, shadow: 0.5, frames: 4 },
  orcAxeBackIdle: { url: packUrl('orc', 'monsters', 'orc_axe_back_idle.webp'), height: 2.03, footY: 0.04, shadow: 0.5, frames: 4 },
  earthElementalBackWalk: { url: packUrl('elemental', 'monsters', 'earth_elemental_back_walk.webp'), height: 3.71, footY: 0.04, shadow: 1.1, frames: 4 },
  earthElementalBackIdle: { url: packUrl('elemental', 'monsters', 'earth_elemental_back_idle.webp'), height: 3.13, footY: 0.04, shadow: 1.1, frames: 4 },
  // 第 1 章野區野怪（批次012，2026-12-05）：高度＝讓角色本身約 野豬 1.5／苔狼 1.4／野豬王 2.6 公尺
  crystalBoar: { url: packUrl('human', 'monsters', 'crystal_boar_idle.webp'), height: 2.34, footY: 0.04, shadow: 1.1, frames: 4 },
  crystalBoarWalk: { url: packUrl('human', 'monsters', 'crystal_boar_walk.webp'), height: 2.57, footY: 0.04, shadow: 1.1, frames: 6 },
  crystalBoarAttack: { url: packUrl('human', 'monsters', 'crystal_boar_attack.webp'), height: 2.8, footY: 0.04, shadow: 1.1, frames: 6 },
  crystalBoarDeath: { url: packUrl('human', 'monsters', 'crystal_boar_death.webp'), height: 1.94, footY: 0.04, shadow: 1.1, frames: 6 },
  crystalBoarBackWalk: { url: packUrl('human', 'monsters', 'crystal_boar_back_walk.webp'), height: 2.32, footY: 0.04, shadow: 1.1, frames: 4 },
  crystalBoarBackIdle: { url: packUrl('human', 'monsters', 'crystal_boar_back_idle.webp'), height: 2.09, footY: 0.04, shadow: 1.1, frames: 4 },
  mossWolf: { url: packUrl('human', 'monsters', 'moss_wolf_idle.webp'), height: 2.4, footY: 0.04, shadow: 1.0, frames: 4 },
  mossWolfWalk: { url: packUrl('human', 'monsters', 'moss_wolf_walk.webp'), height: 3.39, footY: 0.04, shadow: 1.0, frames: 6 },
  mossWolfAttack: { url: packUrl('human', 'monsters', 'moss_wolf_attack.webp'), height: 3.36, footY: 0.04, shadow: 1.0, frames: 6 },
  mossWolfDeath: { url: packUrl('human', 'monsters', 'moss_wolf_death.webp'), height: 1.85, footY: 0.04, shadow: 1.0, frames: 6 },
  mossWolfBackWalk: { url: packUrl('human', 'monsters', 'moss_wolf_back_walk.webp'), height: 2.34, footY: 0.04, shadow: 1.0, frames: 4 },
  mossWolfBackIdle: { url: packUrl('human', 'monsters', 'moss_wolf_back_idle.webp'), height: 2.18, footY: 0.04, shadow: 1.0, frames: 4 },
  boarKing: { url: packUrl('human', 'monsters', 'boar_king_idle.webp'), height: 3.55, footY: 0.04, shadow: 1.7, frames: 4 },
  boarKingWalk: { url: packUrl('human', 'monsters', 'boar_king_walk.webp'), height: 4.44, footY: 0.04, shadow: 1.7, frames: 6 },
  boarKingAttack: { url: packUrl('human', 'monsters', 'boar_king_attack.webp'), height: 3.97, footY: 0.04, shadow: 1.7, frames: 6 },
  boarKingDeath: { url: packUrl('human', 'monsters', 'boar_king_death.webp'), height: 3.34, footY: 0.04, shadow: 1.7, frames: 6 },
  boarKingBackWalk: { url: packUrl('human', 'monsters', 'boar_king_back_walk.webp'), height: 3.91, footY: 0.04, shadow: 1.7, frames: 4 },
  boarKingBackIdle: { url: packUrl('human', 'monsters', 'boar_king_back_idle.webp'), height: 3.95, footY: 0.04, shadow: 1.7, frames: 4 },
  orcWarriorBackWalk: { url: packUrl('orc', 'heroes', 'orc_warrior_back_walk.webp'), height: 3.94, footY: 0.04, shadow: 0.9, frames: 4 },
  orcWarriorBackIdle: { url: packUrl('orc', 'heroes', 'orc_warrior_back_idle.webp'), height: 3.88, footY: 0.04, shadow: 0.9, frames: 4 },
} satisfies Record<string, SpriteAsset>;

export type SpriteKey = keyof typeof SPRITES;

/** 2026-12-03 使用者：人物縮小一些。英雄、商人、怪物一起縮（比例不變）；女神與技能物件（鳳凰、飛盾）不變 */
export const CHARACTER_SCALE = 0.8;
for (const [key, asset] of Object.entries(SPRITES) as [string, SpriteAsset][]) {
  if (/^(fireMage|knightLeon|archer|priest|npc|orc|earthElemental)/.test(key)) {
    asset.height *= CHARACTER_SCALE;
    asset.shadow *= CHARACTER_SCALE;
  }
}

/** 墓碑小圖示（批次013 HUM-E15）：頭像蓋圖、小地圖各一張 */
export const TOMBSTONE_ICON = packUrl('human', 'scene', 'tombstone_icon.webp');
export const TOMBSTONE_MAP_ICON = packUrl('human', 'scene', 'tombstone_map.webp');

/** 英雄頭像（正方形） */
export const PORTRAITS = {
  fireMage: packUrl('human', 'portraits', 'fire_mage.svg'),
  knightLeon: packUrl('human', 'portraits', 'knight_leon.webp'),
  archer: packUrl('human', 'portraits', 'archer.webp'),
  priest: packUrl('human', 'portraits', 'priest.webp'),
} as const;

/** 英雄外觀：同一位英雄可以換不同的圖（純外觀，不影響數值） */
export interface HeroSkin {
  id: string;
  name: string;
  sprite: SpriteKey;
  /** 走路動畫（橫向多格）；沒有就用程式讓待機圖彈跳 */
  walk?: SpriteKey;
  /** 攻擊動畫（橫向多格，播一次）；沒有就用程式做蓄力＋前衝 */
  attack?: SpriteKey;
  /** 施法動畫（橫向多格，播一次）；沒有就用程式做舉手＋前推 */
  cast?: SpriteKey;
  /** 翻滾動畫（弓箭手） */
  roll?: SpriteKey;
  /** 背面走路、背面待機（往畫面上方走時用；批次010） */
  walkBack?: SpriteKey;
  idleBack?: SpriteKey;
  /** 大招動作（播一次；沒有就用施法動作） */
  ult?: SpriteKey;
  /** 倒地動作（播一次後換成墓碑；沒有就用程式把待機圖放倒） */
  death?: SpriteKey;
  portrait: string;
  /** 3D 模型外觀（2026-12-08）：有填就在戰鬥中改顯示 glTF 模型；sprite／動作圖仍當模型載入前與失敗時的後備，
   *  也用來決定頭上血條、特效的高度 */
  model?: HeroModelKey;
  /** 選角卡、外觀選擇格、總覽大圖用的縮圖（3D 模型外觀用；沒有就拿 sprite 的第 1 格） */
  thumb?: string;
}

/**
 * 英雄 3D 模型（2026-12-08 使用者：「3D 模型」外觀管線）。檔案放 public/assets/packs/<種族>/models/。
 * - 格式 glTF 2.0 二進位（.glb），一個檔含網格＋骨架＋全部動作；正面朝 +Z（Blender 正面朝 -Y、匯出 +Y up 即可）、腳底在原點
 * - height：遊戲裡整個模型（含武器）框起來的高度（公尺）；載入時自動縮放到這個高度，和同一英雄的 2D 圖一樣大
 * - clips：遊戲動作 → 檔案裡的動畫名稱。沒有對照到的動作會退回程式動作（傾身、前衝）
 *   idle／walk 循環；attack／cast／ult／roll 播一次（時間會拉到和遊戲動作一樣長）；death 播一次停在最後一格
 * 換正式模型：換檔案、改 height 與 clips 的名稱就好
 */
export interface HeroModelDef {
  url: string;
  height: number;
  clips: Partial<Record<'idle' | 'walk' | 'attack' | 'cast' | 'ult' | 'roll' | 'death', string>>;
}
export const HERO_MODELS = {
  /** 暫代：tools/blender/export_mage_glb.py（工作室程式建模 models/mage.py＋簡易骨架，自製、可商用） */
  fireMageLowpoly: {
    url: packUrl('human', 'models', 'fire_mage_lowpoly.glb'), height: 2.25,
    clips: { idle: 'Idle', walk: 'Walk', attack: 'Attack', cast: 'Cast', death: 'Death' },
  },
} satisfies Record<string, HeroModelDef>;
export type HeroModelKey = keyof typeof HERO_MODELS;
for (const m of Object.values(HERO_MODELS) as HeroModelDef[]) m.height *= CHARACTER_SCALE;

/** 外觀縮圖的 CSS：有 thumb 用 thumb，否則用角色圖第 1 格 */
export function skinThumbCss(sk: HeroSkin): string {
  return sk.thumb ? `background-image:url(${sk.thumb})` : spriteThumbCss(sk.sprite);
}

export const HERO_SKINS: Record<HeroKind, HeroSkin[]> = {
  fireMage: [
    { id: 'painted', name: '手繪插畫', sprite: 'fireMagePainted', walk: 'fireMagePaintedWalk', walkBack: 'fireMageBackWalk', idleBack: 'fireMageBackIdle', cast: 'fireMagePaintedCast', portrait: packUrl('human', 'portraits', 'fire_mage_painted.webp') },
    // 2026-12-08 使用者：拿掉火焰（3D）、秘法（3D）、簡易替代圖三個舊外觀（舊存檔選到的會自動回到手繪插畫）；新增 3D 模型外觀（暫代模型）
    // 2026-12-09 上傳時先藏起來：暫代模型來源不明，等立繪轉的正式模型做好再開放
    // { id: 'model3d', name: '3D 模型（暫代）', sprite: 'fireMagePainted', walk: 'fireMagePaintedWalk', walkBack: 'fireMageBackWalk', idleBack: 'fireMageBackIdle', cast: 'fireMagePaintedCast', model: 'fireMageLowpoly', thumb: packUrl('human', 'models', 'fire_mage_lowpoly_thumb.webp'), portrait: packUrl('human', 'portraits', 'fire_mage_painted.webp') },
  ],
  knightLeon: [
    { id: 'painted', name: '手繪插畫', sprite: 'knightLeon', walk: 'knightLeonWalk', walkBack: 'knightLeonBackWalk', idleBack: 'knightLeonBackIdle', attack: 'knightLeonAttack', cast: 'knightLeonShield', portrait: packUrl('human', 'portraits', 'knight_leon.webp') },
  ],
  archer: [
    { id: 'painted', name: '手繪插畫', sprite: 'archer', walk: 'archerWalk', walkBack: 'archerBackWalk', idleBack: 'archerBackIdle', attack: 'archerAttack', cast: 'archerPotion', roll: 'archerRoll', death: 'archerDeath', portrait: packUrl('human', 'portraits', 'archer.webp') },
  ],
  priest: [
    { id: 'painted', name: '手繪插畫', sprite: 'priest', walk: 'priestWalk', walkBack: 'priestBackWalk', idleBack: 'priestBackIdle', attack: 'priestAttack', cast: 'priestCast', ult: 'priestUlt', death: 'priestDeath', portrait: packUrl('human', 'portraits', 'priest.webp') },
  ],
};

/** 依存檔的選擇取得外觀；找不到就用第一個 */
export function heroSkin(kind: HeroKind, id: string | undefined): HeroSkin {
  const list = HERO_SKINS[kind];
  return list.find((s) => s.id === id) ?? list[0];
}

/** 技能圖示（正方形） */
export const ICONS = {
  fireball: packUrl('human', 'skills', 'fireball_icon.webp'),
  fireArrow: packUrl('human', 'skills', 'fire_arrow_icon.webp'),
  holySlash: packUrl('human', 'skills', 'holy_slash_icon.webp'),
  shieldTaunt: packUrl('human', 'skills', 'shield_taunt_icon.webp'),
  fireStorm: packUrl('human', 'skills', 'fire_storm_icon.webp'),
  fireBomb: packUrl('human', 'skills', 'fire_bomb.svg'),
  phoenix: packUrl('human', 'skills', 'phoenix_icon.webp'),
  fireNova: packUrl('human', 'skills', 'fire_nova_icon.webp'), // 批次004 HUM-I03
  shieldCharge: packUrl('human', 'skills', 'shield_charge_icon.webp'),
  shieldThrow: packUrl('human', 'skills', 'shield_throw_icon.webp'),
  whirlwind: packUrl('human', 'skills', 'whirlwind_icon.webp'),
  // 弓箭手（批次003 HUM-S08）
  archerArrow: packUrl('human', 'skills', 'archer_arrow_icon.webp'),
  eagleEye: packUrl('human', 'skills', 'eagle_eye_icon.webp'),
  frenzy: packUrl('human', 'skills', 'frenzy_icon.webp'),
  tumble: packUrl('human', 'skills', 'tumble_icon.webp'),
  deathArrow: packUrl('human', 'skills', 'death_arrow_icon.webp'),
  // 祭司（批次017 HUM-S17，scripts/skill-sheet-priest.py 切；2026-12-07 取代程式替代圖）
  priestBolt: packUrl('human', 'skills', 'priest_bolt_icon.webp'),
  holyBeam: packUrl('human', 'skills', 'holy_beam_icon.webp'),
  smite: packUrl('human', 'skills', 'smite_icon.webp'),
  healWind: packUrl('human', 'skills', 'heal_wind_icon.webp'),
  sanctuary: packUrl('human', 'skills', 'sanctuary_icon.webp'),
} as const;

/** 技能特效貼圖（GPT 黑底圖經 scripts/fx-sheet.py 轉成透明 RGBA，一般混合顯示）。aspect＝寬/高（多格圖是單格的寬/高） */
export const FX = {
  /** 火焰龍捲風本體：底部中心貼地 */
  fireStorm: { url: packUrl('human', 'skills', 'fx_fire_storm.webp'), aspect: 0.8099, frames: 1 },
  /** 燃燒彈爆炸 6 格：中心對齊命中點 */
  fireBombExplode: { url: packUrl('human', 'skills', 'fx_fire_bomb_explode.webp'), aspect: 1, frames: 6 },
  /** 火鳳凰破殼復活爆炸 4 格 */
  phoenixRebirth: { url: packUrl('human', 'skills', 'fx_phoenix_rebirth.webp'), aspect: 1, frames: 4 },
  /** 旋風迴旋斬劍氣圈 4 格循環（斜 30 度看的橢圓，中心在格子由下往上 54.6% 處，寬約佔 90%） */
  whirlwind: { url: packUrl('human', 'skills', 'fx_whirlwind.webp'), aspect: 1, frames: 4, centerY: 0.546, ringW: 0.9 },
  /** 火焰法師總表（scripts/skill-sheet-mage.py 切）：火球飛行 4 格循環（朝右）、命中爆炸 4 格 */
  fireball: { url: packUrl('human', 'skills', 'fx_fireball.webp'), aspect: 1, frames: 4 },
  fireballHit: { url: packUrl('human', 'skills', 'fx_fireball_hit.webp'), aspect: 1, frames: 4 },
  /** 火焰箭本體（箭頭朝下）、落地衝擊 3 格、施法法陣（已拉回正圓，平貼用） */
  fireArrow: { url: packUrl('human', 'skills', 'fx_fire_arrow.webp'), aspect: 0.3815, frames: 1 },
  fireArrowImpact: { url: packUrl('human', 'skills', 'fx_fire_arrow_impact.webp'), aspect: 1, frames: 3 },
  fireCircle: { url: packUrl('human', 'skills', 'fx_fire_circle.webp'), aspect: 1, frames: 1 },
  /** 天賦「流星」（批次016 HUM-S15 4 格循環，頭在左下）、落地爆炸 6 格（HUM-S16，地面橢圓中心約在下方 80%） */
  meteor: { url: packUrl('human', 'skills', 'fx_meteor.webp'), aspect: 1, frames: 4 },
  meteorImpact: { url: packUrl('human', 'skills', 'fx_meteor_impact.webp'), aspect: 1, frames: 6, ax: 0.5, ay: 0.8 },
  // 地獄環境傷害（批次027 HUM-S47，scripts/batch026-027.py 切）：落石本體 4 格翻滾（石頭約佔格子 70%）、
  // 落地碎裂 6 格（地面橢圓中心 ax／ay，橢圓寬＝格寬 × ringW → 對到落石半徑）
  hazardRock: { url: packUrl('human', 'skills', 'fx_hazard_rock.webp'), aspect: 1, frames: 4, bodyW: 0.703 },
  hazardRockImpact: { url: packUrl('human', 'skills', 'fx_hazard_rock_impact.webp'), aspect: 1.5198, frames: 6, ax: 0.496, ay: 0.666, ringW: 0.848 },
  /** 火鳳凰火焰吐息 4 格（從左邊嘴巴往右下噴） */
  phoenixBreath: { url: packUrl('human', 'skills', 'fx_phoenix_breath.webp'), aspect: 1, frames: 4 },
  /** 地面火海（斜 45 度畫的）：平貼地面，橢圓中心在圖片由上往下 61.3% 處，寬占 91.3% */
  /** 騎士團長總表（GPT 批次002 HUM-S03，scripts/skill-sheet-knight.py 切）：
   *  聖劍橫斬劍光 4 格（開口朝左、往右彎）、嘲諷光波 4 格、減傷護盾光環 4 格循環、衝鋒衝撞光 4 格循環（朝右）、落地衝擊 4 格 */
  holySlash: { url: packUrl('human', 'skills', 'fx_holy_slash.webp'), aspect: 1.7917, frames: 4 },
  tauntWave: { url: packUrl('human', 'skills', 'fx_taunt_wave.webp'), aspect: 2.2292, frames: 4 },
  guardRing: { url: packUrl('human', 'skills', 'fx_guard_ring.webp'), aspect: 1.5755, frames: 4 },
  chargeFront: { url: packUrl('human', 'skills', 'fx_charge_front.webp'), aspect: 1.2604, frames: 4 },
  chargeImpact: { url: packUrl('human', 'skills', 'fx_charge_impact.webp'), aspect: 2.1484, frames: 4 },
  /** 批次002／003 GPT 特效（scripts/fx-layout.py 切；鍵名＝檔名去掉 fx_ 轉小駝峰） */
  fireStormSpin: { url: packUrl('human', 'skills', 'fx_fire_storm_spin.webp'), aspect: 0.888, frames: 6 },
  fireStormGround: { url: packUrl('human', 'skills', 'fx_fire_storm_ground.webp'), aspect: 2.2344, frames: 4 },
  fireNova: { url: packUrl('human', 'skills', 'fx_fire_nova.webp'), aspect: 1.8229, frames: 4 },
  phoenixGoldBreath: { url: packUrl('human', 'skills', 'fx_phoenix_gold_breath.webp'), aspect: 12.4583, frames: 4 },
  phoenixBreathHit: { url: packUrl('human', 'skills', 'fx_phoenix_breath_hit.webp'), aspect: 1.4896, frames: 4 },
  phoenixSummon: { url: packUrl('human', 'skills', 'fx_phoenix_summon.webp'), aspect: 1.3073, frames: 4 },
  holyBolt: { url: packUrl('human', 'skills', 'fx_holy_bolt.webp'), aspect: 1.9505, frames: 4 },
  holyBoltHit: { url: packUrl('human', 'skills', 'fx_holy_bolt_hit.webp'), aspect: 1.5755, frames: 4 },
  goddessRest: { url: packUrl('human', 'skills', 'fx_goddess_rest.webp'), aspect: 1.1745, frames: 4 },
  blessCast: { url: packUrl('human', 'skills', 'fx_bless_cast.webp'), aspect: 0.6016, frames: 4 },
  blessAura: { url: packUrl('human', 'skills', 'fx_bless_aura.webp'), aspect: 0.8333, frames: 4 },
  levelUp: { url: packUrl('human', 'skills', 'fx_level_up.webp'), aspect: 1.3073, frames: 4 },
  revive: { url: packUrl('human', 'skills', 'fx_revive.webp'), aspect: 1.1927, frames: 4 },
  heal: { url: packUrl('human', 'skills', 'fx_heal.webp'), aspect: 1.4323, frames: 4 },
  haste: { url: packUrl('human', 'skills', 'fx_haste.webp'), aspect: 0.7891, frames: 4 },
  rage: { url: packUrl('human', 'skills', 'fx_rage.webp'), aspect: 0.7083, frames: 4 },
  arrow: { url: packUrl('human', 'skills', 'fx_arrow.webp'), aspect: 6.5521, frames: 1 },
  arrowFire: { url: packUrl('human', 'skills', 'fx_arrow_fire.webp'), aspect: 2.7292, frames: 4 },
  arrowIce: { url: packUrl('human', 'skills', 'fx_arrow_ice.webp'), aspect: 2.9583, frames: 4 },
  arrowDeath: { url: packUrl('human', 'skills', 'fx_arrow_death.webp'), aspect: 2.4688, frames: 4 },
  arrowHit: { url: packUrl('human', 'skills', 'fx_arrow_hit.webp'), aspect: 1.3333, frames: 4 },
  burn: { url: packUrl('human', 'skills', 'fx_burn.webp'), aspect: 1.0703, frames: 4 },
  frozen: { url: packUrl('human', 'skills', 'fx_frozen.webp'), aspect: 0.9583, frames: 1 },
  shatter: { url: packUrl('human', 'skills', 'fx_shatter.webp'), aspect: 1.1589, frames: 4 },
  deathHit: { url: packUrl('human', 'skills', 'fx_death_hit.webp'), aspect: 1.3646, frames: 4 },
  frenzyAura: { url: packUrl('human', 'skills', 'fx_frenzy_aura.webp'), aspect: 0.9245, frames: 4 },
  rollDust: { url: packUrl('human', 'skills', 'fx_roll_dust.webp'), aspect: 1.9453, frames: 4 },
  deathMark: { url: packUrl('human', 'skills', 'fx_death_mark.webp'), aspect: 0.9661, frames: 4 },
  // 騎士旋風迴旋斬（批次008 HUM-S13～S14，fx-layout.py 切；劍氣環兩列合成 6 格）
  wwRing: { url: packUrl('human', 'skills', 'fx_ww_ring.webp'), aspect: 1.5469, frames: 6 },
  wwGround: { url: packUrl('human', 'skills', 'fx_ww_ground.webp'), aspect: 1.6745, frames: 4 },
  wwBurst: { url: packUrl('human', 'skills', 'fx_ww_burst.webp'), aspect: 1.1276, frames: 4 },
  wwEnd: { url: packUrl('human', 'skills', 'fx_ww_end.webp'), aspect: 1.4766, frames: 4 },
  wwHit: { url: packUrl('human', 'skills', 'fx_ww_hit.webp'), aspect: 1.1302, frames: 4 },
  // 溫泉（批次007 HUM-S11～S12，fx-layout.py 切）
  springSteam: { url: packUrl('human', 'skills', 'fx_spring_steam.webp'), aspect: 1.2422, frames: 4 },
  springShimmer: { url: packUrl('human', 'skills', 'fx_spring_shimmer.webp'), aspect: 2.0885, frames: 4 },
  springBubbles: { url: packUrl('human', 'skills', 'fx_spring_bubbles.webp'), aspect: 0.9141, frames: 4 },
  springFlow: { url: packUrl('human', 'skills', 'fx_spring_flow.webp'), aspect: 1.1146, frames: 4 },
  springHeal: { url: packUrl('human', 'skills', 'fx_spring_heal.webp'), aspect: 1.125, frames: 4 },
  springRevive: { url: packUrl('human', 'skills', 'fx_spring_revive.webp'), aspect: 1.1458, frames: 4 },
  springSplash: { url: packUrl('human', 'skills', 'fx_spring_splash.webp'), aspect: 1.5495, frames: 4 },
  // 獸人戰士 Boss 特效（批次006 ORC-S01～S03，fx-layout.py 切）
  orcAxeSpin: { url: packUrl('orc', 'skills', 'fx_red_axe_spin.webp'), aspect: 1.2292, frames: 4 },
  orcAxeStuck: { url: packUrl('orc', 'skills', 'fx_red_axe_stuck.webp'), aspect: 1.0755, frames: 1 },
  orcDangerZone: { url: packUrl('orc', 'skills', 'fx_axe_danger_zone.webp'), aspect: 1.6484, frames: 4 },
  orcChainArc: { url: packUrl('orc', 'skills', 'fx_chain_arc.webp'), aspect: 1.4948, frames: 4 },
  orcJumpImpact: { url: packUrl('orc', 'skills', 'fx_jump_impact.webp'), aspect: 1.2005, frames: 4 },
  orcTornado: { url: packUrl('orc', 'skills', 'fx_tornado.webp'), aspect: 0.862, frames: 4 },
  orcBleed: { url: packUrl('orc', 'skills', 'fx_bleed.webp'), aspect: 1.099, frames: 4 },
  orcStun: { url: packUrl('orc', 'skills', 'fx_stun_stars.webp'), aspect: 1.8802, frames: 4 },
  // 祭司（批次017 HUM-S17～S22，scripts/skill-sheet-priest.py 切，2026-12-07）
  // ax／ay＝對齊點在格子裡的位置（由左、由上的比例；地面特效＝地面橢圓中心，懲戒術落下＝長釘尖端）；
  // ringW＝地面圈寬佔格子寬的比例（量過實際圖：懲戒術第 3～6 格外圈＝範圍，神聖祝福三張的底環＝同一個光罩）
  priestBolt: { url: packUrl('human', 'skills', 'fx_priest_bolt.webp'), aspect: 1.8438, frames: 4 },
  priestBoltHit: { url: packUrl('human', 'skills', 'fx_priest_bolt_hit.webp'), aspect: 1.013, frames: 4 },
  holyBeamCast: { url: packUrl('human', 'skills', 'fx_holy_beam_cast.webp'), aspect: 1.2266, frames: 4, ax: 0.5, ay: 0.604, ringW: 0.96 },
  holyBeamRain: { url: packUrl('human', 'skills', 'fx_holy_beam_rain.webp'), aspect: 0.6615, frames: 4, ax: 0.5, ay: 0.841, ringW: 0.85 },
  smiteFall: { url: packUrl('human', 'skills', 'fx_smite_fall.webp'), aspect: 0.599, frames: 4, ax: 0.4775, ay: 0.9 },
  smiteImpact: { url: packUrl('human', 'skills', 'fx_smite_impact.webp'), aspect: 1.7083, frames: 6, ax: 0.5, ay: 0.66, ringW: 0.92 },
  /** 水流帶：4 條「直排」疊在一張（每條左右無縫），程式沿著兩人之間的拱形重複貼；aspect＝單條寬/高 */
  healWindFlow: { url: packUrl('human', 'skills', 'fx_heal_wind_flow.webp'), aspect: 13.9091, frames: 4 },
  healWindCast: { url: packUrl('human', 'skills', 'fx_heal_wind_cast.webp'), aspect: 1.5495, frames: 4, ax: 0.4622, ay: 0.4207 },
  healWindSplash: { url: packUrl('human', 'skills', 'fx_heal_wind_splash.webp'), aspect: 1.3307, frames: 4, ax: 0.5, ay: 0.8 },
  sanctuaryDescend: { url: packUrl('human', 'skills', 'fx_sanctuary_descend.webp'), aspect: 0.7422, frames: 6, ax: 0.5, ay: 0.873, ringW: 0.876 },
  sanctuaryEnd: { url: packUrl('human', 'skills', 'fx_sanctuary_end.webp'), aspect: 0.8555, frames: 4, ax: 0.5, ay: 0.874, ringW: 0.884 },
  sanctuaryWings: { url: packUrl('human', 'skills', 'fx_sanctuary_wings.webp'), aspect: 1.9258, frames: 4, ax: 0.5, ay: 0.6 },
  sanctuaryDome: { url: packUrl('human', 'skills', 'fx_sanctuary_dome.webp'), aspect: 1.0273, frames: 4, ax: 0.5, ay: 0.838, ringW: 0.916 },
  burnGround: { url: packUrl('human', 'skills', 'fx_burn_ground.webp'), aspect: 1.6463, frames: 1, centerY: 0.613, ellipseW: 0.913, ellipseRatio: 0.45 },
} as const;

/** 物品與女神服務圖示（各族共用，檔名＝物品 ID） */
// 全部改用 GPT 畫的 webp（原石：批次003 HUM-S08；武器、防具、飾品、藥水、女神服務：批次004 HUM-I01～I03）；舊 SVG 留著備用
export function itemIcon(id: string): string {
  return `${base}assets/shared/items/${id}.webp`;
}

/** 角色縮圖的 CSS（選角卡、外觀選擇，contain 縮放）：多格動作圖改用單格縮圖檔（同名 _thumb.webp，切圖時產生） */
export function spriteThumbCss(key: SpriteKey): string {
  const a = SPRITES[key] as { url: string; frames?: number };
  const url = (a.frames ?? 1) > 1 ? a.url.replace(/(_idle)?\.webp$/, '_thumb.webp') : a.url;
  return `background-image:url(${url})`;
}

/** 地獄環境傷害「地裂」（批次027 HUM-S48，scripts/batch026-027.py 切）：俯視橫向裂縫 4 格，**直向**疊放（第 1 格在最上面），
 *  程式平貼在地面。aspect＝每格寬÷高（含兩側翻起的碎土），長度對到地裂長度時寬度剛好約等於判定寬 */
export const HAZARD_FISSURE = { url: packUrl('human', 'skills', 'fx_hazard_fissure.webp'), aspect: 6.971, frames: 4 };
