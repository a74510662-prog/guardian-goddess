// 人類第一關的 3D 場景：石板廣場、城牆、石柱、聖像台座、城外建築。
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

  // ---- 地面 ----
  const grass = new THREE.Mesh(
    new THREE.CircleGeometry(120, 64),
    new THREE.MeshLambertMaterial({ map: grassTexture() }),
  );
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = -0.02;
  grass.receiveShadow = true;
  root.add(grass);

  const plaza = new THREE.Mesh(
    new THREE.CircleGeometry(map.arenaRadius + 1.5, 96),
    new THREE.MeshLambertMaterial({ map: cobblestoneTexture() }),
  );
  plaza.rotation.x = -Math.PI / 2;
  plaza.receiveShadow = true;
  root.add(plaza);

  // 四條通往城門的大道
  const roadMat = new THREE.MeshLambertMaterial({ color: 0xb8ab90 });
  for (const a of map.gateAngles) {
    const road = new THREE.Mesh(new THREE.PlaneGeometry(40, 4.2), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.rotation.z = -a;
    road.position.set(Math.cos(a) * 24, 0.005, Math.sin(a) * 24);
    road.receiveShadow = true;
    root.add(road);
  }

  // 聖像周圍的馬賽克
  const mosaic = new THREE.Mesh(new THREE.CircleGeometry(6.5, 64), new THREE.MeshLambertMaterial({ map: mosaicTexture() }));
  mosaic.rotation.x = -Math.PI / 2;
  mosaic.position.y = 0.01;
  mosaic.receiveShadow = true;
  root.add(mosaic);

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
  shadowAll(statueBase);
  root.add(statueBase);

  // ---- 商人攤位（擺在商人身後） ----
  for (const n of map.npcs) {
    const stall = new THREE.Group();
    const wood = new THREE.MeshLambertMaterial({ color: 0x8a5a2e });
    if (n.shop === 'item') {
      const table = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.9, 1), wood);
      table.position.set(0, 0.45, 0);
      stall.add(table);
      for (const [px, h] of [[-0.9, 2.2], [0.9, 2.2]] as const) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, h), timber);
        pole.position.set(px, h / 2, -0.45);
        stall.add(pole);
      }
      // 條紋遮雨棚
      for (let i = 0; i < 5; i++) {
        const strip = new THREE.Mesh(
          new THREE.BoxGeometry(0.48, 0.06, 1.3),
          new THREE.MeshLambertMaterial({ color: i % 2 ? 0xf0e6d0 : 0x3f8a5a }),
        );
        strip.position.set(-0.96 + i * 0.48, 2.15, -0.1);
        strip.rotation.x = 0.25;
        stall.add(strip);
      }
      // 桌上的藥水瓶
      const colors = [0xe0304a, 0x4aa0e0, 0x3ad870, 0xffd84a];
      for (let i = 0; i < 6; i++) {
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshLambertMaterial({ color: colors[i % 4], emissive: colors[i % 4], emissiveIntensity: 0.25 }));
        b.position.set(-0.8 + i * 0.32, 1.02, 0.15 - (i % 2) * 0.25);
        stall.add(b);
      }
    } else if (n.shop === 'armor') {
      // 盔甲架＋盾牌
      const iron = new THREE.MeshLambertMaterial({ color: 0x9aa4b0 });
      for (const px of [-0.7, 0.7]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.6), wood);
        pole.position.set(px, 0.8, 0);
        const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.26, 0.7, 10), iron);
        chest.position.set(px, 1.25, 0);
        const helm = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), iron);
        helm.position.set(px, 1.8, 0);
        stall.add(pole, chest, helm);
      }
      const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.08, 16), new THREE.MeshLambertMaterial({ color: 0x3a5a9a }));
      shield.rotation.x = Math.PI / 2 - 0.3;
      shield.position.set(0, 0.55, 0.35);
      stall.add(shield);
    } else {
      // 鐵砧＋武器架＋火爐
      const iron = new THREE.MeshLambertMaterial({ color: 0x4a4e56 });
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.6, 0.5), wood);
      base.position.set(-0.5, 0.3, 0);
      const anvil = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.3, 0.45), iron);
      anvil.position.set(-0.5, 0.75, 0);
      const rack = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 0.2), wood);
      rack.position.set(0.7, 1.5, -0.4);
      stall.add(base, anvil, rack);
      for (let i = 0; i < 4; i++) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.7), i % 2 ? timber : iron);
        w.position.set(0.2 + i * 0.33, 0.85, -0.3);
        w.rotation.z = 0.12;
        stall.add(w);
      }
      const forge = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.7, 10), stoneDark);
      forge.position.set(0.6, 0.35, 0.45);
      const coal = new THREE.Mesh(new THREE.CircleGeometry(0.38, 12), new THREE.MeshBasicMaterial({ color: 0xff6a1a }));
      coal.rotation.x = -Math.PI / 2;
      coal.position.set(0.6, 0.71, 0.45);
      stall.add(forge, coal);
    }
    // 攤位放在商人後方（遠離鏡頭那側）
    stall.position.set(n.x, 0, n.y - 1.1);
    shadowAll(stall);
    root.add(stall);
  }

  // ---- 石柱 ----
  for (const o of map.obstacles) {
    const g = new THREE.Group();
    const broken = rnd() < 0.2;
    const h = broken ? 1.6 + rnd() * 1.2 : 4.2;
    const base = new THREE.Mesh(new THREE.BoxGeometry(o.r * 2.4, 0.4, o.r * 2.4), stoneDark);
    base.position.y = 0.2;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(o.r * 0.82, o.r * 0.9, h, 12), stone);
    shaft.position.y = 0.4 + h / 2;
    g.add(base, shaft);
    if (!broken) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(o.r * 2.3, 0.35, o.r * 2.3), stone);
      cap.position.y = 0.4 + h + 0.17;
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(o.r * 0.7, o.r * 0.5, 0.3, 12), gold);
      bowl.position.y = 0.4 + h + 0.5;
      g.add(cap, bowl);
    }
    g.position.set(o.x, 0, o.y);
    shadowAll(g);
    root.add(g);
  }

  // ---- 城牆（城門處留空）----
  const wallR = map.arenaRadius + 0.9;
  const segs = 72;
  const wallGeo = new THREE.BoxGeometry(1, 2.4, 1.2);
  const merlonGeo = new THREE.BoxGeometry(0.6, 0.6, 1.25);
  for (let i = 0; i < segs; i++) {
    const a = ((i + 0.5) / segs) * Math.PI * 2;
    const nearGate = map.gateAngles.some((g) => angleDiff(a, g) < map.gateHalfWidth + 0.02);
    if (nearGate) continue;
    const len = ((Math.PI * 2 * wallR) / segs) * 1.02;
    const seg = new THREE.Group();
    const wall = new THREE.Mesh(wallGeo, stone);
    wall.scale.x = len;
    wall.position.y = 1.2;
    seg.add(wall);
    const m = new THREE.Mesh(merlonGeo, stone);
    m.position.y = 2.7;
    seg.add(m);
    seg.position.set(Math.cos(a) * wallR, 0, Math.sin(a) * wallR);
    seg.rotation.y = -a + Math.PI / 2;
    shadowAll(seg);
    root.add(seg);
  }
  // 城門兩側的塔
  for (const ga of map.gateAngles) {
    for (const side of [-1, 1]) {
      const a = ga + side * (map.gateHalfWidth + 0.04);
      const tower = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.45, 4.2, 12), stone);
      body.position.y = 2.1;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.7, 2.4, 12), roofBlue);
      roof.position.y = 5.4;
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.5), new THREE.MeshLambertMaterial({ color: 0xf0c040, side: THREE.DoubleSide }));
      flag.position.set(0.45, 6.7, 0);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.2), timber);
      pole.position.y = 6.6;
      tower.add(body, roof, pole, flag);
      tower.position.set(Math.cos(a) * wallR, 0, Math.sin(a) * wallR);
      shadowAll(tower);
      root.add(tower);
    }
  }

  // ---- 城外：大聖堂（北方，畫面上方）----
  const cathedral = new THREE.Group();
  const nave = new THREE.Mesh(new THREE.BoxGeometry(16, 9, 10), marble);
  nave.position.y = 4.5;
  // 斜屋頂：轉 45° 的長方體，下半截藏在建築裡
  const naveRoof = new THREE.Mesh(new THREE.BoxGeometry(16.4, 7.4, 7.4), roofBlue);
  naveRoof.rotation.x = Math.PI / 4;
  naveRoof.position.y = 9;
  cathedral.add(nave, naveRoof);
  for (const sx of [-9.5, 9.5]) {
    const tw = new THREE.Mesh(new THREE.BoxGeometry(4, 16, 4), marble);
    tw.position.set(sx, 8, 3);
    const sp = new THREE.Mesh(new THREE.ConeGeometry(3, 8, 4), roofBlue);
    sp.position.set(sx, 20, 3);
    sp.rotation.y = Math.PI / 4;
    cathedral.add(tw, sp);
  }
  const rose = new THREE.Mesh(new THREE.CircleGeometry(2.2, 24), new THREE.MeshLambertMaterial({ color: 0xffd860, emissive: 0x806020 }));
  rose.position.set(0, 6.5, 5.05);
  cathedral.add(rose);
  cathedral.position.set(0, 0, -46);
  shadowAll(cathedral);
  root.add(cathedral);

  // ---- 城外：民房與樹 ----
  for (let i = 0; i < 46; i++) {
    const a = rnd() * Math.PI * 2;
    if (map.gateAngles.some((g) => angleDiff(a, g) < 0.22)) continue;
    if (angleDiff(a, -Math.PI / 2) < 0.45) continue; // 大聖堂位置
    const r = 37 + rnd() * 16;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (rnd() < 0.62) {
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
      house.rotation.y = -a + Math.PI / 2;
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

function angleDiff(a: number, b: number): number {
  let d = Math.abs(a - b) % (Math.PI * 2);
  if (d > Math.PI) d = Math.PI * 2 - d;
  return d;
}
