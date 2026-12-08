import type { DiffEffects } from './data/difficulty';
import type { HazardShape } from './data/hazards';
// 規則層的資料型別。這裡只描述「遊戲狀態」，不含任何畫面資訊。

export type EntityId = number;
export type HeroKind = 'fireMage' | 'knightLeon' | 'archer' | 'priest';

/** 技能標籤（2026-12-06；說明與各技能的基本標籤見 data/skill-tags.ts） */
export type SkillTag = 'spell' | 'physical' | 'fire' | 'holy' | 'single' | 'area' | 'projectile' | 'target' | 'times' | 'wave' | 'duration' | 'summon' | 'heal' | 'buff' | 'passive';
/** 動態追加的技能標籤：技能代號 → 追加的標籤。item＝裝備（技能質變等，recomputeStats 每次重算）；talent＝天賦（之後實作） */
export interface ExtraSkillTags {
  item: Record<string, SkillTag[]>;
  talent: Record<string, SkillTag[]>;
}
export type EnemyKind = 'orcGrunt' | 'orcAxe' | 'earthElemental' | 'orcBerserker' | 'crystalBoar' | 'mossWolf' | 'boarKing'
  /** 2026-12-08 第 10 波 Boss 祖靈薩滿、第 15 波 Boss 咒幻師；敵方幽魂狼、敵人版血魄圖騰（Boss 召喚物） */
  | 'orcShaman' | 'orcHexer' | 'ghostWolf' | 'bloodTotem';

/** 野區野怪的狀態（2026-12-05）：不主動攻擊、被打才反擊，離開據點太遠就走回去並補滿血 */
export interface CampMob {
  campId: 'A' | 'B' | 'C';
  slot: number;
  homeX: number;
  homeY: number;
  /** 正在反擊的英雄（0＝沒有） */
  aggroHero: EntityId;
  /** 正在走回出生點（期間不受傷害） */
  returning: boolean;
  /** 等級＝重生（出生）當下的波數（2026-12-05 使用者同意） */
  level: number;
  /** 追的英雄跑到據點外面、打不到的開始時間（0＝沒有） */
  outSince: number;
  /** 野豬王「野豬突擊」：下次可用時間、進行中的突擊 */
  chargeReadyAt: number;
  charge?: { phase: 'warn' | 'dash'; at: number; fx: number; fy: number; tx: number; ty: number; hit: EntityId[] };
}
export type Team = 'hero' | 'enemy';

// ---- 指令：玩家輸入一律轉成指令後交給規則層 ----
export interface MoveCommand {
  type: 'move';
  tick: number;
  playerId: number;
  dx: number; // -1..1
  dy: number; // -1..1
}
export type ItemId = string;
/** 藥劑的暫時效果 */
export type BuffKind = 'haste' | 'fury';
export type ShopId = 'item' | 'weapon' | 'armor' | 'accessory';
export type GoddessService = 'repair' | 'bless' | 'regen';

/** 向商人購買 */
export interface BuyCommand {
  type: 'buy';
  tick: number;
  playerId: number;
  shop: ShopId;
  itemId: ItemId;
}
/** 賣出物品：裝備欄（slot）或臨時包包（bagIndex） */
export interface SellCommand {
  type: 'sell';
  tick: number;
  playerId: number;
  slot?: number;
  bagIndex?: number;
  /** true＝在臨時包包直接賣（2026-12-06 使用者：關卡內不用走到商人旁邊；只限臨時包包的東西） */
  remote?: boolean;
}
/** 把臨時包包裡的東西裝上（slot 不填＝自動找位置） */
export interface EquipCommand {
  type: 'equip';
  tick: number;
  playerId: number;
  bagIndex: number;
  slot?: number;
}
/** 把裝備欄的東西卸下放回倉庫 */
export interface UnequipCommand {
  type: 'unequip';
  tick: number;
  playerId: number;
  slot: number;
}
/** 裝備欄某格搬到另一格（有東西就互換）（2026-12-07 使用者） */
export interface MoveItemCommand {
  type: 'moveItem';
  tick: number;
  playerId: number;
  from: number;
  to: number;
}
/** 使用物品欄的消耗品 */
export interface UseItemCommand {
  type: 'useItem';
  tick: number;
  playerId: number;
  slot: number;
}
/** 向女神祈求服務（休憩回復、祝福） */
export interface GoddessCommand {
  type: 'goddess';
  tick: number;
  playerId: number;
  service: GoddessService;
}
/** 花 1 技能點升級技能 */
export interface LearnSkillCommand {
  type: 'learnSkill';
  tick: number;
  playerId: number;
  skill: string;
}
/** 測試模式（2026-12-03 使用者要求）：手動加角色等級、金幣 */
export interface CheatCommand {
  type: 'cheat';
  tick: number;
  playerId: number;
  levels?: number;
  gold?: number;
  /** 2026-12-04 使用者：測試用，立刻從中路召喚一隻 Boss */
  spawnBoss?: boolean;
  /** 2026-12-04 使用者：測試用，切換「暫停出怪」（不出新敵人、波次倒數也停住） */
  toggleSpawnPause?: boolean;
}
/** 手動施放某個技能（2026-12-03 使用者：每個技能可選主動或自動） */
export interface CastSkillCommand {
  type: 'castSkill';
  tick: number;
  playerId: number;
  skill: string;
  /** 指向型技能（弓箭手翻滾射擊）手動施放時的目標點：滑鼠在地面上的位置 */
  tx?: number;
  ty?: number;
}
/** 切換某個技能自動／手動 */
export interface SetAutoCastCommand {
  type: 'setAutoCast';
  tick: number;
  playerId: number;
  skill: string;
  auto: boolean;
}
export type Command = MoveCommand | BuyCommand | SellCommand | UseItemCommand | GoddessCommand | EquipCommand | UnequipCommand | MoveItemCommand | LearnSkillCommand | CheatCommand | CastSkillCommand | SetAutoCastCommand;

// ---- 狀態 ----
export interface Player {
  id: number;
  heroId: EntityId;
  moveX: number;
  moveY: number;
}

export interface Positioned {
  id: EntityId;
  x: number;
  y: number;
  /** 上一個 tick 的位置，畫面層用來補幀 */
  px: number;
  py: number;
}

export interface FireArrowCast {
  startTime: number;
  targetId: EntityId;
  tx: number;
  ty: number;
}

export interface Hero extends Positioned {
  kind: HeroKind;
  /** 被咒幻師 Boss「奉獻詛咒」到這個時間（2026-12-08）：受到的治療 −50%、移速 −20% */
  cursedUntil?: number;
  playerId: number;
  facing: 1 | -1;
  moving: boolean;
  hp: number;
  maxHp: number;
  atk: number;
  speed: number;
  radius: number;
  alive: boolean;
  respawnAt: number;
  attackReadyAt: number;
  skillReadyAt: Record<string, number>;
  /** 每個技能是否自動施放（沒寫＝自動；false＝手動，要玩家按） */
  autoCast: Record<string, boolean>;
  /** 玩家按下要施放的技能（等到能放的那一刻才放；castQueueUntil 前放不出來就失敗） */
  castQueue: string | null;
  castQueueUntil: number;
  casting: FireArrowCast | null;
  gold: number;
  exp: number;
  kills: number;
  /** 本場掉寶機率加成（打野怪累積，2026-12-05 使用者：每層 +10%） */
  lootBonus: number;
  /** 裝備欄（固定 6 格，道具、防具、武器共用，空格為 null）：擺在這裡才會生效；同類型、同一件都可以重複裝（武器也可以多把），數值疊加 */
  items: (ItemStack | null)[];
  /** 臨時包包（2026-12-06 使用者：關卡內不顯示場外倉庫，只有臨時包包）：
   *  本場掉落、裝備欄放不下的、從裝備欄卸下的東西都放這裡，不限格數、放著不生效；結算時自己的東西放回倉庫，掉落的由系統挑選帶回 */
  bag: ItemStack[];
  /** 每秒回血 */
  regen: number;
  /** 冷卻縮減 0..0.5 */
  cdr: number;
  /** 護甲：受到的傷害 × 60 / (60 + 護甲) */
  armor: number;
  /** 女神祝福結束時間 */
  blessUntil: number;
  /** 女神服務的冷卻（何時可再用） */
  goddessReadyAt: { repair: number; bless: number };
  /** 這場打怪拿到的金幣（結算時存進場外金幣） */
  goldEarned: number;
  /** 掉落金幣倍率（由場外金幣決定） */
  goldMult: number;
  /** 普攻計數（騎士：每第 3 下擊退） */
  swingCount: number;
  /** 溫泉回血：累積量（每秒顯示一次數字） */
  springAcc: number;
  springNextAt: number;
  /** 盾牌衝鋒中（騎士）：目標點、最晚結束時間、已撞過的敵人；null＝沒有在衝鋒 */
  charge: { tx: number; ty: number; endAt: number; hit: EntityId[]; flat?: number } | null;
  /** 旋風迴旋斬結束時間（騎士大招） */
  spinUntil: number;
  /** 旋風迴旋斬下一次造成傷害的時間 */
  spinTickAt: number;
  /** 旋風迴旋斬：轉了第幾下（破防旋斬用）、旋轉中（偵測結束放終結劍氣） */
  spinTicks: number;
  spinOn: boolean;
  /** 減傷狀態結束時間（騎士：堅守之盾） */
  guardUntil: number;
  /** 減傷比例 0..1 */
  guardReduce: number;
  /** 騎士天賦（2026-12-07）：舉盾中（偵測盾放下）、不動如山累積的傷害、守護者之怒待用的額外傷害、
   *  鐵壁迴響結束時間、盾陣結束時間、不倒誓言下次可觸發時間 */
  guardOn: boolean;
  /** 弓箭手天賦（2026-12-07）：致命層數、必殺之眼到期、上次翻滾結束時間、這次藥水狂熱已延長秒數、獵殺衝刺到期 */
  lethalStacks: number;
  /** 祭司天賦（2026-12-07）：護盾量與到期、不流血之誓到期、護佑之風到期與減傷、
   *  持續聖光（每秒回復量、到期、下次跳、施放者）、神聖祝福（施放者 sancBy、到期 sancUntil：守護之翼／神聖激勵／神聖餘輝用） */
  shieldHp: number;
  shieldUntil: number;
  oathUntil: number;
  windGuardUntil: number;
  windGuardPct: number;
  lingerAmt: number;
  lingerUntil: number;
  lingerNextAt: number;
  lingerBy: EntityId;
  sancBy: EntityId;
  sancUntil: number;
  /** 神聖祝福天賦：神聖激勵（被祝福者造成的傷害）、守護之翼（周圍其他友方的減傷與範圍） */
  sancInspire: number;
  sancWings: number;
  sancWingsR: number;
  killerUntil: number;
  rollEndAt: number;
  frenzyExt: number;
  killDashUntil: number;
  guardAbsorb: number;
  wrathFlat: number;
  echoUntil: number;
  formationUntil: number;
  neverFallAt: number;
  /** 被暈眩（Boss 雙斧跳砍）：這段時間不能移動、攻擊、放技能 */
  stunUntil: number;
  /** 流血（Boss 普攻）：層數、結束時間、下一次扣血時間、每層每次傷害 */
  bleedStacks: number;
  bleedUntil: number;
  bleedNextAt: number;
  bleedDmg: number;
  /** 疾風藥劑效果結束時間 */
  hasteUntil: number;
  /** 狂怒藥劑效果結束時間 */
  furyUntil: number;
  /** 角色等級（每一關從 1 開始） */
  level: number;
  /** 場外等級（2026-12-08，進關卡時帶入、關卡內不變）：素質＝關卡內等級＋場外等級−1 級的素質（場外 1 級＝沒有加成） */
  outerLevel: number;
  /** 還沒分配的技能點 */
  skillPoints: number;
  /** 各技能等級（0＝還沒學；配點的等級，戰鬥用的等級請用 leveling.ts skillLv） */
  skillLevels: Record<string, number>;
  /** 天賦給的「所有技能等級 +N」（法師博學多聞；可突破上限）。recomputeStats 依天賦設定 */
  skillLvBonus: number;
  /**
   * 副職專精天賦（2026-12-08 關卡內借用技能）：借來的副職技能代號 → 固定等級（5，突破後 10）。
   * 順序＝天賦格順序。不用技能點、不能升級、不吃 skillLvBonus；沒借＝空物件。見 systems/heroes.ts updateBorrowed
   */
  borrowed: Record<string, number>;
  /** 手動施放指向型技能時的目標點（翻滾射擊往滑鼠方向） */
  castTx: number | null;
  castTy: number | null;
  /** 元素石（裝備欄）：物理技能每次傷害的額外加成，以及是否帶燃燒／凍結 */
  physBonus: number;
  elemFire: boolean;
  elemIce: boolean;
  /** 弓箭手：藥水狂熱結束時間與攻速加成（0.05＝+5%） */
  frenzyUntil: number;
  frenzyBonus: number;
  /** 弓箭手：索命箭（大招）結束時間 */
  deathMarkUntil: number;
  /** 弓箭手：翻滾中（目標點、結束時間）；null＝沒有在翻滾 */
  roll: { tx: number; ty: number; endAt: number } | null;
  /** 無敵結束時間（祭司絕招・神聖祝福）：期間不受任何傷害 */
  invulnUntil: number;
  /** 裝備詞條（recomputeStats 算）：額外暴擊率、普攻攻速、物理／法術技能傷害、元素傷害、傷害範圍、
   *  技能數量 +N（有數量標籤的技能）、召喚物 +N（有召喚標籤的技能） */
  critBonus: number;
  atkSpeed: number;
  physDmg: number;
  spellDmg: number;
  elemDmg: { fire: number; holy: number };
  areaMult: number;
  /** 投射物／目標／次數 +N（裝備詞條，2026-12-07 使用者：數量拆成三種） */
  projExtra: number;
  targetExtra: number;
  timesExtra: number;
  summonExtra: number;
  /** 動態追加的技能標籤（裝備／天賦），查詢一律用 data/skill-tags.ts 的 hasSkillTag／skillTags */
  extraSkillTags: ExtraSkillTags;
  /** 天賦有效配點（2026-12-07，進關卡時帶入，含借用格生效的路線）：樹代號 → 節點代號 → 級數。查詢用 systems/talent-fx.ts 的 tl() */
  talents: Record<string, Record<string, number>>;
  /** 天賦計數器（連珠火球的發數等），key 自訂 */
  talentCount: Record<string, number>;
  /** 屬性點（2026-12-07，轉生素質藥水；進關卡時從存檔帶入，關卡內不變）。key 見 data/attributes.ts */
  attrs: { str: number; agi: number; vit: number; int: number; dex: number; luk: number };
  /** 屬性點衍生（recomputeStats 算）：依傷害類型加的攻擊力（取用一律走 attributes.ts atkFor）、
   *  技能傷害 %（普攻也吃）、閃避率（敵人普攻／投射物）、完全迴避率（所有傷害）、異常抗性（縮短持續時間）、
   *  魔法防禦（敵人法術傷害，公式比照護甲）、特殊效果觸發機率加成（相對，用 procChance） */
  physAtk: number;
  spellAtk: number;
  rangedAtk: number;
  skillDmg: number;
  dodge: number;
  evade: number;
  statusResist: number;
  mdef: number;
  procBonus: number;
  /** 本場統計（結算畫面用） */
  stats: HeroRunStats;
}

/** 單場統計（2026-12-06 結算畫面）：傷害以「實際扣掉的生命」計（不含溢出） */
export interface HeroRunStats {
  /** 本場獲得的經驗 */
  expEarned: number;
  /** 各技能對一般敵人（含野怪）的傷害，key＝技能代號（見 data/skill-names.ts） */
  dmgEnemy: Record<string, number>;
  /** 各技能對 Boss 的傷害 */
  dmgBoss: Record<string, number>;
  /** 自身承受的傷害：一般敵人／Boss／野怪 */
  /** env＝地獄環境傷害（2026-12-07；有受到才會出現這個欄位） */
  taken: { enemy: number; boss: number; camp: number; env?: number };
  /** 自身的生命恢復（實際回到的量，滿血溢出不算），key＝來源：spring 溫泉、potion 藥水、regen 每秒回血、祭司技能代號 */
  heal: Record<string, number>;
  /** 祭司的治療輸出（依技能）：治療自己／隊友／女神（實際回到的量） */
  healDone: Record<string, { self: number; ally: number; goddess: number }>;
}

/** 掉落來源（統計用） */
export type LootSource = 'boss' | 'boarKing' | 'camp' | 'elite' | 'normal';

/** 傷害來源分類（自身承受傷害統計用） */
export type DamageFrom = 'enemy' | 'boss' | 'camp' | 'env';

/** 裝備品質：0 普通、1 精良、2 稀有、3 傳說（2026-12-06 掉落四層判定） */
export type Quality = 0 | 1 | 2 | 3;

/** 詞條代號（見 data/affixes.ts） */
export type AffixKey =
  | 'atkPct' | 'armor' | 'maxHp' | 'regen' | 'speedPct' | 'cdr' | 'crit'
  | 'atkSpeed' | 'physDmg' | 'spellDmg' | 'elemDmg' | 'area' | 'skillCount' | 'targetCount' | 'timesCount' | 'summon';

/** 一條詞條：代號、階數 1～4；元素傷害的元素 */
export interface AffixRoll {
  k: AffixKey;
  t: 1 | 2 | 3 | 4;
  elem?: 'fire' | 'holy';
}

export interface ItemStack {
  id: ItemId;
  charges: number;
  /** 本場掉落撿到的（結算時列出；沒被選的自動賣掉）。存檔時會被清掉 */
  loot?: boolean;
  /** 品質（沒寫＝普通；商人買的都是普通） */
  q?: Quality;
  /** 詞條（條數＝品質決定） */
  affixes?: AffixRoll[];
}

export interface Enemy extends Positioned {
  kind: EnemyKind;
  /** 護甲（2026-12-07，見 data/enemies.ts ENEMY_ARMOR）：減免物理類傷害 */
  armor: number;
  /** 魔法防禦（2026-12-07 難度效果定案）：公式同護甲，減免法術類傷害 */
  mdef: number;
  facing: 1 | -1;
  moving: boolean;
  hp: number;
  maxHp: number;
  atk: number;
  speed: number;
  radius: number;
  range: number;
  attackCd: number;
  attackReadyAt: number;
  knockResist: number; // 0..1，越高越難擊退
  stunResist: number; // 0..1，越高僵直越短
  stunUntil: number;
  kvx: number; // 擊退速度
  kvy: number;
  targetHeroId: EntityId | null;
  /** 正在打的召喚物（鳳凰）；目標優先順序：嘲諷 > 召喚物 > 英雄 > 女神（2026-12-04 使用者定） */
  targetSummonId: EntityId | null;
  inside: boolean; // 進入城牆後就不能再出去
  /** 被動「行軍衝刺」中（附近沒英雄、在城牆外） */
  sprinting: boolean;
  /** 走哪一路（0 上、1 中、2 下）、目前要走向第幾個路徑點 */
  lane: number;
  wp: number;
  attackAnimUntil: number;
  /** 被嘲諷：這段時間內只會追打 tauntBy 這位英雄 */
  tauntUntil: number;
  tauntBy: EntityId;
  /** 菁英：體型大、血多、打得痛 */
  elite: boolean;
  /** Boss（Boss 波的敵方英雄；2026-12-08 起第 1 章第 5／10／15／20 波，三路各一隻） */
  boss: boolean;
  /** Boss 波的 Boss：這隻的金錢、經驗，這一波合計掉幾件，屬於第幾波（0 起算；測試召喚的 Boss 沒有這欄，照 ENEMIES 舊數值） */
  bossReward?: { gold: number; exp: number; loot: number; wave: number };
  /** 未受狂暴影響的攻擊力（Boss 用） */
  baseAtk: number;
  /** Boss 技能：旋風斧 */
  spinReadyAt: number;
  spinUntil: number;
  spinTickAt: number;
  /** 原本的移動速度（被冰原石緩速時用來還原） */
  speedBase: number;
  /** 火原石・燃燒：結束時間、下一次跳傷害的時間、每次傷害、施放者 */
  burnUntil: number;
  burnNextAt: number;
  burnDmg: number;
  burnBy: EntityId;
  /** 法師燃燒（2026-12-07 天賦）：和火原石燃燒是兩種狀態、傷害疊加。每層每次傷害 mburnDmg、層數 mburnStacks */
  mburnUntil: number;
  mburnNextAt: number;
  mburnDmg: number;
  mburnStacks: number;
  mburnBy: EntityId;
  /** 破防（2026-12-07 騎士普攻天賦）：破防層數、到期時間；每層削減護甲比例、層數上限、粉碎、施加者（數值看最後施加的騎士） */
  brkStacks: number;
  brkUntil: number;
  brkPer: number;
  brkMax: number;
  brkCrush: boolean;
  brkBy: EntityId;
  /** 冰原石・凍結：凍結結束時間（被打就解凍）、下一次可以再被凍結的時間、緩速結束時間（Boss 不會被凍結，改成緩速） */
  frozenUntil: number;
  /** 弓箭手天賦（2026-12-07）：凍結碎冰的額外倍率（元素效果強度，0＝用預設 0.2）；
   *  鷹眼凝視、震退、索命印記的到期時間與施加者 */
  shatterBonus: number;
  /** 祭司天賦（2026-12-07）：聖痕層數、到期、每層易傷、上限、施加者；審判下次可引爆的時間 */
  hmStacks: number;
  hmUntil: number;
  hmPer: number;
  hmMax: number;
  hmBy: EntityId;
  judgeReadyAt: number;
  gazeUntil: number;
  gazeBy: EntityId;
  knockedUntil: number;
  knockedBy: EntityId;
  markUntil: number;
  markBy: EntityId;
  freezeReadyAt: number;
  slowUntil: number;
  /** 範圍緩速（天賦炎獄漩渦，2026-12-07）：比例與到期時間（每 tick 由風暴刷新） */
  zoneSlow: number;
  zoneSlowUntil: number;
  /** Boss 獸人戰士的技能狀態（只有 Boss 有） */
  bossState?: BossState;
  /** 野區野怪才有 */
  camp?: CampMob;
  /** 祖靈薩滿／咒幻師 Boss 的招式狀態（2026-12-08，systems/boss-orc.ts） */
  orcState?: OrcBossState;
  /** 祖靈薩滿：魂盾（永久，上限 15% 生命）、魂靈復甦的護盾（可超過上限、限時） */
  shield?: number;
  shield2?: number;
  shield2Until?: number;
  /** 被祖靈薩滿「靈魂連結」：受到的傷害部分轉給 linkBy（到 linkUntil 或距離太遠斷線） */
  linkBy?: EntityId;
  linkUntil?: number;
  /** 咒幻師「熱血狂熱」：攻速、移速加成到這個時間 */
  frenzyUntil?: number;
  /** Boss 召喚物（敵方幽魂狼、血魄圖騰）：沒有獎勵、不擋清場；ax/ay＝圖騰插的位置（不會被推走） */
  bossSummon?: { kind: 'wolf' | 'totem'; ownerId: EntityId; until: number; ax: number; ay: number; tickAt: number };
  /** 祖靈薩滿「魂靈復甦」復活的小兵（2026-12-08 使用者定：再被殺不給金錢、經驗、掉落） */
  revived?: boolean;
}

/** 祖靈薩滿／咒幻師 Boss 的出招（2026-12-08）：centered＝以她為中心的預警圈，她站著不動 */
export type OrcBossAction =
  | { kind: 'tide' | 'link' | 'revive' | 'frenzy' | 'shift' | 'howl'; warnUntil: number }
  | { kind: 'claw'; warnUntil: number; dirX: number; dirY: number }
  | { kind: 'pounce'; warnUntil: number; until: number; fx: number; fy: number; tx: number; ty: number; hit: EntityId[] }
  | { kind: 'retreat'; until: number; dx: number; dy: number };
export interface OrcBossState {
  act: OrcBossAction | null;
  /** 各招下次可用時間（basic 普攻以外） */
  readyAt: Record<string, number>;
  /** 半血絕招放過了沒（薩滿：魂靈復甦第一次；咒幻師：變狼） */
  halfDone: boolean;
  /** 靈魂連結：這次連結吃到的傷害、連結到期 */
  linkTaken: number;
  linkUntil: number;
  /** 咒幻師：已永久變成夜影狼、獸－狂熱層數（每層 +3% 攻速）、下次加層時間、月嚎破綻到期 */
  wolf: boolean;
  beast: number;
  beastNextAt: number;
  breachUntil: number;
  /** 熱血狂熱的自身扣血：到期時間、每秒扣多少 */
  drainUntil: number;
  drainPerSec: number;
  /** 祖靈薩滿：整場已疊出的魂盾總量（上限 SHAMAN_BOSS.shieldTotalCap × 最大生命） */
  shieldGiven: number;
}

/** Boss 延遲落地的範圍攻擊（普攻落點、爆裂、詛咒、圖騰升起）：at 時在 (x,y) 半徑 r 判定 */
export interface OrcStrike {
  at: number;
  x: number;
  y: number;
  r: number;
  ownerId: EntityId;
  atk: number;
  mult: number;
  kind: 'soulFire' | 'hexBolt' | 'curse' | 'burst' | 'totem';
  /** 普攻打的是召喚物（鳳凰）時，落地時也打它 */
  summonId?: EntityId;
}

/** Boss 獸人戰士（2026-12-04 使用者設計）：每個招式先「預警」再出手 */
export type BossAction =
  | { kind: 'throw'; until: number; tx: number; ty: number }
  | { kind: 'fetch'; until: number }
  | { kind: 'chain'; warnUntil: number; until: number; tickAt: number }
  | { kind: 'jump'; warnUntil: number; until: number; fx: number; fy: number; tx: number; ty: number }
  | { kind: 'tornado'; warnUntil: number; until: number; tickAt: number };
export interface BossState {
  act: BossAction | null;
  throwReadyAt: number;
  chainReadyAt: number;
  jumpReadyAt: number;
  tornadoReadyAt: number;
  /** 地上的紅斧：落地時間、消失時間、下一次危險區傷害時間 */
  axe: { x: number; y: number; landAt: number; until: number; tickAt: number; landed: boolean } | null;
}

export type ProjectileKind = 'fireball' | 'axe' | 'holyBolt' | 'fireBomb' | 'shield' | 'arrow' | 'deathArrow';

/** 持續性的範圍效果：火焰龍捲風（會移動追怪）、燃燒地面（不動） */
export type ZoneKind = 'fireStorm' | 'burnGround' | 'scorch';
export interface Zone extends Positioned {
  kind: ZoneKind;
  ownerId: EntityId;
  radius: number;
  endAt: number;
  nextTickAt: number;
  tickInterval: number;
  damageMult: number;
  baseAtk: number;
  /** 移動速度（0＝不動） */
  speed: number;
  /** 正在追的敵人（0＝沒有） */
  targetId: EntityId;
  /** 天賦（火風暴，2026-12-07）：生成時間與初始半徑（火焰龍捲：每秒半徑 +growth 比例）、吸力、緩速比例、引火、熾焰之心易傷比例 */
  born?: number;
  baseRadius?: number;
  growth?: number;
  pull?: number;
  slow?: number;
  kindle?: boolean;
  vuln?: number;
}
export interface Projectile extends Positioned {
  kind: ProjectileKind;
  team: Team;
  ownerId: EntityId;
  targetId: EntityId; // 追蹤目標；0 = 打神像
  speed: number;
  vx: number;
  vy: number;
  damageMult: number;
  baseAtk: number;
  splash: number;
  expireAt: number;
  /** 飛盾：飛回騎士身上中（去程為 false） */
  returning?: boolean;
  /** 飛盾：這一趟已經打過的敵人 */
  hitIds?: EntityId[];
  /** 飛盾：去程的起點與最遠距離 */
  ox?: number;
  oy?: number;
  maxDist?: number;
  /** 翻滾射擊天賦（2026-12-07）：擊退初速（衝擊箭）、穿透時已打過的敵人用 hitIds */
  knock?: number;
  /** 無盡追獵：這支索命箭靠擊殺多拿了幾次追蹤 */
  bonusHits?: number;
  /** 聖光彈跳：還能彈幾次、已打過的敵人用 hitIds */
  bounces?: number;
  /** 飛盾：每次命中額外加上的固定傷害（天賦護甲／生命上限轉換，2026-12-07） */
  flatDmg?: number;
  /** 箭矢：算哪個技能的傷害（arrow 普攻、tumble 翻滾射擊） */
  skill?: string;
  /** 索命箭：還剩幾次傷害、下一次可以造成傷害的時間、索敵範圍（角色攻擊範圍） */
  hitsLeft?: number;
  nextHitAt?: number;
  seekRange?: number;
}

/** 召喚物：火焰法師的火鳳凰（死亡變成蛋，過一段時間復活） */
export interface Summon extends Positioned {
  kind: 'phoenix';
  ownerId: EntityId;
  hp: number;
  maxHp: number;
  /** 'alive'＝飛行戰鬥中，'egg'＝鳳凰蛋（2026-12-04 起敵人也會打蛋；打破就不會孵化，時間到才復活） */
  phase: 'alive' | 'egg';
  /** 鳳凰：持續時間結束；蛋：復活時間 */
  phaseEndsAt: number;
  facing: 1 | -1;
  targetId: EntityId;
  /** 守備點：召喚的位置。鳳凰不跟隨法師，只在這附近找敵人（2026-12-04 使用者定） */
  ax: number;
  /** 沒有敵人時盤旋的中心（2026-12-04：不再飛回召喚處，就地盤旋）；undefined＝還沒設定 */
  hx?: number;
  hy?: number;
  ay: number;
  /** 下一次火焰吐息的時間 */
  nextShotAt: number;
  nextHitAt: number;
}

/** 守護對象（活體的女神化身）：有血量，會用基礎攻擊保護自己 */
export interface Statue {
  id: EntityId;
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  atk: number;
  /** 自衛攻擊距離（從女神中心算） */
  range: number;
  attackInterval: number;
  attackReadyAt: number;
  /** 被動「自癒守護」等級（1～10）與下一次回復的時間 */
  regenLevel: number;
  regenAt: number;
}

/** 排程動作：讓技能可以精確到毫秒的時間軸 */
export type Scheduled =
  /** 烈焰新星天賦（2026-12-07）：後續波（二段爆發／三連爆，wave＝第幾波 1 起）或餘震 */
  | { type: 'novaWave'; at: number; heroId: EntityId; wave: number; aftershock?: boolean }
  /** volley：第幾輪（0＝本體；1＝天賦「第二輪」，傷害 50%） */
  | { type: 'fireArrowLaunch'; at: number; heroId: EntityId; targetId: EntityId; index: number; volley?: number }
  | { type: 'fireArrowHit'; at: number; heroId: EntityId; targetId: EntityId; index: number; x: number; y: number; volley?: number }
  /** 祭司・治癒之風：第 index 跳，從 fromId 跳到 toId 並治療 */
  | { type: 'healWindHop'; at: number; heroId: EntityId; fromId: EntityId; toId: EntityId; index: number; amount: number;
      /** 天賦：跳到敵人（風之裁決）、同一位第幾次被跳到（源源不絕）、最後一跳（甘霖） */
      enemy?: boolean; nth?: number; last?: boolean }
  /** 騎士盾牌衝鋒天賦「餘震」：在落地點再震一次 */
  | { type: 'whirlWave'; at: number; heroId: EntityId }
  /** 聖光束再放一次（二度聖光、迴響祈禱）：mult＝治療量與傷害倍率 */
  /** 神聖祝福結束（神聖餘輝光爆） */
  | { type: 'sanctuaryEnd'; at: number; heroId: EntityId; targetId: EntityId }
  | { type: 'smitePulse'; at: number; heroId: EntityId; x: number; y: number; mult: number }
  | { type: 'beamPulse'; at: number; heroId: EntityId; mult: number }
  | { type: 'chargeAftershock'; at: number; heroId: EntityId; x: number; y: number; radius: number; flat: number };

export type WavePhase = 'prepare' | 'spawning' | 'clearing' | 'break' | 'victory' | 'defeat';

export interface SpawnEntry {
  at: number; // 相對波次開始的秒數
  kind: EnemyKind;
  gate: number;
  elite?: boolean;
  boss?: boolean;
  /** 最後一波小怪清完才出場的 Boss（最終決戰） */
  final?: boolean;
}

export interface WaveState {
  index: number; // 0-based，目前（或下一個）波次
  total: number;
  phase: WavePhase;
  phaseEndsAt: number;
  waveStartTime: number;
  /** 本波限時累計暫停了幾秒（2026-12-08 使用者：場上還有 Boss 時 70 秒限時暫停）；限時到＝waveStartTime＋limitPaused＋WAVE_TIME_LIMIT */
  limitPaused?: number;
  /** 目前的休息是 Boss 波後的固定整備時間（畫面顯示「整備中」用） */
  prepBreak?: boolean;
  queue: SpawnEntry[];
  /** 測試模式：暫停出怪（不出新敵人、波次倒數停住） */
  spawnPaused?: boolean;
  /** 最後一波（小怪清完才出 Boss）：'waiting'＝等小怪清完；'pending'＝小怪已清完、finalBossAt 時出 Boss；'spawned'＝Boss 已出場 */
  finalBoss?: 'waiting' | 'pending' | 'spawned';
  finalBossAt?: number;
  /** 測試模式：等著召喚的 Boss 數量（下一步由波次系統生出來，因為要用到地圖） */
  testBosses?: number;
}

export interface GameState {
  tick: number;
  time: number;
  seed: number;
  rng: number;
  nextId: number;
  players: Player[];
  heroes: Hero[];
  enemies: Enemy[];
  projectiles: Projectile[];
  zones: Zone[];
  summons: Summon[];
  scheduled: Scheduled[];
  statue: Statue;
  wave: WaveState;
  /** 野區：開場是否已放好野怪、等待重生的格子 */
  campsReady: boolean;
  campRespawns: { campId: 'A' | 'B' | 'C'; slot: number; at: number }[];
  /** 難度效果（2026-12-07，data/difficulty.ts；開場決定，整場不變） */
  diff: DiffEffects;
  /** 地獄環境傷害（systems/env-hazard.ts）：全隊共用的下次發動時間（0＝還沒開始計時）、預警中的落點 */
  hazard: { nextAt: number; strikes: HazardStrike[] };
  /** 祖靈薩滿／咒幻師 Boss（2026-12-08）：延遲落地的攻擊、最近死掉的小兵（魂靈復甦用）、靈魂爆裂的每人次數紀錄 */
  orcBoss?: { strikes: OrcStrike[]; dead: { e: Enemy; at: number }[]; burstHits: Record<number, number[]> };
}

/** 一個環境傷害落點（2026-12-07）：圓形（r，inner>0 是甜甜圈）或直線（x,y→tx,ty、寬 width） */
export interface HazardStrike {
  id: EntityId;
  shape: HazardShape;
  heroId: EntityId;
  hitAt: number;
  kind: 'circle' | 'line';
  x: number;
  y: number;
  r: number;
  inner: number;
  tx: number;
  ty: number;
  width: number;
}

/** Boss 預警的招式名（畫面依此挑顏色） */
export type BossWarnSkill = 'throw' | 'chain' | 'jump' | 'tornado'
  | 'soulFire' | 'tide' | 'link' | 'totem' | 'revive'
  | 'hexBolt' | 'curse' | 'frenzy' | 'shift' | 'claw' | 'pounce' | 'howl' | 'burst';
export type OrcFxKind = 'soulFire' | 'tide' | 'tideMiss' | 'link' | 'linkEnd' | 'totem' | 'revive' | 'reviveCut'
  | 'hexBolt' | 'curse' | 'burst' | 'wolfSpawn' | 'frenzy' | 'shift' | 'claw' | 'pounce' | 'howl' | 'breach' | 'bolt';

// ---- 事件：規則層輸出給畫面層（只用來播特效／顯示，不回寫狀態） ----
export type GameEvent =
  /** from：英雄受傷時的來源分類（只有 targetKind＝'hero' 有，模擬統計用，2026-12-08） */
  | { type: 'damage'; time: number; targetId: EntityId; targetKind: 'enemy' | 'hero' | 'statue' | 'summon'; amount: number; crit: boolean; x: number; y: number; sourceTeam: Team; skill: string; from?: DamageFrom }
  | { type: 'knock'; time: number; targetId: EntityId; stun: number }
  | { type: 'castStart'; time: number; heroId: EntityId; skill: 'fireArrow'; targetId: EntityId; tx: number; ty: number; castTime: number; count: number }
  | { type: 'fireArrowLaunch'; time: number; heroId: EntityId; targetId: EntityId; index: number; hitTime: number; fromX: number; fromY: number; /** 天賦「流星」 */ meteor?: boolean }
  | { type: 'fireArrowImpact'; time: number; x: number; y: number; hit: boolean; /** 天賦「爆裂」／「流星」的爆炸半徑（0＝沒有） */ burst?: number; meteor?: boolean }
  | { type: 'fireballLaunch'; time: number; projectileId: EntityId; heroId: EntityId }
  | { type: 'fireStormCast'; time: number; heroId: EntityId; zoneId: EntityId; x: number; y: number }
  | { type: 'fireBombLaunch'; time: number; projectileId: EntityId; heroId: EntityId }
  | { type: 'heroSlash'; time: number; heroId: EntityId; x: number; y: number; dirX: number; dirY: number; range: number; heavy: boolean }
  | { type: 'shieldThrow'; time: number; heroId: EntityId; projectileId: EntityId; dirX: number; dirY: number }
  | { type: 'fireNova'; time: number; heroId: EntityId; x: number; y: number; radius: number }
  | { type: 'shieldChargeStart'; time: number; heroId: EntityId; tx: number; ty: number }
  | { type: 'shieldChargeImpact'; time: number; heroId: EntityId; x: number; y: number; radius: number }
  | { type: 'whirlwind'; time: number; heroId: EntityId; radius: number; duration: number }
  | { type: 'phoenixSummon'; time: number; heroId: EntityId; summonId: EntityId; x: number; y: number }
  | { type: 'phoenixDeath'; time: number; summonId: EntityId; x: number; y: number }
  | { type: 'phoenixRebirth'; time: number; summonId: EntityId; x: number; y: number; radius: number }
  | { type: 'phoenixExpire'; time: number; summonId: EntityId; x: number; y: number }
  /** 鳳凰蛋被敵人打破（不會孵化） */
  | { type: 'phoenixEggBreak'; time: number; summonId: EntityId; x: number; y: number }
  | { type: 'phoenixBreath'; time: number; summonId: EntityId; targets: { x: number; y: number; hit: boolean; /** 打到的第一隻敵人（0＝空噴） */ targetId: EntityId }[] }
  | { type: 'shieldTaunt'; time: number; heroId: EntityId; x: number; y: number; radius: number; duration: number; count: number }
  | { type: 'guardianAttack'; time: number; projectileId: EntityId; targetId: EntityId }
  | { type: 'explode'; time: number; x: number; y: number; kind: ProjectileKind; /** 發射者（畫面用：祭司的聖光彈與女神的分開畫） */ ownerId?: EntityId }
  | { type: 'bossSpawn'; time: number; enemyId: EntityId; name: string; final?: boolean }
  /** 最後一波小怪清完，at 秒後 Boss 出場（最終決戰預告） */
  | { type: 'finalBossIncoming'; time: number; at: number }
  | { type: 'bossSpin'; time: number; enemyId: EntityId; radius: number; duration: number }
  /** Boss 出招預警：地上顯示範圍（圓形），until 時出手 */
  | { type: 'bossWarn'; time: number; enemyId: EntityId; x: number; y: number; radius: number; until: number; follow: boolean; skill: BossWarnSkill;
      /** 扇形（夜影狼爪）：朝向角度（地面，0＝+x）與張角；直線（夜影撲擊）：終點 tx/ty、寬 width */
      angle?: number; arc?: number; tx?: number; ty?: number; width?: number }
  /** 祖靈薩滿／咒幻師（2026-12-08）的出手畫面事件：kind 決定特效；x,y,r 是範圍中心；ids 是相關單位（連結對象、復活的小兵） */
  | { type: 'orcBossFx'; time: number; enemyId: EntityId; kind: OrcFxKind; x: number; y: number; r: number; until?: number; ids?: EntityId[]; tx?: number; ty?: number }
  /** 英雄被咒幻師「奉獻詛咒」：治療 −50%、移速 −20% 到 until */
  | { type: 'heroCursed'; time: number; heroId: EntityId; until: number }
  | { type: 'bossThrow'; time: number; enemyId: EntityId; fx: number; fy: number; tx: number; ty: number; landAt: number }
  | { type: 'bossAxeLand'; time: number; enemyId: EntityId; x: number; y: number; radius: number; until: number }
  | { type: 'bossAxePick'; time: number; enemyId: EntityId; x: number; y: number }
  | { type: 'bossChain'; time: number; enemyId: EntityId; radius: number; until: number }
  | { type: 'bossJump'; time: number; enemyId: EntityId; fx: number; fy: number; tx: number; ty: number; landAt: number }
  | { type: 'bossJumpLand'; time: number; enemyId: EntityId; x: number; y: number; radius: number }
  | { type: 'bossTornado'; time: number; enemyId: EntityId; radius: number; until: number }
  | { type: 'heroStun'; time: number; heroId: EntityId; until: number }
  /** 英雄躲開傷害（屬性點）：dodge＝閃避（敵人普攻、投射物）、evade＝完全迴避（所有傷害） */
  | { type: 'heroEvade'; time: number; heroId: EntityId; kind: 'dodge' | 'evade' }
  | { type: 'meleeSwing'; time: number; enemyId: EntityId; tx: number; ty: number }
  | { type: 'enemyDeath'; time: number; enemyId: EntityId; kind: EnemyKind; x: number; y: number; gold: number; exp: number; killerId: EntityId }
  | { type: 'enemySpawn'; time: number; enemyId: EntityId }
  | { type: 'heroDown'; time: number; heroId: EntityId; respawnAt: number }
  | { type: 'heroRespawn'; time: number; heroId: EntityId }
  | { type: 'waveStart'; time: number; index: number; total: number }
  | { type: 'waveClear'; time: number; index: number }
  | { type: 'victory'; time: number }
  | { type: 'defeat'; time: number }
  | { type: 'trade'; time: number; heroId: EntityId; ok: boolean; message: string }
  | { type: 'heal'; time: number; heroId: EntityId; amount: number; /** potion＝喝藥水（畫面放回復特效）；沒有＝噴泉慢慢回 */ source?: 'potion' | 'priest' }
  | { type: 'levelUp'; time: number; heroId: EntityId; level: number }
  | { type: 'statueRegen'; time: number; amount: number }
  | { type: 'campLoot'; time: number; heroId: EntityId; bonus: number }
  /** 掉寶（2026-12-06 簡易掉寶）：從 (x, y) 掉出、飛向英雄；equipped＝直接穿上，否則放進臨時包包 */
  | { type: 'lootDrop'; time: number; heroId: EntityId; itemId: ItemId; x: number; y: number; equipped: boolean; src: LootSource; quality: Quality }
  | { type: 'campReset'; time: number; enemyId: EntityId }
  /** 野豬突擊：預警（直線，從 f 到 t、寬 width）與開始衝刺 */
  | { type: 'hazardWarn'; time: number; strike: HazardStrike }
  | { type: 'hazardHit'; time: number; strike: HazardStrike; hit: EntityId[] }
  | { type: 'campChargeWarn'; time: number; enemyId: EntityId; fx: number; fy: number; tx: number; ty: number; width: number; until: number }
  | { type: 'campCharge'; time: number; enemyId: EntityId; tx: number; ty: number; until: number }
  | { type: 'statueRegenUp'; time: number; level: number }
  | { type: 'buff'; time: number; heroId: EntityId; kind: BuffKind; until: number }
  | { type: 'statueRepair'; time: number; amount: number }
  | { type: 'bless'; time: number; heroId: EntityId; until: number }
  /** 祭司：射出聖光彈 */
  | { type: 'priestBolt'; time: number; heroId: EntityId; projectileId: EntityId }
  /** 祭司：聖光束（治療範圍內友方；statue＝女神也有回到） */
  | { type: 'holyBeam'; time: number; heroId: EntityId; x: number; y: number; radius: number; targets: EntityId[]; statue: boolean }
  /** 祭司：懲戒術落在 (x, y) */
  | { type: 'smite'; time: number; heroId: EntityId; x: number; y: number; radius: number }
  /** 祭司：治癒之風開始施放 */
  | { type: 'healWindCast'; time: number; heroId: EntityId }
  /** 祭司：治癒之風跳一次（金色水流從 fromId 連到 toId） */
  | { type: 'healWindHop'; time: number; heroId: EntityId; fromId: EntityId; toId: EntityId; index: number }
  /** 祭司絕招：神聖祝福（targetId 補滿並無敵到 until） */
  | { type: 'sanctuary'; time: number; heroId: EntityId; targetId: EntityId; until: number }
  | { type: 'arrowLaunch'; time: number; heroId: EntityId; projectileId: EntityId; skill: string; death: boolean; fire: boolean; ice: boolean }
  | { type: 'arrowHit'; time: number; x: number; y: number; death: boolean }
  | { type: 'archerRoll'; time: number; heroId: EntityId; fromX: number; fromY: number; tx: number; ty: number; endAt: number }
  | { type: 'frenzy'; time: number; heroId: EntityId; until: number; bonus: number }
  | { type: 'deathMark'; time: number; heroId: EntityId; until: number }
  | { type: 'freeze'; time: number; enemyId: EntityId; until: number; slow: boolean }
  | { type: 'shatter'; time: number; enemyId: EntityId; x: number; y: number }
