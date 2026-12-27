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
  C.LA = C.LAR;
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
  const HELM = [
    '.....KKKKKKKK.......',
    '...KKSSSSSSSSKK.....',
    '..KLLSSSSSSSSHHK....',
    '.KLLLHHHHHHHHHHHK...',
    '.KLLHHHHHHHHHHHHK...',
    'KLLHHHHHHHHHKKKKKK..',
    'KLHHHHHHHHHKDDDDDK..',
    'KHHHHHHHHHHKDDDDDKKK',
    'KHHHHHKKHHHKDDDDGGGK',
    'KHHHHKGGKHHKKDDDKKGK',
    'KdHHHKGGKHHHKGGGGGGK',
    'KddHHHKKHHHHKKDDKKGK',
    '.KdddHHHHHHHKGGGGGK.',
    '.KKdddddddHHKKKKKK..',
    '...KKKKKKKKKK.......',
  ];
  const cache = {};
  function helmetURL(t, flip) {
    const k = t + (flip ? '<' : '');
    if (cache[k]) return cache[k];
    const [h, s] = of(t),
      c = canvas(20, 15);
    stamp(
      c.getContext('2d'),
      HELM,
      { K, H: h, L: mix(h, '#ffffff', 0.45), d: mix(h, '#000000', 0.3), S: s, D: '#2a2c3a', G: '#c9ced8' },
      0,
      0,
      flip,
    );
    return (cache[k] = c.toDataURL());
  }
  const helmet = (t, flip, cls = '') =>
    `<img class="helm ${cls}" src="${helmetURL(t, flip)}" alt="" width="40" height="30">`;
  // ---- players ----
  const HEAD = [
    '....KKKKKK......',
    '...KSSSSSSK.....',
    '..KLHHHHHHHK....',
    '..KLHHHHHKKK....',
    '..KHHHHHKFFFKG..',
    '..KHHKKHKFEFGG..',
    '..KHHHHHKFFFKG..',
    '..KdHHHHHKGGGG..',
    '...KddddKFFKG...',
    '....KKKKKKKK....',
  ];
  const ARMS = {
    stand: [
      '...KJJJJJJJK....',
      '..KJJJNNNJJJK...',
      '..KAJJNNNJJAK...',
      '..KAKJJJJJKAK...',
      '...KKPPPPPKK....',
    ],
    run: ['...KJJJJJJJK....', '..KJJJNNNJJJKK..', '.KAKJJNNNJJAAAK.', '.KAKJJJJJJKKKK..', '..KKPPPPPPK.....'],
    block: [
      '...KJJJJJJJKKKK.',
      '..KJJJNNNJJJAAAK',
      '..KJJJNNNJJJAAAK',
      '...KJJJJJJJKKKK.',
      '...KKPPPPPKK....',
    ],
    cock: [
      '...KJJJJJJJK....',
      '.KKJJJNNNJJJKK..',
      'KAAJJJNNNJJAAAK.',
      '.KKKJJJJJJKKKK..',
      '...KPPPPPPK.....',
    ],
    carry: [
      '...KJJJJJJJK....',
      '..KJJJNNNJJJK...',
      '.KAKJJNNNKBBBK..',
      '.KAKJJJJKBWWBBK.',
      '..KKPPPPPKBBBK..',
    ],
  };
  const LEGS = {
    stand: ['....KPPPPPK.....', '....KPPKPPK.....', '....KCCKCCK.....', '...KTTKKTTTK....'],
    a: ['...KPPPKPPPK....', '..KPPK..KPPPK...', '.KCCK....KCCK...', '.KTK.....KTTTK..'],
    b: ['....KPPPPK......', '.....KPPPK......', '....KCCCK.......', '....KTTTTK......'],
  };
  const UP = [
    [-3, -5],
    [12, -5],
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
      G: '#d5d9e2',
      J,
      N: away ? j : lum(j) > 0.45 ? K : '#ffffff',
      A: SKIN[skin],
      P: p,
      C: s,
      T: K,
      B: '#8a4a22',
      W: '#ffffff',
    };
    x = Math.round(x);
    y = Math.round(y);
    g.fillStyle = 'rgba(0,0,0,.28)';
    g.fillRect(x + 2, y + 18, 11, 2);
    stamp(g, [...HEAD, ...ARMS[arm], ...LEGS[leg]], pal, x, y, flip);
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
  const FIELD = 54,
    STRIP = 36, // STRIP: the caption under the field, as in style.css
    box = document.getElementById('hero'),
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
  function stadium(jump) {
    const c = canvas(W, H),
      g = c.getContext('2d', { willReadFrequently: true }),
      n = night(),
      r = rnd(77),
      top = H - FIELD,
      sky = n ? ['#0d1030', '#151a48', '#222663', '#38307a'] : ['#3f9be8', '#5cb0f0', '#82c8f6', '#b0e0fa'];
    const deck = Math.min(30, Math.round(top * 0.3));
    sky.forEach((f, i) => {
      g.fillStyle = f;
      g.fillRect(0, Math.round(deck * i * 0.28), W, H);
    });
    if (n)
      for (let i = 0; i < W / 5; i++) {
        g.fillStyle = r() < 0.3 ? '#ffffff' : '#8f95d0';
        g.fillRect((r() * W) | 0, (r() * deck) | 0, 1, 1);
      }
    else
      for (let x = 8; x < W; x += (62 + r() * 30) | 0) {
        const y = (2 + r() * 5) | 0;
        g.fillStyle = '#fff';
        g.fillRect(x + 4, y, 12, 3);
        g.fillRect(x, y + 3, 24, 3);
        g.fillStyle = '#d6eefb';
        g.fillRect(x + 2, y + 6, 20, 1);
      }
    // light towers
    for (let x = 14; x < W; x += Math.max(70, (W / 4) | 0)) {
      g.fillStyle = K;
      g.fillRect(x + 7, 8, 2, deck);
      g.fillRect(x, 3, 16, 7);
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 2; j++) {
          g.fillStyle = n ? '#fff6c0' : '#e8edf5';
          g.fillRect(x + 1 + i * 4 - (i > 1 ? 1 : 0), 4 + j * 3, 2, 2);
        }
      if (n) {
        g.fillStyle = 'rgba(255,246,192,.13)';
        g.fillRect(x - 4, 0, 24, 14);
        g.fillRect(x - 8, 2, 32, 9);
      }
    }
    // stands, two decks
    const [h, s, j] = of(A),
      o = of(B)[2],
      dim = (x) => (n ? mix(x, '#0d1030', 0.38) : x),
      seats = dim('#565d78');
    g.fillStyle = K;
    g.fillRect(0, deck - 2, W, 2);
    g.fillStyle = seats;
    g.fillRect(0, deck, W, top - deck);
    const wall = top - 7,
      mid = deck + Math.round((wall - deck) * 0.45);
    for (let y = deck + 2, row = 0; y < wall - 3; y += 5, row++) {
      if (Math.abs(y - mid) < 3) {
        g.fillStyle = dim('#c9ced8');
        g.fillRect(0, y, W, 3);
        g.fillStyle = K;
        g.fillRect(0, y + 3, W, 1);
        continue;
      }
      for (let x = (row % 2) * 2; x < W; x += 4) {
        const q = r(),
          k = r(),
          up = jump && q > 0.45 ? -1 : 0,
          away = x > W * 0.86;
        if (q < 0.07) continue;
        g.fillStyle = dim(
          away && k < 0.7 ? o : k < 0.5 ? j : k < 0.72 ? s : k < 0.88 ? '#ffffff' : '#f7c948',
        );
        g.fillRect(x, y + 2 + up, 3, 3);
        g.fillStyle = dim(SKIN[((q * 97) % 4) | 0]);
        g.fillRect(x + 1, y + up, 1, 2);
        if (up) {
          g.fillRect(x, y, 1, 2);
          g.fillRect(x + 2, y, 1, 2);
        }
      }
    }
    g.fillStyle = K;
    g.fillRect(0, wall - 1, W, 8);
    g.fillStyle = dim(j);
    g.fillRect(0, wall, W, 5);
    g.fillStyle = dim(s);
    for (let x = 3; x < W; x += 12) g.fillRect(x, wall + 2, 6, 1);
    // field
    const G = n ? ['#24723c', '#2b7f45', '#e4efe4'] : ['#3a9d46', '#47ad52', '#ffffff'];
    for (let x = 0, i = 0; x < W; x += 14, i++) {
      g.fillStyle = G[i % 2];
      g.fillRect(x, top, 14, FIELD);
    }
    g.fillStyle = G[2];
    g.fillRect(0, top + 1, W, 1);
    const goal = W - 30;
    for (let x = goal % 28; x < goal; x += 28) g.fillRect(x, top + 1, 1, FIELD);
    for (let x = (goal % 28) + 7; x < goal; x += 7) {
      g.fillRect(x, top + 16, 1, 2);
      g.fillRect(x, top + 37, 1, 2);
    }
    g.fillStyle = dim(j);
    g.fillRect(goal, top + 2, 30, FIELD);
    g.fillStyle = dim(mix(j, '#ffffff', 0.16));
    for (let y = 0; y < FIELD; y += 8)
      for (let x = 0; x < 30; x += 8) g.fillRect(goal + x + ((y / 8) % 2) * 4, top + 2 + y, 4, 4);
    g.fillStyle = G[2];
    g.fillRect(goal, top + 1, 2, FIELD);
    // goal post
    const gx = W - 9;
    g.fillStyle = K;
    g.fillRect(gx - 1, top - 8, 4, 20);
    g.fillRect(gx - 8, top - 10, 18, 4);
    g.fillRect(gx - 8, top - 32, 3, 24);
    g.fillRect(gx + 7, top - 32, 3, 24);
    g.fillStyle = '#f7c948';
    g.fillRect(gx, top - 8, 2, 19);
    g.fillRect(gx - 7, top - 9, 16, 2);
    g.fillRect(gx - 7, top - 31, 1, 22);
    g.fillRect(gx + 8, top - 31, 1, 22);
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
      los = Math.round(W * 0.26),
      far = W - 28,
      cx = Math.round(W * 0.68),
      party = t >= SCORE,
      g = ctx,
      step = (t >> 1) & 1;
    if (PICKED.includes(A)) return pick(top, los, cx, step);
    g.drawImage(back[party && t < END && (t >> 2) & 1 ? 1 : 0], 0, 0);
    const wy = top + (lane ? 33 : 1),
      line = top + (lane ? 1 : 13),
      L = [],
      run = step ? 'a' : 'b',
      go = t > SNAP;
    for (let i = 0; i < 3; i++) {
      const y = line + i * 10,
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
            go ? 'block' : 'stand',
            go && sh ? 'a' : 'stand',
            los - 13 + push + sh,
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
            go ? 'block' : 'stand',
            go && !sh ? 'a' : 'stand',
            los + 4 + push + sh,
            y,
            true,
          ),
      ]);
    }
    const qx = los - 28 - lerp(0, 12, (t - SNAP) / 12),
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
          ? lerp(los - 14, cx, (t - SNAP) / (CATCH - SNAP))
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
      ball(g, t < SNAP ? los - 4 : t > SNAP + 4 ? qx - 3 : qx + 8, t < SNAP ? line + 17 : qy + 8);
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
      line = top + 13,
      back2 = (t - CATCH) / (BACK - CATCH);
    g.drawImage(back[0], 0, 0);
    for (let i = 0; i < 3; i++) {
      const y = line + i * 10,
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
            go && !won ? 'block' : 'stand',
            sh ? 'a' : 'stand',
            los - 13 + push + sh,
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
            go && !won ? 'block' : 'stand',
            go && !sh && !won ? 'a' : 'stand',
            los + 4 + push + sh,
            y,
            true,
            won,
          ),
      ]);
    }
    // the quarterback drifts down the field and watches it go by
    const qx = los - 28 - lerp(0, 12, (t - SNAP) / 12),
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
        ? lerp(los - 14, cx + 16, (t - SNAP) / (CATCH - SNAP))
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
      ball(g, t < SNAP ? los - 4 : t > SNAP + 4 ? qx - 3 : qx + 8, t < SNAP ? line + 17 : qy + 8);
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
      h = box.clientHeight - STRIP;
    if (!w) return;
    const z = w < 600 ? 2 : w < 1000 ? 3 : 4;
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
  return { helmet, scene, color };
})();
