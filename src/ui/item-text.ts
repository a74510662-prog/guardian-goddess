// 物品的品質顏色、名稱與滑鼠提示（2026-12-06 掉落四層判定：品質＋詞條）。
// 品質顏色暫定：普通白、精良綠、稀有藍、傳說橘（見 core/data/affixes.ts QUALITY_COLORS）
import { QUALITY_COLORS, QUALITY_NAMES, describeAffix, qualityOf } from '../core/data/affixes';
import { ITEMS, describeItem } from '../core/data/items';
import type { AffixRoll, ItemStack } from '../core/types';
import { affixTargetsText } from '../core/data/skill-tags';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** 品質的 CSS class（q0～q3），格子邊框與名稱顏色用 */
export function qClass(st: ItemStack | null | undefined): string {
  return `q${qualityOf(st)}`;
}

/** 名稱 HTML：依品質上色，精良以上附品質字 */
export function stackNameHtml(st: ItemStack): string {
  const def = ITEMS[st.id];
  const q = qualityOf(st);
  const tag = q > 0 ? `<span class="q-tag">${QUALITY_NAMES[q]}</span>` : '';
  return `<span class="q-name" style="color:${QUALITY_COLORS[q]}">${esc(def?.name ?? st.id)}</span>${tag}`;
}

/** 詞條清單（純文字，每條一行） */
export function affixLines(st: ItemStack): string[] {
  return (st.affixes ?? []).map((a) => describeAffix(a));
}

/** 詞條對哪些技能有效（看技能標籤；武器只列能用它的職業）；不分技能的詞條回傳空字串 */
export function affixTargets(st: ItemStack, a: AffixRoll): string {
  return affixTargetsText(a.k, ITEMS[st.id]?.heroes, a.elem);
}

/** 詞條清單 HTML（每條一行，藍字；技能類詞條下面附「有效：…」） */
export function affixHtml(st: ItemStack): string {
  const list = st.affixes ?? [];
  if (!list.length) return '';
  return `<div class="affix-list">${list.map((a) => {
    const t = affixTargets(st, a);
    return `<div>◆ ${esc(describeAffix(a))}${t ? `<div class="affix-for">　有效：${esc(t)}</div>` : ''}</div>`;
  }).join('')}</div>`;
}

/** 滑鼠提示（title 用的純文字）：名稱（品質）／基礎效果／詞條 */
export function stackTooltip(st: ItemStack, extra = ''): string {
  const def = ITEMS[st.id];
  if (!def) return '';
  const q = qualityOf(st);
  const lines = [`${def.name}（${QUALITY_NAMES[q]}${def.slot === 'weapon' ? '・武器' : ''}）`, describeItem(def)];
  for (const a of st.affixes ?? []) {
    const t = affixTargets(st, a);
    lines.push(`◆ ${describeAffix(a)}${t ? `（有效：${t}）` : ''}`);
  }
  if (extra) lines.push(extra);
  return lines.join('\n');
}
