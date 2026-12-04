// 溫泉場景（批次007 HUM-E01～E04、HUM-S11，2026-12-04）
// - 溫泉池：平貼在地上的手繪俯視圖（含池邊岩石），取代原本的青色圓形水面＋石頭圈
// - 周圍鋪地面貼片、擺立體裝飾（只是裝飾，不擋路；往女神方向的東北邊留空當通道）
// - 環境特效：熱氣、水面波光、冒泡、出水口泉水流（都是循環），火盆有火星
// 只影響畫面
import * as THREE from 'three';
import { FX } from '../assets/manifest';
import { packUrl } from '../assets/packs';
import { SPRING_DECOR, type MapDef } from '../core/data/map';
import type { ParticleSystem } from './particles';

const sceneUrl = (f: string) => packUrl('human', 'scene', `${f}.webp`);

/** 池子圖裡水面的中心與寬度（佔圖寬比例，spring-art.py 量的） */
const POOL_WATER = { cx: 0.482, cy: 0.521, w: 0.581 };
/** 出水口水落下的位置（佔圖寬比例，看圖定的） */
const POOL_SPOUT = { u: 0.31, v: 0.33 };

/** 立體裝飾的圖：高度（公尺）、寬高比；位置與碰撞在 core/data/map.ts 的 SPRING_DECOR */
const PROP_ART: Record<string, { h: number; aspect: number }> = {
  spring_rock_big: { h: 2.1, aspect: 1.1257 },
  spring_fern: { h: 1.2, aspect: 1.2805 },
  spring_towel_rack: { h: 1.6, aspect: 1.0623 },
  spring_bench: { h: 1.0, aspect: 1.487 },
  spring_herb_basket: { h: 0.8, aspect: 0.9892 },
  spring_brazier: { h: 1.5, aspect: 0.7724 },
  spring_bucket: { h: 0.85, aspect: 0.9878 },
  spring_jars: { h: 1.05, aspect: 0.9045 },
  spring_rocks_flowers: { h: 1.2, aspect: 1.6 },
  spring_flowers: { h: 0.8, aspect: 1.53 },
  spring_rock_mushroom: { h: 1.0, aspect: 1.7386 },
  spring_rock_spout: { h: 1.6, aspect: 1.2047 },
};
/** 2026-12-04 使用者：溫泉相關物件等比例縮小 20%，之後再縮小一些（×0.85） */
const PROP_SCALE = 0.68;
const PROPS = SPRING_DECOR.map((d) => ({ f: d.art, dx: d.dx, dy: d.dy, ...PROP_ART[d.art], h: PROP_ART[d.art].h * PROP_SCALE }));
/** 火盆（火星從這裡冒） */
const BRAZIER = PROPS.find((p) => p.f === 'spring_brazier')!;

/** 地面貼片：相對位置、寬度（公尺）、寬高比、旋轉 */
const DECALS: { f: string; dx: number; dy: number; w: number; aspect: number; rot: number }[] = [
  // 2026-12-04 使用者位置參考圖：用品、石頭旁邊鋪一點地面貼片；東北往女神的通道鋪碎石小徑
  { f: 'decal_wet_stone', dx: -2.2, dy: -3.6, w: 2.4, aspect: 1.1084, rot: 0.2 },
  { f: 'decal_moss', dx: 0.3, dy: -4.0, w: 2.2, aspect: 1.1185, rot: 0.5 },
  { f: 'decal_wet_stone', dx: 4.8, dy: 1.0, w: 2.4, aspect: 1.1084, rot: -0.4 },
  { f: 'decal_moss', dx: -5.8, dy: 0.3, w: 2.4, aspect: 1.1185, rot: 1.2 },
  { f: 'decal_rock_ground', dx: -3.6, dy: 4.0, w: 2.6, aspect: 1.145, rot: 0.1 },
  { f: 'decal_leaf_grass', dx: 3.4, dy: 3.3, w: 2.1, aspect: 1.1376, rot: -0.3 },
  { f: 'decal_puddle', dx: 1.2, dy: 4.4, w: 1.8, aspect: 1.1253, rot: 0.3 },
  // 往女神（東北）的碎石小徑
  { f: 'decal_stone_path', dx: 3.0, dy: -3.4, w: 2.3, aspect: 0.9191, rot: -0.75 },
  { f: 'decal_stone_path', dx: 4.6, dy: -5.3, w: 2.3, aspect: 0.9191, rot: -0.8 },
  { f: 'decal_stone_path', dx: 6.2, dy: -7.2, w: 2.2, aspect: 0.9191, rot: -0.7 },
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
    const k = sp.r / 3.4; // 環境特效的位置跟著溫泉大小縮放
    [[-1.2, 0.6], [1.0, -0.8], [0.6, 1.4]].forEach(([dx, dz], i) =>
      this.loop('springShimmer', 1.0, sp.x + dx * k, 0.06, sp.y + dz * k, 5, i * 1.3, 0.5, false, 0.85));
    // 熱氣 3 團
    [[-0.8, -0.4], [1.3, 0.5], [0, 1.4]].forEach(([dx, dz], i) =>
      this.loop('springSteam', 2.8 * Math.sqrt(k), sp.x + dx * k, 0.1, sp.y + dz * k, 3, i * 1.7, 0.03, false, 0.85));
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
