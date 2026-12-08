// 英雄 3D 模型外觀（2026-12-08 使用者：火焰法師「3D 模型」外觀管線）
// glTF／GLB 模型掛在英雄的 billboard 底下（位置、地面高度、影子、頭上血條、特效都沿用 billboard 的），billboard 身體隱藏。
// - 只給英雄用（最多 4 隻），小怪一律還是 2D 圖
// - 載入失敗或還沒載完時照常顯示 2D 圖
// - 真的 3D 轉向（面向移動／出手方向），骨架動畫對應 idle／walk／attack／cast／ult／roll／death，沒有的動作退回程式動作
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { HeroModelDef } from '../assets/manifest';

export type ModelAnim = 'idle' | 'walk' | 'attack' | 'cast' | 'ult' | 'roll' | 'death';

const loader = new GLTFLoader();
const cache = new Map<string, Promise<GLTF | null>>();

/** 載入（同一個檔只載一次）；失敗回傳 null，畫面就繼續用 2D 圖 */
export function loadModel(url: string): Promise<GLTF | null> {
  let p = cache.get(url);
  if (!p) {
    p = loader.loadAsync(url).catch((err) => {
      console.warn('3D 模型載入失敗，改用 2D 圖：', url, err);
      return null;
    });
    cache.set(url, p);
  }
  return p;
}

/** 一位英雄的 3D 模型實例 */
export class HeroModel {
  readonly root = new THREE.Group();
  /** 程式動作（沒有對應動畫時的傾身、翻滾）轉這一層 */
  private readonly pivot = new THREE.Group();
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<ModelAnim, THREE.AnimationAction>();
  private current: ModelAnim | null = null;
  private currentAction: THREE.AnimationAction | null = null;
  private yaw = 0;
  private readonly mats: { m: THREE.MeshStandardMaterial; color: THREE.Color; emissive: THREE.Color }[] = [];
  private lastGrey = -1;
  private lastOpacity = -1;
  private lastFlash = -1;

  constructor(def: HeroModelDef, gltf: GLTF) {
    const scene = cloneSkinned(gltf.scene);
    // 縮放到指定高度、腳底對齊原點
    const box = new THREE.Box3().setFromObject(scene);
    const h = Math.max(0.01, box.max.y - box.min.y);
    const k = def.height / h;
    scene.scale.setScalar(k);
    scene.position.y = -box.min.y * k;
    this.pivot.add(scene);
    this.root.add(this.pivot);
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.frustumCulled = false; // 骨架動畫會讓包圍盒不準，英雄最多 4 隻，乾脆不裁切
      mesh.renderOrder = 2;
      // 材質每個實例各自一份（倒地變灰、受擊閃白只影響自己）
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const cloned = list.map((m0) => {
        const m = (m0 as THREE.MeshStandardMaterial).clone();
        this.mats.push({ m, color: m.color.clone(), emissive: (m.emissive ?? new THREE.Color(0)).clone() });
        return m;
      });
      mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0];
    });
    this.mixer = new THREE.AnimationMixer(scene);
    for (const [anim, name] of Object.entries(def.clips) as [ModelAnim, string][]) {
      const clip = THREE.AnimationClip.findByName(gltf.animations, name);
      if (!clip) continue;
      const a = this.mixer.clipAction(clip);
      if (anim !== 'idle' && anim !== 'walk') {
        a.setLoop(THREE.LoopOnce, 1);
        a.clampWhenFinished = true;
      }
      this.actions.set(anim, a);
    }
  }

  has(anim: ModelAnim): boolean {
    return this.actions.has(anim);
  }

  /**
   * 每幀更新。dirX／dirZ：面向的地圖方向；progress：一次性動作的進度 0～1（循環動作不用）；
   * dt：這一幀的秒數（頓格時傳 0）
   */
  update(anim: ModelAnim, progress: number, dirX: number, dirZ: number, dt: number): void {
    // 沒有的一次性動作：大招退回施法、翻滾退回走路
    let want: ModelAnim = anim;
    if (!this.actions.has(want)) want = want === 'ult' && this.actions.has('cast') ? 'cast' : want === 'roll' && this.actions.has('walk') ? 'walk' : want;
    const action = this.actions.get(want) ?? this.actions.get('idle') ?? null;
    if (want !== this.current) {
      const prev = this.currentAction;
      this.current = want;
      this.currentAction = action;
      if (action) {
        action.reset();
        action.enabled = true;
        action.setEffectiveWeight(1);
        action.play();
        if (prev && prev !== action) prev.crossFadeTo(action, want === 'attack' || want === 'cast' ? 0.08 : 0.18, false);
      }
    }
    // 一次性動作：直接照遊戲給的進度定位（和 2D 動作圖同步，也不怕遊戲動作長短不同）
    // （先把時間設到「進度 − 這一幀」，再讓混合器走 dt：交叉淡化照常進行，姿勢剛好停在進度上）
    if (action && progress >= 0 && (want === 'attack' || want === 'cast' || want === 'ult' || want === 'roll' || want === 'death')) {
      action.paused = false;
      action.time = Math.max(0, Math.min(0.999, progress) * action.getClip().duration - dt);
    }
    this.mixer.update(dt);
    // 轉身：朝面向方向平滑轉過去（模型正面 +Z）
    if (dirX * dirX + dirZ * dirZ > 1e-6) {
      const target = Math.atan2(dirX, dirZ);
      let d = target - this.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * Math.min(1, dt * 14);
    }
    this.root.rotation.y = this.yaw;
    // 程式動作：沒有動畫可用時才做
    this.pivot.rotation.set(0, 0, 0);
    if (!action || (want !== anim && anim === 'roll')) {
      if (anim === 'roll') this.pivot.rotation.x = progress * Math.PI * 2;
      else if (anim === 'attack' || anim === 'cast') this.pivot.rotation.x = Math.sin(Math.PI * Math.max(0, progress)) * 0.25;
      else if (anim === 'death') this.pivot.rotation.x = -Math.min(1, progress) * Math.PI * 0.5;
    }
  }

  /** 倒地變灰、變淡、受擊閃白（和 billboard 的 grey／opacity／flash 一樣） */
  setLook(grey: number, opacity: number, flash: number): void {
    if (grey === this.lastGrey && opacity === this.lastOpacity && flash === this.lastFlash) return;
    this.lastGrey = grey;
    this.lastOpacity = opacity;
    this.lastFlash = flash;
    const tmp = new THREE.Color();
    for (const { m, color, emissive } of this.mats) {
      const l = color.r * 0.3 + color.g * 0.59 + color.b * 0.11;
      m.color.copy(color).lerp(tmp.setRGB(l, l, l), grey);
      m.emissive.copy(emissive).lerp(tmp.setRGB(1, 1, 1), flash * 0.8);
      m.transparent = opacity < 1;
      m.opacity = opacity;
      m.depthWrite = opacity >= 1;
    }
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.root.removeFromParent();
    for (const { m } of this.mats) m.dispose();
  }
}
