// 有時間軸的特效物件：法陣、火焰箭光束、爆炸閃光、焦痕、動態光源。
import * as THREE from 'three';
import { fadeWithSetting } from './fx-settings';
import { settings } from '../settings';

export interface Effect {
  /** 回傳 false 代表播完，會被移除 */
  update(vt: number, dt: number): boolean;
  dispose(): void;
}

export interface FxTextures {
  circle: THREE.Texture;
  glow: THREE.Texture;
  scorch: THREE.Texture;
}

const easeOutBack = (k: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
};

/** 水平法陣：放大出現、旋轉、最後淡出 */
export class MagicCircle implements Effect {
  readonly mesh: THREE.Mesh;
  private readonly mat: THREE.MeshBasicMaterial;
  private readonly inner: THREE.Mesh;
  private readonly start: number;
  private readonly end: number;
  private readonly grow: number;
  private readonly follow?: () => THREE.Vector3 | null;
  private readonly y: number;

  constructor(
    scene: THREE.Scene, tex: THREE.Texture, color: THREE.ColorRepresentation,
    pos: THREE.Vector3, radius: number, start: number, duration: number, grow: number,
    follow?: () => THREE.Vector3 | null,
    /** 加一個反向旋轉的小內圈（程式法陣用；手繪法陣不要） */
    withInner = true,
  ) {
    this.mat = new THREE.MeshBasicMaterial({
      map: tex, color, transparent: true, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), this.mat);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.copy(pos);
    this.mesh.renderOrder = 4;
    // 內圈反向旋轉，層次比較豐富
    this.inner = new THREE.Mesh(new THREE.PlaneGeometry(radius * 1.2, radius * 1.2), this.mat);
    this.inner.position.z = 0.01;
    if (withInner) this.mesh.add(this.inner);
    fadeWithSetting(this.mesh);
    fadeWithSetting(this.inner);
    this.y = pos.y;
    this.start = start;
    this.end = start + duration;
    this.grow = grow;
    this.follow = follow;
    scene.add(this.mesh);
  }

  update(vt: number): boolean {
    if (vt >= this.end) return false;
    const t = vt - this.start;
    const k = Math.min(1, Math.max(0, t / this.grow));
    const s = Math.max(0.001, easeOutBack(k));
    this.mesh.scale.set(s, s, 1);
    this.mesh.rotation.z = t * 1.6;
    this.inner.rotation.z = -t * 3.2;
    const fadeOut = Math.min(1, (this.end - vt) / 0.25);
    const pulse = 0.85 + Math.sin(t * 18) * 0.15;
    this.mat.opacity = Math.min(1, k * 1.5) * fadeOut * pulse;
    if (this.follow) {
      const p = this.follow();
      if (p) this.mesh.position.set(p.x, this.y, p.z);
    }
    return true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.inner.geometry.dispose();
    this.mat.dispose();
  }
}

/** 發光閃光：放大後淡出 */
export class GlowBurst implements Effect {
  private readonly sprite: THREE.Sprite;
  private readonly start: number;
  private readonly dur: number;
  private readonly size: number;

  constructor(scene: THREE.Scene, tex: THREE.Texture, color: THREE.ColorRepresentation, pos: THREE.Vector3, size: number, start: number, dur: number) {
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    this.sprite.position.copy(pos);
    this.sprite.renderOrder = 6;
    fadeWithSetting(this.sprite);
    this.start = start;
    this.dur = dur;
    this.size = size;
    scene.add(this.sprite);
  }

  update(vt: number): boolean {
    const k = (vt - this.start) / this.dur;
    if (k >= 1) return false;
    const s = this.size * (0.4 + 0.8 * Math.sqrt(Math.max(0, k)));
    this.sprite.scale.set(s, s, 1);
    this.sprite.material.opacity = 1 - k * k;
    return true;
  }

  dispose(): void {
    this.sprite.removeFromParent();
    this.sprite.material.dispose();
  }
}

/** 多格特效貼圖：面向鏡頭的平面，依時間播放橫向長圖的每一格（發光疊加） */
export class SheetFx implements Effect {
  readonly mesh: THREE.Mesh;
  private readonly mat: THREE.MeshBasicMaterial;
  private readonly tex: THREE.Texture;
  private readonly start: number;
  private dur: number;
  private readonly frames: number;
  private readonly loop: number;
  private readonly follow?: () => THREE.Vector3 | null;
  private readonly followY: number;
  /** 整體透明度倍數（例如女神身上的聖光束縮小變淡） */
  alphaMul = 1;

  constructor(
    scene: THREE.Scene, sheet: THREE.Texture, frames: number, pos: THREE.Vector3,
    width: number, height: number, start: number, dur: number,
    /** 循環播放：每一輪的秒數（0＝整段時間只播一次） */
    loop = 0,
    /** 跟著某個位置移動（例如英雄） */
    follow?: () => THREE.Vector3 | null,
    followY = 0,
  ) {
    this.loop = loop;
    this.follow = follow;
    this.followY = followY;
    // 每個特效自己一份 offset（clone 共用同一張圖，不會重複上傳）
    this.tex = sheet.clone();
    this.tex.repeat.set(1 / frames, 1);
    this.mat = new THREE.MeshBasicMaterial({
      map: this.tex, transparent: true, depthWrite: false, depthTest: false,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), this.mat);
    this.mesh.position.copy(pos);
    this.mesh.renderOrder = 7;
    fadeWithSetting(this.mesh);
    this.start = start;
    this.dur = dur;
    this.frames = frames;
    scene.add(this.mesh);
  }

  /** 對齊點：把貼片裡 (ax, ay)（由左、由上的比例）移到 position 上，例如地面橢圓中心貼在地上 */
  anchor(ax: number, ay: number): this {
    const g = this.mesh.geometry as THREE.PlaneGeometry;
    const { width, height } = g.parameters;
    g.translate((0.5 - ax) * width, (ay - 0.5) * height, 0);
    return this;
  }

  /** 提早結束（0.15 秒內淡出） */
  kill(vt: number): void {
    this.dur = Math.max(0.01, (vt + 0.15 - this.start));
    this.killAt = vt;
  }
  private killAt = -1;

  update(vt: number): boolean {
    const k = (vt - this.start) / this.dur;
    if (k >= 1) return false;
    const p = this.loop > 0 ? ((vt - this.start) / this.loop) % 1 : Math.max(0, k);
    const f = Math.min(this.frames - 1, Math.floor(p * this.frames));
    this.tex.offset.x = f / this.frames;
    const at = this.follow?.();
    if (at) this.mesh.position.set(at.x, this.followY, at.z);
    // 最後 15% 淡出；被 kill 的話 0.15 秒內淡出
    this.mat.opacity = this.alphaMul * (this.killAt >= 0 ? Math.max(0, 1 - (vt - this.killAt) / 0.15) : Math.min(1, (1 - k) / 0.15));
    return true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mat.dispose();
    this.tex.dispose();
  }
}

/** 地面焦痕 */
export class Decal implements Effect {
  private readonly mesh: THREE.Mesh;
  private readonly mat: THREE.MeshBasicMaterial;
  private readonly start: number;
  private readonly dur: number;

  constructor(scene: THREE.Scene, tex: THREE.Texture, x: number, z: number, size: number, start: number, dur: number) {
    this.mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), this.mat);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.rotation.z = Math.random() * Math.PI * 2;
    this.mesh.position.set(x, 0.015, z);
    this.mesh.renderOrder = 1;
    this.start = start;
    this.dur = dur;
    scene.add(this.mesh);
  }

  update(vt: number): boolean {
    const k = (vt - this.start) / this.dur;
    if (k >= 1) return false;
    this.mat.opacity = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
    return true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}

/** 火焰箭：從空中法陣砸向目標的光束（面向鏡頭的拉長四邊形＋發光彈頭） */
export class FireArrowStreak implements Effect {
  private readonly mesh: THREE.Mesh;
  private readonly head: THREE.Sprite;
  private readonly geo: THREE.BufferGeometry;
  private readonly pos: Float32Array;
  private readonly from: THREE.Vector3;
  private readonly target: () => THREE.Vector3;
  private readonly startTime: number;
  private readonly flight: number;
  private readonly camera: THREE.Camera;
  private readonly onTrail: (p: THREE.Vector3, dir: THREE.Vector3) => void;
  private readonly tmp = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly camDir = new THREE.Vector3();
  private readonly art: boolean;

  constructor(
    scene: THREE.Scene, tex: THREE.Texture, camera: THREE.Camera,
    from: THREE.Vector3, target: () => THREE.Vector3, startTime: number, flight: number,
    onTrail: (p: THREE.Vector3, dir: THREE.Vector3) => void,
    /** 手繪的火焰箭（箭頭朝下）；沒有就用程式光束 */
    art?: THREE.Texture,
  ) {
    this.art = !!art;
    this.camera = camera;
    this.from = from.clone();
    this.target = target;
    this.startTime = startTime;
    this.flight = flight;
    this.onTrail = onTrail;
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(4 * 3);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    // 手繪圖的箭頭在圖片下方，所以上下顛倒取樣
    this.geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(art ? [0, 1, 1, 1, 0, 0, 1, 0] : [0, 0, 1, 0, 0, 1, 1, 1]), 2));
    this.geo.setIndex([0, 1, 2, 2, 1, 3]);
    const mat = art ? new THREE.MeshBasicMaterial({
      map: art, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }) : new THREE.ShaderMaterial({
      uniforms: {},
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          float across = 1.0 - abs(vUv.x * 2.0 - 1.0);
          float along = vUv.y; // 1 = 彈頭
          float core = pow(across, 3.0) * along;
          vec3 col = mix(vec3(1.0, 0.25, 0.02), vec3(1.0, 0.95, 0.7), core);
          float a = pow(across, 1.5) * (0.15 + along * 0.85);
          gl_FragColor = vec4(col * 1.6, a);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    this.head = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex, color: 0xffc060, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    this.head.scale.set(1.3, 1.3, 1);
    fadeWithSetting(this.head);
    if (art) fadeWithSetting(this.mesh);
    this.head.renderOrder = 8;
    this.mesh.visible = false;
    this.head.visible = false;
    scene.add(this.mesh, this.head);
  }

  update(vt: number): boolean {
    const k = (vt - this.startTime) / this.flight;
    if (k < 0) return true;
    if (k >= 1) return false;
    this.mesh.visible = this.head.visible = true;
    const to = this.target();
    const e = k * k; // 加速落下
    this.tmp.lerpVectors(this.from, to, e);
    this.dir.subVectors(to, this.from).normalize();
    this.head.position.copy(this.tmp);
    // 尾巴長度：前段較短，加速後拉長
    const tailLen = this.art ? 2.0 : 1.2 + 2.2 * k;
    const tail = this.tmp.clone().addScaledVector(this.dir, -tailLen);
    this.camera.getWorldDirection(this.camDir);
    this.side.crossVectors(this.dir, this.camDir).normalize().multiplyScalar(this.art ? 0.4 : 0.28);
    const p = this.pos;
    const set = (i: number, v: THREE.Vector3) => {
      p[i * 3] = v.x;
      p[i * 3 + 1] = v.y;
      p[i * 3 + 2] = v.z;
    };
    set(0, tail.clone().sub(this.side));
    set(1, tail.clone().add(this.side));
    set(2, this.tmp.clone().sub(this.side));
    set(3, this.tmp.clone().add(this.side));
    this.geo.attributes.position.needsUpdate = true;
    this.onTrail(this.tmp, this.dir);
    return true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.head.removeFromParent();
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.head.material.dispose();
  }
}

/** 固定數量的點光源池：避免光源數量變動造成 shader 重編譯卡頓 */
export class LightPool {
  private readonly lights: { light: THREE.PointLight; start: number; dur: number; peak: number }[] = [];
  private next = 0;

  constructor(scene: THREE.Scene, count: number) {
    for (let i = 0; i < count; i++) {
      const light = new THREE.PointLight(0xff8a30, 0, 9, 1.6);
      scene.add(light);
      this.lights.push({ light, start: -99, dur: 1, peak: 0 });
    }
  }

  flash(x: number, y: number, z: number, color: THREE.ColorRepresentation, peak: number, start: number, dur: number): void {
    // 設定「無閃光」：爆炸等瞬間打亮的點光源不打
    if (settings().noFlash) return;
    const l = this.lights[this.next];
    this.next = (this.next + 1) % this.lights.length;
    l.light.position.set(x, y, z);
    l.light.color.set(color);
    l.start = start;
    l.dur = dur;
    l.peak = peak;
  }

  update(vt: number): void {
    for (const l of this.lights) {
      const k = (vt - l.start) / l.dur;
      l.light.intensity = k >= 0 && k < 1 ? l.peak * (1 - k) * (1 - k) : 0;
    }
  }
}

/**
 * 金色液態火焰流（鳳凰吐息，2026-12-03 使用者：流線、液態線狀、不要粒子）。
 * 從起點（會跟著鳳凰嘴邊移動）彎成一道弧流向目標：兩片十字交叉的緞帶組成管狀，
 * 著色器讓亮紋沿著流動方向往前跑，根部細、尾端寬，前後漸隱。
 */
export class LiquidStream implements Effect {
  private static mat: THREE.ShaderMaterial | null = null;
  /** 手繪金色吐息（批次002 HUM-S05，4 格橫排、每格一條從左往右噴的火焰）；有設就用圖，沒設就用程式畫 */
  static breathTex: THREE.Texture | null = null;
  private readonly mesh: THREE.Mesh;
  private readonly geo: THREE.BufferGeometry;
  private readonly pos: Float32Array;
  private readonly mat: THREE.ShaderMaterial;
  private readonly seed = Math.random() * 10;
  private static readonly SEG = 28;
  /** 火焰流從嘴邊伸到目標所需秒數（畫面層用來對時爆炸） */
  static readonly GROW = 0.07;
  /** 結尾淡出秒數（2026-12-04 使用者：消失要淡化且快速） */
  static readonly FADE = 0.14;

  private readonly scene: THREE.Scene;
  private readonly from: () => THREE.Vector3 | null;
  private readonly to: THREE.Vector3;
  private readonly start: number;
  private readonly dur: number;

  /** 2026-12-04 使用者：敵人死了吐息也要同時結束 → 每幀呼叫，回傳 false 就在 0.15 秒內收掉 */
  private readonly track?: () => boolean;
  private stopping = false;

  constructor(scene: THREE.Scene, from: () => THREE.Vector3 | null, to: THREE.Vector3, start: number, dur: number, track?: () => boolean) {
    this.track = track;
    this.scene = scene;
    this.from = from;
    this.to = to;
    this.start = start;
    this.dur = dur;
    const n = LiquidStream.SEG + 1;
    // 兩片緞帶 × 每段兩個頂點
    this.pos = new Float32Array(2 * n * 2 * 3);
    const uv = new Float32Array(2 * n * 2 * 2);
    const idx: number[] = [];
    for (let r = 0; r < 2; r++) {
      for (let i = 0; i < n; i++) {
        const b = (r * n + i) * 2;
        uv.set([i / (n - 1), 0, i / (n - 1), 1], b * 2);
        if (i < n - 1) idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.geo.setIndex(idx);
    if (!LiquidStream.mat) {
      LiquidStream.mat = new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uAlpha: { value: 1 }, uSeed: { value: 0 }, uMap: { value: null }, uUseMap: { value: 0 }, uFrame: { value: 0 } },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform float uTime; uniform float uAlpha; uniform float uSeed;
          uniform sampler2D uMap; uniform float uUseMap; uniform float uFrame;
          varying vec2 vUv;
          void main() {
            if (uUseMap > 0.5) {
              // 手繪吐息：沿著流動方向貼 1 格（4 格輪播），兩端淡出
              vec4 t = texture2D(uMap, vec2((uFrame + clamp(vUv.x, 0.002, 0.998)) / 4.0, vUv.y));
              float ends = smoothstep(0.0, 0.04, vUv.x) * (1.0 - smoothstep(0.92, 1.0, vUv.x));
              gl_FragColor = vec4(t.rgb, t.a * ends * uAlpha);
              return;
            }
            float across = 1.0 - abs(vUv.y - 0.5) * 2.0;           // 中間 1、邊緣 0
            float u = vUv.x;
            // 沿著流動方向往前跑的亮紋（兩組不同速度疊起來，像液體翻湧）
            float f1 = sin(u * 18.0 - uTime * 11.0 + uSeed) * 0.5 + 0.5;
            float f2 = sin(u * 7.0 - uTime * 6.0 + across * 3.0 + uSeed * 2.0) * 0.5 + 0.5;
            float flow = mix(f1, f2, 0.5);
            float core = smoothstep(0.35, 1.0, across);
            float body = smoothstep(0.0, 0.45, across);
            vec3 edge = vec3(0.95, 0.45, 0.05);
            vec3 gold = vec3(1.0, 0.78, 0.2);
            vec3 white = vec3(1.0, 0.98, 0.85);
            vec3 col = mix(edge, gold, body);
            col = mix(col, white, core * (0.55 + 0.45 * flow));
            float a = body * (0.55 + 0.45 * flow);
            a *= smoothstep(0.0, 0.06, u) * (1.0 - smoothstep(0.85, 1.0, u));  // 兩端收掉
            gl_FragColor = vec4(col, min(1.0, a * 1.25) * uAlpha);
          }`,
        // 一般混色（加亮混色疊在草地上會偏綠）
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
      });
    }
    this.mat = LiquidStream.mat.clone();
    this.mat.uniforms.uSeed.value = this.seed;
    if (LiquidStream.breathTex) {
      this.mat.uniforms.uMap.value = LiquidStream.breathTex;
      this.mat.uniforms.uUseMap.value = 1;
    }
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    scene.add(this.mesh);
  }

  update(vt: number): boolean {
    const t = vt - this.start;
    if (!this.stopping && this.track && !this.track()) {
      this.stopping = true;
      (this as unknown as { dur: number }).dur = Math.min(this.dur, t + LiquidStream.FADE);
    }
    if (t >= this.dur) return false;
    const a = this.from();
    if (!a) return false;
    const b = this.to;
    this.mat.uniforms.uTime.value = vt;
    this.mat.uniforms.uFrame.value = Math.floor(vt * 22 + this.seed) % 4;
    // 前 GROW 秒伸出去、最後 FADE 秒快速淡出（平滑曲線，不會突然消失）
    const grow = Math.min(1, t / LiquidStream.GROW);
    const k = Math.min(1, Math.max(0, (this.dur - t) / LiquidStream.FADE));
    this.mat.uniforms.uAlpha.value = k * k * (3 - 2 * k);
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1;
    const sx = -dz / len; // 水平側向
    const sz = dx / len;
    const n = LiquidStream.SEG + 1;
    const p = this.pos;
    for (let i = 0; i < n; i++) {
      const u = (i / (n - 1)) * grow;
      // 二次曲線：中段往上拱一點，再加上沿途的波動
      const arc = Math.sin(u * Math.PI) * 0.6;
      const wave = Math.sin(u * 9 - vt * 12 + this.seed) * 0.12 * u;
      const cx = a.x + dx * u + sx * wave;
      const cy = a.y + (b.y - a.y) * u + arc;
      const cz = a.z + dz * u + sz * wave;
      const w = (0.12 + 0.48 * u) * (1 + Math.sin(u * 13 - vt * 15 + this.seed) * 0.12);
      // 緞帶 1：水平
      let k = (0 * n + i) * 2 * 3;
      p[k] = cx + sx * w; p[k + 1] = cy; p[k + 2] = cz + sz * w;
      p[k + 3] = cx - sx * w; p[k + 4] = cy; p[k + 5] = cz - sz * w;
      // 緞帶 2：垂直
      k = (1 * n + i) * 2 * 3;
      p[k] = cx; p[k + 1] = cy + w; p[k + 2] = cz;
      p[k + 3] = cx; p[k + 4] = cy - w; p[k + 5] = cz;
    }
    this.geo.attributes.position.needsUpdate = true;
    return true;
  }

  dispose(): void {
    this.scene.remove(this.mesh);
    this.geo.dispose();
    this.mat.dispose();
  }
}

/** 祭司治癒之風的金色水流帶（批次017 HUM-S20）：
 *  水流帶貼圖是 4 條直排、每條左右無縫，沿著「從上一位到下一位」的拱形曲線重複貼（面向鏡頭的緞帶）；
 *  起點與終點同一人時（只有自己）彎成一圈。前 GROW 秒伸出去，最後 FADE 秒淡出。 */
export class FlowRibbon implements Effect {
  static readonly GROW = 0.14;
  static readonly FADE = 0.16;
  private static readonly SEG = 40;
  private readonly mesh: THREE.Mesh;
  private readonly geo: THREE.BufferGeometry;
  private readonly pos: Float32Array;
  private readonly mat: THREE.ShaderMaterial;
  private readonly pts: THREE.Vector3[] = [];
  private readonly tmp = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly scene: THREE.Scene;

  private readonly from: () => THREE.Vector3 | null;
  private readonly to: () => THREE.Vector3 | null;
  private readonly camera: THREE.Camera;
  private readonly start: number;
  private readonly dur: number;
  /** 緞帶粗細（公尺） */
  private readonly thick: number;

  constructor(
    scene: THREE.Scene, tex: THREE.Texture, frames: number, aspect: number,
    from: () => THREE.Vector3 | null, to: () => THREE.Vector3 | null, camera: THREE.Camera,
    start: number, dur: number, thick = 0.55,
  ) {
    this.scene = scene;
    this.from = from;
    this.to = to;
    this.camera = camera;
    this.start = start;
    this.dur = dur;
    this.thick = thick;
    const n = FlowRibbon.SEG + 1;
    for (let i = 0; i < n; i++) this.pts.push(new THREE.Vector3());
    this.pos = new Float32Array(n * 2 * 3);
    const uv = new Float32Array(n * 2 * 2);
    const idx: number[] = [];
    for (let i = 0; i < n; i++) {
      uv.set([i / (n - 1), 0, i / (n - 1), 1], i * 4);
      if (i < n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.geo.setIndex(idx);
    tex.wrapS = THREE.RepeatWrapping;
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: tex }, uFrame: { value: 0 }, uFrames: { value: frames },
        uRepeat: { value: 1 }, uScroll: { value: 0 }, uAlpha: { value: 1 }, uAspect: { value: aspect },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; uniform float uFrame; uniform float uFrames;
        uniform float uRepeat; uniform float uScroll; uniform float uAlpha;
        varying vec2 vUv;
        void main() {
          // 直排第 uFrame 條（第 0 條在最上面）；橫向沿著曲線重複
          float v = (uFrames - 1.0 - uFrame + clamp(vUv.y, 0.01, 0.99)) / uFrames;
          vec4 t = texture2D(uMap, vec2(vUv.x * uRepeat - uScroll, v));
          float ends = smoothstep(0.0, 0.05, vUv.x) * (1.0 - smoothstep(0.93, 1.0, vUv.x));
          gl_FragColor = vec4(t.rgb, t.a * ends * uAlpha);
        }`,
      transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    scene.add(this.mesh);
  }

  update(vt: number): boolean {
    const t = vt - this.start;
    if (t >= this.dur) return false;
    const a = this.from();
    const b = this.to();
    if (!a || !b) return false;
    const grow = Math.min(1, t / FlowRibbon.GROW);
    const k = Math.min(1, Math.max(0, (this.dur - t) / FlowRibbon.FADE));
    this.mat.uniforms.uAlpha.value = k * k * (3 - 2 * k);
    this.mat.uniforms.uFrame.value = Math.floor(vt * 12) % this.mat.uniforms.uFrames.value;
    this.mat.uniforms.uScroll.value = vt * 0.9;
    const n = FlowRibbon.SEG + 1;
    const same = Math.hypot(b.x - a.x, b.z - a.z) < 0.3;
    // 曲線上的點（拱形或繞一圈）
    let len = 0;
    for (let i = 0; i < n; i++) {
      const u = (i / (n - 1)) * grow;
      const p = this.pts[i];
      if (same) {
        const ang = u * Math.PI * 2 - Math.PI / 2;
        p.set(b.x + Math.cos(ang) * 1.0, b.y + 0.3 + Math.sin(u * Math.PI) * 0.6, b.z + Math.sin(ang) * 0.6);
      } else {
        const d = Math.hypot(b.x - a.x, b.z - a.z);
        p.set(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u + Math.sin(u * Math.PI) * Math.min(2.2, 0.6 + d * 0.18), a.z + (b.z - a.z) * u);
      }
      if (i > 0) len += p.distanceTo(this.pts[i - 1]);
    }
    // 一段貼圖長＝粗細 × 單條寬高比；總長除以它＝重複次數
    this.mat.uniforms.uRepeat.value = Math.max(0.3, len / (this.thick * this.mat.uniforms.uAspect.value));
    // 側向＝切線 × 鏡頭視線（緞帶永遠面向鏡頭）
    const view = this.tmp;
    this.camera.getWorldDirection(view);
    const half = this.thick / 2;
    for (let i = 0; i < n; i++) {
      const p = this.pts[i];
      const q = this.pts[Math.min(n - 1, i + 1)];
      const o = this.pts[Math.max(0, i - 1)];
      this.side.subVectors(q, o).cross(view).normalize().multiplyScalar(half);
      const j = i * 6;
      this.pos[j] = p.x + this.side.x; this.pos[j + 1] = p.y + this.side.y; this.pos[j + 2] = p.z + this.side.z;
      this.pos[j + 3] = p.x - this.side.x; this.pos[j + 4] = p.y - this.side.y; this.pos[j + 5] = p.z - this.side.z;
    }
    this.geo.attributes.position.needsUpdate = true;
    return true;
  }

  dispose(): void {
    this.scene.remove(this.mesh);
    this.geo.dispose();
    this.mat.dispose();
  }
}

/** Boss 出招預警（2026-12-04 使用者：Boss 出招時顯示預警範圍）：
 *  地上一圈外框＋從中心長到外框的填色；填滿的那一刻就是出手時間。
 *  mode 'danger'：持續的危險區（填滿、脈動），到 end 或 kill() 時淡出 */
export class WarnZone implements Effect {
  private readonly group = new THREE.Group();
  private readonly ringMat: THREE.MeshBasicMaterial;
  private readonly fillMat: THREE.MeshBasicMaterial;
  private readonly fill: THREE.Mesh;
  private end: number;
  private fadeFrom = -1;
  private readonly start: number;
  private readonly follow?: () => THREE.Vector3 | null;
  private readonly mode: 'warn' | 'danger';
  /** 甜甜圈（2026-12-07 地獄環境傷害「震波環」）：內圈半徑，中間安全；填色不放大、改成漸濃 */
  private readonly inner: number;

  constructor(
    scene: THREE.Scene, pos: THREE.Vector3, radius: number, start: number, end: number,
    color: THREE.ColorRepresentation, follow?: () => THREE.Vector3 | null,
    mode: 'warn' | 'danger' = 'warn', inner = 0,
  ) {
    this.start = start;
    this.follow = follow;
    this.mode = mode;
    this.end = end;
    this.inner = inner;
    this.ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.fillMat = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.28 });
    const ring = new THREE.Mesh(new THREE.RingGeometry(radius * 0.94, radius, 64), this.ringMat);
    this.fill = new THREE.Mesh(inner > 0 ? new THREE.RingGeometry(inner, radius, 64) : new THREE.CircleGeometry(radius, 64), this.fillMat);
    const meshes = [ring, this.fill];
    if (inner > 0) meshes.push(new THREE.Mesh(new THREE.RingGeometry(inner, inner + radius * 0.06, 64), this.ringMat));
    for (const m of meshes) {
      m.rotation.x = -Math.PI / 2;
      m.renderOrder = 3;
      this.group.add(m);
    }
    this.fill.position.y = -0.002;
    this.group.position.set(pos.x, 0.04, pos.z);
    scene.add(this.group);
  }

  /** 提早結束（例如斧頭被撿走） */
  kill(vt: number): void {
    if (this.fadeFrom < 0) this.fadeFrom = vt;
    this.end = Math.min(this.end, vt + 0.2);
  }

  update(vt: number): boolean {
    if (vt >= this.end) return false;
    const t = vt - this.start;
    if (this.follow) {
      const p = this.follow();
      if (p) this.group.position.set(p.x, 0.04, p.z);
    }
    const fade = Math.min(1, (this.end - vt) / 0.2);
    if (this.mode === 'warn') {
      const k = Math.min(1, Math.max(0.02, t / Math.max(0.01, this.end - this.start)));
      if (this.inner <= 0) this.fill.scale.set(k, k, 1);
      this.ringMat.opacity = (0.75 + Math.sin(t * 30) * 0.25) * Math.min(1, t * 8);
      this.fillMat.opacity = 0.22 + 0.25 * k;
    } else {
      const pulse = 0.5 + Math.sin(t * 8) * 0.5;
      this.ringMat.opacity = (0.55 + pulse * 0.35) * fade;
      this.fillMat.opacity = (0.15 + pulse * 0.12) * fade;
    }
    return true;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    this.ringMat.dispose();
    this.fillMat.dispose();
  }
}

/** 扇形預警（2026-12-08 咒幻師夜影狼爪）：以 pos 為中心、朝 angle（地面角度，0＝+x）張開 arc 的扇形；
 *  填色從中心長到外框，填滿就出手；可跟著角色移動 */
export class WarnSector implements Effect {
  private readonly group = new THREE.Group();
  private readonly ringMat: THREE.MeshBasicMaterial;
  private readonly fillMat: THREE.MeshBasicMaterial;
  private readonly fill: THREE.Mesh;
  private readonly start: number;
  private readonly end: number;
  private readonly follow?: () => THREE.Vector3 | null;

  constructor(scene: THREE.Scene, pos: THREE.Vector3, radius: number, angle: number, arc: number, start: number, end: number,
    color: THREE.ColorRepresentation, follow?: () => THREE.Vector3 | null) {
    this.start = start;
    this.end = end;
    this.follow = follow;
    this.ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.fillMat = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.28 });
    // 平面幾何轉到地面後，局部角度 θ 對應地面角度 −θ
    const t0 = -angle - arc / 2;
    const ring = new THREE.Mesh(new THREE.RingGeometry(radius * 0.93, radius, 32, 1, t0, arc), this.ringMat);
    this.fill = new THREE.Mesh(new THREE.CircleGeometry(radius, 32, t0, arc), this.fillMat);
    for (const m of [ring, this.fill]) {
      m.rotation.x = -Math.PI / 2;
      m.renderOrder = 3;
      this.group.add(m);
    }
    this.fill.position.y = -0.002;
    this.group.position.set(pos.x, 0.045, pos.z);
    scene.add(this.group);
  }

  update(vt: number): boolean {
    if (vt >= this.end) return false;
    if (this.follow) {
      const p = this.follow();
      if (p) this.group.position.set(p.x, 0.045, p.z);
    }
    const t = vt - this.start;
    const k = Math.min(1, Math.max(0.02, t / Math.max(0.01, this.end - this.start)));
    this.fill.scale.set(k, k, 1);
    this.ringMat.opacity = (0.75 + Math.sin(t * 30) * 0.25) * Math.min(1, t * 8);
    this.fillMat.opacity = 0.22 + 0.25 * k;
    return true;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    this.ringMat.dispose();
    this.fillMat.dispose();
  }
}

/** 直線預警（2026-12-05 野豬王「野豬突擊」）：從 from 到 to、寬 width 的長方形外框，
 *  填色從起點往終點長，填滿的那一刻出手 */
export class WarnLine implements Effect {
  private readonly group = new THREE.Group();
  private readonly edgeMat: THREE.MeshBasicMaterial;
  private readonly fillMat: THREE.MeshBasicMaterial;
  private readonly fill: THREE.Mesh;
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly start: number;
  private readonly end: number;

  constructor(scene: THREE.Scene, fx: number, fy: number, tx: number, ty: number, width: number,
    start: number, end: number, color: THREE.ColorRepresentation) {
    this.start = start;
    this.end = end;
    const len = Math.max(0.1, Math.hypot(tx - fx, ty - fy));
    this.edgeMat = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.fillMat = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.25 });
    const plane = (w: number, h: number, cx: number, cz: number, mat: THREE.Material) => {
      const g = new THREE.PlaneGeometry(w, h);
      g.rotateX(-Math.PI / 2);
      g.translate(cx, 0, cz);
      this.geos.push(g);
      const m = new THREE.Mesh(g, mat);
      m.renderOrder = 3;
      this.group.add(m);
      return m;
    };
    const e = 0.12;
    plane(len, e, len / 2, -width / 2 + e / 2, this.edgeMat);
    plane(len, e, len / 2, width / 2 - e / 2, this.edgeMat);
    plane(e, width, e / 2, 0, this.edgeMat);
    plane(e, width, len - e / 2, 0, this.edgeMat);
    // 填色：幾何從 x=0 開始，scale.x 由 0 長到 1
    this.fill = plane(len, width, len / 2, 0, this.fillMat);
    this.fill.position.y = -0.002;
    this.group.position.set(fx, 0.045, fy);
    this.group.rotation.y = -Math.atan2(ty - fy, tx - fx);
    scene.add(this.group);
  }

  update(vt: number): boolean {
    if (vt >= this.end) return false;
    const t = vt - this.start;
    const k = Math.min(1, Math.max(0.02, t / Math.max(0.01, this.end - this.start)));
    this.fill.scale.x = k;
    this.edgeMat.opacity = (0.75 + Math.sin(t * 30) * 0.25) * Math.min(1, t * 8);
    this.fillMat.opacity = 0.2 + 0.28 * k;
    return true;
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const g of this.geos) g.dispose();
    this.edgeMat.dispose();
    this.fillMat.dispose();
  }
}

/**
 * 平貼地面的多格貼圖（2026-12-08 地獄地裂 HUM-S48）：格子「直向」疊放（第 0 格在最上面），
 * 以 (x,z) 為中心、沿 angle 方向（地面角度，0＝+x）鋪 len × wid；frameEnd[i]＝第 i 格播到整段時間的幾成，最後 fade 比例淡出
 */
export class GroundSheetFx implements Effect {
  private readonly mesh: THREE.Mesh;
  private readonly mat: THREE.MeshBasicMaterial;
  private readonly tex: THREE.Texture;
  private readonly frames: number;
  private readonly start: number;
  private readonly dur: number;
  private readonly frameEnd: number[];
  private readonly fade: number;
  constructor(
    scene: THREE.Scene, sheet: THREE.Texture, frames: number,
    x: number, z: number, angle: number, len: number, wid: number,
    start: number, dur: number, frameEnd: number[], fade = 0.3,
  ) {
    this.frames = frames;
    this.start = start;
    this.dur = dur;
    this.frameEnd = frameEnd;
    this.fade = fade;
    this.tex = sheet.clone();
    this.tex.repeat.set(1, 1 / frames);
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false });
    const g = new THREE.PlaneGeometry(len, wid);
    g.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.position.set(x, 0.05, z);
    this.mesh.rotation.y = -angle;
    // 在預警框（3）之上、角色（2.5D 單位）的影子附近
    this.mesh.renderOrder = 3;
    fadeWithSetting(this.mesh);
    this.setFrame(0);
    scene.add(this.mesh);
  }
  private setFrame(f: number): void {
    // 貼圖 v 由下往上：第 0 格在最上面 → offset.y＝(frames−1−f)/frames
    this.tex.offset.y = (this.frames - 1 - f) / this.frames;
  }
  update(vt: number): boolean {
    const k = (vt - this.start) / this.dur;
    if (k >= 1) return false;
    let f = 0;
    while (f < this.frames - 1 && k >= this.frameEnd[f]) f++;
    this.setFrame(f);
    this.mat.opacity = Math.min(1, (1 - k) / this.fade);
    return true;
  }
  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mat.dispose();
    this.tex.dispose();
  }
}
