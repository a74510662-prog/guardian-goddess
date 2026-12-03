// 人類第一關的 3D 場景：扇形地圖（左下角王都：溫泉、女神、弧形城牆＋三個城門；牆外森林；三條路與獸人敵營）。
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

  const C = map.corner;
  const st = map.statue;
  const WC = map.wallC;
  /** 從城牆圓心（女神）量的方向：angle 0＝正上方，π/2＝正右方 */
  const fromWall = (r: number, a: number) => ({ x: WC.x + Math.sin(a) * r, z: WC.y - Math.cos(a) * r });

  // ---- 地面：遠處草地、扇形森林地、王都石板地 ----
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(320, 320), new THREE.MeshLambertMaterial({ map: grassTexture() }));
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = -0.02;
  grass.receiveShadow = true;
  root.add(grass);
  const B = map.bounds;
  const bw = B.x1 - B.x0;
  const bh = B.y1 - B.y0;
  const forestTex = grassTexture();
  forestTex.repeat.set(bw / 3, bh / 3);
  const forest = new THREE.Mesh(
    new THREE.PlaneGeometry(bw + 1, bh + 1),
    new THREE.MeshLambertMaterial({ map: forestTex, color: 0x8fb070 }),
  );
  forest.rotation.x = -Math.PI / 2;
  forest.position.set((B.x0 + B.x1) / 2, -0.01, (B.y0 + B.y1) / 2);
  forest.receiveShadow = true;
  root.add(forest);
  // 王都地面：左下角 → 弧的起點（左緣）→ 沿弧 → 弧的終點（下緣）→ 左下角
  const cityTex = cobblestoneTexture();
  cityTex.repeat.set(1 / 8.5, 1 / 8.5);
  const cityShape = new THREE.Shape();
  cityShape.moveTo(C.x, -C.y);
  for (let i = 0; i <= 64; i++) {
    const p = fromWall(map.wallR, map.wallA0 + ((map.wallA1 - map.wallA0) * i) / 64);
    cityShape.lineTo(p.x, -p.z);
  }
  cityShape.lineTo(C.x, -C.y);
  const city = new THREE.Mesh(new THREE.ShapeGeometry(cityShape), new THREE.MeshLambertMaterial({ map: cityTex }));
  city.rotation.x = -Math.PI / 2;
  city.position.y = 0.004;
  city.receiveShadow = true;
  root.add(city);

  // ---- 三條路（出生處 → 城門）----
  const cobble = cobblestoneTexture();
  const road = (ax: number, ay: number, bx: number, by: number, w: number) => {
    const len = Math.hypot(bx - ax, by - ay) + w;
    const t = cobble.clone();
    t.needsUpdate = true;
    t.repeat.set(len / 4, w / 4);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, w), new THREE.MeshLambertMaterial({ map: t, color: 0xe8dcc0 }));
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = -Math.atan2(by - ay, bx - ax);
    m.position.set((ax + bx) / 2, 0.006, (ay + by) / 2);
    m.receiveShadow = true;
    root.add(m);
  };
  map.lanes.forEach((lane, li) => {
    const pts = [map.spawns[li], ...lane];
    for (let i = 0; i < pts.length - 1; i++) road(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, map.laneWidth);
  });

  // 女神腳下的馬賽克
  const mosaic = new THREE.Mesh(new THREE.CircleGeometry(4.8, 64), new THREE.MeshLambertMaterial({ map: mosaicTexture() }));
  mosaic.rotation.x = -Math.PI / 2;
  mosaic.position.set(st.x, 0.01, st.y);
  mosaic.receiveShadow = true;
  root.add(mosaic);

  // ---- 溫泉：石砌池邊＋水面（熱氣粒子在畫面層）----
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
    seg.scale.y = hScale;
    shadowAll(seg);
    root.add(seg);
  };
  // 弧形城牆：沿著弧一小段一小段擺，城門留空。
  // 鏡頭在南方：牆面朝北的那一段（左上，角度小）做矮一點，才不會擋住牆外的角色
  const ARC_SEGS = 90;
  const arcSpan = map.wallA1 - map.wallA0;
  const segLen = (arcSpan * map.wallR) / ARC_SEGS;
  for (let i = 0; i < ARC_SEGS; i++) {
    const a = map.wallA0 + ((i + 0.5) / ARC_SEGS) * arcSpan;
    const p = fromWall(map.wallR, a);
    if (map.gates.some((g) => Math.hypot(g.x - p.x, g.y - p.z) < map.gateHalf + segLen / 2)) continue;
    // 朝北（上方）的牆矮、朝東的高、朝南（擋住城內）的再變矮
    const h = a <= Math.PI / 2 ? 0.45 + 0.55 * Math.max(0, Math.sin(a)) : 0.3 + 0.7 * Math.sin(a);
    wallSeg(p.x, p.z, -a, segLen * 1.04, h);
  }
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

  // ---- 森林邊緣（地圖外圍，只是裝飾；鏡頭在南方，南邊只放矮灌木）----
  const leafDark = new THREE.MeshLambertMaterial({ color: 0x3e6a2a });
  const addTree = (x: number, z: number, sc: number) => {
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3 * sc, 0.4 * sc, 1.8 * sc), timber);
    trunk.position.y = 0.9 * sc;
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.7 * sc, 0), rnd() < 0.5 ? leaf : leafDark);
    crown.position.y = 2.8 * sc;
    crown.rotation.y = rnd() * 3;
    tree.add(trunk, crown);
    tree.position.set(x, 0, z);
    shadowAll(tree);
    root.add(tree);
  };
  const addBush = (x: number, z: number) => {
    const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.8 + rnd() * 0.5, 0), rnd() < 0.5 ? leaf : leafDark);
    bush.position.set(x, 0.5, z);
    bush.scale.y = 0.7;
    root.add(bush);
  };
  // 上緣外側、右緣外側：樹林；下緣外側：矮灌木
  for (let i = 0; i < 70; i++) addTree(B.x0 - 4 + rnd() * (bw + 8), B.y0 - 2.5 - rnd() * 12, 0.9 + rnd() * 0.6);
  for (let i = 0; i < 70; i++) {
    const z = B.y0 + rnd() * bh;
    if (z > B.y1 - 10) addBush(B.x1 + 2 + rnd() * 10, z);
    else addTree(B.x1 + 2.5 + rnd() * 12, z, 0.9 + rnd() * 0.6);
  }
  for (let i = 0; i < 40; i++) addBush(C.x + map.wallR + rnd() * (bw - map.wallR), C.y + 2 + rnd() * 6);
  // 左緣外側（王都以北）：樹林
  for (let i = 0; i < 40; i++) addTree(C.x - 2.5 - rnd() * 10, B.y0 + rnd() * (bh - map.wallR), 0.9 + rnd() * 0.5);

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
