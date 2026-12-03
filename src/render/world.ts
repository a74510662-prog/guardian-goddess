// 人類第一關的 3D 場景：三路地圖（石板路、樹林、溫泉、女神台座、正方形城牆、右上角獸人敵營、城外王都）。
// 碰撞資料來自規則層的地圖定義，這裡只負責照著擺模型。
import * as THREE from 'three';
import type { MapDef } from '../core/data/map';
import { cobblestoneTexture, grassTexture, mosaicTexture } from './textures';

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

  const stone = new THREE.MeshLambertMaterial({ color: 0xd8d0c0 });
  const stoneDark = new THREE.MeshLambertMaterial({ color: 0xa89f8e });
  const marble = new THREE.MeshLambertMaterial({ color: 0xf2efe8 });
  const gold = new THREE.MeshLambertMaterial({ color: 0xe0b84a, emissive: 0x3a2800 });
  const roofBlue = new THREE.MeshLambertMaterial({ color: 0x3f5f9e });
  const roofRed = new THREE.MeshLambertMaterial({ color: 0xa64a32 });
  const plaster = new THREE.MeshLambertMaterial({ color: 0xf0e6d0 });
  const timber = new THREE.MeshLambertMaterial({ color: 0x6b4a2e });
  const leaf = new THREE.MeshLambertMaterial({ color: 0x4f7a34 });

  const shadowAll = (o: THREE.Object3D) => {
    o.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });
  };

  const H = map.half;
  const st = map.statue;

  // ---- 地面：城外草地、城內樹林草地 ----
  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(260, 260),
    new THREE.MeshLambertMaterial({ map: grassTexture() }),
  );
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = -0.02;
  grass.receiveShadow = true;
  root.add(grass);
  const forestTex = grassTexture();
  forestTex.repeat.set(16, 16);
  const forest = new THREE.Mesh(
    new THREE.PlaneGeometry(H * 2 + 1.5, H * 2 + 1.5),
    new THREE.MeshLambertMaterial({ map: forestTex, color: 0xb8d0a0 }),
  );
  forest.rotation.x = -Math.PI / 2;
  forest.position.y = -0.01;
  forest.receiveShadow = true;
  root.add(forest);

  // ---- 三條石板路（含走向女神的最後一段）----
  const cobble = cobblestoneTexture();
  const road = (ax: number, ay: number, bx: number, by: number, w: number) => {
    const len = Math.hypot(bx - ax, by - ay) + w;
    const t = cobble.clone();
    t.needsUpdate = true;
    t.repeat.set(len / 4, w / 4);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, w), new THREE.MeshLambertMaterial({ map: t }));
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = -Math.atan2(by - ay, bx - ax);
    m.position.set((ax + bx) / 2, 0.004, (ay + by) / 2);
    m.receiveShadow = true;
    root.add(m);
  };
  for (const lane of map.lanes) {
    const pts = [...lane, st];
    for (let i = 0; i < pts.length - 1; i++) road(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, map.laneWidth);
  }
  // 敵營出口那一段（城外角落接到第一個路徑點）
  road(map.enemySpawn.x, map.enemySpawn.y, map.lanes[0][0].x, map.lanes[0][0].y, map.laneWidth + 1);

  // ---- 基地：女神與溫泉所在的石板廣場 ----
  const baseTex = cobblestoneTexture();
  baseTex.repeat.set(6, 6);
  const base = new THREE.Mesh(new THREE.CircleGeometry(13, 64), new THREE.MeshLambertMaterial({ map: baseTex }));
  base.rotation.x = -Math.PI / 2;
  base.position.set((st.x + map.spring.x) / 2, 0.006, (st.y + map.spring.y) / 2);
  base.receiveShadow = true;
  root.add(base);
  const mosaic = new THREE.Mesh(new THREE.CircleGeometry(5.5, 64), new THREE.MeshLambertMaterial({ map: mosaicTexture() }));
  mosaic.rotation.x = -Math.PI / 2;
  mosaic.position.set(st.x, 0.01, st.y);
  mosaic.receiveShadow = true;
  root.add(mosaic);

  // ---- 溫泉：石砌池邊＋冒熱氣的水面（熱氣粒子在畫面層）----
  const sp = map.spring;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(sp.r + 0.25, 0.45, 8, 40), stoneDark);
  rim.rotation.x = Math.PI / 2;
  rim.position.set(sp.x, 0.2, sp.y);
  rim.scale.z = 0.6;
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(sp.r, 48),
    new THREE.MeshLambertMaterial({ color: 0x6ad8e8, emissive: 0x1a6878, transparent: true, opacity: 0.88 }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.set(sp.x, 0.12, sp.y);
  root.add(rim, water);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.3;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45 + rnd() * 0.3, 0), stoneDark);
    rock.position.set(sp.x + Math.cos(a) * (sp.r + 0.7), 0.25, sp.y + Math.sin(a) * (sp.r + 0.7));
    rock.rotation.set(rnd() * 3, rnd() * 3, 0);
    shadowAll(rock);
    root.add(rock);
  }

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

  // ---- 石柱、樹、岩石 ----
  const leafDark = new THREE.MeshLambertMaterial({ color: 0x3e6a2a });
  const rockMat = new THREE.MeshLambertMaterial({ color: 0x8a8478 });
  for (const o of map.obstacles) {
    const g = new THREE.Group();
    if (o.kind === 'tree') {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(o.r * 0.3, o.r * 0.42, 1.6), timber);
      trunk.position.y = 0.8;
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(o.r * 1.5, 0), rnd() < 0.5 ? leaf : leafDark);
      crown.position.y = 1.5 + o.r * 1.1;
      crown.rotation.y = rnd() * 3;
      g.add(trunk, crown);
    } else if (o.kind === 'rock') {
      const r = new THREE.Mesh(new THREE.DodecahedronGeometry(o.r * 1.15, 0), rockMat);
      r.position.y = o.r * 0.6;
      r.scale.y = 0.7;
      r.rotation.set(rnd() * 3, rnd() * 3, 0);
      g.add(r);
    } else {
      const h = 4.2;
      const base = new THREE.Mesh(new THREE.BoxGeometry(o.r * 2.4, 0.4, o.r * 2.4), stoneDark);
      base.position.y = 0.2;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(o.r * 0.82, o.r * 0.9, h, 12), stone);
      shaft.position.y = 0.4 + h / 2;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(o.r * 2.3, 0.35, o.r * 2.3), stone);
      cap.position.y = 0.4 + h + 0.17;
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(o.r * 0.7, o.r * 0.5, 0.3, 12), gold);
      bowl.position.y = 0.4 + h + 0.5;
      g.add(base, shaft, cap, bowl);
    }
    g.position.set(o.x, 0, o.y);
    shadowAll(g);
    root.add(g);
  }

  // ---- 正方形城牆（右上角留城門，敵人從這裡進來）----
  const wallR = H + 0.9;
  const gateHalf = 5;
  const wallGeo = new THREE.BoxGeometry(1, 2.4, 1.2);
  const merlonGeo = new THREE.BoxGeometry(0.6, 0.6, 1.25);
  const wallSeg = (x: number, z: number, rotY: number, len: number, low = false) => {
    const seg = new THREE.Group();
    const wall = new THREE.Mesh(wallGeo, stone);
    wall.scale.x = len;
    wall.position.y = 1.2;
    seg.add(wall);
    const n = Math.max(1, Math.round(len / 2));
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(merlonGeo, stone);
      m.position.set(-len / 2 + (i + 0.5) * (len / n), 2.7, 0);
      seg.add(m);
    }
    seg.position.set(x, 0, z);
    seg.rotation.y = rotY;
    // 鏡頭在南方：下方城牆做成矮牆，才不會擋到溫泉和基地
    if (low) seg.scale.y = 0.3;
    shadowAll(seg);
    root.add(seg);
  };
  const SEG = 4;
  for (let t = -wallR; t < wallR - 0.01; t += SEG) {
    const len = Math.min(SEG, wallR - t);
    const c = t + len / 2;
    // 上牆（z=-wallR）與右牆（x=wallR）在右上角留出城門
    if (c < wallR - gateHalf) wallSeg(c, -wallR, 0, len);
    if (c > -wallR + gateHalf) wallSeg(wallR, c, Math.PI / 2, len);
    wallSeg(c, wallR, 0, len, true);
    wallSeg(-wallR, c, Math.PI / 2, len);
  }
  const tower = (x: number, z: number, roofMat: THREE.Material) => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.45, 4.2, 12), stone);
    body.position.y = 2.1;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.7, 2.4, 12), roofMat);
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
  tower(-wallR, -wallR, roofBlue);
  tower(wallR - gateHalf, -wallR, roofRed);
  tower(wallR, -wallR + gateHalf, roofRed);

  // ---- 城外右上角：獸人敵營（帳篷、圖騰、火堆）----
  const hide = new THREE.MeshLambertMaterial({ color: 0x8a6a48 });
  const hideDark = new THREE.MeshLambertMaterial({ color: 0x5a4030 });
  const bone = new THREE.MeshLambertMaterial({ color: 0xe8dcc0 });
  const ember = new THREE.MeshLambertMaterial({ color: 0xff7a20, emissive: 0xc04000 });
  const ex = map.enemySpawn.x + 5;
  const ez = map.enemySpawn.y - 5;
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI / 4 + (i - 3) * 0.42;
    const r = 7 + rnd() * 5;
    const tent = new THREE.Mesh(new THREE.ConeGeometry(2 + rnd(), 3.2 + rnd(), 6), rnd() < 0.5 ? hide : hideDark);
    tent.position.set(ex + Math.cos(a) * r, 1.6, ez + Math.sin(a) * r);
    shadowAll(tent);
    root.add(tent);
  }
  for (const [dx, dz] of [[-4, 4], [4, -4]]) {
    const totem = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 4.5), timber);
    pole.position.y = 2.25;
    const skull = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), bone);
    skull.position.y = 4.7;
    totem.add(pole, skull);
    totem.position.set(map.enemySpawn.x + dx, 0, map.enemySpawn.y + dz);
    shadowAll(totem);
    root.add(totem);
  }
  const fire = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.4, 6), ember);
  fire.position.set(ex, 0.7, ez);
  root.add(fire);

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
  cathedral.position.set(-H - 14, 0, -6);
  cathedral.rotation.y = Math.PI / 2;
  shadowAll(cathedral);
  root.add(cathedral);

  // ---- 城外：左邊與上邊是王都民房；下方只放矮樹（鏡頭在下方，避免擋到畫面）----
  for (let i = 0; i < 70; i++) {
    const side = Math.floor(rnd() * 3); // 0 左、1 上、2 下
    const along = (rnd() * 2 - 1) * (H + 12);
    const out = H + 6 + rnd() * 14;
    const x = side === 0 ? -out : along;
    const z = side === 0 ? along : side === 1 ? -out : H + 4 + rnd() * 6;
    if (side === 1 && x > H - 12) continue; // 上方右側是敵營
    if (side === 0 && Math.abs(z + 6) < 12) continue; // 大聖堂
    if (side === 2) {
      // 下方：矮灌木
      const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.8 + rnd() * 0.5, 0), rnd() < 0.5 ? leaf : leafDark);
      bush.position.set(x, 0.5, z);
      bush.scale.y = 0.7;
      root.add(bush);
      continue;
    }
    if (rnd() < 0.6) {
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
    } else {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 1.6), timber);
      trunk.position.y = 0.8;
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.6 + rnd() * 0.6, 0), leaf);
      crown.position.y = 2.6;
      tree.add(trunk, crown);
      tree.position.set(x, 0, z);
      shadowAll(tree);
      root.add(tree);
    }
  }

  return { root, statueBase, pedestalTop: y };
}
