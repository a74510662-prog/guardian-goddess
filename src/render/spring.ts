// 溫泉場景（批次007 HUM-E01～E04、HUM-S11，2026-12-04）
// - 溫泉池：平貼在地上的手繪俯視圖（含池邊岩石），取代原本的青色圓形水面＋石頭圈
// - 周圍鋪地面貼片、擺立體裝飾（只是裝飾，不擋路；往女神方向的東北邊留空當通道）
// - 環境特效：熱氣、水面波光、冒泡、出水口泉水流（都是循環），火盆有火星
// 只影響畫面
import * as THREE from 'three';
import { FX } from '../assets/manifest';
import { packUrl } from '../assets/packs';
import type { MapDef } from '../core/data/map';
import type { ParticleSystem } from './particles';

const sceneUrl = (f: string) => packUrl('human', 'scene', `${f}.webp`);

/** 池子圖裡水面的中心與寬度（佔圖寬比例，spring-art.py 量的） */
const POOL_WATER = { cx: 0.482, cy: 0.521, w: 0.581 };
/** 出水口水落下的位置（佔圖寬比例，看圖定的） */
const POOL_SPOUT = { u: 0.31, v: 0.33 };

/** 立體裝飾：相對溫泉中心的位置（公尺）、高度（公尺）、寬高比 */
const PROPS: { f: string; dx: number; dy: number; h: number; aspect: number }[] = [
  // 北邊（畫面上方）；西北角是道具商人（-28.2, 26.5），那邊不擺
  { f: 'spring_rock_big', dx: -1.0, dy: -7.6, h: 2.1, aspect: 1.1257 },
  { f: 'spring_fern', dx: 0.9, dy: -7.4, h: 1.3, aspect: 1.2805 },
  { f: 'spring_towel_rack', dx: 2.6, dy: -7.2, h: 1.6, aspect: 1.0623 },
  { f: 'spring_bench', dx: 4.4, dy: -6.8, h: 1.0, aspect: 1.487 },
  { f: 'spring_herb_basket', dx: 2.0, dy: -5.9, h: 0.8, aspect: 0.9892 },
  // 東邊（畫面右側）
  { f: 'spring_brazier', dx: 7.0, dy: -1.6, h: 1.5, aspect: 0.7724 },
  { f: 'spring_bucket', dx: 6.8, dy: 1.0, h: 0.85, aspect: 0.9878 },
  { f: 'spring_jars', dx: 6.4, dy: 3.4, h: 1.05, aspect: 0.9045 },
  { f: 'spring_rocks_flowers', dx: 8.4, dy: 4.2, h: 1.2, aspect: 1.6 },
  { f: 'spring_flowers', dx: 5.0, dy: 4.3, h: 0.8, aspect: 1.53 },
  { f: 'spring_rock_mushroom', dx: 10.6, dy: -1.2, h: 1.0, aspect: 1.7386 },
  { f: 'spring_rock_spout', dx: 9.0, dy: 0.6, h: 1.6, aspect: 1.2047 },
  { f: 'spring_fern', dx: 8.6, dy: -3.4, h: 1.1, aspect: 1.2805 },
];
/** 火盆（火星從這裡冒） */
const BRAZIER = PROPS.find((p) => p.f === 'spring_brazier')!;

/** 地面貼片：相對位置、寬度（公尺）、寬高比、旋轉 */
const DECALS: { f: string; dx: number; dy: number; w: number; aspect: number; rot: number }[] = [
  { f: 'decal_wet_stone', dx: 1.0, dy: -6.6, w: 4.6, aspect: 1.1084, rot: 0.2 },
  { f: 'decal_wet_stone', dx: 6.2, dy: 1.8, w: 4.2, aspect: 1.1084, rot: -0.4 },
  { f: 'decal_moss', dx: -1.6, dy: -7.2, w: 4.0, aspect: 1.1185, rot: 0.5 },
  { f: 'decal_leaf_grass', dx: 3.6, dy: -8.4, w: 3.4, aspect: 1.1376, rot: -0.3 },
  // 往女神（東北）的碎石小徑
  { f: 'decal_stone_path', dx: 6.4, dy: -5.4, w: 3.6, aspect: 0.9191, rot: -0.75 },
  { f: 'decal_stone_path', dx: 9.2, dy: -8.2, w: 3.4, aspect: 0.9191, rot: -0.8 },
  { f: 'decal_puddle', dx: 5.0, dy: 5.2, w: 3.0, aspect: 1.1253, rot: 0.3 },
  { f: 'decal_rock_ground', dx: 8.6, dy: 3.8, w: 3.8, aspect: 1.145, rot: 0.1 },
  { f: 'decal_moss', dx: 8.8, dy: -2.6, w: 3.2, aspect: 1.1185, rot: 1.2 },
];

interface Loop {
  spr: THREE.Sprite;
  key: keyof typeof FX;
  fps: number;
  phase: number;
  /** 冒泡：每輪換一個位置 */
  hop?: boolean;
  lastCycle: number;
}

export class SpringScene {
  readonly root = new THREE.Group();
  private readonly loops: Loop[] = [];
  private readonly tex = new Map<string, THREE.Texture>();
  private readonly sp: MapDef['spring'];
  private readonly brazierAt: THREE.Vector3;

  constructor(map: MapDef) {
    const sp = map.spring;
    this.sp = sp;
    // 池子：水面寬度對齊規則層的溫泉半徑
    const size = (sp.r * 2) / POOL_WATER.w;
    const cx = sp.x + (0.5 - POOL_WATER.cx) * size;
    const cz = sp.y + (0.5 - POOL_WATER.cy) * size;
    const pool = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      new THREE.MeshBasicMaterial({ map: this.load(sceneUrl('spring_pool')), transparent: true, depthWrite: false }),
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(cx, 0.03, cz);
    pool.renderOrder = 1;
    this.root.add(pool);

    DECALS.forEach((d, i) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(d.w, d.w / d.aspect),
        new THREE.MeshBasicMaterial({ map: this.load(sceneUrl(d.f)), transparent: true, depthWrite: false }),
      );
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = d.rot;
      m.position.set(sp.x + d.dx, 0.012 + i * 0.0005, sp.y + d.dy);
      m.renderOrder = 1;
      this.root.add(m);
    });

    for (const p of PROPS) {
      const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.load(sceneUrl(p.f)), alphaTest: 0.35 }));
      spr.center.set(0.5, 0.03);
      spr.scale.set(p.h * p.aspect, p.h, 1);
      spr.position.set(sp.x + p.dx, 0, sp.y + p.dy);
      this.root.add(spr);
    }
    this.brazierAt = new THREE.Vector3(sp.x + BRAZIER.dx, BRAZIER.h * 0.78, sp.y + BRAZIER.dy);

    // 環境特效（循環）
    const left = cx - size / 2;
    const top = cz - size / 2;
    // 出水口泉水流
    this.loop('springFlow', 1.5, left + POOL_SPOUT.u * size, 0.1, top + POOL_SPOUT.v * size, 8, 0, 0.03);
    // 水面波光 3 片
    [[-1.2, 0.6], [1.0, -0.8], [0.6, 1.4]].forEach(([dx, dz], i) =>
      this.loop('springShimmer', 1.0, sp.x + dx, 0.06, sp.y + dz, 5, i * 1.3, 0.5, false, 0.85));
    // 熱氣 3 團
    [[-0.8, -0.4], [1.3, 0.5], [0, 1.4]].forEach(([dx, dz], i) =>
      this.loop('springSteam', 2.8, sp.x + dx, 0.1, sp.y + dz, 3, i * 1.7, 0.03, false, 0.85));
    // 冒泡 2 處（每輪換位置）
    for (let i = 0; i < 2; i++) this.loop('springBubbles', 0.8, sp.x, 0.08, sp.y, 5, i * 2, 0.03, true);
  }

  private load(url: string): THREE.Texture {
    let t = this.tex.get(url);
    if (!t) {
      t = new THREE.TextureLoader().load(url);
      t.colorSpace = THREE.SRGBColorSpace;
      this.tex.set(url, t);
    }
    return t;
  }

  /** 循環播放的面向鏡頭貼片：高度 h、底部在 y */
  private loop(key: keyof typeof FX, h: number, x: number, y: number, z: number, fps: number, phase: number,
    centerY = 0.03, hop = false, opacity = 1): void {
    const t = this.load(FX[key].url).clone();
    t.repeat.set(1 / FX[key].frames, 1);
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, opacity }));
    spr.center.set(0.5, centerY);
    spr.scale.set(h * FX[key].aspect, h, 1);
    spr.position.set(x, y, z);
    spr.renderOrder = 3;
    this.root.add(spr);
    this.loops.push({ spr, key, fps, phase, hop, lastCycle: -1 });
  }

  update(vt: number, dt: number, sparks: ParticleSystem): void {
    for (const l of this.loops) {
      const n = FX[l.key].frames;
      const f = vt * l.fps + l.phase * n;
      (l.spr.material.map as THREE.Texture).offset.x = (Math.floor(f) % n) / n;
      if (l.hop) {
        const cycle = Math.floor(f / n);
        if (cycle !== l.lastCycle) {
          l.lastCycle = cycle;
          const a = Math.random() * Math.PI * 2;
          const r = Math.sqrt(Math.random()) * this.sp.r * 0.7;
          l.spr.position.set(this.sp.x + Math.cos(a) * r, 0.08, this.sp.y + Math.sin(a) * r);
        }
      }
    }
    // 火盆火星
    if (Math.random() < dt * 6) {
      const b = this.brazierAt;
      sparks.emit({
        x: b.x + (Math.random() - 0.5) * 0.4, y: b.y, z: b.z + (Math.random() - 0.5) * 0.3,
        vx: (Math.random() - 0.5) * 0.3, vy: 1.2 + Math.random(), life: 0.9, size: 0.14, sizeEnd: 0.02,
        color: 0xffd070, colorEnd: 0xff4010,
      });
    }
  }
}
