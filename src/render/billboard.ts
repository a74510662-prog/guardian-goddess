// 永遠面向鏡頭的 2D 角色（billboard）。支援左右翻轉、閃白、染色、透明度。
import * as THREE from 'three';
import { SPRITES, type SpriteAsset, type SpriteKey } from '../assets/manifest';
import { FLASH_GAIN } from './fx-settings';

/** 角色動作：待機、走路、攻擊、施法（之後可再加受擊、死亡……） */
/** 'throw'～'death' 是 Boss 獸人戰士專用（批次006） */
export type UnitAnim = 'idle' | 'walk' | 'attack' | 'cast' | 'roll' | 'throw' | 'chain' | 'jump' | 'spin' | 'pickup' | 'death' | 'spinStart' | 'walkBack' | 'idleBack' | 'ult'
  /** 祖靈薩滿／咒幻師／夜影狼的招式動作（批次029，2026-12-08） */
  | 'tide' | 'link' | 'totem' | 'revive' | 'frenzy' | 'shift' | 'howl';

export interface LoadedSprite {
  asset: SpriteAsset;
  texture: THREE.Texture;
  geometry: THREE.BufferGeometry;
}

const cache = new Map<SpriteKey, LoadedSprite>();

/** 依素材清單載入全部圖片 */
export async function loadSprites(): Promise<void> {
  const loader = new THREE.TextureLoader();
  await Promise.all(
    (Object.keys(SPRITES) as SpriteKey[]).map(async (key) => {
      const asset: SpriteAsset = SPRITES[key];
      const texture = await loader.loadAsync(asset.url);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      const img = texture.image as { width: number; height: number };
      const aspect = img.width / (asset.frames ?? 1) / img.height;
      const geometry = new THREE.PlaneGeometry(asset.height * aspect, asset.height);
      // 原點放在腳底
      geometry.translate(0, asset.height * (0.5 - asset.footY), 0);
      cache.set(key, { asset, texture, geometry });
    }),
  );
}

export function getSprite(key: SpriteKey): LoadedSprite {
  const s = cache.get(key);
  if (!s) throw new Error(`素材未載入：${key}`);
  return s;
}

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    // 2.5D 遮擋：整張圖都用「腳底」的深度來比前後，角色靠近神座、柱子時才不會被斜插進去切掉一截
    vec4 foot = projectionMatrix * modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    clip.z = (foot.z / foot.w - 0.0004) * clip.w;
    gl_Position = clip;
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D map;
  uniform float flash;
  uniform float flashGain;
  uniform float opacity;
  uniform float flip;
  uniform vec3 tint;
  uniform float grey;
  uniform float frames;
  uniform float frame;
  uniform float frame2;
  uniform float blend;
  varying vec2 vUv;
  void main() {
    float x = flip > 0.5 ? 1.0 - vUv.x : vUv.x;
    // 橫向多格的動畫圖：只取第 frame 格
    float cx = clamp(x, 0.002, 0.998);
    vec2 uv = vec2((cx + frame) / frames, vUv.y);
    vec4 c = texture2D(map, uv);
    // 影格交叉淡化（2026-12-08 動作流暢度試做）：和下一格依 blend 混合；用 alpha 加權混色，透明處的底色不會滲進來
    if (blend > 0.001) {
      vec4 c2 = texture2D(map, vec2((cx + frame2) / frames, vUv.y));
      float a = mix(c.a, c2.a, blend);
      vec3 rgb = (c.rgb * c.a * (1.0 - blend) + c2.rgb * c2.a * blend) / max(a, 1e-4);
      c = vec4(rgb, a);
    }
    if (c.a < 0.03) discard;
    vec3 col = c.rgb * tint;
    float g = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(col, vec3(g), grey);
    col = mix(col, vec3(1.0), flash * flashGain);
    gl_FragColor = vec4(col, c.a * opacity);
    #include <colorspace_fragment>
  }
`;

export function createBillboardMaterial(texture: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      map: { value: texture },
      flash: { value: 0 },
      flashGain: FLASH_GAIN,
      opacity: { value: 1 },
      flip: { value: 0 },
      tint: { value: new THREE.Color(1, 1, 1) },
      grey: { value: 0 },
      frames: { value: 1 },
      frame: { value: 0 },
      frame2: { value: 0 },
      blend: { value: 0 },
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: true,
    alphaTest: 0,
  });
}

/** 一個角色的畫面物件：影子＋身體 */
let sharedShadow: { geo: THREE.PlaneGeometry; mat: THREE.MeshBasicMaterial } | null = null;

export class BillboardUnit {
  private readonly shadowSize: number;
  readonly root = new THREE.Group();
  readonly body: THREE.Mesh;
  readonly shadow: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;
  readonly sprite: LoadedSprite;
  /** 動作圖（橫向多格）：走路、攻擊、施法…… */
  private readonly sheets: Partial<Record<UnitAnim, LoadedSprite>> = {};
  /** 目前顯示的那張圖（換圖時才重設幾何與貼圖） */
  private showing: LoadedSprite;

  constructor(key: SpriteKey, shadowTex: THREE.Texture) {
    this.sprite = getSprite(key);
    this.showing = this.sprite;
    this.material = createBillboardMaterial(this.sprite.texture);
    this.material.uniforms.frames.value = this.sprite.asset.frames ?? 1;
    this.body = new THREE.Mesh(this.sprite.geometry, this.material);
    this.body.renderOrder = 2;
    const r = this.sprite.asset.shadow;
    // 影子的幾何與材質全部單位共用，只用縮放調大小（怪物很多時省記憶體）
    if (!sharedShadow) {
      sharedShadow = {
        geo: new THREE.PlaneGeometry(1, 1),
        mat: new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
      };
    }
    this.shadowSize = r * 2;
    this.shadow = new THREE.Mesh(sharedShadow.geo, sharedShadow.mat);
    this.setShadowScale(1);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.02;
    this.shadow.renderOrder = 1;
    this.shadow.visible = r > 0;
    this.root.add(this.shadow, this.body);
  }

  get height(): number {
    return this.sprite.asset.height;
  }

  hasSheet(anim: UnitAnim): boolean {
    return this.sheets[anim] !== undefined;
  }

  /** 該動作圖的格數（沒有圖＝0） */
  sheetFrames(anim: UnitAnim): number {
    return this.sheets[anim]?.asset.frames ?? 0;
  }

  setSheets(keys: Partial<Record<UnitAnim, SpriteKey | undefined>>): void {
    for (const [anim, key] of Object.entries(keys) as [UnitAnim, SpriteKey | undefined][]) {
      if (key) this.sheets[anim] = getSprite(key);
    }
  }

  /** 換成某個動作圖的第 frame 格；沒有那張圖就顯示待機圖 */
  show(anim: UnitAnim, frame: number): void {
    // 待機也可以被 setSheets({ idle }) 換掉（咒幻師變成夜影狼後整組動作都換，2026-12-08）
    const s = (anim !== 'idle' && this.sheets[anim]) || this.sheets.idle || this.sprite;
    const m = this.material.uniforms;
    if (s !== this.showing) {
      this.showing = s;
      this.body.geometry = s.geometry;
      m.map.value = s.texture;
      m.frames.value = s.asset.frames ?? 1;
    }
    // 待機圖也可以是多格（呼吸循環）
    m.frame.value = frame % (s.asset.frames ?? 1);
    m.blend.value = 0;
  }

  /**
   * 帶交叉淡化的換格（2026-12-08 動作流暢度試做）：pos 是小數格位置（例如 2.7＝第 2 格走了 70%）。
   * 只在每格最後 window 比例的時間裡淡到下一格（整段都混會像殘影）；loop＝最後一格接回第 0 格，否則最後一格不混
   */
  showBlend(anim: UnitAnim, pos: number, window: number, loop: boolean): void {
    const n = this.framesOf(anim);
    const p = Math.max(0, pos);
    const f = Math.floor(p);
    this.show(anim, f);
    if (n <= 1 || window <= 0) return;
    const cur = f % n;
    const next = cur + 1 >= n ? (loop ? 0 : -1) : cur + 1;
    if (next < 0) return;
    const frac = p - f;
    const k = Math.max(0, Math.min(1, (frac - (1 - window)) / window));
    const m = this.material.uniforms;
    m.frame2.value = next;
    m.blend.value = k * k * (3 - 2 * k);
  }

  /** 實際會顯示的那張圖的格數（沒有該動作圖就是待機圖的格數） */
  private framesOf(anim: UnitAnim): number {
    const s = (anim !== 'idle' && this.sheets[anim]) || this.sheets.idle || this.sprite;
    return s.asset.frames ?? 1;
  }

  /** 讓身體面向鏡頭（只轉身體，影子保持貼地） */
  face(camera: THREE.Camera): void {
    this.body.quaternion.copy(camera.quaternion);
  }

  /** 影子大小（1 = 原本大小） */
  setShadowScale(k: number): void {
    const s = Math.max(0.001, this.shadowSize * k);
    this.shadow.scale.set(s, s, 1);
  }

  dispose(): void {
    // 圖片、身體幾何、影子都是共用的，只釋放自己的材質
    this.material.dispose();
  }
}
