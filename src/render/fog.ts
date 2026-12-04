// 地圖迷霧（2026-12-04 使用者要求；測試面板可開關）
// - 英雄身邊、召喚物身邊、城牆內（女神的王都）看得到
// - 去過但現在看不到的地方：半暗的灰霧；從沒去過的地方：深霧
// - 敵人在霧裡看不到（畫面、血條、小地圖都藏起來）
// 只影響畫面，規則層（AI、自動打怪）不受影響
import * as THREE from 'three';
import { insideWall, type MapDef } from '../core/data/map';
import type { GameState } from '../core/types';

/** 視野半徑（公尺） */
export const FOG_VISION = { hero: 13, summon: 8 };
/** 每公尺幾格 */
const RES = 1;
/** 霧的濃度：沒去過／去過但看不到 */
const DARK_UNSEEN = 0.82;
const DARK_SEEN = 0.5;

export class FogOfWar {
  readonly mesh: THREE.Mesh;
  enabled = true;
  private readonly w: number;
  private readonly h: number;
  private readonly x0: number;
  private readonly y0: number;
  /** 目前看得到（0～1，邊緣柔和） */
  private readonly vis: Float32Array;
  /** 去過的地方 */
  private readonly seen: Uint8Array;
  /** 畫面上的霧（慢慢淡入淡出） */
  private readonly shown: Float32Array;
  private readonly data: Uint8Array;
  private readonly tex: THREE.DataTexture;
  private readonly mat: THREE.ShaderMaterial;
  private readonly map: MapDef;
  private acc = 0;

  constructor(map: MapDef) {
    this.map = map;
    const b = map.bounds;
    this.x0 = b.x0;
    this.y0 = b.y0;
    this.w = Math.ceil((b.x1 - b.x0) * RES);
    this.h = Math.ceil((b.y1 - b.y0) * RES);
    const n = this.w * this.h;
    this.vis = new Float32Array(n);
    this.seen = new Uint8Array(n);
    this.shown = new Float32Array(n).fill(DARK_UNSEEN);
    this.data = new Uint8Array(n).fill(Math.round(DARK_UNSEEN * 255));
    this.tex = new THREE.DataTexture(this.data, this.w, this.h, THREE.RedFormat, THREE.UnsignedByteType);
    this.tex.magFilter = THREE.LinearFilter;
    this.tex.minFilter = THREE.LinearFilter;
    this.tex.needsUpdate = true;
    // 城牆內永遠算去過
    for (let j = 0; j < this.h; j++) {
      for (let i = 0; i < this.w; i++) {
        if (insideWall(map, this.x0 + (i + 0.5) / RES, this.y0 + (j + 0.5) / RES)) this.seen[j * this.w + i] = 1;
      }
    }
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        fog: { value: this.tex },
        origin: { value: new THREE.Vector2(b.x0, b.y0) },
        size: { value: new THREE.Vector2(b.x1 - b.x0, b.y1 - b.y0) },
        time: { value: 0 },
        unseen: { value: DARK_UNSEEN },
      },
      vertexShader: /* glsl */ `
        varying vec2 vWorld;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D fog;
        uniform vec2 origin;
        uniform vec2 size;
        uniform float time;
        uniform float unseen;
        varying vec2 vWorld;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
        }
        void main() {
          vec2 uv = (vWorld - origin) / size;
          float d = (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) ? unseen : texture2D(fog, uv).r;
          if (d < 0.01) discard;
          // 緩緩飄動的霧氣紋理
          float m = noise(vWorld * 0.12 + vec2(time * 0.05, time * 0.03)) * 0.6 + noise(vWorld * 0.3 - vec2(time * 0.08, 0.0)) * 0.4;
          vec3 col = mix(vec3(0.04, 0.05, 0.09), vec3(0.32, 0.36, 0.44), m * 0.55);
          gl_FragColor = vec4(col, d * (0.85 + m * 0.25));
        }
      `,
    });
    // 蓋住整個草地（地圖外面一律深霧）
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(320, 320), this.mat);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.set((b.x0 + b.x1) / 2, 0.09, (b.y0 + b.y1) / 2);
    this.mesh.renderOrder = 2;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.mesh.visible = on;
  }

  /** 某個世界座標現在看不看得到（迷霧關閉時一律看得到） */
  isVisible(x: number, y: number): boolean {
    if (!this.enabled) return true;
    const i = Math.floor((x - this.x0) * RES);
    const j = Math.floor((y - this.y0) * RES);
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return false;
    return this.vis[j * this.w + i] > 0.5;
  }

  update(s: GameState, dt: number, vt: number): void {
    this.mat.uniforms.time.value = vt;
    if (!this.enabled) return;
    this.acc += dt;
    // 視野每 0.1 秒重算一次，畫面上的霧每幀淡入淡出
    if (this.acc >= 0.1) {
      this.acc = 0;
      this.computeVision(s);
    }
    const k = Math.min(1, dt * 6);
    let dirty = false;
    for (let c = 0; c < this.shown.length; c++) {
      const target = (1 - this.vis[c]) * (this.seen[c] ? DARK_SEEN : DARK_UNSEEN);
      const cur = this.shown[c];
      if (Math.abs(target - cur) < 0.004) continue;
      const nv = cur + (target - cur) * k;
      this.shown[c] = nv;
      this.data[c] = Math.round(nv * 255);
      dirty = true;
    }
    if (dirty) this.tex.needsUpdate = true;
  }

  private computeVision(s: GameState): void {
    const vis = this.vis;
    vis.fill(0);
    const map = this.map;
    // 王都（城牆內）永遠看得到
    for (let j = 0; j < this.h; j++) {
      for (let i = 0; i < this.w; i++) {
        if (this.seen[j * this.w + i] && insideWall(map, this.x0 + (i + 0.5) / RES, this.y0 + (j + 0.5) / RES)) vis[j * this.w + i] = 1;
      }
    }
    const sources: [number, number, number][] = [];
    for (const h of s.heroes) if (h.alive) sources.push([h.x, h.y, FOG_VISION.hero]);
    for (const m of s.summons) if (m.hp > 0) sources.push([m.x, m.y, FOG_VISION.summon]);
    for (const [sx, sy, r] of sources) {
      const i0 = Math.max(0, Math.floor((sx - r - this.x0) * RES));
      const i1 = Math.min(this.w - 1, Math.ceil((sx + r - this.x0) * RES));
      const j0 = Math.max(0, Math.floor((sy - r - this.y0) * RES));
      const j1 = Math.min(this.h - 1, Math.ceil((sy + r - this.y0) * RES));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const d = Math.hypot(this.x0 + (i + 0.5) / RES - sx, this.y0 + (j + 0.5) / RES - sy);
          // 最外圈 2 公尺柔和過渡
          const v = Math.max(0, Math.min(1, (r - d) / 2));
          const c = j * this.w + i;
          if (v > vis[c]) vis[c] = v;
          if (v > 0.5) this.seen[c] = 1;
        }
      }
    }
  }

  /** 新的一局：清掉探索紀錄 */
  reset(): void {
    this.vis.fill(0);
    this.shown.fill(DARK_UNSEEN);
    this.data.fill(Math.round(DARK_UNSEEN * 255));
    this.seen.fill(0);
    for (let j = 0; j < this.h; j++) {
      for (let i = 0; i < this.w; i++) {
        if (insideWall(this.map, this.x0 + (i + 0.5) / RES, this.y0 + (j + 0.5) / RES)) this.seen[j * this.w + i] = 1;
      }
    }
    this.acc = 1;
    this.tex.needsUpdate = true;
  }
}
