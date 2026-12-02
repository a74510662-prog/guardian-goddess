// 主程式：固定頻率推進規則層（每秒 20 次），畫面層每幀補幀。
import './style.css';
import { DT } from './core/constants';
import { Simulation } from './core/sim';
import type { Command, GameEvent } from './core/types';
import { InputManager } from './input/input';
import { loadSprites } from './render/billboard';
import { GameView } from './render/view';
import { loadSave, recordResult } from './save/storage';
import { Hud } from './ui/hud';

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
  const input = new InputManager(stage);
  const hud = new Hud(app);
  hud.root.style.display = 'none';

  let sim: Simulation | null = null;
  let running = false;
  let ended = false;
  let acc = 0;
  let last = performance.now();
  let localHeroId = 0;

  const startScreen = document.createElement('div');
  startScreen.className = 'screen start';
  app.appendChild(startScreen);

  const endScreen = document.createElement('div');
  endScreen.className = 'screen end';
  endScreen.style.display = 'none';
  app.appendChild(endScreen);

  function renderStart(): void {
    const save = loadSave();
    const best = save.bestWave[CHAPTER] ?? 0;
    const cleared = save.clearedChapters.includes(CHAPTER);
    startScreen.innerHTML = `
      <div class="title-wrap">
        <div class="title-sub">守護女神（暫名）</div>
        <h1 class="title">守護女神</h1>
        <div class="chapter">第一章・人類　王都城鎮</div>
        <p class="lore">獸人部族與大地的土元素向王都進軍。<br>守住光輝之神的大聖堂聖像，撐過全部 6 波攻勢。</p>
        <div class="hero-pick">
          <div class="pick-card selected">
            <div class="pick-img" style="background-image:url(${import.meta.env.BASE_URL}assets/sprites/fire_mage.svg)"></div>
            <div class="pick-name">火焰法師</div>
            <div class="pick-desc">普攻：火球（範圍爆炸）<br>招牌：火焰箭（五連發、僵直）</div>
          </div>
          <div class="pick-card locked"><div class="pick-lock">？</div><div class="pick-name">騎士團長</div><div class="pick-desc">M2 開放</div></div>
          <div class="pick-card locked"><div class="pick-lock">？</div><div class="pick-name">弩手</div><div class="pick-desc">M2 開放</div></div>
        </div>
        <button class="btn-start" type="button">開始守護</button>
        <div class="controls">電腦：WASD／方向鍵移動　手機：按住畫面左側拖曳搖桿<br>攻擊和技能都會自動施放</div>
        <div class="record">${cleared ? '★ 已通關　' : ''}最佳紀錄：${best > 0 ? `第 ${best} 波` : '尚無'}</div>
        <div class="portrait-hint">手機建議橫向遊玩</div>
      </div>`;
    startScreen.querySelector('.btn-start')!.addEventListener('click', startGame);
  }

  function startGame(): void {
    const seed = Math.floor(Math.random() * 2 ** 31);
    // 測試用：網址加 ?wave=4 可直接從第 4 波開始
    const startWave = Number(new URLSearchParams(location.search).get('wave')) || 1;
    sim = new Simulation({ seed, startWave, players: [{ id: LOCAL_PLAYER, hero: 'fireMage' }] });
    localHeroId = sim.state.players.find((p) => p.id === LOCAL_PLAYER)!.heroId;
    view.reset(sim, LOCAL_PLAYER);
    startScreen.style.display = 'none';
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
    const save = recordResult(CHAPTER, reached, victory);
    const min = Math.floor(s.time / 60);
    const sec = Math.floor(s.time % 60);
    endScreen.innerHTML = `
      <div class="end-card ${victory ? 'win' : 'lose'}">
        <div class="end-title">${victory ? '守護成功' : '聖像倒下了'}</div>
        <div class="end-sub">${victory ? '光輝之神的聖像安然無恙，王都度過了這次危機。' : `撐到第 ${reached} 波。獸人的戰吼響徹王都……`}</div>
        <div class="end-stats">
          <div><span>時間</span><b>${min}:${String(sec).padStart(2, '0')}</b></div>
          <div><span>擊殺</span><b>${hero.kills}</b></div>
          <div><span>聖像剩餘</span><b>${Math.round((s.statue.hp / s.statue.maxHp) * 100)}%</b></div>
          <div><span>金錢</span><b>${hero.gold}</b></div>
        </div>
        <div class="end-record">最佳紀錄：第 ${save.bestWave[CHAPTER] ?? reached} 波${save.clearedChapters.includes(CHAPTER) ? '（已通關）' : ''}</div>
        <div class="end-buttons">
          <button type="button" class="btn-again">再玩一次</button>
          <button type="button" class="btn-menu">回到標題</button>
        </div>
      </div>`;
    endScreen.querySelector('.btn-again')!.addEventListener('click', startGame);
    endScreen.querySelector('.btn-menu')!.addEventListener('click', () => {
      endScreen.style.display = 'none';
      hud.root.style.display = 'none';
      running = false;
      renderStart();
      startScreen.style.display = '';
    });
    endScreen.style.display = '';
  }

  view.onUiEvent = (ev: GameEvent) => {
    hud.handleEvent(ev, view, localHeroId);
    if ((ev.type === 'victory' || ev.type === 'defeat') && !ended) {
      ended = true;
      input.enabled = false;
      hud.showBanner(ev.type === 'victory' ? '<div class="b-big win">勝利！</div>' : '<div class="b-big down">聖像被摧毀</div>', view.vt, 2.5);
      setTimeout(() => showEnd(ev.type === 'victory'), 2200);
    }
  };

  // 切到背景時暫停，避免回來時一次補跑太多
  document.addEventListener('visibilitychange', () => {
    last = performance.now();
    acc = 0;
  });

  function frame(now: number): void {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!sim) return;
    if (running) {
      acc += dt;
      let steps = 0;
      while (acc >= DT && steps < MAX_STEPS_PER_FRAME) {
        const [dx, dy] = input.direction();
        // 玩家輸入 → 指令 → 規則層
        const cmds: Command[] = [{ type: 'move', tick: sim.state.tick + 1, playerId: LOCAL_PLAYER, dx, dy }];
        view.pushEvents(sim.step(cmds));
        acc -= DT;
        steps++;
      }
      if (steps === MAX_STEPS_PER_FRAME) acc = 0;
    }
    view.frame(acc / DT, dt);
    if (running) hud.update(sim.state, view, localHeroId);
  }

  renderStart();
  // 標題畫面背後先放一個沒有敵人的場景當背景
  sim = new Simulation({ seed: 1, players: [{ id: LOCAL_PLAYER, hero: 'fireMage' }] });
  view.reset(sim, LOCAL_PLAYER);
  requestAnimationFrame(frame);

  // 開發時方便在主控台檢查
  (window as unknown as { __game: unknown }).__game = { get sim() { return sim; }, view, startGame };
}

boot();
