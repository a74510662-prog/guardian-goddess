// 森林與野地（批次009 HUM-E11～E14，2026-12-04）
// - 樹、灌木、岩石、倒木、花草：圖集 forest_atlas.webp 裡的立體貼片（面向鏡頭）；位置與碰撞在 core/data/map.ts 的 FOREST_DECOR
// - 地圖外圍（不能走的地方）再種一圈裝飾樹，取代原本的方塊樹
// - 野區據點空地、林地貼片（落葉、樹根、泥巴）平貼在地上
// - 角色走到樹後面時，那棵樹會變半透明，不會整個被擋住
// 只影響畫面
import * as THREE from 'three';
import atlasInfo from '../assets/forest-atlas.json';
import { packUrl } from '../assets/packs';
import { distToSegment, FOREST_DECOR, type MapDef } from '../core/data/map';

const sceneUrl = (f: string) => packUrl('human', 'scene', `${f}.webp`);
type AtlasKey = keyof typeof atlasInfo;

/** 寬高比（貼地的空地貼片，map-art.py 印出來的） */
const DECAL_ASPECT: Record<string, number> = {
  clearing_a: 1.146, clearing_b: 1.1732, clearing_c: 1.0724,
  decal_leaves: 1.0951, decal_roots: 1.0946, decal_mud: 1.1376,
};

interface Tall {
  spr: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  x: number;
  z: number;
  w: number;
  h: number;
  fade: number;
}

function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export class ForestScene {
  readonly root = new THREE.Group();
  private readonly atlas: THREE.Texture;
  private readonly tall: Tall[] = [];

  constructor(map: MapDef) {
    this.atlas = new THREE.TextureLoader().load(sceneUrl('forest_atlas'));
    this.atlas.colorSpace = THREE.SRGBColorSpace;
    this.atlas.anisotropy = 4;

    for (const d of FOREST_DECOR) this.add(d.art as AtlasKey, d.x, d.y, d.s);

    // 地圖外圍的裝飾樹（不能走過去，所以不用碰撞）；2026-12-05 一起縮小 30%：上緣、右緣外側種樹；下緣外側（鏡頭這邊）只放矮灌木
    const rnd = seeded(7);
    const B = map.bounds;
    const trees: AtlasKey[] = ['tree_oak', 'tree_pine', 'tree_birch', 'tree_round', 'tree_pine', 'tree_oak'];
    const bushes: AtlasKey[] = ['bush_round', 'bush_berry', 'rock_big', 'stump'];
    const tree = () => trees[Math.floor(rnd() * trees.length)];
    for (let i = 0; i < 90; i++) this.add(tree(), B.x0 - 6 + rnd() * (B.x1 - B.x0 + 12), B.y0 - 1.5 - rnd() * 14, (6 + rnd() * 1.6) * 0.7);
    for (let i = 0; i < 80; i++) {
      const z = B.y0 + rnd() * (B.y1 - B.y0);
      if (z > B.y1 - 12) this.add(bushes[Math.floor(rnd() * bushes.length)], B.x1 + 1.5 + rnd() * 10, z, 1.5 + rnd() * 0.4);
      else this.add(tree(), B.x1 + 1.5 + rnd() * 13, z, (6 + rnd() * 1.6) * 0.7);
    }
    for (let i = 0; i < 50; i++) {
      this.add(bushes[Math.floor(rnd() * bushes.length)], map.corner.x + map.wallR + rnd() * (B.x1 - map.corner.x - map.wallR), B.y1 + 1.2 + rnd() * 6, 1.4 + rnd() * 0.4);
    }

    // 野區據點空地：A、B 一般空地，C（高風險）用有爪痕的那張
    map.camps.forEach((c, i) => {
      const f = c.danger ? 'clearing_c' : i === 0 ? 'clearing_a' : 'clearing_b';
      this.decal(f, c.x, c.y, c.r * 2.5, 0.009, (i * 1.3) % 0.6 - 0.3);
    });
    // 林地貼片：散在樹林裡
    const gr = seeded(11);
    const kinds = ['decal_leaves', 'decal_roots', 'decal_mud', 'decal_leaves'];
    const solid = FOREST_DECOR.filter((d) => d.art.startsWith('tree'));
    for (let i = 0; i < 26 && solid.length; i++) {
      const t = solid[Math.floor(gr() * solid.length)];
      const f = kinds[i % kinds.length];
      // 樹根貼在樹腳下，其他的在樹旁邊
      const off = f === 'decal_roots' ? 0.6 : 2.5 + gr() * 2;
      const a = gr() * Math.PI * 2;
      const dx = t.x + Math.cos(a) * off;
      const dz = t.y + Math.sin(a) * off * 0.6 + (f === 'decal_roots' ? 0.8 : 0);
      const w = 3.6 + gr() * 1.6;
      const rot = gr() * 0.8 - 0.4;
      // 小門 → 野區的小徑上不鋪落葉（2026-12-08，不然小徑被蓋掉看不出來）
      if (map.posterns.some((q) => distToSegment({ x: dx, y: dz }, q, q.toward) < w * 0.45 + 0.8)) continue;
      this.decal(f, dx, dz, w, 0.007 + i * 0.0001, rot);
    }
  }

  private add(key: AtlasKey, x: number, z: number, h: number): void {
    const info = atlasInfo[key];
    if (!info) return;
    const t = this.atlas.clone();
    const [u, v, w, hh] = info.uv;
    t.offset.set(u, v);
    t.repeat.set(w, hh);
    const mat = new THREE.SpriteMaterial({ map: t, alphaTest: 0.4, transparent: true });
    const spr = new THREE.Sprite(mat);
    spr.center.set(0.5, 0.04);
    const width = h * info.aspect;
    spr.scale.set(width, h, 1);
    spr.position.set(x, 0, z);
    this.root.add(spr);
    if (h > 2.5) this.tall.push({ spr, mat, x, z, w: width, h, fade: 1 });
  }

  private decal(f: string, x: number, z: number, w: number, y: number, rot: number): void {
    const tex = new THREE.TextureLoader().load(sceneUrl(f));
    tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, w / (DECAL_ASPECT[f] ?? 1.1)),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
    );
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = rot;
    m.position.set(x, y, z);
    m.renderOrder = 1;
    this.root.add(m);
  }

  /**
   * 角色站在樹後面（從鏡頭看被擋住）時把樹變半透明。
   * yaw：鏡頭繞水平轉的角度（0＝鏡頭在正南方）；units：要露出來的角色位置（x, z）
   */
  update(dt: number, yaw: number, units: { x: number; z: number }[]): void {
    // 鏡頭往前看的方向（地面上）與右方
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const k = Math.min(1, dt * 8);
    for (const t of this.tall) {
      let hide = false;
      for (const u of units) {
        const dx = u.x - t.x;
        const dz = u.z - t.z;
        const behind = dx * fx + dz * fz;
        if (behind < 0.2 || behind > t.h * 0.85) continue;
        const side = Math.abs(dx * -fz + dz * fx);
        if (side < t.w * 0.42) {
          hide = true;
          break;
        }
      }
      const target = hide ? 0.5 : 1;
      t.fade += (target - t.fade) * k;
      t.mat.opacity = t.fade;
      // 半透明時不要用 alphaTest 把淡掉的部分挖掉
      t.mat.alphaTest = t.fade < 0.99 ? 0.05 : 0.4;
      t.mat.depthWrite = t.fade > 0.99;
    }
  }
}
