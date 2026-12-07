// 設定頁「畫面」對特效的影響（2026-12-08）：特效透明度、特效數量、無閃光。
// 用共用的 uniform 物件（{ value }），各材質直接引用，改設定時不用一個一個找。
import type * as THREE from 'three';
import { onSettings, settings, type Settings } from '../settings';

/** 我的特效透明度（貼圖特效、粒子） */
export const FX_ALPHA = { value: 1 };
/** 受擊閃白強度（無閃光＝0） */
export const FLASH_GAIN = { value: 1 };
/** 粒子保留比例（特效數量：全部 1、減少 0.5、最低 0.2） */
export const FX_KEEP = { value: 1 };

function apply(s: Readonly<Settings>): void {
  FX_ALPHA.value = s.fxAlpha;
  FLASH_GAIN.value = s.noFlash ? 0 : 1;
  FX_KEEP.value = s.fxLevel === 'all' ? 1 : s.fxLevel === 'less' ? 0.5 : 0.2;
}
apply(settings());
onSettings(apply);

/**
 * 讓這個物件畫出來時的透明度乘上「我的特效透明度」。
 * 用 onBeforeRender 暫時乘、onAfterRender 還原，特效自己每幀設的 opacity 不會被累乘。
 */
export function fadeWithSetting(obj: THREE.Object3D & { material: THREE.Material | THREE.Material[] }): void {
  let saved = 1;
  obj.onBeforeRender = () => {
    if (FX_ALPHA.value >= 1) return;
    const m = obj.material as THREE.Material;
    saved = m.opacity;
    m.opacity = saved * FX_ALPHA.value;
  };
  obj.onAfterRender = () => {
    if (FX_ALPHA.value >= 1) return;
    (obj.material as THREE.Material).opacity = saved;
  };
}
