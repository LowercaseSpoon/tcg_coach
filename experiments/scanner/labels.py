"""True cards in each test photo, labelled by eye before running the scanner. Reading order, left to right."""
S = lambda s: [f'SV2a-{int(x):03d}' for x in s.split()]
E = lambda st, s: [f'{st}-{int(x):03d}' for x in s.split()]

# Exact printing known.
EXACT = {
    'ja_151_grid1': S('71 163 141 1 11 13 86  52 62 49 142 164 114 90  47 36 105 82 90 156 32  37 160 67 115 28 66 114'),
    'ja_151_grid2': S('97 91 183 130 10 92 41  31 117 174 136 61 1 39  159 18 113 157 23 77 72  103 161 9 11 129 58 69'),
    'ja_151_grid3': S('131 42 101 144 126 137 104  51 57 132 108 63 84 155  64 152 189 177 83 92 1  53 89 85 43 133 69 54'),
    'ja_151_grid4': S('82 55 149 124 17 21 7  87 140 34 84 14 16 155  28 143 139 106 4 13 60  93 37 146 30 116 74 107'),
    'ja_151_grid5': S('5 99 110 32 120 125 96  73 127 158 40 118 23 58  33 119 150 14 102 100 60  30 148 26 5 108 4 52'),
    'ja_151_hits': S('209 145 183 171 167  25 133 149 144 134'),
    'ja_five': S('209 189 183 1 50'),
    'ja_bulbasaur': S('1'), 'ja_switch_gold': S('209'),
    'ja_pair1': S('1 25'), 'ja_pair2': S('1 25'), 'ja_pair3': S('1 25'),
    'ja_clutter1': S('198 179 171 178 151 150 144 145'),
    'ja_clutter2': S('209 9 124 38 173 25 169 181 146'),
    'ja_clutter3': S('209 173 183 166 6 148 40'),
    'en_obsidian_grid': E('sv03', '123 124 134 42 217 214 215 208 206 226'),
    'en_obsidian_charizard': E('sv03', '215'),
    'en_paldea_grid': E('sv02', '99 61 27 37 153 93 244 250 210 227 207 260 256'),
    'en_paldea_hand': E('sv02', '256'),  # only the card held up; the rest are partly hidden
    'en_ceruledge': E('sv08', '36'), 'en_blender': E('sv08', '164'), 'en_sylveon': E('sv08', '86'),
    'en_vibrava': E('sv08', '206'), 'en_tatsugiri_fullart': E('sv08', '226'), 'en_tatsugiri': E('sv08', '142'),
}
# Name known, printing not checked. Old Japanese cards have no reference image, so they are left out.
NAMES = {
    'old_white_overlap': 'Servine|Tepig|Dewott|Reshiram',
    'old_wood_angled': 'Gyarados|Ponyta|Vulpix|Entei|Lotad|Shinx|Mudkip ☆|Treecko ☆',
    'old_sealeo': 'Sealeo', 'old_wood_three': 'Luxury Ball|Bidoof|Alakazam E4',
    'old_binder': 'Magnemite|Magneton|Voltorb|Electrode|Electabuzz|Raichu|Diglett|Dugtrio|Flareon|Flareon',
    'old_red_cloth': 'Bronzor|Pikachu|Grass Energy|Unown ?|Seedot|Starmie|Fire Energy|Mareep|Electrode|Spinarak|Lightning Energy|Duskull',
    'old_water_pile': 'Psyduck|Squirtle|Magikarp|Shellder', 'old_grass_pile': 'Weepinbell|Metapod|Tangela',
    'old_hand_sleeve': 'Chandelure', 'old_promos2': 'Mew|Mewtwo|Electabuzz|Dragonite',
}
NAMES = {k: v.split('|') for k, v in NAMES.items()}
GROUPS = {'Japanese grids': [f'ja_151_grid{i}' for i in range(1, 6)], 'Single cards, pairs and fives': ['ja_151_hits', 'ja_five', 'ja_bulbasaur', 'ja_switch_gold', 'ja_pair1', 'ja_pair2', 'ja_pair3', 'en_ceruledge', 'en_blender', 'en_sylveon', 'en_vibrava', 'en_tatsugiri_fullart', 'en_tatsugiri'],
          'English grids': ['en_obsidian_grid', 'en_paldea_grid'], 'Held in hand': ['en_obsidian_charizard', 'en_paldea_hand'], 'Cluttered table, overlapping': ['ja_clutter1', 'ja_clutter2', 'ja_clutter3']}
