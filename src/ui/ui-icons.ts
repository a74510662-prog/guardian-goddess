// 介面共用小圖示（2026-12-08：把 emoji 🔒 換成 UI-I01 現成的鎖頭圖，霓虹素材缺口盤點 B3／B4）

/** 主選單圖示（批次020 UI-I01＋倉庫 UI-I02，scripts/menu-icons.py 切格去背） */
export const MENU_ICON = (name: string): string => `${import.meta.env.BASE_URL}assets/shared/ui/menu/${name}.webp`;

/** 戰鬥指令圖示（批次026 UI-I03，scripts/batch026-027.py 切）：auto_hunt／guard／allocate／auto_skill */
export const CMD_ICON = (name: string): string => `${import.meta.env.BASE_URL}assets/shared/ui/cmd/${name}.webp`;

/** 行內小徽章（自動配點等）：跟著文字大小，樣式見 auto-skill.css .ui-cmd */
export function cmdIcon(name: string): string {
  return `<i class="ui-cmd" role="img" aria-hidden="true" style="background-image:url(${CMD_ICON(name)})"></i>`;
}

/** 行內鎖頭（取代 🔒）：跟著文字大小，樣式見 style.css .ui-lock */
export function lockIcon(): string {
  return `<i class="ui-lock" role="img" aria-label="鎖住" style="background-image:url(${MENU_ICON('lock')})"></i>`;
}
