// Pixel artwork for the war room: team helmets, the stadium scene and the play that runs in it.
// Everything is drawn here from small character maps. No team logos or other games' artwork.
// Use from the page: PX.helmet('CLE') gives an <img>; add true to face it left. PX.scene(team, opponent) sets the header.
const PX = (() => {
  // team: helmet, stripe, jersey, pants
  const C = {
    ARI: ['#f4f4f4', '#97233f', '#97233f', '#f4f4f4'],
    ATL: ['#1c1c22', '#c8102e', '#c8102e', '#f4f4f4'],
    BAL: ['#2a1a6e', '#c9a227', '#3a2590', '#f4f4f4'],
    BUF: ['#f4f4f4', '#c8102e', '#1450b4', '#f4f4f4'],
    CAR: ['#a9b4bc', '#0a8fd0', '#0a8fd0', '#c3ccd2'],
    CHI: ['#14213d', '#e2571e', '#1a2c54', '#f4f4f4'],
    CIN: ['#f2611c', '#1c1c22', '#f2611c', '#f4f4f4'],
    CLE: ['#f05a14', '#4a2412', '#5a2c14', '#f4f4f4'],
    DAL: ['#b4bec6', '#12336e', '#143f8a', '#c3ccd2'],
    DEN: ['#12295c', '#f2611c', '#f2611c', '#f4f4f4'],
    DET: ['#a9b4bc', '#0b77b8', '#0b77b8', '#c3ccd2'],
    GB: ['#f7b51c', '#1e5638', '#1e5638', '#f7b51c'],
    HOU: ['#0c2340', '#c8102e', '#14305a', '#f4f4f4'],
    IND: ['#f4f4f4', '#14469a', '#14469a', '#f4f4f4'],
    JAX: ['#1c1c22', '#c9a227', '#00778a', '#f4f4f4'],
    KC: ['#d81e34', '#f7b51c', '#d81e34', '#f4f4f4'],
    LAC: ['#f4f4f4', '#f7c01c', '#1a86d0', '#f7c01c'],
    LAR: ['#1240a0', '#f7c01c', '#1240a0', '#f7c01c'],
    LV: ['#b4bec6', '#1c1c22', '#1c1c22', '#b4bec6'],
    MIA: ['#f4f4f4', '#f26a21', '#00939c', '#f4f4f4'],
    MIN: ['#4f2a86', '#f7c01c', '#4f2a86', '#f4f4f4'],
    NE: ['#b4bec6', '#c8102e', '#12295c', '#b4bec6'],
    NO: ['#cdb57c', '#1c1c22', '#1c1c22', '#cdb57c'],
    NYG: ['#173a94', '#c8102e', '#173a94', '#f4f4f4'],
    NYJ: ['#14603c', '#f4f4f4', '#14603c', '#f4f4f4'],
    PHI: ['#0c5a5c', '#b4bec6', '#0c5a5c', '#f4f4f4'],
    PIT: ['#1c1c22', '#f7b51c', '#1c1c22', '#f7b51c'],
    SEA: ['#12295c', '#69be28', '#1a3a70', '#12295c'],
    SF: ['#c9a56a', '#b01822', '#b01822', '#c9a56a'],
    TB: ['#8a7a6c', '#c8102e', '#c8102e', '#8a7a6c'],
    TEN: ['#f4f4f4', '#4b92db', '#4b92db', '#f4f4f4'],
    WAS: ['#6a1420', '#f7b51c', '#6a1420', '#f7b51c'],
    prospect: ['#a8622c', '#d9a066', '#8a4a22', '#e8d5b0'],
  };
  // face mask colour, stripe style and the stripe's middle colour, so white helmets don't all look alike
  const GREY = '#c9ced8',
    DARK = '#3a3d4c',
    TRIM = {
      ARI: [DARK, 0],
      ATL: [DARK, 1],
      BAL: [DARK, 1],
      BUF: ['#2f62c4', 2, '#1450b4'],
      CAR: [DARK, 2, '#1c1c22'],
      CHI: ['#e2571e', 0],
      CIN: [DARK, 1],
      CLE: ['#f4f4f4', 2, '#f4f4f4'],
      DAL: [GREY, 2, '#f4f4f4'],
      DEN: ['#f4f4f4', 1],
      DET: ['#0b77b8', 2, '#f4f4f4'],
      GB: ['#2c7a50', 2, '#f4f4f4'],
      HOU: ['#c8102e', 0],
      IND: [GREY, 1],
      JAX: ['#c9a227', 0],
      KC: ['#f4f4f4', 1],
      LAC: ['#f7c01c', 1],
      LAR: ['#f7c01c', 1],
      LV: [GREY, 1],
      MIA: ['#00939c', 2, '#00939c'],
      MIN: ['#f4f4f4', 1],
      NE: ['#c8102e', 2, '#f4f4f4'],
      NO: [DARK, 1],
      NYG: ['#f4f4f4', 1],
      NYJ: [DARK, 1],
      PHI: [DARK, 0],
      PIT: [DARK, 1],
      SEA: ['#69be28', 1],
      SF: [GREY, 2, '#f4f4f4'],
      TB: [DARK, 1],
      TEN: ['#4b92db', 2, '#c8102e'],
      WAS: ['#f7b51c', 1],
    },
    trim = (t) => TRIM[t] || [GREY, 1];
  C.LA = C.LAR;
  TRIM.LA = TRIM.LAR;
  TRIM.WSH = TRIM.WAS;
  TRIM.JAC = TRIM.JAX;
  TRIM.OAK = TRIM.LV;
  C.WSH = C.WAS;
  C.JAC = C.JAX;
  C.OAK = C.LV;
  const of = (t) => C[t] || C.prospect,
    K = '#10121c',
    SKIN = ['#8d5524', '#c68642', '#5c3a1e', '#e0ac69'];
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)),
    mix = (a, b, k) => {
      const x = rgb(a),
        y = rgb(b);
      return (
        '#' +
        x
          .map((v, i) =>
            Math.round(v + (y[i] - v) * k)
              .toString(16)
              .padStart(2, '0'),
          )
          .join('')
      );
    };
  const lum = (h) => {
    const [r, g, b] = rgb(h).map((v) => ((v /= 255) <= 0.04 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const canvas = (w, h) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  };
  function stamp(g, rows, pal, x, y, flip) {
    x = Math.round(x);
    y = Math.round(y);
    rows.forEach((r, j) => {
      for (let i = 0; i < r.length; i++) {
        const f = pal[r[i]];
        if (f) {
          g.fillStyle = f;
          g.fillRect(flip ? x + r.length - 1 - i : x + i, y + j, 1, 1);
        }
      }
    });
  }
  // ---- helmet ----
  // S and M are the stripe over the top, e the ear hole
  const HELM = [
    '.....KKKKKKKK.......',
    '...KKSSSSSSSSKK.....',
    '..KSSMMMMMMMMSSK....',
    '.KRRRRRRRRRRRRRRK...',
    '.KLHHHHHHHHHHHHHK...',
    'KLLHHHHHHHHHKKKKKK..',
    'KLHHHHHHHHHKDDDDDK..',
    'KHHHHHHHHHHKDDDDDKKK',
    'KHHHHHeeHHHKDDDDGGGK',
    'KHHHHeddeHHKKDDDKKGK',
    'KdHHHeddeHHHKGGGGGGK',
    'KddHHHeeHHHHKKDDKKGK',
    '.KdddHHHHHHHKGGGGGK.',
    '.KKdddddddHHKKKKKK..',
    '...KKKKKKKKKK.......',
  ];
  const cache = {};
  function helmetURL(t, flip) {
    const k = t + (flip ? '<' : '');
    if (cache[k]) return cache[k];
    const [h, s] = of(t),
      [mask, stripe, mid] = trim(t),
      c = canvas(20, 15);
    stamp(
      c.getContext('2d'),
      HELM,
      {
        K,
        H: h,
        L: mix(h, '#ffffff', 0.45),
        d: mix(h, '#000000', 0.3),
        e: mix(h, '#000000', 0.5),
        S: stripe ? s : mix(h, '#ffffff', 0.12),
        M: stripe === 2 ? mid : stripe ? s : mix(h, '#ffffff', 0.12),
        R: stripe === 2 ? s : h, // the wider three-part stripe reaches a row lower
        D: '#2a2c3a',
        G: mask,
      },
      0,
      0,
      flip,
    );
    return (cache[k] = c.toDataURL());
  }
  const helmet = (t, flip, cls = '') =>
    `<img class="helm ${cls}" src="${helmetURL(t, flip)}" alt="" width="40" height="30">`;
  // ---- players ----
  // Bodies are 16 wide and 19 tall. The nine figures 1 to 9 are the number on the shirt, a 3 by 3 grid.
  const HEAD = [
    '.....KKKKKK.....',
    '....KSSSSSSK....',
    '....KLHHHHKK....',
    '....KHHHHKFFKG..',
    '....KHeHHKFEGG..',
    '....KdHHHKGGGG..',
    '.....KddKKFKG...',
  ];
  const ARMS = {
    stand: [
      '...KKJJJJJJKK...',
      '..KJJJ123JJJjK..',
      '..KJJJ456JJJjK..',
      '..KAKJ789JJKAK..',
      '..KAKJJJJJjKAK..',
      '...KKPPPPPPKK...',
    ],
    run: [
      '...KKJJJJJJKK...',
      '..KJJJ123JJJjK..',
      '.KAJJJ456JJKAAK.',
      '.KAKJJ789JjKKAK.',
      '..KKJJJJJJjK.K..',
      '...KPPPPPPPK....',
    ],
    block: [
      '...KKJJJJJJKK...',
      '..KJJJ123JJJKKKK',
      '..KJJJ456JJJJAAK',
      '..KJJJ789JJKKKKK',
      '...KJJJJJJjK....',
      '...KPPPPPPPK....',
    ],
    cock: [
      '.KKKKJJJJJJKK...',
      'KAAJJJ123JJJjK..',
      '.KKJJJ456JJKAAK.',
      '...KJJ789JjKKK..',
      '...KJJJJJJjK....',
      '...KPPPPPPPK....',
    ],
    carry: [
      '...KKJJJJJJKK...',
      '..KJJJ123JJJjK..',
      '.KAJJJ456JKBBK..',
      '.KAKJJ789KBWWBK.',
      '..KKJJJJJAABBK..',
      '...KPPPPPPPKK...',
    ],
  };
  const LEGS = {
    stand: [
      '...KPPPPPPpK....',
      '...KPPKKPPpK....',
      '...KPPK.KPpK....',
      '...KCCK.KCCK....',
      '...KCCK.KCCK....',
      '...KTTTKKTTTK...',
    ],
    a: [
      '...KPPPPPPpK....',
      '..KPPPKKPPPpK...',
      '.KPPK...KPPpK...',
      '.KCCK....KCCK...',
      'KTCK......KCK...',
      'KTK.......KTTK..',
    ],
    b: [
      '...KPPPPPPpK....',
      '....KPPPPpK.....',
      '....KPPKPpK.....',
      '....KCCKKCCK....',
      '.....KCCKTTK....',
      '.....KTTTK......',
    ],
  };
  // a lineman bent over with one hand on the grass
  const DOWN = [
    '................',
    '................',
    '................',
    '................',
    '.......KKKKKK...',
    '......KSSSSSSK..',
    '..KKKKKLHHHHKK..',
    '.KJJJJKHHHHKFFKG',
    'KJJJJJKHeHHKFEGG',
    'KPJJJJKdHHHKGGGG',
    'KPPJJJJKddKKFKG.',
    'KPPPJJJJKKJjK...',
    'KPPPPKKKKKJjK...',
    'KPPPPK...KAK....',
    '.KPPpK...KAK....',
    '.KCCCK...KAK....',
    '.KCCK....KAK....',
    '.KCCK....KAK....',
    '.KTTTK...KKK....',
  ];
  const SHIRT = ['110010111', '111001001', '101111001', '111011111']; // 1, 7, 4 and 8, near enough
  // the far side of the shirt and trousers is a shade darker
  const shaded = (rows) => rows.map((r) => r.replace(/J(?=[^J]*$)/, 'j').replace(/P(?=[^P]*$)/, 'p'));
  const UP = [
    [0, -7],
    [12, -7],
  ]; // raised arms when celebrating
  function player(g, t, away, skin, arm, leg, x, y, flip, up) {
    const [h, s, j, p] = of(t),
      J = away ? '#eef0f4' : j;
    const pal = {
      K,
      H: h,
      L: mix(h, '#ffffff', 0.45),
      d: mix(h, '#000000', 0.3),
      S: s,
      F: SKIN[skin],
      E: K,
      e: mix(h, '#000000', 0.4),
      G: trim(t)[0],
      J,
      N: away ? j : lum(j) > 0.45 ? K : '#ffffff',
      A: SKIN[skin],
      P: p,
      j: mix(J, '#10121c', 0.24),
      p: mix(p, '#10121c', 0.2),
      C: s,
      T: K,
      B: '#8a4a22',
      W: '#ffffff',
    };
    // mirrored back when the player faces left, so the number still reads
    [...SHIRT[skin]].forEach(
      (on, i) => (pal[flip ? 3 * ((i / 3) | 0) + 3 - (i % 3) : i + 1] = on === '1' ? pal.N : J),
    );
    x = Math.round(x);
    y = Math.round(y);
    g.fillStyle = 'rgba(0,0,0,.28)';
    g.fillRect(x + 2, y + 18, 11, 2);
    stamp(
      g,
      arm === 'down' ? shaded(DOWN) : [...HEAD, ...shaded([...ARMS[arm], ...LEGS[leg]])],
      pal,
      x,
      y,
      flip,
    );
    if (up)
      for (const [dx, dy] of UP) {
        g.fillStyle = K;
        g.fillRect(x + dx + 1, y + dy + 8, 4, 11);
        g.fillStyle = SKIN[skin];
        g.fillRect(x + dx + 2, y + dy + 9, 2, 5);
        g.fillStyle = J;
        g.fillRect(x + dx + 2, y + dy + 14, 2, 4);
      }
  }
  const BALL = ['..KKK..', '.KBBBK.', 'KBWWWBK', '.KBBBK.', '..KKK..'];
  const ball = (g, x, y) => stamp(g, BALL, { K, B: '#a8562a', W: '#fff' }, x, y);
  // ---- stadium ----
  const rnd = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
  const FIELD = 60,
    box = document.getElementById('hero'),
    caption = document.querySelector('#run-play span'),
    board = document.querySelector('#hero .score'),
    cv = document.getElementById('scene'),
    ctx = cv.getContext('2d', { willReadFrequently: true });
  let W = 0,
    H = 0,
    A = 'CLE',
    B = 'PIT',
    key = '',
    back = [],
    t = 0,
    timer = 0,
    lane = 0;
  const still = matchMedia('(prefers-reduced-motion:reduce)'),
    dusk = matchMedia('(prefers-color-scheme:dark)');
  const night = () => {
    const d = document.documentElement.dataset.theme;
    return d ? d === 'dark' : dusk.matches;
  };
  const DIGITS = {
    0: ['111', '101', '101', '101', '111'],
    1: ['010', '110', '010', '010', '111'],
    2: ['111', '001', '111', '100', '111'],
    3: ['111', '001', '011', '001', '111'],
    4: ['101', '101', '111', '001', '001'],
    5: ['111', '100', '111', '001', '111'],
  };
  // Two flat colours meet in a checkerboard instead of a smooth fade.
  function dither(g, x, y, w, rows, colour) {
    g.fillStyle = colour;
    for (let j = 0; j < rows; j++)
      for (let i = (j & 1) + (j > rows / 2 ? 2 : 0); i < w; i += j > rows / 2 ? 4 : 2)
        g.fillRect(x + i, y + j, 1, 1);
  }
  function cloud(g, x, y, w, n) {
    const [top, body, low] = n ? ['#3b3f7c', '#30346c', '#282b5c'] : ['#ffffff', '#eef8ff', '#c4e4f8'];
    const third = Math.round(w / 3);
    g.fillStyle = body;
    g.fillRect(x, y + 5, w, 4);
    g.fillRect(x + 3, y + 3, w - 7, 3);
    g.fillStyle = top;
    g.fillRect(x + third, y, third, 4);
    g.fillRect(x + 4, y + 2, third, 3);
    g.fillRect(x + third * 2 - 1, y + 2, third - 4, 2);
    g.fillStyle = low;
    g.fillRect(x + 2, y + 8, w - 5, 1);
    g.fillRect(x + third, y + 7, third, 1);
  }
  // Rows of buildings behind the stands, hazier the further back they are.
  function skyline(g, base, r, n) {
    for (const [far, colour, lit] of n
      ? [
          [1, '#232757', '#5a5590'],
          [0, '#171a3f', '#f2cf73'],
        ]
      : [
          [1, '#a3d2ef', '#b9def4'],
          [0, '#7fb5d9', '#a6d0ea'],
        ])
      for (let x = -4; x < W;) {
        const w = 7 + ((r() * 9) | 0),
          h = (far ? 9 : 4) + ((r() * r() * 17) | 0);
        g.fillStyle = colour;
        g.fillRect(x, base - h, w, h + 2);
        if (r() < 0.25) g.fillRect(x + (w >> 1), base - h - 4, 1, 4);
        g.fillStyle = lit;
        for (let j = base - h + 2; j < base - 1; j += 3)
          for (let i = 2; i < w - 1; i += 2) if (r() < (n ? 0.3 : 0.45)) g.fillRect(x + i, j, 1, 1);
        x += w + ((r() * 3) | 0);
      }
  }
  // One deck of fans. Rows get darker towards the back, and aisles split them into sections.
  function fans(g, y0, y1, r, jump, dim, depth) {
    const [, s, j] = of(A),
      o = of(B),
      rows = Math.max(1, Math.floor((y1 - y0) / 6));
    g.fillStyle = dim('#3b4260');
    g.fillRect(0, y0, W, y1 - y0);
    for (let k = 0; k < rows; k++) {
      const y = y1 - 6 * (rows - k),
        shade = (c) => dim(mix(c, '#1c2140', depth * (1 - k / rows)));
      g.fillStyle = shade('#66709a');
      g.fillRect(0, y + 5, W, 1);
      for (let x = (k & 1) * 2 - 2; x < W; x += 5) {
        const q = r(),
          c = r(),
          skin = SKIN[(r() * 4) | 0],
          hat = r(),
          visitors = x > W * 0.84;
        if ((x + 400 - (k >> 1)) % 40 < 5 || q < 0.05) continue;
        const up = (jump ? q > 0.35 : q > 0.93) ? 1 : 0,
          shirt =
            visitors && c < 0.75
              ? o[2]
              : c < 0.56
                ? j
                : c < 0.74
                  ? s
                  : c < 0.86
                    ? '#f4f4f4'
                    : c < 0.93
                      ? '#c9ced8'
                      : '#e9b84a';
        // shirt, face, then hair or a team cap
        g.fillStyle = shade(shirt);
        g.fillRect(x, y + 2 - up, 4, 3 + up);
        g.fillStyle = shade(skin);
        g.fillRect(x + 1, y - up, 2, 2);
        if (up) {
          g.fillRect(x, y - 1, 1, 3);
          g.fillRect(x + 3, y - 1, 1, 3);
        }
        g.fillStyle = shade(hat < 0.45 ? '#2b1d16' : hat < 0.8 ? (visitors ? o[2] : j) : '#6b4a2a');
        g.fillRect(x + 1, y - 1 - up, 2, 1);
      }
    }
    // stairs
    for (let k = 0; k < rows; k++)
      for (let x = k >> 1; x < W + 40; x += 40) {
        const y = y1 - 6 * (rows - k);
        g.fillStyle = dim(mix('#9aa3bd', '#1c2140', depth * (1 - k / rows)));
        g.fillRect(x + 1, y, 4, 6);
        g.fillStyle = dim(mix('#6d7695', '#1c2140', depth * (1 - k / rows)));
        g.fillRect(x + 1, y + 2, 4, 1);
        g.fillRect(x + 1, y + 5, 4, 1);
      }
  }
  function lights(g, x, y, n) {
    g.fillStyle = K;
    g.fillRect(x + 8, y + 8, 2, 30);
    g.fillRect(x, y, 18, 9);
    if (n) {
      g.fillStyle = 'rgba(255,246,192,.10)';
      g.fillRect(x - 5, y - 3, 28, 16);
      g.fillRect(x - 9, y, 36, 10);
    }
    for (let i = 0; i < 5; i++)
      for (let j = 0; j < 2; j++) {
        g.fillStyle = n ? '#fff6c0' : '#dfe6f0';
        g.fillRect(x + 2 + i * 3, y + 2 + j * 3, 2, 2);
        g.fillStyle = n ? '#ffffff' : '#ffffff';
        g.fillRect(x + 2 + i * 3, y + 2 + j * 3, 1, 1);
      }
  }
  // the post stands in the middle of the end line, so the play runs in front of it
  function goalpost(g, top) {
    const gx = W - 12,
      foot = top + 30,
      bar = top + 6;
    g.fillStyle = 'rgba(0,0,0,.28)';
    g.fillRect(gx - 2, foot, 8, 2);
    for (const [d, c] of [
      [1, K],
      [0, '#f7c948'],
    ]) {
      g.fillStyle = c;
      g.fillRect(gx - d, bar - d, 2 + 2 * d, foot - bar + 1 + d);
      g.fillRect(gx - 9 - d, bar - d, 20 + 2 * d, 2 + 2 * d);
      g.fillRect(gx - 9 - d, bar - 30 - d, 2 + 2 * d, 31 + d);
      g.fillRect(gx + 9 - d, bar - 30 - d, 2 + 2 * d, 31 + d);
    }
    g.fillStyle = '#c98a00';
    g.fillRect(gx + 1, bar + 1, 1, foot - bar);
    g.fillRect(gx - 9, bar + 1, 20, 1);
    g.fillStyle = K; // padding round the foot
    g.fillRect(gx - 2, foot - 9, 6, 10);
    g.fillStyle = of(A)[2];
    g.fillRect(gx - 1, foot - 8, 4, 8);
    g.fillStyle = '#e2571e'; // ribbons on the uprights
    g.fillRect(gx - 7, bar - 30, 3, 1);
    g.fillRect(gx + 11, bar - 30, 3, 1);
  }
  function grass(g, top, n, dim) {
    const [, s, j] = of(A),
      G = n ? ['#1f6a37', '#26763f', '#2f8449', '#dfeade'] : ['#37983f', '#42a549', '#58b85b', '#ffffff'],
      goal = W - 30,
      r = rnd(31);
    for (let x = goal, i = 0; x > -14; i++) {
      x -= 14;
      g.fillStyle = G[i % 2];
      g.fillRect(x, top, 14, FIELD);
    }
    // blades of grass
    for (let i = 0; i < (W * FIELD) / 34; i++) {
      const x = (r() * goal) | 0,
        y = top + 3 + ((r() * (FIELD - 4)) | 0);
      g.fillStyle = r() < 0.6 ? G[2] : mix(G[0], K, 0.16);
      g.fillRect(x, y, 1, 1 + (r() < 0.3));
    }
    g.fillStyle = 'rgba(16,18,28,.22)'; // the stand's shadow on the grass
    g.fillRect(0, top, W, 3);
    dither(g, 0, top + 3, W, 3, 'rgba(16,18,28,.22)');
    g.fillStyle = G[3];
    g.fillRect(0, top + 2, W, 2);
    for (let x = goal - 28, yard = 10; x > 0; x -= 28, yard += 10) {
      if (yard >= 100) break;
      g.fillStyle = G[3];
      g.fillRect(x, top + 3, 1, FIELD);
      const label = String(Math.min(yard, 100 - yard) || 0);
      [...label.padStart(2, '0')].forEach((d, i) =>
        DIGITS[d]?.forEach((row, v) =>
          [...row].forEach((on, h) => {
            if (on === '1') g.fillRect(x - 4 + i * 6 + h, top + FIELD - 7 + v, 1, 1);
          }),
        ),
      );
    }
    g.fillStyle = G[3];
    for (let x = goal - 7; x > 0; x -= 7) for (const y of [6, 21, 36, 50]) g.fillRect(x, top + y, 1, 2);
    // end zone
    g.fillStyle = dim(j);
    g.fillRect(goal, top + 4, 30, FIELD);
    g.fillStyle = dim(mix(j, lum(j) > 0.4 ? K : '#ffffff', 0.15));
    for (let y = 0; y < FIELD; y++)
      for (let x = 0; x < 30; x++) if ((x + y) % 10 < 5) g.fillRect(goal + x, top + 4 + y, 1, 1);
    const own = goal - 280; // the other goal line, in view on a wide screen
    if (own > 0) {
      g.fillStyle = dim(j);
      g.fillRect(0, top + 4, own, FIELD);
      g.fillStyle = dim(mix(j, lum(j) > 0.4 ? K : '#ffffff', 0.15));
      for (let y = 0; y < FIELD; y++)
        for (let x = 0; x < own; x++) if ((x + y) % 10 < 5) g.fillRect(x, top + 4 + y, 1, 1);
      g.fillStyle = G[3];
      g.fillRect(own - 1, top + 2, 2, FIELD);
    }
    g.fillStyle = dim(s);
    g.fillRect(goal + 2, top + 4, 1, FIELD);
    g.fillStyle = G[3];
    g.fillRect(goal, top + 2, 2, FIELD);
    g.fillStyle = K;
    g.fillRect(goal - 1, top - 1, 4, 6);
    g.fillStyle = '#f2611c';
    g.fillRect(goal, top, 2, 4);
  }
  function stadium(jump) {
    const c = canvas(W, H),
      g = c.getContext('2d', { willReadFrequently: true }),
      n = night(),
      r = rnd(77),
      top = H - FIELD,
      sky = n
        ? ['#0c0f2c', '#121640', '#1b1f55', '#2c2a6b', '#4a3a83']
        : ['#2f8be0', '#46a0ec', '#66b6f4', '#8fcdf8', '#bfe5fb'],
      deck = Math.max(26, Math.min(46, Math.round(top * 0.36))),
      band = Math.ceil(deck / sky.length),
      dim = (x) => (n ? mix(x, '#0d1030', 0.36) : x),
      [, s, j] = of(A);
    sky.forEach((f, i) => {
      g.fillStyle = f;
      g.fillRect(0, i * band, W, H);
      if (i) dither(g, 0, i * band - 3, W, 3, f);
    });
    if (n) {
      for (let i = 0; i < W / 4; i++) {
        g.fillStyle = r() < 0.3 ? '#ffffff' : '#8f95d0';
        g.fillRect((r() * W) | 0, (r() * deck * 0.7) | 0, 1, 1);
      }
      g.fillStyle = '#f6efcf';
      g.fillRect(W * 0.16, 5, 8, 10);
      g.fillRect(W * 0.16 - 1, 6, 10, 8);
      g.fillStyle = '#d8cfa6';
      g.fillRect(W * 0.16 + 2, 8, 2, 2);
      g.fillRect(W * 0.16 + 5, 11, 2, 1);
    }
    for (let x = 6 + r() * 12; x < W; x += 52 + r() * 46)
      cloud(g, x | 0, (1 + r() * deck * 0.3) | 0, (20 + r() * 16) | 0, n);
    skyline(g, deck - 3, r, n);
    // no room for floodlights above a short stand
    if (top > 34)
      for (let x = 12; x < W; x += Math.max(64, (W / 4) | 0)) lights(g, x, Math.max(2, deck - 22), n);
    // upper deck, a row of lit boxes, a team-coloured board, lower deck, then the wall
    const wall = top - 7,
      mid = deck + Math.round((wall - deck) * 0.48);
    g.fillStyle = K;
    g.fillRect(0, deck - 3, W, 3);
    g.fillStyle = dim('#c9ced8');
    g.fillRect(0, deck - 2, W, 1);
    fans(g, deck, mid - 5, r, jump, dim, 0.42);
    g.fillStyle = K;
    g.fillRect(0, mid - 5, W, 11);
    for (let x = 1; x < W; x += 6) {
      g.fillStyle = n ? (r() < 0.75 ? '#ffd978' : '#6f6a78') : r() < 0.5 ? '#9fc4dc' : '#7fa9c6';
      g.fillRect(x, mid - 4, 5, 3);
      g.fillStyle = n ? '#fff3c4' : '#d9eefa';
      g.fillRect(x, mid - 4, 2, 1);
    }
    g.fillStyle = j;
    g.fillRect(0, mid, W, 5);
    g.fillStyle = apart(s, j) > 60 ? s : '#f4f4f4';
    for (let x = 0; x < W; x += 16)
      for (let i = 0; i < 3; i++) {
        g.fillRect(x + i, mid + i, 2, 1);
        g.fillRect(x + i, mid + 4 - i, 2, 1);
      }
    fans(g, mid + 6, wall - 1, r, jump, dim, 0.2);
    g.fillStyle = K;
    g.fillRect(0, wall - 1, W, 9);
    g.fillStyle = dim(j);
    g.fillRect(0, wall, W, 5);
    g.fillStyle = dim(mix(j, '#ffffff', 0.22));
    g.fillRect(0, wall, W, 1);
    g.fillStyle = dim(mix(j, '#000000', 0.3));
    for (let x = 11; x < W; x += 12) g.fillRect(x, wall, 1, 5);
    grass(g, top, n, dim);
    goalpost(g, top);
    return c;
  }
  const lerp = (a, b, k) => a + (b - a) * Math.max(0, Math.min(1, k));
  const SNAP = 10,
    THROW = 26,
    CATCH = 50,
    SCORE = 66,
    END = 110;
  // Teams whose quarterback always throws an interception that gets run back. Requested by a Jets fan.
  const PICKED = ['NE'],
    BACK = 78,
    OVER = 122;
  // each piece falls from above the stadium and is off the bottom before the play ends, so none is left on the field
  function confetti(g, cols, age, len) {
    if (age >= len) return;
    const r = rnd(9);
    for (let i = 0; i < W / 5; i++) {
      const x = (r() * W) | 0,
        y0 = -40 * r(),
        v = ((H + 42) / len) * (1 + r() * 0.5),
        y = (y0 + v * age) | 0;
      g.fillStyle = cols[i % cols.length];
      g.fillRect(x + ((age >> 2) & 1), y, 2, i % 3 ? 1 : 2);
    }
  }
  function frame() {
    const top = H - FIELD,
      los = Math.max(50, Math.round(W * 0.28)),
      far = W - 28,
      cx = Math.round(W * 0.68),
      party = t >= SCORE,
      g = ctx,
      step = (t >> 1) & 1;
    if (PICKED.includes(A)) return pick(top, los, cx, step);
    g.drawImage(back[party && t < END && (t >> 2) & 1 ? 1 : 0], 0, 0);
    const wy = top + (lane ? 35 : 0),
      line = top + (lane ? 0 : 8),
      L = [],
      run = step ? 'a' : 'b',
      go = t > SNAP;
    for (let i = 0; i < 3; i++) {
      const y = line + i * 13,
        dx = i === 1 ? 0 : -3,
        sh = go && t < THROW + 12 ? step ^ (i & 1) : 0,
        push = lerp(0, -6, (t - SNAP) / 30);
      L.push([
        y,
        () =>
          player(
            g,
            A,
            0,
            (i + 1) % 4,
            go ? 'block' : 'down',
            go && sh ? 'a' : 'stand',
            los - 16 + dx + push + sh,
            y,
            false,
          ),
      ]);
      L.push([
        y - 0.1,
        () =>
          player(
            g,
            B,
            1,
            (i + 2) % 4,
            go ? 'block' : 'down',
            go && !sh ? 'a' : 'stand',
            los + 4 - dx + push + sh,
            y,
            true,
          ),
      ]);
    }
    const qx = los - 34 - lerp(0, 12, (t - SNAP) / 12),
      qy = top + (lane ? 11 : 20);
    L.push([
      qy,
      () =>
        player(
          g,
          A,
          0,
          1,
          t > SNAP + 4 && t < THROW ? 'cock' : t >= THROW && t < THROW + 8 ? 'block' : 'stand',
          go && t < SNAP + 12 ? run : 'stand',
          qx,
          qy,
          false,
          party,
        ),
    ]);
    const wx =
        t < CATCH
          ? lerp(los - 30, cx, (t - SNAP) / (CATCH - SNAP))
          : lerp(cx, far, (t - CATCH) / (SCORE - CATCH)),
      ry = wy - 1 + (party && t < END && (t >> 2) & 1 ? -3 : 0),
      moving = go && !party;
    L.push([
      wy + 0.2,
      () =>
        player(
          g,
          A,
          0,
          0,
          moving ? (t >= CATCH ? 'carry' : 'run') : 'stand',
          moving ? run : 'stand',
          wx,
          ry,
          false,
          party,
        ),
    ]);
    // the defender backpedals, gets passed, then turns and chases without catching up
    const bx =
      t < CATCH
        ? lerp(los + 22, cx - 24, (t - SNAP) / (CATCH - SNAP))
        : lerp(cx - 24, far - 38, (t - CATCH) / (SCORE - CATCH));
    const by = wy + (lane ? -6 : 6);
    L.push([
      by,
      () =>
        player(
          g,
          B,
          1,
          3,
          moving ? 'run' : 'stand',
          moving ? run : 'stand',
          bx,
          by,
          t < CATCH && wx < bx + 4,
        ),
    ]);
    L.sort((a, b) => a[0] - b[0]).forEach((x) => x[1]());
    if (t < THROW)
      ball(g, t < SNAP ? los - 5 : t > SNAP + 4 ? qx - 4 : qx + 8, t < SNAP ? line + 27 : qy + 6);
    else if (t < CATCH) {
      const k = (t - THROW) / (CATCH - THROW),
        y0 = qy + 4,
        y1 = wy + 8;
      g.fillStyle = 'rgba(0,0,0,.28)';
      g.fillRect(Math.round(lerp(qx + 10, cx + 9, k)), Math.round(lerp(qy + 19, wy + 18, k)), 5, 2);
      ball(g, lerp(qx + 10, cx + 8, k), lerp(y0, y1, k) - Math.sin(k * Math.PI) * (lane ? 24 : 12));
    } else if (party) {
      ball(g, far + 3, wy + 14);
      confetti(g, [of(A)[1], of(A)[2], '#ffffff', '#f7c948'], t - SCORE, END - SCORE);
    }
  }
  function pick(top, los, cx, step) {
    const g = ctx,
      L = [],
      run = step ? 'a' : 'b',
      go = t > SNAP,
      won = t >= BACK,
      wy = top + 1,
      line = top + 8,
      back2 = (t - CATCH) / (BACK - CATCH);
    g.drawImage(back[0], 0, 0);
    for (let i = 0; i < 3; i++) {
      const y = line + i * 13,
        dx = i === 1 ? 0 : -3,
        sh = go && t < THROW + 12 ? step ^ (i & 1) : 0,
        push = lerp(0, -6, (t - SNAP) / 30);
      L.push([
        y,
        () =>
          player(
            g,
            A,
            0,
            (i + 1) % 4,
            won ? 'stand' : go ? 'block' : 'down',
            sh ? 'a' : 'stand',
            los - 16 + dx + push + sh,
            y,
            won,
          ),
      ]);
      L.push([
        y - 0.1,
        () =>
          player(
            g,
            B,
            1,
            (i + 2) % 4,
            won ? 'stand' : go ? 'block' : 'down',
            go && !sh && !won ? 'a' : 'stand',
            los + 4 - dx + push + sh,
            y,
            true,
            won,
          ),
      ]);
    }
    // the quarterback drifts down the field and watches it go by
    const qx = los - 34 - lerp(0, 12, (t - SNAP) / 12),
      qy = top + 20 + lerp(0, 13, back2),
      qr = (go && t < SNAP + 12) || (t > CATCH && !won);
    L.push([
      qy,
      () =>
        player(
          g,
          A,
          0,
          1,
          t > SNAP + 4 && t < THROW ? 'cock' : t >= THROW && t < THROW + 8 ? 'block' : 'stand',
          qr ? run : 'stand',
          qx,
          qy,
          t > CATCH,
        ),
    ]);
    // the receiver runs long, then chases
    const wx =
      t < CATCH
        ? lerp(los - 30, cx + 16, (t - SNAP) / (CATCH - SNAP))
        : lerp(cx + 16, los + 34, (t - CATCH - 4) / (BACK - CATCH));
    L.push([
      wy,
      () =>
        player(g, A, 0, 0, go && !won ? 'run' : 'stand', go && !won ? run : 'stand', wx, wy, t > CATCH + 3),
    ]);
    // the defender steps in front of the throw and takes it back the other way
    const dx = t < CATCH ? lerp(los + 30, cx - 3, (t - SNAP) / (CATCH - SNAP)) : lerp(cx - 3, 6, back2),
      dy = wy + 4 + (t > CATCH - 5 && t < CATCH + 2 ? -4 : won && t < OVER && (t >> 2) & 1 ? -3 : 0);
    L.push([
      wy + 4,
      () =>
        player(
          g,
          B,
          1,
          3,
          won ? 'stand' : t >= CATCH ? 'carry' : go ? 'run' : 'stand',
          go && !won ? run : 'stand',
          dx,
          dy,
          t < SNAP || t >= CATCH,
          won,
        ),
    ]);
    L.sort((a, b) => a[0] - b[0]).forEach((x) => x[1]());
    if (t < THROW)
      ball(g, t < SNAP ? los - 5 : t > SNAP + 4 ? qx - 4 : qx + 8, t < SNAP ? line + 27 : qy + 6);
    else if (t < CATCH) {
      const k = (t - THROW) / (CATCH - THROW);
      g.fillStyle = 'rgba(0,0,0,.28)';
      g.fillRect(Math.round(lerp(qx + 10, cx + 8, k)), Math.round(lerp(qy + 19, wy + 22, k)), 5, 2);
      ball(g, lerp(qx + 10, cx + 6, k), lerp(qy + 4, wy + 8, k) - Math.sin(k * Math.PI) * 12);
    } else if (won) {
      ball(g, dx + 17, wy + 18);
      confetti(g, [of(B)[1], of(B)[2], '#ffffff'], t - BACK, OVER - BACK);
    }
  }
  // after the celebration everyone lines up again on a clean field
  function play() {
    clearInterval(timer);
    if (!W) return;
    if (still.matches) {
      t = PICKED.includes(A) ? OVER : 38;
      frame();
      return;
    }
    t = 0;
    frame();
    timer = setInterval(() => {
      if (document.hidden) return;
      t++;
      if (t >= (PICKED.includes(A) ? OVER : END) + 12) {
        clearInterval(timer);
        t = 0;
      }
      frame();
    }, 70);
  }
  function build(replay) {
    const w = box.clientWidth,
      // on a phone the scoreboard sits above the field instead of over it
      h =
        box.clientHeight -
        caption.offsetHeight -
        (w <= 600 && board.offsetHeight ? board.offsetTop + board.offsetHeight : 0);
    if (!w) return;
    const z = w < 1000 ? 3 : 4;
    W = Math.ceil(w / z);
    H = Math.ceil(h / z);
    cv.width = W;
    cv.height = H;
    cv.style.width = W * z + 'px';
    cv.style.height = H * z + 'px';
    back = [stadium(0), stadium(1)];
    replay ? play() : frame();
  }
  function scene(a, b) {
    const k = a + b;
    if (k === key) return;
    key = k;
    A = a;
    B = b || (a === 'PIT' ? 'CLE' : 'PIT');
    const j = of(A)[2],
      r = document.documentElement.style;
    r.setProperty('--tm', j);
    r.setProperty('--tmi', lum(j) > 0.3 ? K : '#ffffff');
    r.setProperty('--tm2', of(A)[1]);
    lane ^= 1;
    build(true);
  }
  let size = '';
  const ro = new ResizeObserver(() => {
    const n = box.clientWidth + 'x' + box.clientHeight;
    if (n !== size) {
      size = n;
      if (key) build(false);
    }
  });
  ro.observe(box);
  const again = () => key && build(false);
  cv.addEventListener('contextrestored', again);
  document.addEventListener('visibilitychange', () => document.hidden || again());
  new MutationObserver(again).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
  dusk.addEventListener('change', again);
  document.getElementById('run-play').onclick = () => {
    lane ^= 1;
    play();
  };
  const color = (t) => {
    const [h, s, j] = of(t);
    return [j, h].find((x) => lum(x) > 0.035) || s;
  }; // skips black, which vanishes on a dark page
  // Colours for two teams side by side: the visitors switch to another of theirs when both would look alike.
  const apart = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));
  const pair = (away, home) => {
    const b = color(home),
      a = [color(away), ...of(away)].find((x) => apart(x, b) > 90 && lum(x) > 0.02 && lum(x) < 0.8);
    return [a || '#8b93b5', b];
  };
  return { helmet, scene, color, pair };
})();
