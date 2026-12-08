// 城牆小門（2026-12-08 使用者定案：霓虹提案 方案 A＋階梯 ①，文件/美術提案/城牆小門.md）
// - 兩側方墩（貼牆磚 HUM-E09）＋墩頂矮胖藍瓦四角錐（HUM-E10）＋金色頂珠
// - 中間 9 塊拱石的拱（拱心石突出＋金色小飾）；城內那面掛王都徽記小盾＋兩盞壁掛提燈
// - 門洞是 0.3 公尺高的門檻平台，城內、城外各往下 3 階（每階高 0.1、踏面深 0.45）；城外扇形外張＋兩旁側擋石＋圓石球
// - 英雄走到拱後面時拱變半透明（同森林樹木的做法）
// - posternGround()：角色站在平台／階梯上時畫面要抬多高（只改畫面，規則層 src/core 不知道有階梯）
// 位置與開口寬度來自規則層 map.posterns／posternHalf；這裡只負責畫。
import * as THREE from 'three';
import type { MapDef, Point } from '../core/data/map';
import { packUrl } from '../assets/packs';
import { POSTERN_PIER_W, tiled } from './world';
import ornInfo from '../assets/postern-art.json';

type OrnKey = keyof typeof ornInfo;
/**
 * 小門用到的圖（集中在這裡；重畫時覆蓋同名檔、重跑 scripts/postern-art.py 即可）。
 * - cutStone：拱石、腰線、底座、平台、階梯、側擋石用的「切石」貼圖（批次025 HUM-E16 → tile_cut_stone.webp）。
 *   原圖比牆磚亮約 17%（規格只要亮一成）→ tint 0.93（霓虹 2026-12-08 建議 0.92～0.95）。
 *   改回 'tile_wall_stone'、tint 1.16 就是 HUM-E16 來之前的替代
 * - ornaments：批次025 HUM-E17 小門裝飾物件總表，scripts/postern-art.py 去洋紅底切成 5 張（scene/ 底下的檔名），
 *   寬高比在 src/assets/postern-art.json。改成 null＝徽記、提燈、拱心石金飾、圓石球全部用程式替代
 */
export const POSTERN_ART: {
  cutStone: { file: string; tint: number; metersPerTile: number };
  ornaments: null | { crest: OrnKey; lanternFront: OrnKey; lanternSide: OrnKey; keystone: OrnKey; ball: OrnKey };
} = {
  cutStone: { file: 'tile_cut_stone', tint: 0.93, metersPerTile: 1.4 },
  ornaments: {
    crest: 'postern_crest',
    lanternFront: 'postern_lantern_front',
    lanternSide: 'postern_lantern_side',
    keystone: 'postern_keystone',
    ball: 'postern_ball',
  },
};

/** 尺寸（公尺）。平台＝牆厚 1.4＋前後各 0.15 */
const PLAT_HALF = 0.85; // 平台往城內／城外各延伸多遠（從牆中線量）
const PLAT_H = 0.3; // 門檻平台高
const STEP_H = 0.1; // 每階高
const STEP_D = 0.45; // 每階踏面深
const STEPS = 3; // 每側往下幾階（3 個 0.1 的落差：平台 0.3 → 0.2 → 0.1 → 地面）
const FAN = 0.3; // 城外每往下一階，單側多寬（開口半寬 2.2 時最下一階寬 5.6 公尺）
const PIER_W = POSTERN_PIER_W; // 方墩寬（沿牆方向；牆段在 world.ts 空出開口＋方墩的範圍）
const PIER_D = 1.7; // 方墩厚（穿牆方向，比牆厚 1.4 多一點）
const VOUSSOIRS = 9; // 拱石塊數
const ARCH_T = 0.42; // 拱石厚（拱圈寬）
const KEY_T = 0.62; // 拱心石厚（比其他拱石突出；HUM-E17 拱心石金飾的倒梯形剛好貼滿）
const ARCH_DEPTH = 1.5; // 拱的厚度（穿牆方向）

/** 每個小門的高度：A 段牆矮（牆頂約 1.5）、B 段牆全高（約 2.55）；拱要配合牆、也不能比城門（塔 4.2＋屋頂）華麗 */
interface PosternDims {
  pierH: number;
  springH: number; // 拱腳高度（從地面）
  rise: number; // 拱內緣從拱腳往上多高（橢圓拱，寬固定是開口半寬）
  capH: number;
}
/**
 * 2026-12-08 開口半寬 1.6 → 2.2（使用者實玩後加寬）：拱高照開口半寬等比例算（高寬比維持原本的樣子），
 * 不然拱會被壓扁成一條橫樑；拱腳稍微降一點，拱頂不會比城門塔高出太多
 */
function dimsFor(wallTop: number, half: number): PosternDims {
  const low = wallTop < 2;
  return low
    ? { pierH: wallTop + 0.35, springH: 1.4, rise: half * 0.57, capH: 0.7 } // 半寬 2.2：拱內頂 2.65（離平台 2.35）
    : { pierH: wallTop + 0.35, springH: 1.5, rise: half * 0.7, capH: 0.8 }; // 半寬 2.2：拱內頂 3.04
}

/** 與 world.ts 城牆段同一套高度公式（朝北矮、朝東高），算出小門所在那段牆的牆頂 */
function wallTopAt(a: number): number {
  const h = a <= Math.PI / 2 ? 0.45 + 0.55 * Math.max(0, Math.sin(a)) : 0.3 + 0.7 * Math.sin(a);
  return 3 * h * 0.85;
}

interface Frame {
  q: Point;
  a: number;
  cos: number;
  sin: number;
}
function frameOf(map: MapDef, q: Point): Frame {
  const a = Math.atan2(q.x - map.wallC.x, map.wallC.y - q.y);
  return { q, a, cos: Math.cos(a), sin: Math.sin(a) };
}
/** 世界座標 → 小門自己的座標：t＝沿牆（右正）、r＝離牆中線（城外正） */
function toLocal(f: Frame, x: number, z: number): { t: number; r: number } {
  const dx = x - f.q.x;
  const dz = z - f.q.y;
  return { t: dx * f.cos + dz * f.sin, r: dx * f.sin - dz * f.cos };
}

/** 平台／階梯在小門座標 (t, r) 的高度；half＝開口半寬 */
function stairHeight(half: number, t: number, r: number): number {
  const ar = Math.abs(r);
  const at = Math.abs(t);
  if (ar <= PLAT_HALF) return at <= half ? PLAT_H : 0;
  const k = Math.floor((ar - PLAT_HALF) / STEP_D); // 第幾個踏面（0＝最上面）
  if (k >= STEPS - 1) return 0;
  const w = r > 0 ? half + FAN * (k + 1) : half;
  return at <= w ? PLAT_H - STEP_H * (k + 1) : 0;
}

/** 畫面用：角色站在 (x, z) 時腳下的地面高度（小門平台與階梯；其他地方都是 0） */
export function posternGround(map: MapDef, x: number, z: number): number {
  for (const q of map.posterns) {
    if (Math.abs(x - q.x) > 4 || Math.abs(z - q.y) > 4) continue;
    const f = frameOf(map, q);
    const { t, r } = toLocal(f, x, z);
    const h = stairHeight(map.posternHalf, t, r);
    if (h > 0) return h;
  }
  return 0;
}

/** BoxGeometry 的 UV 改成照實際公尺數鋪（不然貼圖會被拉長）；mpt＝一張貼圖蓋幾公尺 */
function boxUV(geo: THREE.BoxGeometry, w: number, h: number, d: number, mpt: number): THREE.BoxGeometry {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  // 面的順序：+x、-x、+y、-y、+z、-z，每面 4 個頂點
  const dims: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, (uv.getX(k) * dims[f][0]) / mpt, (uv.getY(k) * dims[f][1]) / mpt);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

/** 程式畫的王都徽記小盾（HUM-E17 來之前的替代）：鈷藍底、金色放射光芒、白色小聖火 */
function crestTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 160;
  const g = c.getContext('2d')!;
  const shield = () => {
    g.beginPath();
    g.moveTo(10, 12);
    g.lineTo(118, 12);
    g.lineTo(118, 70);
    g.quadraticCurveTo(116, 124, 64, 152);
    g.quadraticCurveTo(12, 124, 10, 70);
    g.closePath();
  };
  shield();
  g.fillStyle = '#2f5aa8';
  g.fill();
  g.save();
  shield();
  g.clip();
  // 放射光芒
  g.fillStyle = 'rgba(240,192,64,0.85)';
  for (let i = 0; i < 12; i++) {
    const a0 = (i / 12) * Math.PI * 2;
    g.beginPath();
    g.moveTo(64, 74);
    g.lineTo(64 + Math.cos(a0 - 0.09) * 90, 74 + Math.sin(a0 - 0.09) * 90);
    g.lineTo(64 + Math.cos(a0 + 0.09) * 90, 74 + Math.sin(a0 + 0.09) * 90);
    g.closePath();
    g.fill();
  }
  // 中間的金色圓
  g.fillStyle = '#f0c040';
  g.beginPath();
  g.arc(64, 74, 22, 0, Math.PI * 2);
  g.fill();
  // 白色聖火
  g.fillStyle = '#fffaf0';
  g.beginPath();
  g.moveTo(64, 52);
  g.quadraticCurveTo(80, 72, 72, 88);
  g.quadraticCurveTo(64, 94, 56, 88);
  g.quadraticCurveTo(50, 74, 64, 52);
  g.fill();
  g.restore();
  // 金邊
  shield();
  g.lineWidth = 8;
  g.strokeStyle = '#e0b84a';
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** HUM-E17 切出來的一件；flip＝左右鏡像 */
function ornamentTexture(file: OrnKey, flip = false): THREE.Texture {
  const t = new THREE.TextureLoader().load(packUrl('human', 'scene', `${file}.webp`));
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (flip) {
    t.wrapS = THREE.RepeatWrapping;
    t.repeat.x = -1;
    t.offset.x = 1;
  }
  return t;
}
const ornAspect = (k: OrnKey) => ornInfo[k].aspect;

/** 會擋住角色、要變半透明的一組東西（拱、每根方墩） */
interface Fader {
  /** 檢查點（地面座標）：角色在任何一點的後面就算被擋。拱沿著牆方向很長，B 門從側面看時要多放幾點 */
  pts: { x: number; z: number }[];
  top: number;
  /** 角色離中心左右多遠以內算被擋 */
  halfW: number;
  /** 角色要在它後面多遠以上才算（負的＝站在正下方也算） */
  near: number;
  mats: THREE.Material[];
  fade: number;
}

export class PosternScene {
  readonly root = new THREE.Group();
  private readonly fades: Fader[] = [];

  constructor(map: MapDef) {
    const art = POSTERN_ART.cutStone;
    const mpt = art.metersPerTile;
    const tint = art.tint;
    const cutTex = tiled(art.file, 1, 1);
    const cutBase = new THREE.MeshLambertMaterial({ map: cutTex, color: new THREE.Color(tint, tint * 0.99, tint * 0.95) });
    const cut = cutBase;
    // 階梯立面暗 15%：每一階的明暗自然分出來
    const riser = new THREE.MeshLambertMaterial({ map: cutTex, color: new THREE.Color(tint * 0.8, tint * 0.78, tint * 0.74) });
    const brickBase = new THREE.MeshLambertMaterial({ map: tiled('tile_wall_stone', 1, 1) });
    const roofBase = new THREE.MeshLambertMaterial({ map: tiled('tile_roof_blue', 1.2, 1.2) });
    const goldBase = new THREE.MeshLambertMaterial({ color: 0xf0c040, emissive: 0x3a2800 });
    const ironBase = new THREE.MeshLambertMaterial({ color: 0x2e2a28 });
    const glassBase = new THREE.MeshLambertMaterial({ color: 0xffd27a, emissive: 0x8a5a10 });
    const pebble = new THREE.MeshLambertMaterial({ color: 0xb8ab94 });
    const orn = POSTERN_ART.ornaments;
    const crestTex = orn ? ornamentTexture(orn.crest) : crestTexture();

    const half = map.posternHalf;
    const box = (w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, parent: THREE.Object3D) => {
      const m = new THREE.Mesh(boxUV(new THREE.BoxGeometry(w, h, d), w, h, d, mpt), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    // 踏面用切石、四周立面用暗一點的切石（順序 +x、-x、+y、-y、+z、-z）
    const stepMats = [riser, riser, cut, riser, riser, riser];

    for (const q of map.posterns) {
      const f = frameOf(map, q);
      const d = dimsFor(wallTopAt(f.a), half);
      // 城內那面的朝向（往城內）跟預設鏡頭方向（正南）夠接近＝正面看得到
      const faceOn = Math.cos(f.a) > 0.7;
      // 小門自己的座標：x＝沿牆、z＝往城內（world.ts 城牆段同一個轉法）、y＝高
      const g = new THREE.Group();
      g.position.set(q.x, 0, q.y);
      g.rotation.y = -f.a;
      this.root.add(g);

      // ---- 門檻平台與階梯（z 正＝城內）----
      box(half * 2, PLAT_H, PLAT_HALF * 2, stepMats, 0, PLAT_H / 2, 0, g);
      for (const side of [1, -1]) {
        // side 1＝城內（窄，寬同開口）、-1＝城外（扇形外張）
        for (let k = 0; k < STEPS - 1; k++) {
          const h = PLAT_H - STEP_H * (k + 1);
          const w = side < 0 ? half + FAN * (k + 1) : half;
          const zc = side * (PLAT_HALF + STEP_D * (k + 0.5));
          box(w * 2, h, STEP_D, stepMats, 0, h / 2, zc, g);
        }
      }
      // 城外兩旁的側擋石＋圓石球
      const stairEnd = PLAT_HALF + STEP_D * (STEPS - 1);
      const curbLen = stairEnd - PLAT_HALF + 0.15;
      const curbX = half + FAN * (STEPS - 1) + 0.17;
      for (const sgn of [-1, 1]) {
        box(0.34, 0.4, curbLen, cut, sgn * curbX, 0.2, -(PLAT_HALF + curbLen / 2), g);
        if (orn) {
          // HUM-E17 石球連石座：面向鏡頭的貼片（同森林的樹），立在側擋石尾端
          const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: ornamentTexture(orn.ball), alphaTest: 0.4 }));
          const h = 0.46;
          spr.center.set(0.5, 0.02);
          spr.scale.set(h * ornAspect(orn.ball), h, 1);
          spr.position.set(sgn * curbX, 0.4, -(PLAT_HALF + curbLen - 0.17));
          g.add(spr);
        } else {
          const ball = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), cut);
          ball.position.set(sgn * curbX, 0.56, -(PLAT_HALF + curbLen - 0.17));
          ball.castShadow = true;
          g.add(ball);
        }
      }
      // 最下一階旁散幾顆小圓石，讓階梯「長進」泥土路。
      // 左右位置用「最下一階半寬的幾成」表示（2026-12-08 開口加寬後跟著外張，不會擠在中間）；都在階梯外（r 2.05～2.2 > 1.75）
      const lowHalf = half + FAN * (STEPS - 1);
      for (const [fx, pz, s] of [[-0.91, -2.05, 0.13], [-0.59, -2.15, 0.08], [0.73, -2.1, 0.11], [1.02, -1.95, 0.07], [0.18, -2.2, 0.06]]) {
        const px = fx * lowHalf;
        const p = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), pebble);
        p.position.set(px, s * 0.5, pz);
        p.rotation.set(px, pz, s * 10);
        p.receiveShadow = true;
        g.add(p);
      }

      // ---- 方墩：底座＋墩身（牆磚）＋腰線＋藍瓦四角錐＋金頂珠 ----
      // B 門那段牆是側面斜看，靠鏡頭那一根方墩會整個擋住站在門洞裡的英雄 → 方墩（含瓦帽、提燈）也會各自變半透明
      const pierX = half + PIER_W / 2;
      for (const sgn of [-1, 1]) {
        const x = sgn * pierX;
        const pm: THREE.Material[] = [];
        const pf = <M extends THREE.Material>(m: M): M => {
          const c = m.clone() as M;
          pm.push(c);
          return c;
        };
        const cut = pf(cutBase);
        const brick = pf(brickBase);
        const roof = pf(roofBase);
        const gold = pf(goldBase);
        const iron = pf(ironBase);
        const glass = pf(glassBase);
        box(PIER_W + 0.16, 0.35, PIER_D + 0.16, cut, x, 0.175, 0, g);
        box(PIER_W, d.pierH, PIER_D, brick, x, d.pierH / 2, 0, g);
        box(PIER_W + 0.1, 0.1, PIER_D + 0.1, cut, x, d.pierH - 0.05, 0, g);
        const wp = new THREE.Vector3(x, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), -f.a);
        this.fades.push({ pts: [{ x: q.x + wp.x, z: q.y + wp.z }], top: d.pierH + d.capH, halfW: 1.3, near: 0.3, mats: pm, fade: 1 });
        // 先把四角錐轉成邊對齊座標軸（底是邊長 1 的正方形）再縮放，不然縮放會套在菱形上
        const cap = new THREE.Mesh(new THREE.ConeGeometry(Math.SQRT1_2, d.capH, 4).rotateY(Math.PI / 4), roof);
        // 照方墩放大，四邊各多 0.1 屋簷
        cap.scale.set(PIER_W + 0.2, 1, PIER_D + 0.2);
        cap.position.set(x, d.pierH + d.capH / 2, 0);
        cap.castShadow = true;
        g.add(cap);
        const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), gold);
        pearl.position.set(x, d.pierH + d.capH + 0.05, 0);
        g.add(pearl);
        // 城內那面的壁掛提燈（深鐵框＋暖黃玻璃，不發光暈）
        const ly = Math.min(d.pierH - 0.45, 1.75);
        const lz = PIER_D / 2;
        if (orn) {
          // HUM-E17 提燈：面向鏡頭的貼片，壁板貼在方墩城內那面、吊臂伸向門口。
          // 城內那面正對預設鏡頭（A 門）用「正面」；側面斜看（B 門）用「正側面」（吊臂長，看得出從牆面伸出來）
          const key = faceOn ? orn.lanternFront : orn.lanternSide;
          const flip = sgn > 0; // 右邊那根鏡像，吊臂一樣朝門口
          const lh = faceOn ? 0.72 : 0.56;
          const spr = new THREE.Sprite(pf(new THREE.SpriteMaterial({ map: ornamentTexture(key, flip), alphaTest: 0.3 })));
          spr.center.set(flip ? 0.92 : 0.08, 0.62);
          spr.scale.set(lh * ornAspect(key), lh, 1);
          spr.position.set(x - sgn * 0.12, ly, lz + 0.08);
          g.add(spr);
        } else {
          box(0.05, 0.05, 0.26, iron, x, ly + 0.2, lz + 0.13, g); // 壁架
          box(0.03, 0.12, 0.03, iron, x, ly + 0.14, lz + 0.24, g); // 吊鉤
          box(0.2, 0.04, 0.2, iron, x, ly + 0.07, lz + 0.24, g); // 上蓋
          box(0.15, 0.22, 0.15, glass, x, ly - 0.06, lz + 0.24, g); // 燈罩
          box(0.2, 0.04, 0.2, iron, x, ly - 0.19, lz + 0.24, g); // 底座
          const top = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.12, 4), iron);
          top.rotation.y = Math.PI / 4;
          top.position.set(x, ly + 0.15, lz + 0.24);
          g.add(top);
        }
      }

      // ---- 拱（這一組會變半透明，材質各自複製一份）----
      const fadeMats: THREE.Material[] = [];
      const fm = <M extends THREE.Material>(m: M): M => {
        const c = m.clone() as M;
        fadeMats.push(c);
        return c;
      };
      const archCut = fm(cutBase);
      const archKey = fm(cutBase);
      const archBrick = fm(brickBase);
      const archGold = fm(goldBase);
      const archCrest = fm(new THREE.MeshLambertMaterial({ map: crestTex, alphaTest: 0.05, side: THREE.DoubleSide }));
      const arch = new THREE.Group();
      g.add(arch);
      const ellipse = (rx: number, ry: number, th: number): [number, number] => [rx * Math.cos(th), d.springH + ry * Math.sin(th)];
      const GAP = 0.012; // 拱石之間的細縫（弧度）
      for (let i = 0; i < VOUSSOIRS; i++) {
        const key = i === (VOUSSOIRS - 1) / 2;
        const T = key ? KEY_T : ARCH_T;
        const depth = key ? ARCH_DEPTH + 0.12 : ARCH_DEPTH;
        const t0 = Math.PI - (i / VOUSSOIRS) * Math.PI - GAP;
        const t1 = Math.PI - ((i + 1) / VOUSSOIRS) * Math.PI + GAP;
        const sh = new THREE.Shape();
        const p = [ellipse(half, d.rise, t0), ellipse(half + T, d.rise + T, t0), ellipse(half + T, d.rise + T, t1), ellipse(half, d.rise, t1)];
        sh.moveTo(p[0][0], p[0][1]);
        for (const pt of p.slice(1)) sh.lineTo(pt[0], pt[1]);
        sh.closePath();
        const geo = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false });
        geo.translate(0, 0, -depth / 2);
        // 照公尺鋪貼圖（ExtrudeGeometry 的 UV 就是公尺座標）
        const uv = geo.attributes.uv as THREE.BufferAttribute;
        for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) / mpt, uv.getY(k) / mpt);
        const m = new THREE.Mesh(geo, key ? archKey : archCut);
        m.castShadow = true;
        m.receiveShadow = true;
        arch.add(m);
      }
      const apex = d.springH + d.rise;
      const keyFace = (ARCH_DEPTH + 0.12) / 2;
      if (orn) {
        // HUM-E17 拱心石金飾（倒梯形石面＋金色太陽圓章）：貼在拱心石城內、城外兩面，倒梯形剛好對上楔形拱心石
        const kTex = ornamentTexture(orn.keystone);
        const kw = 0.8;
        const kh = kw / ornAspect(orn.keystone);
        for (const sgn of [-1, 1]) {
          const kp = new THREE.Mesh(new THREE.PlaneGeometry(kw, kh), fm(new THREE.MeshLambertMaterial({ map: kTex, alphaTest: 0.4 })));
          kp.position.set(0, apex + KEY_T / 2 + 0.01, sgn * (keyFace + 0.012));
          if (sgn < 0) kp.rotation.y = Math.PI;
          arch.add(kp);
        }
        // 王都徽記小盾：掛在拱心石下方（城內那面）
        const ch = 0.46;
        const crest = new THREE.Mesh(new THREE.PlaneGeometry(ch * ornAspect(orn.crest), ch), archCrest);
        crest.position.set(0, apex - ch / 2 + 0.04, keyFace + 0.03);
        arch.add(crest);
      } else {
        // 程式替代：拱心石金色圓飾（兩面）＋徽記小盾
        for (const sgn of [-1, 1]) {
          const deco = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.03, 16), archGold);
          deco.rotation.x = Math.PI / 2;
          deco.position.set(0, apex + KEY_T * 0.72, sgn * (keyFace + 0.015));
          arch.add(deco);
        }
        const crest = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.62), archCrest);
        crest.position.set(0, apex + 0.08, keyFace + 0.03);
        arch.add(crest);
      }
      // 拱上牆（拱外緣比墩頂低的地方補牆磚，不然拱和方墩之間會空一塊）
      {
        const R = half + ARCH_T;
        const top = d.pierH;
        const sh = new THREE.Shape();
        let any = false;
        const N = 24;
        sh.moveTo(-half, top);
        for (let k = 0; k <= N; k++) {
          const x = -half + (2 * half * k) / N;
          const y = d.springH + (d.rise + ARCH_T) * Math.sqrt(Math.max(0, 1 - (x / R) ** 2));
          if (y < top - 0.02) any = true;
          sh.lineTo(x, Math.min(y, top));
        }
        sh.lineTo(half, top);
        sh.closePath();
        if (any) {
          const depth = ARCH_DEPTH - 0.2;
          const geo = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false });
          geo.translate(0, 0, -depth / 2);
          const uv = geo.attributes.uv as THREE.BufferAttribute;
          for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) / mpt, uv.getY(k) / mpt);
          const m = new THREE.Mesh(geo, archBrick);
          m.castShadow = true;
          arch.add(m);
        }
      }
      const pts = [-1, -0.5, 0, 0.5, 1].map((k) => ({ x: q.x + k * (half + 0.4) * f.cos, z: q.y + k * (half + 0.4) * f.sin }));
      this.fades.push({ pts, top: apex + ARCH_T, halfW: 1.4, near: -0.3, mats: fadeMats, fade: 1 });
    }
  }

  /**
   * 角色站在拱後面（從鏡頭看被擋住）時把拱變半透明（同 forest.ts）。
   * yaw：鏡頭繞水平轉的角度（0＝鏡頭在正南方）；units：要露出來的角色位置（x, z）
   */
  update(dt: number, yaw: number, units: { x: number; z: number }[]): void {
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const k = Math.min(1, dt * 8);
    for (const a of this.fades) {
      let hide = false;
      for (const u of units) {
        for (const c of a.pts) {
          const dx = u.x - c.x;
          const dz = u.z - c.z;
          const behind = dx * fx + dz * fz;
          if (behind < a.near || behind > a.top * 1.3) continue;
          if (Math.abs(dx * -fz + dz * fx) < a.halfW) {
            hide = true;
            break;
          }
        }
        if (hide) break;
      }
      const target = hide ? 0.35 : 1;
      a.fade += (target - a.fade) * k;
      for (const m of a.mats) {
        m.opacity = a.fade;
        m.transparent = a.fade < 0.99;
        m.depthWrite = a.fade > 0.99;
      }
    }
  }
}
