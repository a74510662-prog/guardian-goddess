// 主程式：固定頻率推進規則層（每秒 20 次），畫面層每幀補幀。
import { extraKeep } from './core/systems/talent-fx';
import { Sound } from './audio/sound';
import './style.css';
import './trade.css';
import './bag.css';
import { heroSkin } from './assets/manifest';
import { DT, goldDropMult } from './core/constants';
import { Simulation } from './core/sim';
import { GODDESS_RANGE, SHOP_RANGE } from './core/data/items';
import type { Command, GameEvent, HeroKind } from './core/types';
import { InputManager } from './input/input';
import { loadSprites } from './render/billboard';
import { GameView, heroSpriteOverride, heroAnimOverride, heroModelOverride, type PickTarget } from './render/view';
import { addGold, bestWaveAt, claimLoot, getAttrs, getLoadout, getOuter, getRebirths, heroName, loadSave, recordResult, storageCap } from './save/storage';
import { borrowedSkills, effectiveTalents } from './core/systems/talents';
import { collectLoot, type LootEntry } from './core/systems/loot';
import { LOOT, lootBuybackPrice, lootSellPrice } from './core/data/loot';
import { QUALITY_NAMES } from './core/data/affixes';
import { renderEndScreen } from './ui/end-screen';
import { ITEMS } from './core/data/items';
import { FIRE_MAGE, HEROES, KNIGHT_LEON, PLAYABLE_HEROES, PRIEST, archerRange } from './core/data/heroes';
import { gateDetour } from './core/data/map';
import { BagPanel } from './ui/bag';
import { SkillPanel } from './ui/skills-panel';
import { autoSkillPanel, loadAutoSkill } from './ui/auto-skill-panel';
import { pickAutoSkill } from './core/systems/auto-skill';
import { Hub } from './ui/hub';
import { nextTheme } from './ui/theme';
import './hub.css';
import './talent.css';
import './light.css';
import { TradeDialog } from './ui/dialog';
import { Hud } from './ui/hud';
import { GameCursor } from './ui/cursor';
import { SettingsPanel } from './ui/settings-panel';
import { actionFor, KEY_ACTIONS, onSettings, settings, type Settings } from './settings';
import { GamepadInput } from './input/gamepad';
import './settings.css';

const gameCursor = new GameCursor();
// 2026-12-09：CSS 變數裡的相對網址會以 CSS 檔（assets/）為基準，線上版變成 assets/assets/… 而 404；改成絕對網址
// 介面金幣圖示（2026-12-06 HUM-I04 王國星紋金幣定稿）：CSS 用 var(--coin-icon)
document.documentElement.style.setProperty('--coin-icon', `url(${new URL(`${import.meta.env.BASE_URL}assets/shared/coin/coin_icon.webp`, document.baseURI).href})`);
// 2026-12-07 大陸地圖（批次018 WLD-E01）：CSS 用 var(--world-map)
document.documentElement.style.setProperty('--world-map', `url(${new URL(`${import.meta.env.BASE_URL}assets/shared/ui/world_map.webp`, document.baseURI).href})`);

const LOCAL_PLAYER = 1;
const CHAPTER = 1;
const MAX_STEPS_PER_FRAME = 5;

const app = document.querySelector<HTMLDivElement>('#app')!;
const stage = document.createElement('div');
stage.className = 'stage';
app.appendChild(stage);

const loading = document.createElement('div');
loading.className = 'screen';
loading.innerHTML = '<div class="loading">載入中…</div>';
app.appendChild(loading);

async function boot(): Promise<void> {
  try {
    await loadSprites();
  } catch (err) {
    loading.innerHTML = `<div class="loading">素材載入失敗，請重新整理<br><small>${String(err)}</small></div>`;
    return;
  }
  loading.remove();

  const view = new GameView(stage);
  const sound = new Sound();
  // 英雄頭上名稱（2026-12-08）：本機英雄用玩家取的名字，其他英雄用職業名
  view.heroLabel = (kind, playerId) => {
    const k = kind as HeroKind;
    if (playerId === LOCAL_PLAYER) return heroName(loadSave(), k);
    return HEROES[k]?.name ?? kind;
  };
  const input = new InputManager(stage);
  const hud = new Hud(app);
  hud.root.style.display = 'none';
  // 2026-12-08 使用者：遊戲手把（左搖桿移動、按鈕對應快捷鍵、右搖桿轉視角／縮放）
  const pad = new GamepadInput();
  pad.onRotate = (rad) => { if (running) view.rotateRad(rad); };
  pad.onZoom = (r) => { if (running) view.zoomScale(r); };
  pad.onConnect = (_name, on) => { if (running) hud.toast(on ? '🎮 已連接手把' : '🎮 手把已中斷', on); };
  pad.actionName = (a) => (KEY_ACTIONS.find((x) => x.id === a)?.name ?? a).replace(/（.*）/, '');
  pad.canHint = () => running && !paused;
  const bag = new BagPanel(app);
  const skillPanel = new SkillPanel(app);
  let dialog: TradeDialog | null = null;
  /** 下一個 tick 要送出的交易指令 */
  let pendingCmds: Command[] = [];
  /** 點了遠處的商人／女神：自動走過去 */
  /** detour：要繞城門（點小地圖的長距離移動） */
  /** 點了 NPC／女神、正在走過去：到了才開對話框 */
  let pendingOpen: Exclude<PickTarget, null> | null = null;
  let autoTarget: { x: number; y: number; range: number; marker?: boolean; detour?: boolean } | null = null;
  /** 自動移動目前瞄準的點（繞城門時是城門），換點時重算卡住判斷 */
  let autoAim = '';
  // 滑鼠點地面：放開後英雄繼續走到最後點的位置（不必一直按住）
  let clickTarget: [number, number] | null = null;
  let autoBest = Infinity;
  // 自動尋敵戰鬥（2026-12-03 使用者要求）：開關記在 localStorage，下一場沿用
  let autoHunt = localStorage.getItem('gg-auto-hunt') === '1';
  let huntTargetId: number | null = null;
  function setAutoHunt(on: boolean): void {
    autoHunt = on;
    huntTargetId = null;
    localStorage.setItem('gg-auto-hunt', on ? '1' : '0');
    hud.setAutoHunt(on);
    if (on && guardAnchor) setGuard(false);
  }
  // 2026-12-04 使用者：原地警戒——以開啟時的位置為中心，只在 10 公尺內迎擊，沒有敵人就回原地（和自動戰鬥二選一）
  const GUARD_RADIUS = 10;
  let guardAnchor: { x: number; y: number } | null = null;
  function setGuard(on: boolean): void {
    const hero = sim?.state.heroes.find((x) => x.id === localHeroId);
    guardAnchor = on && hero ? { x: hero.x, y: hero.y } : null;
    huntTargetId = null;
    hud.setGuard(!!guardAnchor);
    if (guardAnchor && autoHunt) setAutoHunt(false);
  }
  hud.onToggleGuard = () => setGuard(!guardAnchor);
  hud.setAutoHunt(autoHunt);
  hud.onToggleAutoHunt = () => setAutoHunt(!autoHunt);
  // 2026-12-04 使用者：點小地圖直接前往該處（會經城門繞行）
  hud.onMinimapLook = (x, y) => view.lookAtPoint(x, y);
  hud.onMinimapClick = (x, y) => {
    if (!running || paused) return;
    clickTarget = null;
    autoTarget = { x, y, range: 0.4, marker: true, detour: true };
    autoBest = Infinity;
    autoStuck = 0;
    autoAim = '';
  };
  let autoStuck = 0;
  let mouseX = -1;
  let mouseY = -1;

  let sim: Simulation | null = null;
  let running = false;
  let ended = false;
  let acc = 0;
  let last = performance.now();
  let localHeroId = 0;

  const endScreen = document.createElement('div');
  endScreen.className = 'screen end';
  endScreen.style.display = 'none';
  app.appendChild(endScreen);

  /** 依存檔套用英雄外觀（遊戲中的角色圖與操作台頭像） */
  function applySkin(): string {
    const save = loadSave();
    for (const k of PLAYABLE_HEROES) {
      const sk = heroSkin(k, save.skins[k]);
      heroSpriteOverride[k] = sk.sprite;
      heroModelOverride[k] = sk.model;
      heroAnimOverride[k] = { walk: sk.walk, attack: sk.attack, cast: sk.cast, roll: sk.roll, walkBack: sk.walkBack, idleBack: sk.idleBack, ult: sk.ult, death: sk.death };
    }
    const skin = heroSkin(save.hero, save.skins[save.hero]);
    hud.setHero(save.hero);
    hud.setPortrait(skin.portrait);
    return skin.sprite;
  }
  // 2026-12-07 使用者：關卡外改成左側選單＋右側大框的主選單（集會所、出征、總覽、天賦、裝備、圖鑑、設定）
  const hub = new Hub(app, { chapter: CHAPTER, chapterName: '第一章・人類　王都城鎮', goldMult: goldDropMult });
  hub.onStart = () => startGame();
  hub.onSkinChange = () => {
    applySkin();
    hub.render();
  };
  hub.onHeroChange = (kind) => {
    applySkin();
    // 標題背景的角色也換掉
    sim = new Simulation({ seed: 1, players: [{ id: LOCAL_PLAYER, hero: kind }] });
    view.reset(sim, LOCAL_PLAYER);
  };
  /** 回到主選單：依設定換一套配色 */
  function showHub(): void {
    autoSkillPanel().close();
    nextTheme();
    hub.show('sortie');
  }

  function startGame(): void {
    sound.unlock();
    sound.setMusic('battle');
    const seed = Math.floor(Math.random() * 2 ** 31);
    // 測試用：網址加 ?wave=4 可直接從第 4 波開始
    const startWave = Number(new URLSearchParams(location.search).get('wave')) || 1;
    applySkin();
    // 帶入上一場保留的裝備（金錢每場從 0 開始）
    const save = loadSave();
    const heroKind = save.hero;
    const lo = getLoadout(save, heroKind);
    sim = new Simulation({
      seed, startWave,
      // 2026-12-07 難度效果：出征頁選的難度（1～30 階）
      difficulty: hub.selectedTier(),
      // 2026-12-05 使用者：場內金幣每場從 0 開始；場外金幣決定掉落倍率
      // 2026-12-07：屬性點（轉生素質）、天賦（自己的配點＋借用格）進關卡時套用
      players: [{
        id: LOCAL_PLAYER, hero: heroKind, gold: 0, goldMult: goldDropMult(save.gold), items: lo.items, bag: [], attrs: getAttrs(save, heroKind).alloc,
        talents: effectiveTalents(heroKind, save.talents, getRebirths(save, heroKind)),
        // 2026-12-08：副職專精天賦格裡的副職技能（固定 5 級，轉生 10 次突破 10 級）
        borrowed: borrowedSkills(heroKind, save.talents, getRebirths(save, heroKind)),
        // 2026-12-08：場外等級 1:1 加在起始素質上（關卡內等級仍從 1 開始）
        outerLevel: getOuter(save, heroKind).lv,
      },
      // 測試用（只在本機開發版）：網址加 ?extra=knightLeon,priest 多放幾位英雄（多英雄頭上血條截圖用）
      ...(import.meta.env.DEV ? (new URLSearchParams(location.search).get('extra') ?? '').split(',').filter((k) => PLAYABLE_HEROES.includes(k as HeroKind))
        .map((k, i) => ({ id: LOCAL_PLAYER + 1 + i, hero: k as HeroKind })) : []),
      ],
    });
    localHeroId = sim.state.players.find((p) => p.id === LOCAL_PLAYER)!.heroId;
    // 新的一場：原地警戒的位置不沿用
    if (guardAnchor) setGuard(false);
    // 測試用（只在本機開發版）：自動截圖腳本可以直接改等級、技能
    if (import.meta.env.DEV) (window as unknown as { __sim: Simulation }).__sim = sim;
    if (!dialog) {
      dialog = new TradeDialog(app, sim.map);
      dialog.onRequest = (r) => {
        if (!sim) return;
        const tick = sim.state.tick + 1;
        if (r.type === 'buy') pendingCmds.push({ type: 'buy', tick, playerId: LOCAL_PLAYER, shop: r.shop, itemId: r.itemId });
        // 臨時包包的東西用 bagIndex
        else if (r.type === 'sell') pendingCmds.push({ type: 'sell', tick, playerId: LOCAL_PLAYER, slot: r.slot, bagIndex: r.bagIndex });
        else pendingCmds.push({ type: 'goddess', tick, playerId: LOCAL_PLAYER, service: r.service });
      };
      dialog.onClose = () => {
        autoTarget = null;
      };
      if (import.meta.env.DEV) (window as unknown as { __dialog: TradeDialog }).__dialog = dialog;
    }
    dialog.close();
    bag.toggle(false);
    pendingCmds = [];
    // 上次設成手動施放的技能，這場沿用
    for (const skill of JSON.parse(localStorage.getItem(`gg-manual-${heroKind}`) ?? '[]') as string[]) {
      pendingCmds.push({ type: 'setAutoCast', tick: 1, playerId: LOCAL_PLAYER, skill, auto: false });
    }
    autoTarget = null;
    view.reset(sim, LOCAL_PLAYER);
    hub.hide();
    endScreen.style.display = 'none';
    hud.root.style.display = '';
    input.enabled = true;
    running = true;
    ended = false;
    acc = 0;
    last = performance.now();
    // 讓手機進入全螢幕（失敗也沒關係）
    if (matchMedia('(pointer: coarse)').matches && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  }

  function showEnd(victory: boolean): void {
    if (!sim) return;
    const s = sim.state;
    const hero = s.heroes.find((x) => x.id === localHeroId)!;
    const reached = victory ? s.wave.total : s.wave.index + 1;
    // 結算（2026-12-06 第二輪）：先記結算（打怪金幣、裝備欄、臨時包包裡自己的東西放回倉庫）；掉落不先賣。
    // 存檔時序：①「賣出其餘」按下就立刻把那幾件的錢寫進存檔，畫面上同時拿掉（不能再賣第二次）；
    // ② 選的掉落在離開（或網頁關閉 pagehide）時才領取，沒過關的買回價和物品在同一次寫檔裡扣／給，
    //   中途關網頁不會「扣了錢沒拿到」或「拿了東西沒扣錢」；沒選也沒賣的就消失（不會白拿錢）
    const loot = collectLoot(hero);
    const strip = <T extends { loot?: boolean } | null>(it: T) => (it && !it.loot ? { ...it, loot: undefined } : null);
    const baseItems = hero.items.map(strip);
    const returned = hero.bag.filter((b) => !b.loot);
    // 2026-12-08：帶回場外經驗（關卡內經驗已含難度 EXP 倍率）；最佳紀錄依難度分開記
    const { save, overflow, outer } = recordResult(CHAPTER, reached, victory, hero.kind, hero.goldEarned, { items: baseItems }, returned, hero.stats.expEarned, s.diff.tier);
    const cap = storageCap(save);
    const equipUsed = (save.loadouts[hero.kind]?.items ?? []).filter((i) => i).length;
    const storageUsed = save.storage.length;
    const toPick = (l: LootEntry) => ({ stack: l.stack, ...(l.where === 'slot' ? { slot: l.index } : {}) });
    const sold = new Set<number>();
    let commitOnHide: (() => void) | null = null;
    const onHide = () => commitOnHide?.();
    window.addEventListener('pagehide', onHide);
    dialog?.close();
    bag.toggle(false);
    renderEndScreen(endScreen, {
      victory, reached, time: s.time, kills: hero.kills, statueRatio: s.statue.hp / s.statue.maxHp,
      goldEarned: hero.goldEarned, stats: hero.stats,
      loot, storageFree: cap - storageUsed, bankGold: save.gold,
      overflowCount: overflow.count, overflowGold: overflow.gold,
      equipUsed, storageUsed, storageCap: cap,
      bestWave: bestWaveAt(save, CHAPTER, s.diff.tier) || reached, cleared: save.clearedChapters.includes(CHAPTER),
      keepMax: LOOT.keepMax + extraKeep(hero),
      diffTier: s.diff.tier,
      outer, rebirths: getRebirths(save, hero.kind),
    }, (indices) => {
      // 賣出其餘：每件只能賣一次
      const fresh = indices.filter((i) => loot[i] && !sold.has(i));
      fresh.forEach((i) => sold.add(i));
      return addGold(fresh.reduce((a, i) => a + lootSellPrice(loot[i].stack.id), 0));
    }, (action, picks) => {
      commitOnHide = null;
      window.removeEventListener('pagehide', onHide);
      // 領取玩家選的掉落（沒過關付買回價）
      const chosen = picks.filter((i) => !sold.has(i)).map((i) => loot[i]).filter(Boolean).slice(0, victory ? LOOT.keepMax + extraKeep(hero) : LOOT.buybackMax);
      if (chosen.length) {
        const cost = victory ? 0 : chosen.reduce((a, l) => a + lootBuybackPrice(l.stack), 0);
        if (victory || loadSave().gold >= cost) claimLoot(hero.kind, chosen.map(toPick), -cost);
      }
      if (action === 'again') return startGame();
      endScreen.style.display = 'none';
      hud.root.style.display = 'none';
      running = false;
      sound.setMusic('title');
      showHub();
    }, (commit) => { commitOnHide = commit; });
    endScreen.style.display = '';
  }

  // 瀏覽器要玩家點過畫面才能出聲：第一次點擊時開聲音；在標題畫面放標題音樂
  document.addEventListener('pointerdown', () => {
    sound.unlock();
    if (!running) sound.setMusic('title');
  });
  // 介面音效：點任何按鈕「喀」一聲（2026-12-05 正式音效）
  document.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('button, .btn, .pick-card, .hub-card, .side-btn, .slot')) sound.ui('click');
  }, true);
  sound.enemyInfo = (id) => {
    const e = sim?.state.enemies.find((x) => x.id === id);
    return e && { kind: e.kind, elite: !!e.elite, boss: !!e.boss, camp: !!e.camp, hp: e.hp, maxHp: e.maxHp };
  };

  view.onPlayEvent = (ev: GameEvent) => {
    // 聲音出錯不能影響畫面特效（2026-12-05 曾因音效錯誤害 Boss 招式特效沒顯示）
    try {
      sound.listener = view.listenerPos;
      sound.event(ev, localHeroId);
    } catch (err) {
      console.error('sound', err);
    }
  };

  view.onUiEvent = (ev: GameEvent) => {
    hud.handleEvent(ev, view, localHeroId);
    if (ev.type === 'trade' && ev.heroId === localHeroId) hud.toast(ev.message, ev.ok);
    if (ev.type === 'campLoot' && ev.heroId === localHeroId) hud.toast(`擊敗野怪：本場掉寶機率 +10%（共 +${Math.round(ev.bonus * 100)}%）`, true);
    if (ev.type === 'lootDrop' && ev.heroId === localHeroId) {
      hud.toast(`獲得 ${ev.quality > 0 ? `【${QUALITY_NAMES[ev.quality]}】` : ''}${ITEMS[ev.itemId]?.name ?? '裝備'}${ev.equipped ? '（已裝上）' : '（放進臨時包包，按 B 查看）'}`, true);
    }
    if ((ev.type === 'victory' || ev.type === 'defeat') && !ended) {
      ended = true;
      input.enabled = false;
      hud.showBanner(ev.type === 'victory' ? '<div class="b-big win">勝利！</div>' : '<div class="b-big down">女神倒下了</div>', view.vt, 2.5);
      setTimeout(() => showEnd(ev.type === 'victory'), 2200);
    }
  };

  // ---- 暫停 ----
  let paused = false;
  const pauseScreen = document.createElement('div');
  pauseScreen.className = 'screen pause';
  pauseScreen.style.display = 'none';
  pauseScreen.innerHTML = `
    <div class="end-card pause-card">
      <div class="end-title">暫停</div>
      <div class="end-sub">電腦：點地面移動（可按住跟著游標），或方向鍵<br>手機：按住畫面左側拖曳搖桿<br>手把：左搖桿移動，Start 暫停／繼續（按鍵對照見 設定 › 操作）</div>
      <div class="end-buttons vertical">
        <button type="button" class="btn-resume">繼續遊戲</button>
        <button type="button" class="btn-restart btn-sub">重新開始</button>
        <button type="button" class="btn-quit btn-sub">回到主選單</button>
        <button type="button" class="btn-settings btn-sub">設定</button>
        <button type="button" class="btn-test btn-sub">測試模式：關</button>
      </div>
      <div class="pause-hint">按 Esc 也可以繼續</div>
    </div>`;
  app.appendChild(pauseScreen);

  function canPause(): boolean {
    return running && !ended;
  }

  function setPaused(p: boolean): void {
    if (p && !canPause()) return;
    paused = p;
    pauseScreen.style.display = p ? '' : 'none';
    if (!p) showSettingsModal(false);
    sound.setPaused(p);
    input.release();
    view.setMoveMarker(null);
    acc = 0;
    last = performance.now();
  }

  hud.onPause = () => setPaused(true);
  hud.onToggleMute = () => {
    sound.setMuted(!sound.muted);
    hud.setMuted(sound.muted);
  };
  hud.setMuted(sound.muted);
  // M 鍵、操作台喇叭、設定頁的靜音同步
  sound.onMuteChange = (m) => hud.setMuted(m);

  // ---- 設定（2026-12-08）：主選單「設定」頁＋關卡內暫停的設定視窗，同一套元件 ----
  const settingsCtx = { sound, inGame: () => running, toggleFullscreen: () => toggleFullscreen() };
  const hubSettings = new SettingsPanel({ ...settingsCtx, onClose: () => hub.go('sortie') }, false);
  hub.settings = hubSettings;
  const setModal = document.createElement('div');
  setModal.className = 'set-modal';
  setModal.style.display = 'none';
  setModal.innerHTML = '<div class="set-modal-card"><div class="set-modal-title">設定</div></div>';
  const modalSettings = new SettingsPanel({ ...settingsCtx, onClose: () => showSettingsModal(false) }, true);
  setModal.firstElementChild!.appendChild(modalSettings.el);
  app.appendChild(setModal);
  function showSettingsModal(on: boolean): void {
    setModal.style.display = on ? '' : 'none';
    if (on) modalSettings.open();
  }
  const settingsModalOpen = () => setModal.style.display !== 'none';
  pauseScreen.querySelector('.btn-settings')!.addEventListener('click', () => showSettingsModal(true));
  setModal.addEventListener('pointerdown', (e) => e.stopPropagation());

  // 套用畫面類設定：介面大小、文字大小、亮度、FPS 顯示
  const fpsMeter = document.createElement('div');
  fpsMeter.className = 'fps-meter';
  app.appendChild(fpsMeter);
  let lastKeys = JSON.stringify(settings().keys);
  function applySettings(st: Readonly<Settings>): void {
    const r = document.documentElement.style;
    r.setProperty('--ui-zoom', String(st.uiScale));
    r.setProperty('--txt', st.textSize === 'xl' ? '1.3' : st.textSize === 'large' ? '1.15' : '1');
    r.setProperty('--bright', String(st.brightness));
    fpsMeter.style.display = st.showFps ? '' : 'none';
    // 改鍵：操作台技能格上的按鍵字要跟著換
    const k = JSON.stringify(st.keys);
    if (k !== lastKeys) {
      lastKeys = k;
      hud.refreshKeys();
    }
    if (!st.muteUnfocused) sound.setBackgroundMuted(false);
    else sound.setBackgroundMuted(document.hidden || !document.hasFocus());
  }
  applySettings(settings());
  onSettings(applySettings);
  // 視窗不在前景時靜音
  const bgMute = () => sound.setBackgroundMuted(settings().muteUnfocused && (document.hidden || !document.hasFocus()));
  window.addEventListener('blur', bgMute);
  window.addEventListener('focus', bgMute);
  document.addEventListener('visibilitychange', bgMute);

  // ---- 測試模式（2026-12-03 使用者要求）：畫面右上角出現小面板，可以加等級、加金幣 ----
  let testMode = localStorage.getItem('gg-test-mode') === '1';
  const testBtn = pauseScreen.querySelector('.btn-test') as HTMLButtonElement;
  const testPanel = document.createElement('div');
  testPanel.className = 'test-panel';
  testPanel.innerHTML = `<div class="test-title">測試</div>
    <button type="button" data-lv="1">等級 +1</button><button type="button" data-lv="5">等級 +5</button>
    <button type="button" data-gold="100">金幣 +100</button><button type="button" data-gold="1000">金幣 +1000</button>
    <button type="button" data-test="boss">召喚 Boss</button><button type="button" data-test="pause" class="test-pause">暫停出怪：關</button>
    <button type="button" data-test="fog" class="test-fog">迷霧：${view.fogEnabled ? '開' : '關'}</button>
    <button type="button" data-test="collide" class="test-collide">碰撞範圍：關</button>`;
  const testFogBtn = testPanel.querySelector('.test-fog') as HTMLButtonElement;
  const testPauseBtn = testPanel.querySelector('.test-pause') as HTMLButtonElement;
  hud.root.appendChild(testPanel);
  function applyTestMode(): void {
    testBtn.textContent = `測試模式：${testMode ? '開' : '關'}`;
    testPanel.style.display = testMode ? '' : 'none';
  }
  applyTestMode();
  testBtn.addEventListener('click', () => {
    testMode = !testMode;
    localStorage.setItem('gg-test-mode', testMode ? '1' : '0');
    applyTestMode();
  });
  testPanel.addEventListener('pointerdown', (e) => e.stopPropagation());
  testPanel.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b || !sim || !canPause()) return;
    if (b.dataset.test === 'boss') {
      pendingCmds.push({ type: 'cheat', tick: sim.state.tick + 1, playerId: LOCAL_PLAYER, spawnBoss: true });
      return;
    }
    if (b.dataset.test === 'collide') {
      // 顯示物件碰撞範圍（紅圈），只影響畫面
      const on = !view.collisionShown;
      view.setCollisionDebug(on);
      b.textContent = `碰撞範圍：${on ? '開' : '關'}`;
      return;
    }
    if (b.dataset.test === 'fog') {
      // 地圖迷霧只影響畫面，不經過規則層
      const on = !view.fogEnabled;
      view.setFog(on);
      localStorage.setItem('gg-fog', on ? '1' : '0');
      testFogBtn.textContent = `迷霧：${on ? '開' : '關'}`;
      return;
    }
    if (b.dataset.test === 'pause') {
      pendingCmds.push({ type: 'cheat', tick: sim.state.tick + 1, playerId: LOCAL_PLAYER, toggleSpawnPause: true });
      return;
    }
    const levels = Number(b.dataset.lv ?? 0);
    const gold = Number(b.dataset.gold ?? 0);
    pendingCmds.push({ type: 'cheat', tick: sim.state.tick + 1, playerId: LOCAL_PLAYER, levels, gold });
  });
  pauseScreen.querySelector('.btn-resume')!.addEventListener('click', () => setPaused(false));
  pauseScreen.querySelector('.btn-restart')!.addEventListener('click', () => {
    setPaused(false);
    startGame();
  });
  pauseScreen.querySelector('.btn-quit')!.addEventListener('click', () => {
    setPaused(false);
    dialog?.close();
    bag.toggle(false);
    skillPanel.toggle(false);
    running = false;
    sound.setPaused(false);
    sound.setMusic('title');
    hud.root.style.display = 'none';
    showHub();
  });
  // 2026-12-04 使用者：全螢幕模式（F 鍵或右上角按鈕；Esc 由瀏覽器退出）
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => undefined);
  };
  hud.onToggleFullscreen = toggleFullscreen;
  // 2026-12-04 使用者：遊戲加速 1／2／3 倍（規則層多跑幾步，畫面特效也跟著加快）
  let gameSpeed = 1;
  hud.onCycleSpeed = () => {
    gameSpeed = gameSpeed >= 3 ? 1 : gameSpeed + 1;
    hud.setSpeed(gameSpeed);
  };
  document.addEventListener('fullscreenchange', () => hud.setFullscreen(!!document.fullscreenElement));
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    // 關卡內的設定視窗開著：只處理 Esc（關閉設定視窗，回到暫停畫面）
    if (settingsModalOpen()) {
      if (e.code === 'Escape' && !modalSettings.busy) showSettingsModal(false);
      return;
    }
    // 2026-12-08：按鍵改成讀設定（設定頁「操作」可自訂）；Esc 固定
    const act = actionFor(e.code);
    const play = canPause() && !paused;
    // 鏡頭回到英雄（預設 F1：瀏覽器的 F1 說明頁要擋掉）
    if (act === 'camHome') {
      e.preventDefault();
      view.followHero();
      return;
    }
    if (act === 'fullscreen') {
      if (!e.repeat) toggleFullscreen();
      return;
    }
    // 物品欄 1～6
    if (act && act.startsWith('item')) {
      if (play && sim) pendingCmds.push({ type: 'useItem', tick: sim.state.tick + 1, playerId: LOCAL_PLAYER, slot: Number(act.slice(4)) - 1 });
      return;
    }
    if (act === 'mute') return hud.onToggleMute();
    if (act === 'bag' && play) { sound.ui('panel'); return bag.toggle(); }
    if (act === 'autoHunt' && play) return setAutoHunt(!autoHunt);
    if (act === 'learn' && play) return hud.toggleLearn();
    if (act === 'attrs' && play) return hud.toggleAttrs();
    // 副職專精天賦 1～4：施放天賦欄裡借來的副職技能（2026-12-08）
    if (act && act.startsWith('talent')) {
      if (play) hud.castTalent(Number(act.slice(6)) - 1);
      return;
    }
    // 技能 1～4：手動施放第一列的技能
    if (act && act.startsWith('skill')) {
      if (play) hud.castSlot(Number(act.slice(5)) - 1);
      return;
    }
    if (e.code === 'Escape' && hud.learnMode && !paused) return hud.toggleLearn(false);
    if (e.code !== 'Escape' && act !== 'pause') return;
    if (e.code === 'Escape' && bag.isOpen && !paused) return bag.toggle(false);
    // Esc 先關交易框，再處理暫停
    if (e.code === 'Escape' && dialog?.isOpen && !paused) return dialog.close();
    if (paused) setPaused(false);
    else if (canPause()) setPaused(true);
  });
  hud.onEquip = (bagIndex, slot) => {
    if (sim && canPause() && !paused) pendingCmds.push({ type: 'equip', tick: sim.state.tick + 1, playerId: LOCAL_PLAYER, bagIndex, slot });
  };
  hud.onUnequip = (slot) => {
    if (sim && canPause() && !paused) pendingCmds.push({ type: 'unequip', tick: sim.state.tick + 1, playerId: LOCAL_PLAYER, slot });
  };
  hud.onMoveItem = (from, to) => {
    if (sim && canPause() && !paused) pendingCmds.push({ type: 'moveItem', tick: sim.state.tick + 1, playerId: LOCAL_PLAYER, from, to });
  };
  hud.onCast = (skill) => {
    if (!sim || !canPause() || paused) return;
    // 翻滾射擊（弓箭手）：手動施放時往滑鼠在地面上的位置翻
    const g = skill === 'tumble' || skill === 'sanctuary' ? view.groundPoint(mouseX, mouseY) : null;
    pendingCmds.push({ type: 'castSkill', tick: sim.state.tick + 1, playerId: LOCAL_PLAYER, skill, ...(g ? { tx: g[0], ty: g[1] } : {}) });
  };
  hud.onSetAuto = (skill, auto) => {
    if (!sim) return;
    pendingCmds.push({ type: 'setAutoCast', tick: sim.state.tick + 1, playerId: LOCAL_PLAYER, skill, auto });
    // 記住每個英雄的設定，下一場沿用
    const kind = sim.state.heroes.find((x) => x.playerId === LOCAL_PLAYER)?.kind;
    if (kind) {
      const saved = JSON.parse(localStorage.getItem(`gg-manual-${kind}`) ?? '[]') as string[];
      const next = auto ? saved.filter((k) => k !== skill) : [...new Set([...saved, skill])];
      localStorage.setItem(`gg-manual-${kind}`, JSON.stringify(next));
    }
  };
  hud.onLearn = (skill) => {
    if (sim && canPause() && !paused) sound.ui('learn');
    if (sim && canPause() && !paused) pendingCmds.push({ type: 'learnSkill', tick: sim.state.tick + 1, playerId: LOCAL_PLAYER, skill });
  };
  // 自動配點設定（2026-12-08 使用者要求）：配點按鈕左上角「自動」或右鍵打開
  hud.onOpenAutoSkill = () => {
    const me = sim?.state.heroes.find((x) => x.playerId === LOCAL_PLAYER);
    if (me) autoSkillPanel().toggle(me.kind, () => sim?.state.heroes.find((x) => x.playerId === LOCAL_PLAYER), true);
  };
  hud.onToggleBag = () => {
    if (canPause()) { sound.ui('panel'); bag.toggle(); }
  };
  bag.onEquip = (i, slot) => hud.onEquip(i, slot);
  bag.onUnequip = (slot) => hud.onUnequip(slot);
  // 2026-12-06 使用者：臨時包包的東西在關卡內可以直接賣（不用找商人）
  bag.onSell = (i) => {
    if (sim && canPause() && !paused) pendingCmds.push({ type: 'sell', tick: sim.state.tick + 1, playerId: LOCAL_PLAYER, bagIndex: i, remote: true });
  };
  hud.onUseItem = (slot) => {
    if (sim && canPause() && !paused) pendingCmds.push({ type: 'useItem', tick: sim.state.tick + 1, playerId: LOCAL_PLAYER, slot });
  };

  /** 遠程英雄的射程（自動戰鬥／原地警戒停下來的距離用） */
  const rangedReach = (hero: { kind: string; skillLevels: Record<string, number> }) =>
    hero.kind === 'archer' ? archerRange(hero.skillLevels.eagleEye ?? 0) : hero.kind === 'priest' ? PRIEST.basic.range : FIRE_MAGE.basic.range;
  // ---- 點選商人、女神 ----
  function openTarget(t: Exclude<PickTarget, null>): void {
    if (!dialog || !sim) return;
    const hero = sim.state.heroes.find((x) => x.id === localHeroId);
    const [tx, ty] = view.targetPosition(t);
    const range = t === 'goddess' ? GODDESS_RANGE : SHOP_RANGE;
    // 2026-12-04 使用者：角色走到 NPC 旁邊才顯示對話框 → 先走過去，到了再開（frame 裡檢查）
    if (hero && dialog.inRange(hero, t)) {
      sound.ui('panel');
      dialog.open(t);
      pendingOpen = null;
      autoTarget = null;
    } else {
      if (dialog.isOpen) dialog.close();
      pendingOpen = t;
      autoTarget = { x: tx, y: ty, range: range - 0.8 };
    }
    autoBest = Infinity;
    autoStuck = 0;
  }
  input.pickHandler = (x, y, touch) => {
    if (!canPause() || paused) return false;
    // 觸控：手指比游標粗，點的位置附近（約一指寬）有 NPC 也算
    let t = view.pick(x, y);
    if (!t && touch) {
      outer: for (const r of [12, 24]) {
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          t = view.pick(x + Math.cos(a) * r, y + Math.sin(a) * r);
          if (t) break outer;
        }
      }
    }
    if (!t) return false;
    openTarget(t);
    return true;
  };
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    mouseX = e.clientX;
    mouseY = e.clientY;
  });
  // 2026-12-04 使用者：右鍵拖曳轉動視角；右鍵點一下（沒拖）轉回預設
  let rotDrag: { x: number; moved: number } | null = null;
  stage.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 2) return;
    rotDrag = { x: e.clientX, moved: 0 };
  });
  window.addEventListener('pointermove', (e) => {
    if (!rotDrag) return;
    const d = e.clientX - rotDrag.x;
    rotDrag.x = e.clientX;
    rotDrag.moved += Math.abs(d);
    view.rotateBy(d);
  });
  window.addEventListener('pointerup', (e) => {
    if (!rotDrag || e.button !== 2) return;
    if (rotDrag.moved < 4) view.resetRotation();
    rotDrag = null;
  });
  window.addEventListener('blur', () => (rotDrag = null));
  // 2026-12-06 使用者：手機平板雙指捏合縮放、轉動旋轉、兩指輕點轉回預設
  input.onPinchZoom = (r) => view.zoomScale(r);
  input.onTwist = (rad) => view.rotateRad(rad);
  input.onTwoFingerTap = () => view.resetRotation();
  // 滑鼠滾輪縮放視角
  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    view.zoomBy(e.deltaY);
  }, { passive: false });

  // 切到背景（換分頁、手機回桌面）時自動暫停
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && canPause() && !settings().backgroundPlay) setPaused(true);
    setBackgroundTicker(document.hidden && settings().backgroundPlay);
    last = performance.now();
    acc = 0;
  });

  /** 滑鼠按住時：英雄朝游標在地面上的位置移動；游標靠近英雄時放慢、太近就停 */
  function mouseDirection(): [number, number] | null {
    const click = input.takeClick();
    if (click) clickTarget = view.groundPoint(click[0], click[1]) ?? clickTarget;
    const ms = input.mouseScreen();
    if (!ms) {
      // 放開滑鼠：改成自動走到最後點的位置
      if (clickTarget) {
        autoTarget = { x: clickTarget[0], y: clickTarget[1], range: 0.25, marker: true };
        autoBest = Infinity;
        autoStuck = 0;
        clickTarget = null;
      }
      return null;
    }
    const g = view.groundPoint(ms[0], ms[1]);
    const hp = view.localHeroPos();
    if (!g || !hp) return null;
    clickTarget = g;
    view.setMoveMarker(g);
    const dx = g[0] - hp[0];
    const dy = g[1] - hp[1];
    const len = Math.hypot(dx, dy);
    if (len < 0.3) return [0, 0];
    const mag = Math.min(1, (len - 0.3) / 0.9);
    return [(dx / len) * mag, (dy / len) * mag];
  }

  /** 自動走向目標；到達交易距離就停 */
  function autoDirection(t: { x: number; y: number; range: number; marker?: boolean; detour?: boolean }): [number, number] {
    const hero = sim?.state.heroes.find((x) => x.id === localHeroId);
    if (!hero || !hero.alive || !sim) return [0, 0];
    // 長距離移動：目的地在城牆另一邊時先走到城門
    const via = t.detour ? gateDetour(sim.map, hero.x, hero.y, t.x, t.y) : null;
    const ax = via ? via.x : t.x;
    const ay = via ? via.y : t.y;
    const aim = `${ax.toFixed(1)},${ay.toFixed(1)}`;
    if (aim !== autoAim) {
      autoAim = aim;
      autoBest = Infinity;
      autoStuck = 0;
    }
    const dx = ax - hero.x;
    const dy = ay - hero.y;
    const len = Math.hypot(dx, dy);
    // 被城牆等擋住、一直走不近（約 0.6 秒沒進展）就停下
    if (len < autoBest - 0.02) {
      autoBest = len;
      autoStuck = 0;
    } else autoStuck += DT;
    if ((!via && len <= t.range) || autoStuck > 0.6) {
      autoTarget = null;
      return [0, 0];
    }
    // 點地面移動：快到時放慢，避免走過頭來回抖（繞城門途中不放慢）
    const mag = t.marker && !via ? Math.min(1, 0.35 + len / 0.8) : 1;
    return [(dx / len) * mag, (dy / len) * mag];
  }

  /**
   * 自動尋敵：先打城牆內的敵人，其次打快到城門的，鎖定離英雄最近的一隻，走到攻擊距離內就停下讓普攻與技能自動打；
   * 敵人都還在遠方時回到女神身邊待命。只產生「移動方向」，攻擊本身照規則層原本的自動施放。
   */
  /** 原地警戒：只打警戒範圍附近的敵人，英雄最遠離開原地 GUARD_RADIUS；沒有敵人就走回原地 */
  function guardDirection(a: { x: number; y: number }): [number, number] {
    const hero = sim?.state.heroes.find((x) => x.id === localHeroId);
    if (!sim || !hero || !hero.alive) return [0, 0];
    const stopAt = hero.kind === 'knightLeon' ? KNIGHT_LEON.slash.range * 0.7 + hero.radius : rangedReach(hero) * 0.85;
    // 站到範圍邊緣還打得到的敵人才算
    const pool = sim.state.enemies.filter((e) => e.hp > 0 && !e.camp && Math.hypot(e.x - a.x, e.y - a.y) - e.radius <= GUARD_RADIUS + stopAt);
    const near = (e: { x: number; y: number }) => Math.hypot(e.x - hero.x, e.y - hero.y);
    let target = huntTargetId != null ? pool.find((e) => e.id === huntTargetId) : undefined;
    for (const e of pool) if (!target || near(e) < near(target) - 3) target = e;
    huntTargetId = target?.id ?? null;
    let gx = a.x;
    let gy = a.y;
    let stop = 0.3;
    if (target) {
      const reach = stopAt + (hero.kind === 'knightLeon' ? target.radius : 0);
      if (near(target) <= reach) return [0, 0];
      gx = target.x;
      gy = target.y;
      stop = reach;
      // 不離開原地超過 GUARD_RADIUS：目標點拉回圈內
      const d = Math.hypot(gx - a.x, gy - a.y);
      if (d > GUARD_RADIUS) {
        gx = a.x + ((gx - a.x) / d) * GUARD_RADIUS;
        gy = a.y + ((gy - a.y) / d) * GUARD_RADIUS;
        stop = 0.3;
      }
    }
    const d = Math.hypot(gx - hero.x, gy - hero.y);
    if (d <= stop) return [0, 0];
    return [(gx - hero.x) / d, (gy - hero.y) / d];
  }

  function huntDirection(): [number, number] {
    const hero = sim?.state.heroes.find((x) => x.id === localHeroId);
    if (!sim || !hero || !hero.alive) return [0, 0];
    const map = sim.map;
    // 野怪不算（不主動攻擊、不威脅女神）
    const enemies = sim.state.enemies.filter((e) => !e.camp);
    // 只追「威脅女神」的敵人：城牆內的優先；其次是離城牆 HUNT_OUTSIDE 以內、快到城門的。
    // 敵人都還在遠方行軍時不出城追（2026-12-03 測試：追到敵營時別路敵人直接打女神）
    const HUNT_OUTSIDE = 10;
    const fromWall = (e: { x: number; y: number }) => Math.hypot(e.x - map.wallC.x, e.y - map.wallC.y) - map.wallR;
    const inside = enemies.filter((e) => fromWall(e) < 0);
    const pool = inside.length ? inside : enemies.filter((e) => fromWall(e) < HUNT_OUTSIDE);
    const near = (e: { x: number; y: number }) => Math.hypot(e.x - hero.x, e.y - hero.y);
    let target = huntTargetId != null ? pool.find((e) => e.id === huntTargetId) : undefined;
    let best = target;
    for (const e of pool) if (!best || near(e) < near(best) - 3) best = e; // 有明顯更近的才換，避免左右搖擺
    target = best;
    huntTargetId = target?.id ?? null;
    /** 走向某點；中間隔著城牆就先走到城門 */
    const goTo = (tx: number, ty: number, stopAt: number): [number, number] => {
      const via = gateDetour(map, hero.x, hero.y, tx, ty);
      const gx = via ? via.x : tx;
      const gy = via ? via.y : ty;
      const d = Math.hypot(gx - hero.x, gy - hero.y);
      if (!via && d <= stopAt) return [0, 0];
      return d > 0.01 ? [(gx - hero.x) / d, (gy - hero.y) / d] : [0, 0];
    };
    // 沒有敵人：回女神身邊待命
    if (!target) return goTo(map.statue.x, map.statue.y, map.statueRadius + 4);
    // 停下的距離：法師在火球射程內（留一點餘裕）；騎士要貼近到橫斬距離
    const stopAt = hero.kind === 'knightLeon'
      ? KNIGHT_LEON.slash.range * 0.7 + hero.radius + target.radius
      : rangedReach(hero) * 0.85;
    return goTo(target.x, target.y, stopAt);
  }

  /** 推進規則層 dt 秒（最多 maxSteps 步）；畫面更新與背景計時器共用。前景才看滑鼠方向 */
  function advance(dt: number, maxSteps: number, fg: boolean): void {
    if (!sim) return;
    const mouseDir = fg ? mouseDirection() : null;
    if (fg) {
      if (!mouseDir) view.setMoveMarker(autoTarget?.marker ? [autoTarget.x, autoTarget.y] : null);
      hud.minimapTarget = autoTarget?.detour ? [autoTarget.x, autoTarget.y] : null;
    }
    acc += dt * gameSpeed;
    let steps = 0;
    while (acc >= DT && steps < maxSteps) {
      let [dx, dy] = input.direction();
      if (dx === 0 && dy === 0 && input.enabled) [dx, dy] = pad.direction();
      // 方向鍵／搖桿是「畫面上」的方向，視角轉動後換算成地圖方向
      if (dx !== 0 || dy !== 0) {
        const yw = view.cameraYaw();
        const c = Math.cos(yw);
        const s = Math.sin(yw);
        [dx, dy] = [dx * c + dy * s, -dx * s + dy * c];
      }
      // 鍵盤／搖桿沒有輸入時，才用滑鼠方向
      if (dx === 0 && dy === 0 && mouseDir) [dx, dy] = mouseDir;
      // 有手動操作就取消自動走向商人；沒有的話往目標走
      if (dx !== 0 || dy !== 0) autoTarget = null;
      else if (autoTarget) [dx, dy] = autoDirection(autoTarget);
      // 沒有任何手動操作或指定目標時，自動尋敵
      else if ((autoHunt || guardAnchor) && !clickTarget && !dialog?.isOpen && !bag.isOpen) [dx, dy] = guardAnchor ? guardDirection(guardAnchor) : huntDirection();
      // 玩家輸入 → 指令 → 規則層
      // 自動配點（2026-12-08 使用者要求）：有技能點就依設定挑一個技能，走 learnSkill 指令（一個 tick 最多一點）
      const me = sim.state.heroes.find((x) => x.playerId === LOCAL_PLAYER);
      if (me && me.skillPoints > 0 && !pendingCmds.some((c) => c.type === 'learnSkill')) {
        const pick = pickAutoSkill(me, loadAutoSkill(me.kind));
        if (pick) pendingCmds.push({ type: 'learnSkill', tick: sim.state.tick + 1, playerId: LOCAL_PLAYER, skill: pick });
      }
      const cmds: Command[] = [{ type: 'move', tick: sim.state.tick + 1, playerId: LOCAL_PLAYER, dx, dy }, ...pendingCmds];
      pendingCmds = [];
      view.pushEvents(sim.step(cmds));
      acc -= DT;
      steps++;
    }
    if (steps === maxSteps) acc = 0;
  }

  // 背景遊玩（2026-12-08 使用者）：分頁藏起來（切分頁、最小化、被其他視窗完全蓋住）時瀏覽器會停掉畫面更新，
  // 改用計時器繼續推進規則層；瀏覽器在背景可能把計時器放慢到每秒一次，所以照實際經過時間補步數
  let bgTimer = 0;
  let bgLast = 0;
  function setBackgroundTicker(on: boolean): void {
    if (on === (bgTimer !== 0)) return;
    if (on) {
      bgLast = performance.now();
      bgTimer = window.setInterval(() => {
        const now = performance.now();
        const dt = Math.min(120, (now - bgLast) / 1000);
        bgLast = now;
        if (sim && running && !paused) advance(dt, Math.ceil(dt / DT + 1) * gameSpeed, false);
      }, 100);
    } else {
      window.clearInterval(bgTimer);
      bgTimer = 0;
    }
  }

  // FPS 上限與顯示（2026-12-08 設定頁）
  let lastDraw = 0;
  let fpsCount = 0;
  let fpsAt = 0;
  function frame(now: number): void {
    requestAnimationFrame(frame);
    const cap = settings().fpsCap;
    // 留 1 毫秒餘裕，避免 60 上限在 60Hz 螢幕上掉成 30
    if (cap > 0 && now - lastDraw < 1000 / cap - 1) return;
    lastDraw = now;
    fpsCount++;
    if (now - fpsAt >= 500) {
      if (settings().showFps) fpsMeter.textContent = `FPS ${Math.round((fpsCount * 1000) / (now - fpsAt))}`;
      fpsCount = 0;
      fpsAt = now;
    }
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!sim) return;
    if (paused) {
      view.renderStatic();
      return;
    }
    // 背景計時器在跑時由它推進（避免瀏覽器在背景仍更新畫面時推進兩次）
    if (running && !bgTimer) advance(dt, MAX_STEPS_PER_FRAME * gameSpeed, true);
    // 底部操作台蓋住的高度 → 鏡頭中心上移
    view.setBottomInset(running ? hud.consoleHeight() : 0);
    // 游標移到商人／女神上：發亮＋游標變成「…」對話框
    const hoverT = running && !ended && mouseX >= 0 ? view.pick(mouseX, mouseY) : null;
    view.setHover(hoverT);
    gameCursor.setMode(hoverT ? 'talk' : 'hand', mouseX, mouseY);
    view.frame(acc / DT, running ? dt * gameSpeed : dt);
    if (running) {
      hud.update(sim.state, view, localHeroId);
      if (testMode) {
        const txt = `暫停出怪：${sim.state.wave.spawnPaused ? '開' : '關'}`;
        if (testPauseBtn.textContent !== txt) testPauseBtn.textContent = txt;
      }
      const hero = sim.state.heroes.find((x) => x.id === localHeroId);
      if (pendingOpen && dialog && hero) {
        if (dialog.inRange(hero, pendingOpen)) {
          dialog.open(pendingOpen);
          pendingOpen = null;
          autoTarget = null;
        } else if (!autoTarget || !hero.alive) pendingOpen = null; // 手動移動、卡住或死亡＝取消
      }
      if (dialog?.isOpen && dialog.kind && hero) {
        // 自己走遠了就自動關閉交易框：2026-12-04 使用者要更短更快 → 走出交易距離 1 公尺就關（原本 14 公尺）
        const [tx, ty] = view.targetPosition(dialog.kind);
        const closeDist = (dialog.kind === 'goddess' ? GODDESS_RANGE : SHOP_RANGE) + 1;
        if (!autoTarget && Math.hypot(hero.x - tx, hero.y - ty) > closeDist) dialog.close();
        else dialog.update(sim.state, hero, hud.consoleHeight());
      }
      bag.update(hero, hud.consoleHeight());
      skillPanel.update(hero, hud.consoleHeight());
    }
  }

  applySkin();
  showHub();
  // 標題畫面背後先放一個沒有敵人的場景當背景
  sim = new Simulation({ seed: 1, players: [{ id: LOCAL_PLAYER, hero: loadSave().hero }] });
  view.reset(sim, LOCAL_PLAYER);
  requestAnimationFrame(frame);

  // 開發時方便在主控台檢查
  (window as unknown as { __game: unknown }).__game = { get sim() { return sim; }, view, startGame, openDialog: openTarget };
}

boot();
