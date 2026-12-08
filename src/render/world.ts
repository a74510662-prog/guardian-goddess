// 人類第一關的 3D 場景：扇形地圖（左下角王都：溫泉、女神、弧形城牆＋三個城門；牆外森林；三條路與獸人敵營）。
// 碰撞資料來自規則層的地圖定義，這裡只負責照著擺模型。
import * as THREE from 'three';
import type { MapDef } from '../core/data/map';
import { packUrl } from '../assets/packs';
import { mosaicTexture } from './textures';

/** 批次009 手繪無縫貼圖（scripts/map-art.py 切的）；size＝一張貼圖蓋幾公尺 */
const tileCache = new Map<string, THREE.Texture>();
function tile(name: string): THREE.Texture {
  let t = tileCache.get(name);
  if (!t) {
    t = new THREE.TextureLoader().load(packUrl('human', 'scene', `${name}.webp`));
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    tileCache.set(name, t);
  }
  return t;
}
export function tiled(name: string, rx: number, ry: number): THREE.Texture {
  const t = tile(name).clone();
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}
/** 小門方墩的寬（沿牆方向）；render/postern.ts 蓋方墩、這裡決定牆段要空出多少 */
export const POSTERN_PIER_W = 1.0;
export interface WorldRefs {
  root: THREE.Group;
  statueBase: THREE.Group;
  /** 聖像台座頂端高度 */
  pedestalTop: number;
}

function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function buildWorld(map: MapDef): WorldRefs {
  const root = new THREE.Group();
  const rnd = seeded(42);

  const stone = new THREE.MeshLambertMaterial({ map: tiled('tile_wall_stone', 1, 1) });
  const stoneDark = new THREE.MeshLambertMaterial({ color: 0xa89f8e });
  const marble = new THREE.MeshLambertMaterial({ color: 0xf2efe8 });
  const gold = new THREE.MeshLambertMaterial({ color: 0xe0b84a, emissive: 0x3a2800 });
  const roofBlue = new THREE.MeshLambertMaterial({ map: tiled('tile_roof_blue', 2, 2) });
  const roofRed = new THREE.MeshLambertMaterial({ color: 0xa64a32 });
  const plaster = new THREE.MeshLambertMaterial({ color: 0xf0e6d0 });
  const timber = new THREE.MeshLambertMaterial({ color: 0x6b4a2e });

  const shadowAll = (o: THREE.Object3D) => {
    o.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });
  };

  const C = map.corner;
  const st = map.statue;
  const WC = map.wallC;
  /** 從城牆圓心（女神）量的方向：angle 0＝正上方，π/2＝正右方 */
  const fromWall = (r: number, a: number) => ({ x: WC.x + Math.sin(a) * r, z: WC.y - Math.cos(a) * r });

  // ---- 地面：地圖外圍森林地、地圖內草地（批次009 手繪貼圖）----
  const B = map.bounds;
  const bw = B.x1 - B.x0;
  const bh = B.y1 - B.y0;
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(320, 320), new THREE.MeshLambertMaterial({ map: tiled('tile_forest_floor', 320 / 9, 320 / 9) }));
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = -0.02;
  outer.receiveShadow = true;
  root.add(outer);
  // 草地往外多鋪 FADE 公尺，邊緣慢慢淡出到外圍的森林地（2026-12-04 使用者：地圖邊緣一條硬線）
  const FADE = 7;
  const fieldEdge = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    const img = g.createImageData(256, 256);
    const fx = FADE / (bw + FADE * 2);
    const fy = FADE / (bh + FADE * 2);
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 256; x++) {
        const u = x / 255;
        const v = y / 255;
        const wob = Math.sin(u * 47 + v * 13) * 0.25 + Math.sin(v * 61 - u * 7) * 0.25;
        const e = Math.min(u / fx, (1 - u) / fx, v / fy, (1 - v) / fy) + wob;
        const a = Math.max(0, Math.min(1, e - 0.15));
        const k = (y * 256 + x) * 4;
        img.data[k] = img.data[k + 1] = img.data[k + 2] = a * a * (3 - 2 * a) * 255;
        img.data[k + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return new THREE.CanvasTexture(c);
  })();
  const field = new THREE.Mesh(
    new THREE.PlaneGeometry(bw + FADE * 2, bh + FADE * 2),
    new THREE.MeshLambertMaterial({
      map: tiled('tile_grass', (bw + FADE * 2) / 9, (bh + FADE * 2) / 9),
      color: 0xe4ecd8,
      alphaMap: fieldEdge,
      transparent: true,
      depthWrite: false,
    }),
  );
  field.renderOrder = -2;
  field.rotation.x = -Math.PI / 2;
  field.position.set((B.x0 + B.x1) / 2, -0.01, (B.y0 + B.y1) / 2);
  field.receiveShadow = true;
  root.add(field);
  // 王都地面：左下角 → 弧的起點（左緣）→ 沿弧 → 弧的終點（下緣）→ 左下角
  const cityTex = tiled('tile_city_paving', 1 / 7, 1 / 7);
  const cityShape = new THREE.Shape();
  cityShape.moveTo(C.x, -C.y);
  // 城門口：石板往外鋪出一個半圓形的門前廣場，把城外的泥土路接起來（2026-12-04 使用者：三個出入口銜接處沒處理好）
  const gateAngles = map.gates.map((g) => Math.atan2(g.x - WC.x, WC.y - g.y));
  const APRON = 3.2;
  const apronHalf = map.gateHalf + 2.2;
  const posternAngles = map.posterns.map((q) => Math.atan2(q.x - WC.x, WC.y - q.y));
  // 城外階梯伸出牆中線 1.75、最下一階半寬＝開口半寬＋0.6（開口 2.2 時 2.8）＋側擋石 → 石板多鋪一點當階梯下的落腳處
  // （2026-12-08 小門加寬到半寬 2.2 後，石板跟著放寬、往外多鋪 0.2，側擋石尾端不會懸在草地上）
  const P_APRON = 2.7;
  const pApronHalf = map.posternHalf + 2.0;
  for (let i = 0; i <= 256; i++) {
    const a = map.wallA0 + ((map.wallA1 - map.wallA0) * i) / 256;
    let r = map.wallR;
    for (const ga of gateAngles) {
      const d = Math.abs(a - ga) * map.wallR;
      if (d < apronHalf) r = Math.max(r, map.wallR + APRON * Math.sqrt(1 - (d / apronHalf) ** 2));
    }
    // 小門（2026-12-08）：門口鋪一小塊石板
    for (const pa of posternAngles) {
      const d = Math.abs(a - pa) * map.wallR;
      if (d < pApronHalf) r = Math.max(r, map.wallR + P_APRON * Math.sqrt(1 - (d / pApronHalf) ** 2));
    }
    const p = fromWall(r, a);
    cityShape.lineTo(p.x, -p.z);
  }
  cityShape.lineTo(C.x, -C.y);
  const city = new THREE.Mesh(new THREE.ShapeGeometry(cityShape), new THREE.MeshLambertMaterial({ map: cityTex }));
  city.rotation.x = -Math.PI / 2;
  // 比泥土路高一點：路伸進城門的那一小段被石板蓋住
  city.position.y = 0.009;
  city.renderOrder = 1;
  city.receiveShadow = true;
  root.add(city);

  // ---- 三條路（出生處 → 城門）：手繪泥土路 ----
  // 2026-12-04 使用者：轉彎處、銜接處有硬邊 → 三條路畫成同一張「路的形狀」遮罩（圓角轉彎、柔邊），
  // 整張地圖一個平面，泥土貼圖照世界座標鋪，接縫就不見了
  {
    const PX = 12; // 每公尺幾像素
    const M = 6; // 地圖外多留的邊
    const w = Math.ceil((bw + M * 2) * PX);
    const h = Math.ceil((bh + M * 2) * PX);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d')!;
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    const tx = (x: number) => (x - B.x0 + M) * PX;
    const ty = (y: number) => (y - B.y0 + M) * PX;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const lanePaths = map.lanes.map((lane, li) => [map.spawns[li], ...lane]);
    // 小門 → 野區據點的小徑（2026-12-08）：比三路窄很多，一樣畫進泥土路遮罩
    const trailPaths = map.posterns.map((q) => [q, q.toward]);
    // 外圈淡、內圈實：疊幾層模糊的線，邊緣不規則一點
    const strokes: [number, number, number][] = [
      [map.laneWidth + 2.4, 0.35, 10],
      [map.laneWidth + 1.2, 0.6, 6],
      [map.laneWidth - 0.2, 1, 3],
    ];
    for (const [lw, alpha, blur] of strokes) {
      g.filter = `blur(${blur}px)`;
      g.strokeStyle = `rgba(255,255,255,${alpha})`;
      g.lineWidth = lw * PX;
      for (const pts of lanePaths) {
        g.beginPath();
        g.moveTo(tx(pts[0].x), ty(pts[0].y));
        for (const q of pts.slice(1)) g.lineTo(tx(q.x), ty(q.y));
        g.stroke();
      }
      g.lineWidth = Math.max(0.6, lw - map.laneWidth + 1.6) * PX;
      for (const pts of trailPaths) {
        g.beginPath();
        g.moveTo(tx(pts[0].x), ty(pts[0].y));
        g.lineTo(tx(pts[1].x), ty(pts[1].y));
        g.stroke();
      }
    }
    // 敵營出生處：一塊踩平的大泥地
    g.filter = 'blur(10px)';
    g.fillStyle = 'rgba(255,255,255,0.9)';
    for (const sp of map.spawns) {
      g.beginPath();
      g.arc(tx(sp.x), ty(sp.y), 7 * PX, 0, Math.PI * 2);
      g.fill();
    }
    g.filter = 'none';
    // 邊緣加一點雜訊，不要太整齊
    const img = g.getImageData(0, 0, w, h);
    const d = img.data;
    for (let k = 0; k < d.length; k += 4) {
      const a = d[k] / 255;
      if (a > 0.02 && a < 0.98) {
        const x = (k / 4) % w;
        const y = Math.floor(k / 4 / w);
        const n = Math.sin(x * 0.37 + Math.sin(y * 0.11) * 3) * Math.cos(y * 0.29 + Math.sin(x * 0.07) * 2);
        const v = Math.max(0, Math.min(1, a + n * 0.18)) * 255;
        d[k] = d[k + 1] = d[k + 2] = v;
      }
    }
    g.putImageData(img, 0, 0);
    const mask = new THREE.CanvasTexture(c);
    const ww = w / PX;
    const hh = h / PX;
    const roads = new THREE.Mesh(
      new THREE.PlaneGeometry(ww, hh),
      new THREE.MeshLambertMaterial({ map: tiled('tile_dirt_road', ww / 7, hh / 7), alphaMap: mask, transparent: true, depthWrite: false }),
    );
    roads.rotation.x = -Math.PI / 2;
    roads.position.set(B.x0 - M + ww / 2, 0.006, B.y0 - M + hh / 2);
    roads.receiveShadow = true;
    root.add(roads);
  }

  // 女神腳下的馬賽克
  const mosaic = new THREE.Mesh(new THREE.CircleGeometry(4.8, 64), new THREE.MeshLambertMaterial({ map: mosaicTexture() }));
  mosaic.rotation.x = -Math.PI / 2;
  mosaic.position.set(st.x, 0.01, st.y);
  mosaic.receiveShadow = true;
  root.add(mosaic);

  // ---- 溫泉：2026-12-04 換成手繪（批次007），在 render/spring.ts ----

  // ---- 野區據點空地、森林：2026-12-04 換成手繪（批次009），在 render/forest.ts ----

  // ---- 聖像台座 ----
  const statueBase = new THREE.Group();
  const steps = [
    { r: map.statueRadius + 0.35, h: 0.35 },
    { r: map.statueRadius - 0.1, h: 0.35 },
    { r: map.statueRadius - 0.55, h: 0.5 },
  ];
  let y = 0;
  for (const s of steps) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(s.r, s.r + 0.05, s.h, 32), y === 0 ? stoneDark : marble);
    m.position.y = y + s.h / 2;
    statueBase.add(m);
    y += s.h;
  }
  const trim = new THREE.Mesh(new THREE.TorusGeometry(map.statueRadius - 0.55, 0.06, 8, 48), gold);
  trim.rotation.x = Math.PI / 2;
  trim.position.y = y;
  statueBase.add(trim);
  statueBase.position.set(st.x, 0, st.y);
  shadowAll(statueBase);
  root.add(statueBase);

  // ---- 城牆 ----
  const wallGeo = new THREE.BoxGeometry(1, 2.4, map.wallHalf * 2);
  const merlonGeo = new THREE.BoxGeometry(0.6, 0.6, map.wallHalf * 2 + 0.05);
  const wallSeg = (x: number, z: number, rotY: number, len: number, hScale: number) => {
    const seg = new THREE.Group();
    const wall = new THREE.Mesh(wallGeo, stone);
    wall.scale.x = len;
    wall.position.y = 1.2;
    seg.add(wall);
    const m = new THREE.Mesh(merlonGeo, stone);
    m.position.y = 2.7;
    seg.add(m);
    seg.position.set(x, 0, z);
    seg.rotation.y = rotY;
    // 2026-12-05 使用者：城牆再矮 15%（塔樓不變）
    seg.scale.y = hScale * 0.85;
    shadowAll(seg);
    root.add(seg);
  };
  // 弧形城牆：沿著弧一小段一小段擺，城門留空。
  // 鏡頭在南方：牆面朝北的那一段（左上，角度小）做矮一點，才不會擋住牆外的角色
  const ARC_SEGS = 90;
  const arcSpan = map.wallA1 - map.wallA0;
  const segLen = (arcSpan * map.wallR) / ARC_SEGS;
  // 朝北（上方）的牆矮、朝東的高、朝南（擋住城內）的再變矮
  const wallH = (a: number) => (a <= Math.PI / 2 ? 0.45 + 0.55 * Math.max(0, Math.sin(a)) : 0.3 + 0.7 * Math.sin(a));
  const posternAng = map.posterns.map((q) => Math.atan2(q.x - WC.x, WC.y - q.y));
  const pierOuter = map.posternHalf + POSTERN_PIER_W; // 方墩外側離小門中心多遠（沿牆）
  /** 每個小門左右兩側，最靠近的牆段內緣（角度）；用來補方墩和牆段之間的縫 */
  const keptEdge = posternAng.map(() => [-Infinity, Infinity]);
  for (let i = 0; i < ARC_SEGS; i++) {
    const a = map.wallA0 + ((i + 0.5) / ARC_SEGS) * arcSpan;
    const p = fromWall(map.wallR, a);
    if (map.gates.some((g) => Math.hypot(g.x - p.x, g.y - p.z) < map.gateHalf + segLen / 2)) continue;
    // 小門：開口＋兩側方墩的範圍都不放牆段（方墩會變半透明，牆段留在方墩裡面會照樣擋住英雄）
    if (map.posterns.some((q) => Math.hypot(q.x - p.x, q.y - p.z) < pierOuter + segLen / 2)) continue;
    const half = (segLen * 1.04) / 2 / map.wallR;
    posternAng.forEach((pa, k) => {
      if (a < pa) keptEdge[k][0] = Math.max(keptEdge[k][0], a + half);
      else keptEdge[k][1] = Math.min(keptEdge[k][1], a - half);
    });
    wallSeg(p.x, p.z, -a, segLen * 1.04, wallH(a));
  }
  // 方墩外側到最近牆段之間的縫（牆段是一段一段擺的，跳過的範圍不會剛好對齊方墩）→ 補一小段牆，兩頭各吃進 0.05
  posternAng.forEach((pa, k) => {
    const pe = pierOuter / map.wallR;
    for (const [from, to] of [[pa - pe, keptEdge[k][0]], [pa + pe, keptEdge[k][1]]]) {
      const gap = Math.abs(from - to) * map.wallR;
      if (!Number.isFinite(to) || gap < 0.01 || gap > segLen * 2) continue;
      const a = (from + to) / 2;
      const p = fromWall(map.wallR, a);
      wallSeg(p.x, p.z, -a, gap + 0.1, wallH(a));
    }
  });
  // 王都的左牆與下牆（地圖邊緣，從左下角到弧的兩端）：下牆矮，避免擋到溫泉
  const leftLen = C.y - fromWall(map.wallR, map.wallA0).z;
  const botLen = fromWall(map.wallR, map.wallA1).x - C.x;
  for (let t = 0; t < leftLen; t += 2) {
    const len = Math.min(2, leftLen - t);
    wallSeg(C.x - map.wallHalf, C.y - t - len / 2, Math.PI / 2, len, 1);
  }
  for (let t = 0; t < botLen; t += 2) {
    const len = Math.min(2, botLen - t);
    wallSeg(C.x + t + len / 2, C.y + map.wallHalf, 0, len, 0.3);
  }
  const tower = (x: number, z: number, roofMat: THREE.Material) => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.35, 4.2, 12), stone);
    body.position.y = 2.1;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.6, 2.4, 12), roofMat);
    roof.position.y = 5.4;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.2), timber);
    pole.position.y = 6.6;
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.5), new THREE.MeshLambertMaterial({ color: 0xf0c040, side: THREE.DoubleSide }));
    flag.position.set(0.45, 6.7, 0);
    g.add(body, roof, pole, flag);
    g.position.set(x, 0, z);
    shadowAll(g);
    root.add(g);
  };
  // 城門兩側的塔
  for (const g of map.gates) {
    const a = Math.atan2(g.x - WC.x, WC.y - g.y);
    const da = (map.gateHalf + 1.2) / map.wallR;
    for (const sgn of [-1, 1]) {
      const p = fromWall(map.wallR, a + sgn * da);
      tower(p.x, p.z, roofBlue);
    }
  }

  // 小門（方墩、拱、門檻平台與階梯）：2026-12-08 改版，在 render/postern.ts

  // ---- 敵營：每條路的出生處後方（帳篷、圖騰、火堆）----
  const hide = new THREE.MeshLambertMaterial({ color: 0x8a6a48 });
  const hideDark = new THREE.MeshLambertMaterial({ color: 0x5a4030 });
  const bone = new THREE.MeshLambertMaterial({ color: 0xe8dcc0 });
  const ember = new THREE.MeshLambertMaterial({ color: 0xff7a20, emissive: 0xc04000 });
  const camps = map.spawns.filter((p, i) => map.spawns.findIndex((q) => q.x === p.x && q.y === p.y) === i);
  for (const spn of camps) {
    const ox = spn.x - C.x;
    const oz = spn.y - C.y;
    const ol = Math.hypot(ox, oz) || 1;
    const ux = ox / ol;
    const uz = oz / ol;
    const cx = spn.x + ux * 3;
    const cz = spn.y + uz * 3;
    for (let i = 0; i < 4; i++) {
      const a = Math.atan2(uz, ux) + (i - 1.5) * 0.7;
      const r = 3.5 + rnd() * 3;
      const tent = new THREE.Mesh(new THREE.ConeGeometry(1.8 + rnd(), 3 + rnd(), 6), rnd() < 0.5 ? hide : hideDark);
      tent.position.set(cx + Math.cos(a) * r, 1.5, cz + Math.sin(a) * r);
      shadowAll(tent);
      root.add(tent);
    }
    for (const sgn of [-1, 1]) {
      const totem = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 4.5), timber);
      pole.position.y = 2.25;
      const skull = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), bone);
      skull.position.y = 4.7;
      totem.add(pole, skull);
      totem.position.set(spn.x - uz * sgn * 3.5, 0, spn.y + ux * sgn * 3.5);
      shadowAll(totem);
      root.add(totem);
    }
    const fire = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.4, 6), ember);
    fire.position.set(cx, 0.7, cz);
    root.add(fire);
  }

  // ---- 城外：大聖堂（左方，女神背後）----
  const cathedral = new THREE.Group();
  const nave = new THREE.Mesh(new THREE.BoxGeometry(16, 9, 10), marble);
  nave.position.y = 4.5;
  const naveRoof = new THREE.Mesh(new THREE.BoxGeometry(16.4, 7.4, 7.4), roofBlue);
  naveRoof.rotation.x = Math.PI / 4;
  naveRoof.position.y = 9;
  cathedral.add(nave, naveRoof);
  for (const sx of [-9.5, 9.5]) {
    const tw = new THREE.Mesh(new THREE.BoxGeometry(4, 16, 4), marble);
    tw.position.set(sx, 8, 3);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(3, 8, 4), roofBlue);
    spire.position.set(sx, 20, 3);
    spire.rotation.y = Math.PI / 4;
    cathedral.add(tw, spire);
  }
  const rose = new THREE.Mesh(new THREE.CircleGeometry(2.2, 24), new THREE.MeshLambertMaterial({ color: 0xffd860, emissive: 0x806020 }));
  rose.position.set(0, 6.5, 5.05);
  cathedral.add(rose);
  cathedral.position.set(C.x - 16, 0, C.y - 12);
  cathedral.rotation.y = Math.PI / 2;
  shadowAll(cathedral);
  root.add(cathedral);

  // ---- 城外：王都民房（城牆左邊）----
  for (let i = 0; i < 18; i++) {
    const x = C.x - 6 - rnd() * 16;
    const z = C.y - rnd() * map.wallR;
    if (Math.abs(z - (C.y - 12)) < 7 && x > C.x - 24) continue; // 大聖堂
    const w = 3.5 + rnd() * 2.5;
    const d = 3 + rnd() * 2;
    const h = 3 + rnd() * 2.5;
    const house = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), plaster);
    body.position.y = h / 2;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.25, d + 0.05), timber);
    beam.position.y = h * 0.55;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, 2.4, 4), rnd() < 0.5 ? roofRed : roofBlue);
    roof.position.y = h + 1.2;
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
    house.add(body, beam, roof);
    house.position.set(x, 0, z);
    house.rotation.y = rnd() * Math.PI;
    shadowAll(house);
    root.add(house);
  }

  return { root, statueBase, pedestalTop: y };
}
