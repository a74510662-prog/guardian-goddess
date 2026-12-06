# 產生物品圖示（原創替代圖）：python scripts/make-item-icons.py
import os

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets', 'shared', 'items')
os.makedirs(OUT, exist_ok=True)

BG = ('<defs><radialGradient id="bg" cx="50%" cy="40%" r="75%"><stop offset="0" stop-color="{c}"/>'
      '<stop offset="1" stop-color="#0c0a10"/></radialGradient></defs><rect width="128" height="128" fill="url(#bg)"/>')

ICONS = {
    'staffApprentice': ('#3a2a18', '<line x1="34" y1="112" x2="86" y2="30" stroke="#a8743a" stroke-width="9" stroke-linecap="round"/>'
                        '<circle cx="90" cy="26" r="12" fill="#c8d8ff" stroke="#1a1008" stroke-width="4"/>'),
    'staffRuby': ('#4a1418', '<line x1="32" y1="114" x2="84" y2="34" stroke="#8a5a2e" stroke-width="9" stroke-linecap="round"/>'
                  '<path d="M74 30 Q88 8 104 22" fill="none" stroke="#d8b25a" stroke-width="6"/>'
                  '<path d="M90 16 l14 14 -14 18 -14 -18z" fill="#ff3a4a" stroke="#4a0008" stroke-width="3"/><circle cx="88" cy="26" r="4" fill="#fff"/>'),
    'scepterLava': ('#5a2408', '<line x1="30" y1="114" x2="82" y2="38" stroke="#2a2228" stroke-width="10" stroke-linecap="round"/>'
                    '<circle cx="88" cy="34" r="22" fill="#ff6a10" opacity="0.35"/>'
                    '<path d="M70 36 L84 10 L100 22 L106 44 L84 50 Z" fill="#1c1418" stroke="#100808" stroke-width="3"/>'
                    '<path d="M80 22 L88 34 L82 44 M96 26 L94 38" stroke="#ff8a20" stroke-width="4" fill="none"/>'),
    'staffEternal': ('#6a4a10', '<line x1="30" y1="114" x2="82" y2="40" stroke="#f2e6c8" stroke-width="9" stroke-linecap="round"/>'
                     '<circle cx="86" cy="34" r="16" fill="none" stroke="#ffd860" stroke-width="5"/>'
                     '<path d="M86 6 Q100 24 94 36 Q86 48 78 36 Q72 24 86 6Z" fill="#ffb02e"/>'
                     '<path d="M86 18 Q92 28 88 36 Q84 40 80 34 Q80 26 86 18Z" fill="#fff6c0"/>'),
    # 騎士用劍（劍尖朝右上）
    'swordIron': ('#2a3040', '<path d="M40 88 L96 32 L100 28 L98 36 L44 92 Z" fill="#d8dee8" stroke="#1a1c24" stroke-width="4" stroke-linejoin="round"/>'
                  '<path d="M30 78 L50 98" stroke="#8a94a4" stroke-width="9" stroke-linecap="round"/>'
                  '<path d="M40 88 L22 106" stroke="#6a4424" stroke-width="9" stroke-linecap="round"/><circle cx="20" cy="108" r="6" fill="#8a94a4"/>'),
    'swordOak': ('#1e3a24', '<path d="M40 86 L94 30 L104 24 L100 36 L46 92 Z" fill="#e2e6ee" stroke="#1a1c24" stroke-width="4" stroke-linejoin="round"/>'
                 '<path d="M28 76 L52 100" stroke="#b08a3a" stroke-width="10" stroke-linecap="round"/>'
                 '<path d="M24 74 q-10 -8 -4 -16 q8 2 8 12z M54 104 q8 10 16 4 q-2 -8 -12 -8z" fill="#4a9a4a" stroke="#14301a" stroke-width="2"/>'
                 '<path d="M40 88 L22 106" stroke="#5a3a1c" stroke-width="9" stroke-linecap="round"/><circle cx="20" cy="108" r="6" fill="#b08a3a"/>'),
    'swordOath': ('#3a3010', '<path d="M38 86 L92 28 L106 20 L100 36 L46 94 Z" fill="#eef0f4" stroke="#1a1c24" stroke-width="4" stroke-linejoin="round"/>'
                  '<path d="M48 80 L92 32" stroke="#9aa4b4" stroke-width="3"/>'
                  '<path d="M24 72 L56 104" stroke="#e0b030" stroke-width="11" stroke-linecap="round"/><circle cx="40" cy="88" r="7" fill="#3ab0e0" stroke="#10303a" stroke-width="2"/>'
                  '<path d="M38 90 L20 108" stroke="#5a2a1c" stroke-width="9" stroke-linecap="round"/><circle cx="18" cy="110" r="7" fill="#e0b030"/>'),
    'swordHarvest': ('#5a4410', '<circle cx="72" cy="56" r="40" fill="#ffd860" opacity="0.18"/>'
                     '<path d="M36 86 L92 26 L110 16 L102 36 L46 96 Z" fill="#fff6dc" stroke="#3a2a08" stroke-width="4" stroke-linejoin="round"/>'
                     '<path d="M60 66 l6 -12 m4 4 l-10 4 M74 52 l6 -12 m4 4 l-10 4 M88 38 l6 -10 m3 3 l-9 4" stroke="#c89a20" stroke-width="3" fill="none"/>'
                     '<path d="M22 70 L58 106" stroke="#e0b030" stroke-width="12" stroke-linecap="round"/>'
                     '<path d="M36 92 L18 110" stroke="#3a6a2a" stroke-width="9" stroke-linecap="round"/><circle cx="16" cy="112" r="7" fill="#e0b030"/>'),
    'potionHeal': ('#4a0c18', '<path d="M54 20 h20 v18 q22 10 22 36 a32 32 0 0 1 -64 0 q0 -26 22 -36z" fill="#eaf4ff" stroke="#1a0808" stroke-width="4"/>'
                   '<path d="M34 76 a30 30 0 0 0 60 0 z" fill="#e0304a"/>'
                   '<rect x="50" y="12" width="28" height="12" rx="3" fill="#8a5a2e" stroke="#1a0808" stroke-width="3"/>'
                   '<circle cx="52" cy="64" r="6" fill="#fff" opacity="0.7"/>'),
    'potionGreater': ('#5a0c20', '<path d="M54 20 h20 v18 q22 10 22 36 a32 32 0 0 1 -64 0 q0 -26 22 -36z" fill="#eaf4ff" stroke="#1a0808" stroke-width="4"/>'
                   '<path d="M34 76 a30 30 0 0 0 60 0 z" fill="#ff2050"/>'
                   '<rect x="50" y="12" width="28" height="12" rx="3" fill="#8a5a2e" stroke="#1a0808" stroke-width="3"/>'
                   '<circle cx="52" cy="64" r="6" fill="#fff" opacity="0.7"/>'
                   '<path d="M92 22 v16 M84 30 h16" stroke="#ffd860" stroke-width="6" stroke-linecap="round"/>'),
    'elixirHaste': ('#0c3448', '<path d="M54 20 h20 v18 q22 10 22 36 a32 32 0 0 1 -64 0 q0 -26 22 -36z" fill="#eaf4ff" stroke="#1a0808" stroke-width="4"/>'
                   '<path d="M34 76 a30 30 0 0 0 60 0 z" fill="#5ad0ff"/>'
                   '<rect x="50" y="12" width="28" height="12" rx="3" fill="#8a5a2e" stroke="#1a0808" stroke-width="3"/>'
                   '<circle cx="52" cy="64" r="6" fill="#fff" opacity="0.7"/>'
                   '<path d="M8 50 q12 -8 22 0 M6 66 q12 -8 24 0 M98 50 q12 -8 22 0" stroke="#c8f4ff" stroke-width="4" fill="none" stroke-linecap="round"/>'),
    'elixirFury': ('#4a1408', '<path d="M54 20 h20 v18 q22 10 22 36 a32 32 0 0 1 -64 0 q0 -26 22 -36z" fill="#eaf4ff" stroke="#1a0808" stroke-width="4"/>'
                   '<path d="M34 76 a30 30 0 0 0 60 0 z" fill="#ff7a1a"/>'
                   '<rect x="50" y="12" width="28" height="12" rx="3" fill="#8a5a2e" stroke="#1a0808" stroke-width="3"/>'
                   '<circle cx="52" cy="64" r="6" fill="#fff" opacity="0.7"/>'
                   '<path d="M64 84 q-12 -10 -4 -22 q2 8 8 8 q-2 -10 6 -16 q0 12 6 18 q4 8 -2 12 z" fill="#ffe070" stroke="#5a1408" stroke-width="2"/>'),
    'ringGuard': ('#1c2a3a', '<circle cx="64" cy="76" r="30" fill="none" stroke="#c8ccd8" stroke-width="12"/>'
                  '<path d="M64 18 l20 8 v14 q0 14 -20 22 q-20 -8 -20 -22 v-14z" fill="#3a6aaa" stroke="#0a1420" stroke-width="3"/>'
                  '<path d="M64 26 v28 M52 38 h24" stroke="#ffd860" stroke-width="4"/>'),
    'ringSwift': ('#143a3a', '<circle cx="64" cy="76" r="30" fill="none" stroke="#dfe6ee" stroke-width="10"/>'
                  '<path d="M52 50 q-6 -30 26 -38 q-4 24 -26 38z" fill="#9af0d8" stroke="#0a2a24" stroke-width="3"/>'
                  '<path d="M54 46 L72 18" stroke="#0a2a24" stroke-width="2"/>'
                  '<path d="M96 60 q12 -6 22 0 M100 76 q10 -6 18 0" stroke="#c8f4ff" stroke-width="4" fill="none" stroke-linecap="round"/>'),
    'bootsWind': ('#14384a', '<path d="M40 22 h30 l-4 50 30 16 q14 8 12 20 H30 l6 -24z" fill="#8a5a2e" stroke="#1a1008" stroke-width="4" stroke-linejoin="round"/>'
                  '<path d="M30 108 H110" stroke="#d8b25a" stroke-width="6"/>'
                  '<path d="M84 40 q14 -10 26 -2 M82 54 q16 -8 30 0 M18 50 q10 -6 18 0" stroke="#a8f0ff" stroke-width="4" fill="none" stroke-linecap="round"/>'),
    'amuletGuard': ('#1a2a4a', '<path d="M30 14 Q64 60 98 14" fill="none" stroke="#d8b25a" stroke-width="4"/>'
                    '<path d="M64 46 l28 12 -4 30 q-8 18 -24 26 q-16 -8 -24 -26 l-4 -30z" fill="#c8ccd8" stroke="#1a1418" stroke-width="4" stroke-linejoin="round"/>'
                    '<path d="M64 60 v40 M48 76 h32" stroke="#ffd860" stroke-width="6"/>'),
    'ringPower': ('#4a1a0a', '<circle cx="64" cy="76" r="30" fill="none" stroke="#e0b030" stroke-width="12"/>'
                  '<path d="M50 30 l14 -14 14 14 -14 20z" fill="#ff5a2a" stroke="#1a1008" stroke-width="3"/>'
                  '<rect x="56" y="40" width="16" height="10" fill="#e0b030" stroke="#1a1008" stroke-width="3"/>'),
    'necklaceRegen': ('#0c3a20', '<path d="M22 16 Q64 84 106 16" fill="none" stroke="#c8ccd8" stroke-width="4" stroke-dasharray="6 4"/>'
                      '<circle cx="64" cy="80" r="30" fill="#3ad870" opacity="0.25"/>'
                      '<circle cx="64" cy="80" r="22" fill="#3ad870" stroke="#0a2a14" stroke-width="4"/>'
                      '<path d="M64 68 v24 M52 80 h24" stroke="#eaffea" stroke-width="6"/>'),
    'hourglass': ('#3a2a4a', '<path d="M36 16 H92 M36 112 H92" stroke="#d8b25a" stroke-width="8" stroke-linecap="round"/>'
                  '<path d="M42 20 Q42 52 64 64 Q42 76 42 108 H86 Q86 76 64 64 Q86 52 86 20 Z" fill="#dfe8f8" stroke="#1a1418" stroke-width="4"/>'
                  '<path d="M50 36 H78 Q72 52 64 58 Q56 52 50 36Z M50 104 Q54 88 64 82 Q74 88 78 104Z" fill="#f2c25a"/>'),
    # 防具
    'armorLeather': ('#3a2a18', '<path d="M34 24 L50 16 Q64 28 78 16 L94 24 L106 52 L92 58 L90 110 H38 L36 58 L22 52 Z" fill="#8a5a2e" stroke="#1a1008" stroke-width="4" stroke-linejoin="round"/>'
                     '<path d="M50 40 H78 M48 64 H80 M48 86 H80" stroke="#5a3a1c" stroke-width="4"/>'),
    'armorChain': ('#2a3440', '<path d="M34 24 L50 16 Q64 28 78 16 L94 24 L106 52 L92 58 L90 110 H38 L36 58 L22 52 Z" fill="#9aa4b0" stroke="#1a1c20" stroke-width="4" stroke-linejoin="round"/>'
                   '<g fill="none" stroke="#5a6470" stroke-width="2"><circle cx="54" cy="46" r="5"/><circle cx="66" cy="46" r="5"/><circle cx="78" cy="46" r="5"/>'
                   '<circle cx="48" cy="62" r="5"/><circle cx="60" cy="62" r="5"/><circle cx="72" cy="62" r="5"/><circle cx="84" cy="62" r="5"/>'
                   '<circle cx="54" cy="78" r="5"/><circle cx="66" cy="78" r="5"/><circle cx="78" cy="78" r="5"/><circle cx="60" cy="94" r="5"/><circle cx="72" cy="94" r="5"/></g>'),
    'armorPlate': ('#3a3a4a', '<path d="M30 30 Q44 14 64 22 Q84 14 98 30 L102 60 Q96 100 64 114 Q32 100 26 60 Z" fill="#c8d0dc" stroke="#1a1c24" stroke-width="4"/>'
                   '<path d="M64 26 V110" stroke="#8a94a4" stroke-width="4"/><path d="M40 52 H88" stroke="#e0b030" stroke-width="6"/>'
                   '<path d="M64 40 l6 12 -6 12 -6 -12z" fill="#e0b030"/>'),
    'cloakGuardian': ('#1a3a2a', '<path d="M44 18 H84 L104 112 Q64 100 24 112 Z" fill="#2a6a4a" stroke="#0a1a10" stroke-width="4" stroke-linejoin="round"/>'
                      '<path d="M44 18 Q64 36 84 18" fill="none" stroke="#e0b030" stroke-width="5"/><circle cx="64" cy="30" r="7" fill="#ffd860" stroke="#6a4a10" stroke-width="3"/>'
                      '<path d="M40 70 Q64 82 88 70" stroke="#5aaa7a" stroke-width="3" fill="none"/>'),
    'shieldBuckler': ('#2a2a4a', '<circle cx="64" cy="64" r="44" fill="#8a5a2e" stroke="#1a1008" stroke-width="5"/>'
                      '<circle cx="64" cy="64" r="36" fill="none" stroke="#c8ccd8" stroke-width="6"/>'
                      '<circle cx="64" cy="64" r="12" fill="#c8ccd8" stroke="#1a1418" stroke-width="3"/>'),
    # 女神服務
    'svcRepair': ('#4a3a10', '<path d="M64 14 l34 14 v30 q0 34 -34 52 q-34 -18 -34 -52 v-30z" fill="#f2efe8" stroke="#6e6a80" stroke-width="4"/>'
                  '<path d="M64 40 v44 M42 62 h44" stroke="#3ad870" stroke-width="10" stroke-linecap="round"/>'),
    'svcBless': ('#5a4a10', '<circle cx="64" cy="64" r="40" fill="#ffd860" opacity="0.25"/>'
                 '<path d="M64 12 L74 52 L114 64 L74 76 L64 116 L54 76 L14 64 L54 52 Z" fill="#fff4c0" stroke="#c89a20" stroke-width="3"/>'
                 '<circle cx="64" cy="64" r="12" fill="#fff"/>'),
    # 2026-12-06 祭司：聖杖（替代圖）
    'rodPrayer': ('#3a3420', '<line x1="34" y1="112" x2="84" y2="32" stroke="#c8b48a" stroke-width="8" stroke-linecap="round"/>'
                  '<circle cx="88" cy="28" r="11" fill="none" stroke="#f2d27a" stroke-width="5"/>'),
    'rodSilver': ('#2e3440', '<line x1="32" y1="114" x2="84" y2="34" stroke="#d8dce6" stroke-width="9" stroke-linecap="round"/>'
                  '<circle cx="88" cy="28" r="14" fill="none" stroke="#e8ecf4" stroke-width="5"/><circle cx="88" cy="28" r="5" fill="#bfe0ff"/>'),
    'rodDawn': ('#5a4410', '<line x1="30" y1="114" x2="82" y2="38" stroke="#f0e2c0" stroke-width="9" stroke-linecap="round"/>'
                '<circle cx="88" cy="30" r="20" fill="#ffd060" opacity="0.35"/>'
                '<path d="M88 10 L93 25 L108 30 L93 35 L88 50 L83 35 L68 30 L83 25Z" fill="#fff4c0" stroke="#b88a20" stroke-width="3"/>'),
    'rodCathedral': ('#6a5014', '<line x1="30" y1="114" x2="80" y2="40" stroke="#fbf6e6" stroke-width="10" stroke-linecap="round"/>'
                     '<circle cx="88" cy="30" r="24" fill="#fff0a0" opacity="0.4"/>'
                     '<path d="M70 30 Q88 2 106 30 Q88 54 70 30Z" fill="none" stroke="#ffd040" stroke-width="5"/>'
                     '<path d="M88 16 L91 27 L102 30 L91 33 L88 44 L85 33 L74 30 L85 27Z" fill="#ffffff"/>'),
    # 2026-12-04 弓箭手：弓（替代圖）與元素石（替代圖，GPT 圖交來後換掉）
    'bowHunter': ('#2a2414', '<path d="M40 16 Q100 64 40 112" fill="none" stroke="#9a6a34" stroke-width="8" stroke-linecap="round"/><line x1="40" y1="16" x2="40" y2="112" stroke="#e8e0c8" stroke-width="2"/>'),
    'bowLong': ('#24301a', '<path d="M36 8 Q108 64 36 120" fill="none" stroke="#7a4a24" stroke-width="9" stroke-linecap="round"/><line x1="36" y1="8" x2="36" y2="120" stroke="#e8e0c8" stroke-width="2"/><circle cx="70" cy="64" r="5" fill="#c89a40"/>'),
    'bowComposite': ('#3a2414', '<path d="M38 10 Q60 30 64 50 Q96 64 64 78 Q60 98 38 118" fill="none" stroke="#c8a060" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><line x1="38" y1="10" x2="38" y2="118" stroke="#f0e8d0" stroke-width="2"/>'),
    'bowWindsong': ('#14363a', '<path d="M30 24 Q74 34 90 64 Q74 94 30 104" fill="none" stroke="#7ae0d8" stroke-width="4" opacity="0.5"/><path d="M38 8 Q110 64 38 120" fill="none" stroke="#e8f4f0" stroke-width="9" stroke-linecap="round"/><line x1="38" y1="8" x2="38" y2="120" stroke="#9af0e8" stroke-width="2"/>'),
    'stoneFire': ('#5a1a08', '<circle cx="64" cy="66" r="34" fill="#ff6a10" opacity="0.35"/><path d="M64 26 L92 50 L84 92 L44 92 L36 50 Z" fill="#e8401a" stroke="#ffd060" stroke-width="4" stroke-linejoin="round"/><path d="M58 44 L66 58 L56 72" stroke="#ffe8a0" stroke-width="5" fill="none" stroke-linecap="round"/>'),
    'stoneIce': ('#0a2a4a', '<circle cx="64" cy="66" r="34" fill="#7ad8ff" opacity="0.3"/><path d="M64 26 L92 50 L84 92 L44 92 L36 50 Z" fill="#6ac8f0" stroke="#e8faff" stroke-width="4" stroke-linejoin="round"/><path d="M50 50 L64 40 L78 50 M64 40 V82" stroke="#ffffff" stroke-width="4" fill="none" stroke-linecap="round"/>'),
}

for key, (color, body) in ICONS.items():
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">'
           f'<!-- 物品圖示（原創替代圖） -->{BG.format(c=color)}{body}</svg>\n')
    with open(os.path.join(OUT, f'{key}.svg'), 'w', encoding='utf-8') as f:
        f.write(svg)
print(f'{len(ICONS)} icons')
