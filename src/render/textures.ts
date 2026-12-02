// 程式產生的貼圖（地面、法陣、光點），不使用任何外部素材。
import * as THREE from 'three';

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

/** 簡單的可重現亂數，讓每次產生的貼圖一樣 */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function toTexture(c: HTMLCanvasElement, repeat = 1): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  return t;
}

/** 王都廣場的石板地 */
export function cobblestoneTexture(): THREE.CanvasTexture {
  const size = 512;
  const [c, g] = canvas(size, size);
  const rnd = seeded(7);
  g.fillStyle = '#6f6658';
  g.fillRect(0, 0, size, size);
  const rows = 8;
  const rh = size / rows;
  for (let r = 0; r < rows; r++) {
    let x = r % 2 === 0 ? 0 : -rh * 0.6;
    while (x < size) {
      const w = rh * (0.9 + rnd() * 0.8);
      const shade = 150 + Math.floor(rnd() * 45);
      const warm = Math.floor(rnd() * 14);
      g.fillStyle = `rgb(${shade + warm},${shade + warm * 0.5 - 6},${shade - 18})`;
      const pad = 3;
      roundRect(g, x + pad, r * rh + pad, w - pad * 2, rh - pad * 2, 7);
      g.fill();
      // 石面的細紋
      g.fillStyle = 'rgba(0,0,0,0.06)';
      for (let i = 0; i < 6; i++) {
        g.beginPath();
        g.arc(x + rnd() * w, r * rh + rnd() * rh, 2 + rnd() * 5, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = 'rgba(255,255,255,0.08)';
      g.fillRect(x + pad + 2, r * rh + pad + 2, w - pad * 2 - 4, 4);
      // 跨越邊界時，在另一側補畫，讓貼圖可無縫重複
      if (x + w > size) {
        g.fillStyle = `rgb(${shade + warm},${shade + warm * 0.5 - 6},${shade - 18})`;
        roundRect(g, x - size + pad, r * rh + pad, w - pad * 2, rh - pad * 2, 7);
        g.fill();
      }
      x += w;
    }
  }
  return toTexture(c, 14);
}

export function grassTexture(): THREE.CanvasTexture {
  const size = 256;
  const [c, g] = canvas(size, size);
  const rnd = seeded(3);
  g.fillStyle = '#5d7d3a';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 1800; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const l = 40 + rnd() * 30;
    g.strokeStyle = `hsla(${80 + rnd() * 30}, 45%, ${l}%, 0.5)`;
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rnd() - 0.5) * 4, y - 3 - rnd() * 5);
    g.stroke();
  }
  return toTexture(c, 30);
}

/** 聖像周圍的金色馬賽克環 */
export function mosaicTexture(): THREE.CanvasTexture {
  const size = 512;
  const [c, g] = canvas(size, size);
  const cx = size / 2;
  g.fillStyle = '#c9b68a';
  g.beginPath();
  g.arc(cx, cx, cx, 0, Math.PI * 2);
  g.fill();
  const rays = 24;
  for (let i = 0; i < rays; i++) {
    const a0 = (i / rays) * Math.PI * 2;
    const a1 = ((i + 0.5) / rays) * Math.PI * 2;
    g.fillStyle = i % 2 === 0 ? '#e8cf7a' : '#d9c08a';
    g.beginPath();
    g.moveTo(cx, cx);
    g.arc(cx, cx, cx - 8, a0, a1);
    g.closePath();
    g.fill();
  }
  g.strokeStyle = '#8a6a2a';
  g.lineWidth = 10;
  for (const r of [cx - 10, cx * 0.62]) {
    g.beginPath();
    g.arc(cx, cx, r, 0, Math.PI * 2);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 魔法陣：雙圓環＋符文＋六芒星，白色，靠材質上色 */
export function magicCircleTexture(): THREE.CanvasTexture {
  const size = 512;
  const [c, g] = canvas(size, size);
  const cx = size / 2;
  g.strokeStyle = '#fff';
  g.fillStyle = '#fff';
  g.shadowColor = '#fff';
  g.shadowBlur = 12;
  const ring = (r: number, w: number) => {
    g.lineWidth = w;
    g.beginPath();
    g.arc(cx, cx, r, 0, Math.PI * 2);
    g.stroke();
  };
  ring(240, 8);
  ring(222, 3);
  ring(150, 5);
  ring(70, 4);
  // 符文：外圈兩環之間的小記號
  g.font = 'bold 22px serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const glyphs = 'ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟ';
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    g.save();
    g.translate(cx + Math.cos(a) * 231, cx + Math.sin(a) * 231);
    g.rotate(a + Math.PI / 2);
    g.fillText(glyphs[i % glyphs.length], 0, 0);
    g.restore();
  }
  // 六芒星
  g.lineWidth = 5;
  for (let k = 0; k < 2; k++) {
    g.beginPath();
    for (let i = 0; i <= 3; i++) {
      const a = (i / 3) * Math.PI * 2 + k * Math.PI / 3 - Math.PI / 2;
      const x = cx + Math.cos(a) * 150;
      const y = cx + Math.sin(a) * 150;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }
  // 中圈刻度
  g.lineWidth = 3;
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const r0 = 150;
    const r1 = i % 3 === 0 ? 192 : 172;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * r0, cx + Math.sin(a) * r0);
    g.lineTo(cx + Math.cos(a) * r1, cx + Math.sin(a) * r1);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 柔和光點（發光、爆炸閃光用） */
export function glowTexture(): THREE.CanvasTexture {
  const size = 128;
  const [c, g] = canvas(size, size);
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.75)');
  grd.addColorStop(0.6, 'rgba(255,255,255,0.18)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

/** 地面影子 */
export function shadowTexture(): THREE.CanvasTexture {
  const size = 64;
  const [c, g] = canvas(size, size);
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, 'rgba(0,0,0,0.55)');
  grd.addColorStop(0.6, 'rgba(0,0,0,0.35)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

/** 焦痕 */
export function scorchTexture(): THREE.CanvasTexture {
  const size = 128;
  const [c, g] = canvas(size, size);
  const rnd = seeded(11);
  for (let i = 0; i < 14; i++) {
    const r = 20 + rnd() * 40;
    const x = size / 2 + (rnd() - 0.5) * 30;
    const y = size / 2 + (rnd() - 0.5) * 30;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, 'rgba(20,10,5,0.35)');
    grd.addColorStop(1, 'rgba(20,10,5,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
  }
  return new THREE.CanvasTexture(c);
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.lineTo(x + w - r, y);
  g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r);
  g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r);
  g.quadraticCurveTo(x, y, x + r, y);
  g.closePath();
}
