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
    'potionHeal': ('#4a0c18', '<path d="M54 20 h20 v18 q22 10 22 36 a32 32 0 0 1 -64 0 q0 -26 22 -36z" fill="#eaf4ff" stroke="#1a0808" stroke-width="4"/>'
                   '<path d="M34 76 a30 30 0 0 0 60 0 z" fill="#e0304a"/>'
                   '<rect x="50" y="12" width="28" height="12" rx="3" fill="#8a5a2e" stroke="#1a0808" stroke-width="3"/>'
                   '<circle cx="52" cy="64" r="6" fill="#fff" opacity="0.7"/>'),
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
}

for key, (color, body) in ICONS.items():
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">'
           f'<!-- 物品圖示（原創替代圖） -->{BG.format(c=color)}{body}</svg>\n')
    with open(os.path.join(OUT, f'{key}.svg'), 'w', encoding='utf-8') as f:
        f.write(svg)
print(f'{len(ICONS)} icons')
