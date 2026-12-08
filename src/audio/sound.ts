// 聲音（2026-12-05 試做）：音效全部用程式即時合成（Web Audio，不用音檔、沒有版權問題），
// 背景音樂也先用程式演奏一段輕快的循環（使用者：風格輕快），之後可換成正式音樂檔。
// 只影響畫面／聲音，不碰規則層。
import type { GameEvent } from '../core/types';

/** 正式背景音樂檔（ACE-Step 生成，2026-12-05 使用者選定）；沒有檔案的模式用程式演奏 */
const MUSIC_FILES: Partial<Record<MusicMode, string>> = {
  battle: `${import.meta.env.BASE_URL}assets/audio/human_stage.mp3`, // 森林散步A（2026-12-08 換掉一般關卡B 候選2）
  boss: `${import.meta.env.BASE_URL}assets/audio/human_boss.mp3`, // BOSS戰B 候選2
};
/** 循環接縫的交叉淡入淡出秒數 */
const LOOP_XF = 2.5;

type Wave = OscillatorType | 'noise';
/** 一層聲音：波形、起訖頻率、長度、音量、起音時間、濾波 */
interface Layer {
  w: Wave;
  f0: number;
  f1?: number;
  dur: number;
  vol?: number;
  atk?: number;
  delay?: number;
  lp?: number;
  hp?: number;
}
interface SfxDef {
  layers: Layer[];
  /** 同一種聲音的最短間隔（秒）與同時最多幾個（避免一群怪同時被打時爆音） */
  gap?: number;
  max?: number;
}

const SFX: Record<string, SfxDef> = {
  hit: { gap: 0.045, max: 4, layers: [{ w: 'noise', f0: 0, dur: 0.06, vol: 0.35, lp: 2400 }, { w: 'triangle', f0: 220, f1: 90, dur: 0.07, vol: 0.35 }] },
  crit: { gap: 0.08, max: 3, layers: [{ w: 'noise', f0: 0, dur: 0.09, vol: 0.45, lp: 5000 }, { w: 'square', f0: 880, f1: 1320, dur: 0.08, vol: 0.12 }, { w: 'triangle', f0: 180, f1: 60, dur: 0.12, vol: 0.4 }] },
  hurt: { gap: 0.25, max: 1, layers: [{ w: 'sawtooth', f0: 260, f1: 120, dur: 0.15, vol: 0.18, lp: 1400 }] },
  enemyDie: { gap: 0.06, max: 3, layers: [{ w: 'noise', f0: 0, dur: 0.14, vol: 0.25, lp: 900 }, { w: 'triangle', f0: 160, f1: 50, dur: 0.16, vol: 0.3 }] },
  coin: { gap: 0.07, max: 2, layers: [{ w: 'square', f0: 1568, dur: 0.06, vol: 0.07 }, { w: 'square', f0: 2093, dur: 0.12, vol: 0.07, delay: 0.05 }] },
  swing: { gap: 0.08, max: 2, layers: [{ w: 'noise', f0: 0, dur: 0.16, vol: 0.3, hp: 1200, lp: 4000, atk: 0.05 }] },
  thud: { gap: 0.1, max: 2, layers: [{ w: 'sine', f0: 120, f1: 40, dur: 0.3, vol: 0.6 }, { w: 'noise', f0: 0, dur: 0.2, vol: 0.3, lp: 700 }] },
  boom: { gap: 0.06, max: 3, layers: [{ w: 'noise', f0: 0, dur: 0.35, vol: 0.45, lp: 1200 }, { w: 'sine', f0: 140, f1: 45, dur: 0.35, vol: 0.5 }] },
  fireCast: { gap: 0.08, max: 2, layers: [{ w: 'noise', f0: 0, dur: 0.22, vol: 0.22, hp: 600, lp: 3000, atk: 0.04 }, { w: 'triangle', f0: 300, f1: 600, dur: 0.15, vol: 0.12 }] },
  nova: { gap: 0.2, max: 1, layers: [{ w: 'noise', f0: 0, dur: 0.5, vol: 0.5, lp: 2000 }, { w: 'sawtooth', f0: 90, f1: 400, dur: 0.3, vol: 0.15, lp: 1500 }] },
  phoenix: { gap: 0.5, max: 1, layers: [{ w: 'sawtooth', f0: 500, f1: 1400, dur: 0.5, vol: 0.12, lp: 3000 }, { w: 'triangle', f0: 1000, f1: 1600, dur: 0.6, vol: 0.15, delay: 0.15 }, { w: 'noise', f0: 0, dur: 0.6, vol: 0.2, hp: 800 }] },
  breath: { gap: 0.3, max: 1, layers: [{ w: 'noise', f0: 0, dur: 0.4, vol: 0.2, hp: 400, lp: 2500, atk: 0.06 }] },
  bow: { gap: 0.05, max: 3, layers: [{ w: 'triangle', f0: 420, f1: 260, dur: 0.09, vol: 0.25 }, { w: 'noise', f0: 0, dur: 0.08, vol: 0.12, hp: 2500 }] },
  arrowHit: { gap: 0.05, max: 3, layers: [{ w: 'noise', f0: 0, dur: 0.05, vol: 0.3, lp: 3000 }, { w: 'square', f0: 600, f1: 300, dur: 0.04, vol: 0.06 }] },
  deathArrow: { gap: 0.2, max: 1, layers: [{ w: 'sawtooth', f0: 900, f1: 200, dur: 0.35, vol: 0.12, lp: 2500 }, { w: 'noise', f0: 0, dur: 0.3, vol: 0.2, hp: 1500 }] },
  roll: { gap: 0.3, max: 1, layers: [{ w: 'noise', f0: 0, dur: 0.25, vol: 0.2, lp: 1200, atk: 0.05 }] },
  ice: { gap: 0.1, max: 2, layers: [{ w: 'sine', f0: 2400, f1: 1800, dur: 0.2, vol: 0.12 }, { w: 'sine', f0: 3100, dur: 0.15, vol: 0.08, delay: 0.04 }] },
  shatter: { gap: 0.08, max: 2, layers: [{ w: 'noise', f0: 0, dur: 0.18, vol: 0.3, hp: 3000 }, { w: 'square', f0: 2600, f1: 1200, dur: 0.1, vol: 0.05 }] },
  spin: { gap: 0.5, max: 1, layers: [{ w: 'noise', f0: 0, dur: 0.6, vol: 0.3, hp: 700, lp: 3500, atk: 0.1 }, { w: 'triangle', f0: 200, f1: 500, dur: 0.6, vol: 0.12 }] },
  taunt: { gap: 0.5, max: 1, layers: [{ w: 'sawtooth', f0: 147, dur: 0.45, vol: 0.14, lp: 900, atk: 0.03 }, { w: 'sawtooth', f0: 220, dur: 0.45, vol: 0.1, lp: 900, atk: 0.03 }] },
  levelUp: { gap: 0.5, max: 1, layers: [523, 659, 784, 1047].map((f, i) => ({ w: 'triangle' as Wave, f0: f, dur: 0.18, vol: 0.2, delay: i * 0.08 })) },
  heal: { gap: 0.3, max: 1, layers: [{ w: 'sine', f0: 660, f1: 990, dur: 0.3, vol: 0.15 }, { w: 'sine', f0: 990, f1: 1320, dur: 0.3, vol: 0.1, delay: 0.1 }] },
  buy: { gap: 0.1, max: 1, layers: [{ w: 'square', f0: 1319, dur: 0.07, vol: 0.07 }, { w: 'square', f0: 1760, dur: 0.14, vol: 0.07, delay: 0.07 }] },
  deny: { gap: 0.2, max: 1, layers: [{ w: 'square', f0: 180, dur: 0.12, vol: 0.08, lp: 1200 }, { w: 'square', f0: 140, dur: 0.16, vol: 0.08, lp: 1200, delay: 0.1 }] },
  wave: { gap: 1, max: 1, layers: [{ w: 'sawtooth', f0: 196, dur: 0.25, vol: 0.12, lp: 1400, atk: 0.02 }, { w: 'sawtooth', f0: 262, dur: 0.5, vol: 0.12, lp: 1400, atk: 0.02, delay: 0.22 }] },
  bossWarn: { gap: 0.6, max: 1, layers: [{ w: 'square', f0: 330, f1: 300, dur: 0.18, vol: 0.06, lp: 2000 }, { w: 'square', f0: 330, f1: 300, dur: 0.18, vol: 0.06, lp: 2000, delay: 0.24 }] },
  bossSpawn: { gap: 1, max: 1, layers: [{ w: 'sine', f0: 70, f1: 40, dur: 0.9, vol: 0.7 }, { w: 'sawtooth', f0: 110, dur: 0.9, vol: 0.12, lp: 600, atk: 0.1 }, { w: 'noise', f0: 0, dur: 0.6, vol: 0.25, lp: 400 }] },
  heroDown: { gap: 1, max: 1, layers: [392, 330, 262].map((f, i) => ({ w: 'triangle' as Wave, f0: f, dur: 0.3, vol: 0.2, delay: i * 0.18 })) },
  victory: { gap: 2, max: 1, layers: [523, 659, 784, 1047, 784, 1047].map((f, i) => ({ w: 'triangle' as Wave, f0: f, dur: i === 5 ? 0.7 : 0.16, vol: 0.22, delay: i * 0.13 })) },
  defeat: { gap: 2, max: 1, layers: [392, 370, 349, 262].map((f, i) => ({ w: 'triangle' as Wave, f0: f, dur: i === 3 ? 0.9 : 0.3, vol: 0.2, delay: i * 0.3 })) },
};

/** 2026-12-05 正式音效（scripts/sfx-synth.py 離線合成，public/assets/audio/sfx/編號.mp3；清單見工作室 文件/音效清單.md）
 *  vol：這個檔的音量；gap／max：同上面合成音；pos：離鏡頭越遠越小聲；jit：每次音高稍微不同 */
interface Sample { vol: number; gap?: number; max?: number; pos?: boolean; jit?: boolean }
const SAMPLES: Record<string, Sample> = {
  'SFX-MAGE-01': { vol: 0.35, gap: 0.06, max: 3, pos: true, jit: true },
  'SFX-MAGE-02': { vol: 0.4, gap: 0.06, max: 3, pos: true, jit: true },
  'SFX-MAGE-03': { vol: 0.45, gap: 0.05, max: 4, pos: true, jit: true },
  'SFX-MAGE-04': { vol: 0.5, gap: 0.3, max: 1, pos: true },
  'SFX-MAGE-05': { vol: 0.25, gap: 0.3, max: 2, pos: true },
  'SFX-MAGE-06': { vol: 0.6, gap: 0.2, max: 1, pos: true },
  'SFX-MAGE-07': { vol: 0.6, gap: 0.5, max: 1 },
  'SFX-MAGE-08': { vol: 0.3, gap: 0.3, max: 1, pos: true, jit: true },
  'SFX-MAGE-09': { vol: 0.5, gap: 0.5, max: 1, pos: true },
  'SFX-MAGE-10': { vol: 0.6, gap: 0.5, max: 1, pos: true },
  'SFX-MAGE-11': { vol: 0.5, gap: 0.5, max: 1, pos: true },
  'SFX-KNT-01': { vol: 0.35, gap: 0.08, max: 2, pos: true, jit: true },
  'SFX-KNT-02': { vol: 0.35, gap: 0.06, max: 3, pos: true, jit: true },
  'SFX-KNT-03': { vol: 0.55, gap: 0.5, max: 1, pos: true },
  'SFX-KNT-04': { vol: 0.4, gap: 0.2, max: 2, pos: true },
  'SFX-KNT-05': { vol: 0.45, gap: 0.08, max: 2, pos: true, jit: true },
  'SFX-KNT-06': { vol: 0.45, gap: 0.3, max: 1, pos: true },
  'SFX-KNT-07': { vol: 0.65, gap: 0.2, max: 1, pos: true },
  'SFX-KNT-08': { vol: 0.55, gap: 0.5, max: 1, pos: true },
  'SFX-KNT-09': { vol: 0.35, gap: 0.5, max: 1, pos: true },
  'SFX-KNT-10': { vol: 0.55, gap: 0.5, max: 1, pos: true },
  'SFX-ARC-01': { vol: 0.35, gap: 0.05, max: 3, pos: true, jit: true },
  'SFX-ARC-02': { vol: 0.3, gap: 0.05, max: 3, pos: true, jit: true },
  'SFX-ARC-03': { vol: 0.5, gap: 0.5, max: 1 },
  'SFX-ARC-04': { vol: 0.45, gap: 0.3, max: 1 },
  'SFX-ARC-05': { vol: 0.45, gap: 0.3, max: 1 },
  'SFX-ARC-06': { vol: 0.6, gap: 0.5, max: 1 },
  'SFX-ARC-07': { vol: 0.3, gap: 0.08, max: 2, pos: true, jit: true },
  'SFX-ARC-08': { vol: 0.35, gap: 0.06, max: 3, pos: true, jit: true },
  'SFX-ELM-01': { vol: 0.25, gap: 0.15, max: 2, pos: true, jit: true },
  'SFX-ELM-02': { vol: 0.35, gap: 0.1, max: 2, pos: true, jit: true },
  'SFX-ELM-03': { vol: 0.45, gap: 0.08, max: 2, pos: true, jit: true },
  'SFX-ELM-04': { vol: 0.35, gap: 0.3, max: 1, pos: true },
  'SFX-GOD-01': { vol: 0.3, gap: 0.2, max: 1, pos: true },
  'SFX-GOD-02': { vol: 0.4, gap: 2.5, max: 1 },
  'SFX-GOD-03': { vol: 0.55, gap: 0.5, max: 1 },
  'SFX-ENM-01': { vol: 0.25, gap: 0.08, max: 2, pos: true, jit: true },
  'SFX-ENM-02': { vol: 0.25, gap: 0.1, max: 2, pos: true, jit: true },
  'SFX-ENM-03': { vol: 0.4, gap: 0.12, max: 2, pos: true, jit: true },
  'SFX-ENM-04': { vol: 0.35, gap: 0.07, max: 3, pos: true, jit: true },
  'SFX-ENM-05': { vol: 0.45, gap: 0.12, max: 2, pos: true, jit: true },
  'SFX-ENM-06': { vol: 0.6, gap: 2, max: 1 },
  'SFX-ENM-07': { vol: 0.3, gap: 0.045, max: 4, pos: true, jit: true },
  'SFX-ENM-08': { vol: 0.4, gap: 0.08, max: 3, pos: true, jit: true },
  'SFX-BOSS-01': { vol: 0.75, gap: 1, max: 1 },
  'SFX-BOSS-02': { vol: 0.45, gap: 0.6, max: 1 },
  'SFX-BOSS-03': { vol: 0.5, gap: 0.2, max: 1, pos: true },
  'SFX-BOSS-04': { vol: 0.5, gap: 0.2, max: 1, pos: true },
  'SFX-BOSS-05': { vol: 0.55, gap: 0.2, max: 1, pos: true },
  'SFX-BOSS-06': { vol: 0.4, gap: 0.5, max: 1, pos: true },
  'SFX-BOSS-07': { vol: 0.8, gap: 0.3, max: 1, pos: true },
  'SFX-BOSS-08': { vol: 0.45, gap: 0.5, max: 1, pos: true },
  'SFX-BOSS-09': { vol: 0.8, gap: 1, max: 1 },
  'SFX-WLD-01': { vol: 0.4, gap: 0.2, max: 2, pos: true, jit: true },
  'SFX-WLD-02': { vol: 0.4, gap: 0.2, max: 2, pos: true, jit: true },
  'SFX-WLD-03': { vol: 0.6, gap: 0.3, max: 1, pos: true },
  'SFX-WLD-04': { vol: 0.5, gap: 0.15, max: 2, pos: true, jit: true },
  'SFX-WLD-05': { vol: 0.45, gap: 1, max: 1, pos: true },
  'SFX-WLD-06': { vol: 0.55, gap: 0.3, max: 1 },
  'SFX-WLD-07': { vol: 0.7, gap: 0.5, max: 1, pos: true },
  'SFX-HERO-01': { vol: 0.3, gap: 0.25, max: 1, jit: true },
  'SFX-HERO-02': { vol: 0.6, gap: 1, max: 1 },
  'SFX-HERO-03': { vol: 0.55, gap: 1, max: 1 },
  'SFX-HERO-04': { vol: 0.55, gap: 0.5, max: 1 },
  'SFX-HERO-05': { vol: 0.5, gap: 0.3, max: 1 },
  'SFX-HERO-06': { vol: 0.5, gap: 0.8, max: 1 },
  'SFX-UI-01': { vol: 0.35, gap: 0.04, max: 2 },
  'SFX-UI-02': { vol: 0.35, gap: 0.1, max: 1 },
  'SFX-UI-03': { vol: 0.45, gap: 0.1, max: 1 },
  'SFX-UI-04': { vol: 0.45, gap: 0.2, max: 1 },
  'SFX-UI-06': { vol: 0.45, gap: 0.2, max: 1 },
  'SFX-UI-07': { vol: 0.55, gap: 1, max: 1 },
  'SFX-UI-08': { vol: 0.5, gap: 1, max: 1 },
  'SFX-UI-09': { vol: 0.65, gap: 2, max: 1 },
  'SFX-UI-10': { vol: 0.65, gap: 2, max: 1 },
  'SFX-UI-11': { vol: 0.6, gap: 2, max: 1 }, // 章節開場號角（程式合成銅管，2026-12-08）
  // 祭司（2026-12-08 Earshot 生成，無音高的氣流聲）
  'SFX-PRI-01': { vol: 0.3, gap: 0.06, max: 3, pos: true, jit: true },
  'SFX-PRI-02': { vol: 0.5, gap: 0.5, max: 1, pos: true },
  'SFX-PRI-03': { vol: 0.55, gap: 0.2, max: 2, pos: true },
  'SFX-PRI-04': { vol: 0.5, gap: 0.5, max: 1, pos: true },
  'SFX-PRI-05': { vol: 0.3, gap: 0.08, max: 2, pos: true, jit: true },
  'SFX-PRI-06': { vol: 0.6, gap: 0.5, max: 1, pos: true },
};
const SAMPLE_URL = (id: string) => `${import.meta.env.BASE_URL}assets/audio/sfx/${id}.mp3`;

/** 事件需要知道敵人是誰（種類、菁英、野怪）時，由 main.ts 提供 */
export interface EnemyInfo { kind: string; elite: boolean; boss: boolean; camp: boolean; hp: number; maxHp: number }

/** 這幾個聲音跟位置有關：離鏡頭越遠越小聲 */
const POSITIONAL = new Set(['hit', 'crit', 'enemyDie', 'swing', 'thud', 'boom', 'fireCast', 'nova', 'breath', 'bow', 'arrowHit', 'ice', 'shatter', 'spin', 'taunt']);

const KEY = { music: 'gg-vol-music', sfx: 'gg-vol-sfx', mute: 'gg-mute', master: 'gg-vol-master', ui: 'gg-vol-ui' };
const readVol = (k: string, d: number) => {
  try {
    const v = localStorage.getItem(k);
    return v === null ? d : Math.max(0, Math.min(1, Number(v)));
  } catch {
    return d;
  }
};

export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  /** 介面音效另一條（2026-12-08 設定頁：介面音效音量） */
  private uiBus!: GainNode;
  private noise!: AudioBuffer;
  private last = new Map<string, number>();
  private live = new Map<string, number>();
  musicVol = readVol(KEY.music, 0.5);
  sfxVol = readVol(KEY.sfx, 0.7);
  muted = readVol(KEY.mute, 0) > 0;
  /** 總音量、介面音效音量（2026-12-08 設定頁；預設 100%＝原本的音量） */
  masterVol = readVol(KEY.master, 1);
  uiVol = readVol(KEY.ui, 1);
  /** 視窗不在前景而暫時靜音（設定「視窗不在前景時靜音」） */
  private bgMuted = false;
  private music: Music | null = null;
  /** 聽者位置（鏡頭跟著的地方） */
  listener = { x: 0, y: 0 };
  /** 查敵人資料（main.ts 設定） */
  enemyInfo: (id: number) => EnemyInfo | undefined = () => undefined;
  private samples = new Map<string, AudioBuffer>();
  private loops = new Map<string, { src: AudioBufferSourceNode; g: GainNode }>();
  private bossIds = new Set<number>();
  private rollUntil = 0;

  /** 瀏覽器規定：要玩家點過畫面才能出聲，所以在按鈕事件裡呼叫 */
  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.masterGain();
      // 總輸出加一個壓縮器，聲音疊很多時不會破音
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 6;
      this.master.connect(comp).connect(ctx.destination);
      this.musicBus = ctx.createGain();
      this.sfxBus = ctx.createGain();
      this.musicBus.connect(this.master);
      this.sfxBus.connect(this.master);
      this.uiBus = ctx.createGain();
      this.uiBus.connect(this.master);
      this.uiBus.gain.value = this.uiVol;
      this.musicBus.gain.value = this.musicVol * 0.5;
      this.sfxBus.gain.value = this.sfxVol;
      const len = ctx.sampleRate;
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.loadSamples();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  /** 載入全部正式音效檔（失敗的就用原本的合成音） */
  private loadSamples(): void {
    const ctx = this.ctx!;
    for (const id of Object.keys(SAMPLES)) {
      fetch(SAMPLE_URL(id))
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((b) => ctx.decodeAudioData(b))
        .then((buf) => this.samples.set(id, buf))
        .catch(() => undefined);
    }
  }

  /** 播正式音效；檔案還沒載好就播 fallback 合成音。loopFor：循環播放幾秒（key 相同的會先停掉舊的） */
  private sfx(id: string, fallback: string | null, x?: number, y?: number, gain = 1, loopFor = 0, delay = 0, ui = false): void {
    const ctx = this.ctx;
    const buf = this.samples.get(id);
    const def = SAMPLES[id];
    if (!ctx || (ui ? this.uiVol : this.sfxVol) <= 0 || this.muted) return;
    if (!buf || !def) {
      if (fallback) this.play(fallback, x, y, gain);
      return;
    }
    const now = ctx.currentTime;
    if (now - (this.last.get(id) ?? -9) < (def.gap ?? 0.03)) return;
    if ((this.live.get(id) ?? 0) >= (def.max ?? 4)) return;
    let vol = def.vol * gain;
    if (def.pos && x !== undefined && y !== undefined) {
      const d = Math.hypot(x - this.listener.x, y - this.listener.y);
      vol *= Math.max(0, 1 - d / 28);
      if (vol < 0.03) return;
    }
    this.last.set(id, now);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    if (def.jit) src.playbackRate.value = 1 + (Math.random() - 0.5) * 0.08;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(g).connect(ui ? this.uiBus : this.sfxBus);
    const t0 = now + delay;
    let dur = buf.duration / src.playbackRate.value;
    // 注意：一定要先 start 才能 stop（2026-12-05 順序錯了會丟錯誤，害 Boss 招式特效沒畫出來）
    src.start(t0);
    if (loopFor > 0) {
      try { this.loops.get(id)?.src.stop(); } catch { /* 舊的已經停了 */ }
      src.loop = true;
      dur = loopFor;
      g.gain.setValueAtTime(vol, t0 + Math.max(0, loopFor - 0.3));
      g.gain.linearRampToValueAtTime(0.0001, t0 + loopFor);
      src.stop(t0 + loopFor + 0.05);
      this.loops.set(id, { src, g });
      src.onended = () => { if (this.loops.get(id)?.src === src) this.loops.delete(id); };
    }
    this.live.set(id, (this.live.get(id) ?? 0) + 1);
    setTimeout(() => this.live.set(id, Math.max(0, (this.live.get(id) ?? 1) - 1)), (delay + dur) * 1000 + 20);
  }

  /** 介面音效（main.ts 呼叫）：click 按鈕、panel 開關介面、learn 學技能 */
  ui(kind: 'click' | 'panel' | 'learn'): void {
    this.sfx(kind === 'click' ? 'SFX-UI-01' : kind === 'panel' ? 'SFX-UI-02' : 'SFX-UI-06', null, undefined, undefined, 1, 0, 0, true);
  }

  /** 總輸出音量：靜音或背景靜音時 0 */
  private masterGain(): number {
    return this.muted || this.bgMuted ? 0 : this.masterVol;
  }

  private applyMaster(tc = 0.03): void {
    if (this.ctx) this.master.gain.setTargetAtTime(this.masterGain(), this.ctx.currentTime, tc);
  }

  setMasterVol(v: number): void {
    this.masterVol = v;
    try { localStorage.setItem(KEY.master, String(v)); } catch { /* 存不了就算了 */ }
    this.applyMaster(0.05);
  }

  setUiVol(v: number): void {
    this.uiVol = v;
    try { localStorage.setItem(KEY.ui, String(v)); } catch { /* 存不了就算了 */ }
    if (this.ctx) this.uiBus.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  /** 視窗切到背景時暫時靜音（不寫存檔，回到前景就恢復） */
  setBackgroundMuted(m: boolean): void {
    if (this.bgMuted === m) return;
    this.bgMuted = m;
    this.applyMaster();
  }

  /** 靜音狀態改變時通知（M 鍵、操作台按鈕、設定頁三處同步） */
  onMuteChange: (m: boolean) => void = () => {};

  setMusicVol(v: number): void {
    this.musicVol = v;
    try { localStorage.setItem(KEY.music, String(v)); } catch { /* 存不了就算了 */ }
    if (this.ctx) this.musicBus.gain.setTargetAtTime(v * 0.5, this.ctx.currentTime, 0.05);
  }

  setSfxVol(v: number): void {
    this.sfxVol = v;
    try { localStorage.setItem(KEY.sfx, String(v)); } catch { /* 存不了就算了 */ }
    if (this.ctx) this.sfxBus.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  /** 靜音（記在 localStorage gg-mute，下次開遊戲沿用） */
  setMuted(m: boolean): void {
    this.muted = m;
    try { localStorage.setItem(KEY.mute, m ? '1' : '0'); } catch { /* 存不了就算了 */ }
    this.applyMaster();
    this.onMuteChange(m);
  }

  /** 暫停時整個靜音（音樂也停在原地） */
  setPaused(p: boolean): void {
    if (!this.ctx) return;
    if (p) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  play(name: string, x?: number, y?: number, gain = 1): void {
    const ctx = this.ctx;
    const def = SFX[name];
    if (!ctx || !def || this.sfxVol <= 0 || this.muted) return;
    const now = ctx.currentTime;
    if (now - (this.last.get(name) ?? -9) < (def.gap ?? 0.03)) return;
    if ((this.live.get(name) ?? 0) >= (def.max ?? 4)) return;
    let vol = gain;
    if (x !== undefined && y !== undefined && POSITIONAL.has(name)) {
      const d = Math.hypot(x - this.listener.x, y - this.listener.y);
      vol *= Math.max(0, 1 - d / 28);
      if (vol < 0.05) return;
    }
    this.last.set(name, now);
    this.live.set(name, (this.live.get(name) ?? 0) + 1);
    let end = 0;
    for (const l of def.layers) end = Math.max(end, this.layer(l, now, vol));
    setTimeout(() => this.live.set(name, Math.max(0, (this.live.get(name) ?? 1) - 1)), end * 1000 + 20);
  }

  private layer(l: Layer, now: number, vol: number): number {
    const ctx = this.ctx!;
    const t0 = now + (l.delay ?? 0);
    const t1 = t0 + l.dur;
    const g = ctx.createGain();
    const peak = (l.vol ?? 0.3) * vol;
    const atk = l.atk ?? 0.005;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t1);
    let src: AudioScheduledSourceNode;
    if (l.w === 'noise') {
      const b = ctx.createBufferSource();
      b.buffer = this.noise;
      b.playbackRate.value = 0.8 + Math.random() * 0.4;
      src = b;
    } else {
      const o = ctx.createOscillator();
      o.type = l.w;
      // 每次音高稍微不同，連續打擊才不會像機器
      const jitter = 1 + (Math.random() - 0.5) * 0.06;
      o.frequency.setValueAtTime(l.f0 * jitter, t0);
      if (l.f1) o.frequency.exponentialRampToValueAtTime(l.f1 * jitter, t1);
      src = o;
    }
    let node: AudioNode = src;
    if (l.hp) {
      const f = ctx.createBiquadFilter();
      f.type = 'highpass';
      f.frequency.value = l.hp;
      node = node.connect(f);
    }
    if (l.lp) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = l.lp;
      node = node.connect(f);
    }
    node.connect(g).connect(this.sfxBus);
    src.start(t0);
    src.stop(t1 + 0.02);
    return (l.delay ?? 0) + l.dur;
  }

  /** 背景音樂：'title' 標題、'battle' 一般戰鬥、'boss' Boss、null 停止 */
  setMusic(mode: MusicMode | null): void {
    if (!this.ctx) return;
    if (mode === this.mode) return;
    this.mode = mode;
    if (!this.music) this.music = new Music(this.ctx, this.musicBus);
    const url = mode ? MUSIC_FILES[mode] : undefined;
    // 先把正在放的檔案音樂淡出
    this.stopFile();
    this.music.set(url ? null : mode);
    if (url) void this.playFile(url, mode!);
  }

  private mode: MusicMode | null = null;
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private fileGen = 0;
  private fileNodes: { src: AudioBufferSourceNode; gain: GainNode }[] = [];
  private fileTimer = 0;

  private load(url: string): Promise<AudioBuffer | null> {
    let p = this.buffers.get(url);
    if (!p) {
      p = fetch(url)
        .then((r) => r.arrayBuffer())
        .then((b) => this.ctx!.decodeAudioData(b))
        .catch(() => null);
      this.buffers.set(url, p);
    }
    return p;
  }

  private stopFile(): void {
    this.fileGen++;
    window.clearTimeout(this.fileTimer);
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const n of this.fileNodes) {
      n.gain.gain.cancelScheduledValues(t);
      n.gain.gain.setTargetAtTime(0, t, 0.3);
      n.src.stop(t + 1.5);
    }
    this.fileNodes = [];
  }

  /** 播放音樂檔並無限循環：每輪結尾和下一輪開頭交叉淡入淡出，接縫才不會突兀 */
  private async playFile(url: string, mode: MusicMode): Promise<void> {
    const gen = this.fileGen;
    const buf = await this.load(url);
    if (gen !== this.fileGen || this.mode !== mode || !this.ctx) return;
    if (!buf) {
      // 載入失敗就退回程式演奏
      this.music?.set(mode);
      return;
    }
    const ctx = this.ctx;
    const play = (t0: number, fadeIn: number) => {
      if (gen !== this.fileGen) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(1, t0 + fadeIn);
      const end = t0 + buf.duration;
      gain.gain.setValueAtTime(1, end - LOOP_XF);
      gain.gain.linearRampToValueAtTime(0.0001, end);
      src.connect(gain).connect(this.musicBus);
      src.start(t0);
      const node = { src, gain };
      this.fileNodes.push(node);
      src.onended = () => {
        this.fileNodes = this.fileNodes.filter((n) => n !== node);
      };
      const next = end - LOOP_XF;
      this.fileTimer = window.setTimeout(() => play(next, LOOP_XF), Math.max(0, (next - ctx.currentTime - 1) * 1000));
    };
    play(ctx.currentTime + 0.05, 1.2);
  }

  /** 遊戲事件 → 音效（2026-12-05 換成正式音效檔；第二個參數是檔案沒載好時的合成音） */
  event(ev: GameEvent, localHeroId: number): void {
    const L = this.listener;
    switch (ev.type) {
      case 'damage':
        if (ev.targetKind === 'enemy') {
          if (ev.skill === 'slash') this.sfx('SFX-KNT-02', 'hit', ev.x, ev.y);
          else this.sfx(ev.crit ? 'SFX-ENM-08' : 'SFX-ENM-07', ev.crit ? 'crit' : 'hit', ev.x, ev.y, 0.8);
          if (ev.crit && ev.skill === 'slash') this.sfx('SFX-ENM-08', null, ev.x, ev.y, 0.8);
          // 野怪第一次被打：整營被激怒
          const e = this.enemyInfo(ev.targetId);
          if (e?.camp && e.hp + ev.amount >= e.maxHp) this.sfx('SFX-WLD-05', null, ev.x, ev.y);
        } else if (ev.targetKind === 'hero' && ev.targetId === localHeroId) this.sfx('SFX-HERO-01', 'hurt');
        else if (ev.targetKind === 'statue') this.sfx('SFX-GOD-02', null);
        break;
      case 'enemyDeath': {
        const k = ev.kind;
        if (this.bossIds.delete(ev.enemyId)) this.sfx('SFX-BOSS-09', 'enemyDie');
        else if (k === 'crystalBoar' || k === 'mossWolf' || k === 'boarKing') this.sfx('SFX-WLD-04', 'enemyDie', ev.x, ev.y);
        else if (k === 'earthElemental') this.sfx('SFX-ENM-05', 'enemyDie', ev.x, ev.y);
        else this.sfx('SFX-ENM-04', 'enemyDie', ev.x, ev.y);
        // 撿金幣不出聲（2026-12-05 使用者）
        break;
      }
      case 'enemySpawn': if (this.enemyInfo(ev.enemyId)?.elite && !this.enemyInfo(ev.enemyId)?.camp) this.sfx('SFX-ENM-06', null); break;
      case 'meleeSwing': {
        const e = this.enemyInfo(ev.enemyId);
        const id = !e ? null : e.boss ? 'SFX-BOSS-03' : ({ crystalBoar: 'SFX-WLD-01', mossWolf: 'SFX-WLD-02', boarKing: 'SFX-WLD-03', orcAxe: 'SFX-ENM-02', earthElemental: 'SFX-ENM-03' } as Record<string, string>)[e.kind] ?? 'SFX-ENM-01';
        if (id) this.sfx(id, null, ev.tx, ev.ty);
        break;
      }
      // 火焰法師
      case 'fireballLaunch': this.sfx('SFX-MAGE-01', 'fireCast', L.x, L.y); break;
      case 'fireBombLaunch': this.sfx('SFX-MAGE-01', 'fireCast', L.x, L.y); break;
      case 'explode': this.sfx('SFX-MAGE-02', 'boom', ev.x, ev.y, ev.kind === 'fireball' ? 0.8 : 1); break;
      case 'fireArrowImpact': this.sfx('SFX-MAGE-03', ev.hit ? 'boom' : null, ev.x, ev.y, ev.hit ? 1 : 0.6); break;
      case 'fireStormCast':
        this.sfx('SFX-MAGE-04', 'fireCast', ev.x, ev.y);
        this.sfx('SFX-MAGE-05', null, ev.x, ev.y, 1, 6, 0.6);
        break;
      case 'fireNova': this.sfx('SFX-MAGE-06', 'nova', ev.x, ev.y); break;
      case 'phoenixSummon': this.sfx('SFX-MAGE-07', 'phoenix'); break;
      case 'phoenixBreath': this.sfx('SFX-MAGE-08', 'breath', L.x, L.y); break;
      case 'phoenixDeath': this.sfx('SFX-MAGE-09', null, ev.x, ev.y); break;
      case 'phoenixRebirth': this.sfx('SFX-MAGE-10', 'phoenix', ev.x, ev.y); break;
      case 'phoenixEggBreak': this.sfx('SFX-MAGE-11', 'shatter', ev.x, ev.y); break;
      // 騎士團長
      case 'heroSlash': this.sfx('SFX-KNT-01', 'swing', ev.x, ev.y, ev.heavy ? 1 : 0.75); break;
      case 'shieldTaunt': this.sfx('SFX-KNT-03', 'taunt', ev.x, ev.y); break;
      case 'shieldThrow': this.sfx('SFX-KNT-04', 'swing', L.x, L.y); break;
      case 'shieldChargeStart': this.sfx('SFX-KNT-06', null, L.x, L.y); break;
      case 'shieldChargeImpact': this.sfx('SFX-KNT-07', 'thud', ev.x, ev.y); break;
      case 'whirlwind':
        this.sfx('SFX-KNT-08', 'spin', L.x, L.y);
        this.sfx('SFX-KNT-09', null, L.x, L.y, 1, Math.max(0.5, ev.duration - 0.5), 0.3);
        this.sfx('SFX-KNT-10', null, L.x, L.y, 1, 0, Math.max(0.5, ev.duration - 0.3));
        break;
      // 弓箭手
      case 'archerRoll':
        this.sfx('SFX-ARC-04', 'roll');
        this.sfx('SFX-ARC-05', null, undefined, undefined, 1, 0, 0.25);
        this.rollUntil = performance.now() + 700;
        break;
      case 'arrowLaunch':
        if (ev.death) this.sfx('SFX-ARC-07', 'deathArrow', L.x, L.y);
        else if (performance.now() > this.rollUntil) this.sfx('SFX-ARC-01', 'bow', L.x, L.y);
        if (ev.fire) this.sfx('SFX-ELM-01', null, L.x, L.y, 0.7);
        break;
      case 'arrowHit': this.sfx(ev.death ? 'SFX-ARC-08' : 'SFX-ARC-02', 'arrowHit', ev.x, ev.y); break;
      case 'frenzy': if (ev.heroId === localHeroId) this.sfx('SFX-ARC-03', 'heal'); break;
      case 'deathMark': if (ev.heroId === localHeroId) this.sfx('SFX-ARC-06', 'deathArrow'); break;
      // 祭司（2026-12-08 專屬音效 SFX-PRI-01～06）
      case 'priestBolt': this.sfx('SFX-PRI-01', null, L.x, L.y); break;
      case 'holyBeam': this.sfx('SFX-PRI-02', 'heal', L.x, L.y); break;
      case 'smite': this.sfx('SFX-PRI-03', 'boom', ev.x, ev.y); break;
      case 'healWindCast': this.sfx('SFX-PRI-04', 'heal', L.x, L.y); break;
      case 'healWindHop': this.sfx('SFX-PRI-05', null, L.x, L.y); break;
      case 'sanctuary': this.sfx('SFX-PRI-06', 'heal', L.x, L.y); break;
      // 元素石
      case 'freeze': this.sfx(ev.slow ? 'SFX-ELM-04' : 'SFX-ELM-02', 'ice', L.x, L.y, 0.8); break;
      case 'shatter': this.sfx('SFX-ELM-03', 'shatter', ev.x, ev.y); break;
      // 女神
      case 'guardianAttack': this.sfx('SFX-GOD-01', null, L.x, L.y); break;
      case 'statueRepair': case 'bless': case 'statueRegenUp': this.sfx('SFX-GOD-03', 'heal'); break;
      // Boss
      case 'bossSpawn': this.bossIds.add(ev.enemyId); this.sfx('SFX-BOSS-01', 'bossSpawn'); this.setMusic('boss'); break;
      // 最後一波小怪清完：號角預告最終決戰，接著 bossSpawn 換 Boss 音樂（2026-12-08）
      case 'finalBossIncoming': this.sfx('SFX-UI-11', 'wave'); break;
      case 'bossWarn': this.sfx('SFX-BOSS-02', 'bossWarn'); break;
      case 'bossThrow': this.sfx('SFX-BOSS-04', 'swing', ev.fx, ev.fy); break;
      case 'bossAxeLand': this.sfx('SFX-BOSS-05', 'thud', L.x, L.y); break;
      case 'bossChain': this.sfx('SFX-BOSS-06', 'spin', L.x, L.y, 1, Math.max(0.5, ev.until - ev.time)); break;
      case 'bossSpin': this.sfx('SFX-BOSS-08', 'spin', L.x, L.y, 0.7, Math.max(0.5, ev.duration)); break;
      case 'bossJumpLand': this.sfx('SFX-BOSS-07', 'thud', L.x, L.y); break;
      case 'bossTornado': this.sfx('SFX-BOSS-08', 'spin', L.x, L.y, 1, Math.max(0.5, ev.until - ev.time)); break;
      // 野區
      case 'campChargeWarn': this.sfx('SFX-BOSS-02', 'bossWarn', ev.fx, ev.fy); break;
      case 'campCharge': this.sfx('SFX-WLD-07', 'thud', L.x, L.y); break;
      case 'campLoot': if (ev.heroId === localHeroId) this.sfx('SFX-WLD-06', 'buy'); break;
      // 英雄
      case 'heroStun': if (ev.heroId === localHeroId) this.sfx('SFX-HERO-06', null); break;
      case 'heroDown': if (ev.heroId === localHeroId) this.sfx('SFX-HERO-02', 'heroDown'); break;
      case 'heroRespawn': if (ev.heroId === localHeroId) this.sfx('SFX-HERO-03', 'heal'); break;
      case 'levelUp': if (ev.heroId === localHeroId) this.sfx('SFX-HERO-04', 'levelUp'); break;
      case 'heal': if (ev.heroId === localHeroId && ev.source === 'potion') this.sfx('SFX-HERO-05', 'heal'); break;
      // 介面與戰況
      case 'trade': if (ev.heroId === localHeroId) this.sfx(ev.ok ? 'SFX-UI-03' : 'SFX-UI-04', ev.ok ? 'buy' : 'deny'); break;
      // 第一波＝章節開場號角（2026-12-08），之後每波照舊
      case 'waveStart':
        // 2026-12-08 起 Boss 波不一定是最後一波：Boss 全倒後，下一波開始時換回一般戰鬥音樂（不在 Boss 倒下當下換，避免最後一波勝利時閃一下）
        if (this.bossIds.size === 0 && this.mode === 'boss') this.setMusic('battle');
        if (ev.index === 0) this.sfx('SFX-UI-11', 'wave'); else this.sfx('SFX-UI-07', 'wave'); break;
      case 'waveClear': this.sfx('SFX-UI-08', null); break;
      case 'victory': this.setMusic(null); this.sfx('SFX-UI-09', 'victory'); break;
      case 'defeat': this.setMusic(null); this.sfx('SFX-UI-10', 'defeat'); break;
    }
  }

}

// ------------------------------------------------------------
// 程式演奏的背景音樂：輕快的奇幻小調（大調五聲音階、撥弦＋貝斯＋輕打擊），無限循環、每輪旋律稍微變化
export type MusicMode = 'title' | 'battle' | 'boss';

const NOTE = (n: number) => 440 * 2 ** ((n - 69) / 12);
/** 和弦進行（根音 MIDI） */
const PROG: Record<MusicMode, { bpm: number; chords: number[][]; scale: number[]; drums: boolean }> = {
  // C 大調：I – vi – IV – V
  title: { bpm: 96, chords: [[48, 64, 67, 72], [45, 64, 69, 72], [41, 65, 69, 72], [43, 62, 67, 71]], scale: [72, 74, 76, 79, 81, 84], drums: false },
  // G 大調：I – V – vi – IV，比較快
  battle: { bpm: 128, chords: [[43, 67, 71, 74], [50, 66, 69, 74], [40, 64, 67, 71], [48, 64, 67, 72]], scale: [74, 76, 79, 81, 83, 86], drums: true },
  // D 小調：i – VI – VII – i，更緊湊
  boss: { bpm: 140, chords: [[38, 62, 65, 69], [46, 62, 65, 70], [48, 64, 67, 72], [38, 62, 65, 69]], scale: [74, 77, 79, 81, 84, 86], drums: true },
};

class Music {
  private mode: MusicMode | null = null;
  private bus: GainNode;
  private timer = 0;
  private nextT = 0;
  private step = 0;
  private melodyIdx = 2;

  private ctx: AudioContext;

  constructor(ctx: AudioContext, out: GainNode) {
    this.ctx = ctx;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    this.bus.connect(out);
  }

  set(mode: MusicMode | null): void {
    if (mode === this.mode) return;
    const t = this.ctx.currentTime;
    this.bus.gain.cancelScheduledValues(t);
    this.bus.gain.setTargetAtTime(0, t, 0.3);
    window.clearInterval(this.timer);
    this.mode = mode;
    if (!mode) return;
    // 淡出後換曲
    window.setTimeout(() => {
      if (this.mode !== mode) return;
      this.step = 0;
      this.nextT = this.ctx.currentTime + 0.1;
      this.bus.gain.setTargetAtTime(1, this.ctx.currentTime, 0.6);
      this.timer = window.setInterval(() => this.schedule(), 50);
    }, 700);
  }

  /** 往前排 0.2 秒內要彈的音（八分音符為一步） */
  private schedule(): void {
    if (!this.mode) return;
    const p = PROG[this.mode];
    const stepDur = 60 / p.bpm / 2;
    while (this.nextT < this.ctx.currentTime + 0.2) {
      const bar = Math.floor(this.step / 8) % p.chords.length;
      const beat = this.step % 8;
      const ch = p.chords[bar];
      const t = this.nextT;
      // 貝斯：每拍第 1、5 步
      if (beat === 0 || beat === 4) this.tone('triangle', NOTE(ch[0]), t, stepDur * 3.5, 0.32);
      // 和弦撥弦（分解）：每步一個音
      if (beat % 2 === 1) this.tone('triangle', NOTE(ch[1 + ((beat >> 1) % 3)]), t, stepDur * 2, 0.08);
      // 旋律：五聲音階隨機漫步，偶爾休息
      if (Math.random() < (beat % 2 === 0 ? 0.75 : 0.35)) {
        this.melodyIdx = Math.max(0, Math.min(p.scale.length - 1, this.melodyIdx + [-2, -1, -1, 0, 1, 1, 2][Math.floor(Math.random() * 7)]));
        // 小節第一拍落在和弦音上
        const n = beat === 0 ? ch[3] + 12 * (p.scale[0] > ch[3] ? 1 : 0) : p.scale[this.melodyIdx];
        this.tone('square', NOTE(n), t, stepDur * 0.9, 0.035, 2200);
        this.tone('sine', NOTE(n), t, stepDur * 1.2, 0.06);
      }
      // 打擊：鼓與鈸
      if (p.drums) {
        if (beat === 0 || beat === 4) this.kick(t);
        if (beat === 2 || beat === 6) this.hat(t, 0.08, 0.12);
        else this.hat(t, 0.03, 0.04);
      } else if (beat === 0) this.hat(t, 0.02, 0.2);
      this.nextT += stepDur;
      this.step++;
    }
  }

  private tone(type: OscillatorType, f: number, t: number, dur: number, vol: number, lp?: number): void {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let n: AudioNode = o;
    if (lp) {
      const f2 = this.ctx.createBiquadFilter();
      f2.frequency.value = lp;
      n = n.connect(f2);
    }
    n.connect(g).connect(this.bus);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private kick(t: number): void {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(0.35, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g).connect(this.bus);
    o.start(t);
    o.stop(t + 0.2);
  }

  private hat(t: number, vol: number, dur: number): void {
    const len = Math.floor(this.ctx.sampleRate * dur);
    const b = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const s = this.ctx.createBufferSource();
    s.buffer = b;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 7000;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.bus);
    s.start(t);
  }
}
