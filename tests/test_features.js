// Checks the code behind the extra pages, without a browser: node tests/test_features.js
// A stand-in page lets app.js and site/features/*.js load as they are, then every new page is drawn for every team.
const fs = require('fs'),
  path = require('path'),
  assert = require('assert'),
  dir = path.join(__dirname, '../site');
const nodes = {},
  fake = (id) =>
    (nodes[id] ??= new Proxy(function () {}, {
      get: (o, k) =>
        k in o && k !== 'name'
          ? o[k]
          : k === Symbol.toPrimitive
            ? () => ''
            : k === Symbol.iterator
              ? function* () {}
              : k === 'innerHTML'
                ? ''
                : k === 'then'
                  ? undefined
                  : k === 'length'
                    ? 0
                    : k === 'querySelectorAll'
                      ? () => []
                      : fake(id + '.' + String(k)),
      set: (o, k, v) => {
        o[k] = v;
        return true;
      },
      has: () => true,
      apply: () => fake(id + '()'),
      construct: () => fake(id + '{}'),
    }));
const G = globalThis;
G.self = G;
G.window = G;
for (const k of [
  'document',
  'history',
  'MutationObserver',
  'IntersectionObserver',
  'ResizeObserver',
  'matchMedia',
  'Image',
  'getComputedStyle',
])
  G[k] = fake(k);
const byId = {};
G.document = new Proxy(function () {}, {
  get: (o, k) =>
    k === 'getElementById'
      ? (i) => (byId[i] ??= fake('#' + i))
      : k === 'querySelectorAll'
        ? () => []
        : fake('doc.' + String(k)),
  set: () => true,
});
G.location = { hash: '#plan-NYJ' };
G.innerWidth = 1200;
G.innerHeight = 900;
G.scrollY = 0;
G.scrollTo = () => {};
G.localStorage = { getItem: () => null, setItem() {} };
const on = {};
G.addEventListener = (k, f) => {
  on[k] = f;
};
G.requestAnimationFrame = () => 0;
G.fetch = async (f) => {
  const p = path.join(dir, f);
  return { ok: fs.existsSync(p), json: async () => JSON.parse(fs.readFileSync(p)) };
};
G.PX = { helmet: (t) => `<img alt="${t}">`, scene() {}, color: () => '#000', pair: () => ['#000', '#fff'] };
const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8'),
  files = [...html.matchAll(/<script src="([^"]+)"/g)]
    .map((m) => m[1].split('?')[0])
    .filter((f) => f !== 'art.js');
// One scope for all files, as on the page, with top-level blocks left alone.
(0, eval)(files.map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n;\n'));
let ran = 0;
const test = (n, f) => {
  f();
  ran++;
  console.log('ok  ' + n);
};
setTimeout(() => {
  const { F, D, S } = WR,
    X = FX.X,
    Z = SEASON;
  assert(F && D && X, 'data loaded');
  const reg = X.games.filter((g) => g.type === 'REG'),
    fixed = reg
      .filter((g) => g.hs != null)
      .map((g) => [g.home, g.away, g.hs > g.as ? 1 : g.hs < g.as ? 0 : 0.5]),
    P = new Map(F.predictions.map((p) => [p.game_id, p.home_prob])),
    todo = reg.filter((g) => g.hs == null).map((g) => [g.home, g.away, P.get(g.id)]);
  const prob = (h, a, n, b) => {
    let s = 0;
    for (const k in F.weights)
      s +=
        F.weights[k] *
        (k === 'home'
          ? n
            ? 0
            : 1
          : k === 'rest'
            ? b
              ? 7
              : 0
            : k in F.teams[h].features
              ? F.teams[h].features[k] - F.teams[a].features[k]
              : 0);
    return FX.sig(s);
  };
  const known = (h, a) => {
    const g = X.games.find(
      (g) => g.type !== 'REG' && g.hs != null && [g.home, g.away].sort().join() === [h, a].sort().join(),
    );
    return g && (g.hs > g.as ? g.home : g.away);
  };
  test('every game left has a prediction', () => assert(todo.every((g) => g[2] > 0 && g[2] < 1)));
  test('the browser replay matches the published odds', () => {
    const n = Z.simulate({ fixed, todo, prob, model: F.sim, known, sims: 10000 });
    for (const t of Z.TEAMS)
      for (const k of ['playoffs', 'division', 'seed1', 'super_bowl', 'champion'])
        assert(Math.abs(n[t][k] - F.teams[t][k]) < 0.03, `${t} ${k}: ${n[t][k]} against ${F.teams[t][k]}`);
  });
  test('records match the standings', () => {
    for (const t of Z.TEAMS) {
      const r = F.teams[t].record,
        g = fixed.filter((x) => x[0] === t || x[1] === t);
      assert.equal(r[0] + r[1] + r[2], g.length);
    }
  });
  test('draft order holds every team once, champion last', () => {
    const st = Z.standings([...fixed, ...todo.map((g) => [g[0], g[1], g[2] >= 0.5 ? 1 : 0])]),
      b = Z.bracket({ AFC: st.seeds('AFC'), NFC: st.seeds('NFC') }, (h) => h),
      o = Z.draftOrder(st, b);
    assert.equal(new Set(o).size, 32);
    assert.equal(o[31], b.champion);
    assert.equal(b.games.length, 13);
  });
  const mockOk = (m, n) => {
    assert.equal(m.picks.length, n);
    assert.equal(new Set(m.picks.map((p) => p.player.name)).size, n, 'a player went twice');
    assert.deepEqual(
      m.picks.map((p) => p.pick),
      [...m.picks.map((p) => p.pick)].sort((a, b) => a - b),
    );
  };
  test('mock drafts take each player once and hold every pick, with 60 shuffles', () => {
    const n = D.order.filter((o) => o.round === 1).length;
    for (let s = 0; s < 60; s++) {
      const m = MOCK.run({ seed: s });
      mockOk(m, n);
      for (const d of m.deals) {
        const a = MOCK.price(D.order, d.up, d.from, d.to);
        assert(
          FX.sum(d.add.map((x) => x.value)) >= Math.min(a.gap * 0.7, a.gap - WR.mv(180)),
          'a trade was far too cheap',
        );
      }
    }
  });
  test('a forced pick and a trade are honored', () => {
    const o = D.order.filter((o) => o.round === 1),
      a = o[2],
      b = o.find((x) => x.pick > 8 && x.owner !== a.owner),
      name = D.prospects[20].name,
      add = MOCK.price(D.order, b.owner, b.pick, a.pick).add,
      m = MOCK.run({
        set: { [a.pick]: name },
        swaps: [{ up: b.owner, down: a.owner, from: b.pick, to: a.pick, add }],
      });
    const p = m.picks.find((p) => p.pick === a.pick);
    assert.equal(p.team, b.owner);
    assert.equal(p.player.name, name);
    mockOk(m, o.length);
  });
  test('top quarterbacks go earlier than they rank, and nobody else does', () => {
    const { slot, pull, slide } = Advice,
      qb = (r) => ({ pos: 'QB', rank: r }),
      wr = (r) => ({ pos: 'WR', rank: r });
    assert(slot(qb(4)) < 2);
    assert(slot(qb(15)) < 15);
    assert(Math.abs(slot(qb(30)) - 30) < 0.1);
    assert.equal(slot(wr(4)), 4);
    assert.equal(pull(wr(4)), 0.86);
    assert(slide(qb(4), 6) < slide(wr(4), 6));
    for (let r = 2; r < 60; r++) assert(slot(qb(r)) > slot(qb(r - 1)), 'order kept at ' + r);
  });
  test('the plan, the mock draft and the draft page share one forecast', () => {
    const { draftOdds, draftPlan, pickOdds, there, slide } = Advice,
      mock = new Map(MOCK.run({ rounds: 3 }).picks.map((p) => [p.pick, p]));
    for (const { o, x } of draftOdds().likeliest) if (o.round <= 3) assert.equal(mock.get(o.pick).player, x);
    for (const t of Object.keys(D.teams))
      for (const { o, x, p } of draftPlan(t)) {
        assert.equal(mock.get(o.pick).player, x, `${t} at ${o.pick}`);
        assert.equal(p, there(x, o.pick));
        assert(p >= 0.2, `${t} is told to take ${x.name} at ${o.pick}, but he's there ${p}`);
      }
    for (let k = 1; k <= 32; k++) assert(pickOdds('', k).every(([x, v]) => v <= there(x, k) + 1e-9));
    // and it lets players slide about as far as they have since 2011
    let gap = 0,
      n = 0;
    for (const p of D.prospects.slice(0, 120))
      for (const k of [3, 5, 10, 15, 20, 32, 45, 64, 100, 140])
        if (slide(p, k) > 0.03 && slide(p, k) < 0.97) {
          gap += Math.abs(there(p, k) - slide(p, k));
          n++;
        }
    assert(gap / n < 0.07, `off by ${gap / n}`);
  });
  test('nobody is told to trade up with a team that needs the quarterback itself', () => {
    for (const t of Object.keys(D.teams)) {
      const u = Advice.moveUp(t);
      if (u) {
        const o = D.order.find((o) => o.pick === u.k).owner;
        assert(!(Advice.openings(o, 'QB') && Advice.starterQB(o).chance < 0.45), t);
      }
    }
  });
  test('no settled team drafts a first-round quarterback', () => {
    for (const p of MOCK.run().picks) if (p.player.pos === 'QB') assert(WR.openings(p.team, 'QB'), p.team);
  });
  for (const t of Object.keys(F.teams)) {
    const st = OFFICE.state(t, OFFICE.fresh());
    assert.equal(st.room, st.start, t);
    for (const p of D.positions) assert.equal(OFFICE.after(st, p), WR.need(t, p), t + p);
  }
  test('with no moves, cap room and needs are the site’s own numbers', () => {});
  test('moves go the right way', () => {
    for (const t of Object.keys(F.teams)) {
      const g = OFFICE.fresh(),
        r = OFFICE.roster(t),
        cut = r.filter((p) => p.cap - p.dead > 1).sort((a, b) => (b.impact || 0) - (a.impact || 0))[0];
      g.cut = [cut.id];
      let st = OFFICE.state(t, g);
      assert(Math.abs(st.room - st.start - (cut.cap - cut.dead)) < 0.01);
      if (D.positions.includes(cut.pos) && cut.impact > 70)
        assert(OFFICE.after(st, cut.pos) >= WR.need(t, cut.pos) - 0.01, t + ' ' + cut.name);
      for (const pos of D.positions) {
        const s = D.free_agents
            .filter((p) => p.team !== t && p.pos === pos)
            .sort((a, b) => b.impact - a.impact)[0],
          h = { ...OFFICE.fresh(), sign: [s.id] };
        st = OFFICE.state(t, h);
        assert(st.room < st.start);
        assert(
          OFFICE.after(st, pos) <= WR.need(t, pos) + 0.01,
          `${t} ${pos} got worse after signing ${s.name}`,
        );
        const v = OFFICE.after(st, pos);
        assert(v >= 0 && v <= 100);
      }
    }
  });
  test('trades move picks, players and cap together', () => {
    const a = 'NYJ',
      b = 'ARI',
      p = OFFICE.roster(b).find((x) => x.worth > 5 && x.pos !== 'QB'),
      k = D.order.find((o) => o.owner === a),
      st = OFFICE.state(a, {
        ...OFFICE.fresh(),
        trades: [
          {
            with: b,
            give: [{ kind: 'pick', id: 'p' + k.pick, pick: k.pick }],
            get: [{ ...p, kind: 'player' }],
          },
        ],
      });
    assert.equal(st.order.find((o) => o.pick === k.pick).owner, b);
    assert(Math.abs(st.room - st.start + (p.cap - p.left)) < 0.01);
    assert(!OFFICE.deal([], [{ kind: 'pick', pick: 1 }]).ok);
    assert(!OFFICE.deal([{ kind: 'pick', pick: 200 }], [{ kind: 'pick', pick: 1 }]).ok);
    assert(OFFICE.deal([{ kind: 'pick', pick: 1 }], [{ kind: 'pick', pick: 20 }]).ok);
  });
  test('franchise quarterbacks aren’t for sale', () => {
    const q = OFFICE.roster('BUF').find((p) => p.name === 'Josh Allen');
    if (q) assert(OFFICE.untouchable(q));
  });
  test('scorecard rows are sound', () => {
    assert(X.scorecard.length);
    for (const r of X.scorecard) {
      assert(r.prob > 0 && r.prob < 1);
      assert(r.margin !== undefined);
      if (r.saved) assert(!X.missed.includes(r.id));
    }
  });
  test('all new pages draw for all 32 teams', () => {
    for (const t of Object.keys(F.teams)) {
      S.team = t;
      const clean = (id, step = '') => {
        const h = byId['p-' + id]?.innerHTML;
        assert(typeof h === 'string' && h.length > 200, `${id} ${step} for ${t} is empty`);
        assert(
          !/undefined|NaN|\[object/.test(h),
          `${id} ${step} for ${t}: ${h.match(/.{0,60}(undefined|NaN|\[object).{0,40}/)?.[0]}`,
        );
      };
      for (const id of ['gm', 'what-if', 'players', 'cap', 'record']) {
        G.location.hash = '#' + id + '-' + t;
        on.hashchange();
        assert.equal(WR.page, id);
        clean(id);
      }
      for (const [id, box] of [
        ['plan', 'plan-out'],
        ['team', 'hunt'],
        ['team', 'fa-list'],
        ['draft', 'order'],
        ['draft', 'mock-out'],
        ['games', 'games'],
        ['record', 'sc'],
      ]) {
        G.location.hash = '#' + id + '-' + t;
        on.hashchange();
        const h = byId[box].innerHTML;
        assert(h.length > 200 && !/undefined|NaN|\[object/.test(h), `${box} for ${t}`);
        assert(!/\b([Ww]e|[Oo]ur|[Uu]s)\b/.test(h), `${box} says "we" for ${t}`);
      }
      G.location.hash = '#gm-' + t;
      on.hashchange();
      const click = (d) => byId['p-gm'].onclick({ target: { closest: () => ({ dataset: d }) } });
      for (const step of ['trade', 'sign', 'draft', 'report']) {
        click({ step });
        clean('gm', step);
      }
      click({ step: 'draft' });
      click({ act: 'autoall' });
      clean('gm', 'finished draft');
      const n = Object.values(FX.mine().gm[t].draft);
      assert.equal(
        new Set(n).size,
        D.order.filter((o) => o.owner === t).length,
        t + ' did not use every pick once',
      );
      click({ step: 'report' });
      clean('gm', 'report after the draft');
    }
  });
  test('who to root for: the right side, for every team and week', () => {
    if (!F.rooting) return; // forecasts made before this page part existed
    for (const t of Object.keys(F.teams))
      for (const w of new Set(F.predictions.map((p) => p.week))) {
        const what = ROOTING.goal(t, w),
          h = ROOTING.html(t, w);
        assert(!/undefined|NaN|\[object/.test(h), `${t} week ${w}: ${h}`);
        assert(!/\b([Ww]e|[Oo]ur|[Uu]s)\b/.test(h), `${t} week ${w} says "we"`);
        for (const x of what ? ROOTING.swings(t, w, what) : []) {
          assert(what === 'picks' ? x.win < x.lose : x.win > x.lose, `${t} ${x.p.game_id}`);
          if (x.own && what === 'playoffs') assert.equal(x.root, t, `${t} should want to win`);
          if (x.own && what === 'picks' && WR.D.order.find((o) => o.pick <= 32 && o.from === t).owner === t)
            assert.notEqual(x.root, t, `${t} drafts earlier by losing`);
        }
      }
  });
  test('finished games stay on This week, with the real score and only saved picks counted', () => {
    for (const w of new Set(X.games.filter((g) => g.hs != null && g.type === 'REG').map((g) => g.week))) {
      const h = FINALS.html(w),
        L = X.games.filter((g) => g.week === w && g.hs != null && g.type === 'REG'),
        saved = X.scorecard.filter((g) => g.week === w && g.saved && g.margin);
      assert.equal(h.split('class="game"').length - 1, L.length);
      assert(!/undefined|NaN|\[object/.test(h), `week ${w}`);
      assert.equal(h.includes(`of ${saved.length} right`), saved.length > 0);
    }
    assert.equal(FINALS.html(99), '');
  });
  const M = JSON.parse(fs.readFileSync(path.join(dir, 'data/live_model.json'))),
    play = (o) => ({
      state: 'in',
      hs: 0,
      as: 0,
      q: 4,
      left: 120,
      halfLeft: 120,
      timeouts: { home: 3, away: 3 },
      ball: 'home',
      down: 1,
      togo: 10,
      yards: 60,
      ...o,
    });
  test('the live win chance matches the trained model', () => {
    const L = JSON.parse(fs.readFileSync(path.join(dir, '../data/boards/live_tests.json')));
    for (const s of L.samples) assert(Math.abs(LIVE.run(M, s.x) - s.p) < 0.001, `${LIVE.run(M, s.x)} ${s.p}`);
  });
  test('the live win chance is the same from either side, and moves the right way', () => {
    const flip = { home: 'away', away: 'home' };
    for (const g of [
      play({ hs: 3 }),
      play({ q: 1, left: 3000, halfLeft: 1200, as: 7, yards: 20 }),
      play({ q: 5, left: 400, halfLeft: 400 }),
      play({ ball: null, as: 3 }),
    ]) {
      const m = { ...g, hs: g.as, as: g.hs, ball: g.ball && flip[g.ball] };
      for (const p of [0.2, 0.5, 0.7])
        assert(Math.abs(LIVE.chance(M, g, p) + LIVE.chance(M, m, 1 - p) - 1) < 1e-9);
      assert(LIVE.chance(M, { ...g, hs: g.hs + 7 }, 0.5) > LIVE.chance(M, g, 0.5));
      assert(LIVE.chance(M, g, 0.7) >= LIVE.chance(M, g, 0.3));
    }
    assert(
      LIVE.chance(M, play({ hs: 1, left: 60, halfLeft: 60, timeouts: { home: 0, away: 0 } }), 0.5) > 0.9,
    );
    assert(LIVE.chance(M, play({ hs: 1, left: 60, halfLeft: 60 }), 0.5) < 0.95); // three timeouts can still stop the clock
    assert(LIVE.chance(M, play({ hs: 24 }), 0.2) > 0.98);
    assert.equal(LIVE.chance(M, play({ state: 'post', hs: 3 }), 0.1), 1);
    assert.equal(LIVE.chance(M, play({ state: 'pre' }), 0.61), 0.61);
  });
  test('the score feed is read the right way round', () => {
    const g = LIVE.read({
      date: '2026-12-27T18:00Z',
      competitions: [
        {
          status: {
            period: 3,
            clock: 522,
            type: { state: 'in', completed: false, name: 'STATUS_IN_PROGRESS' },
          },
          competitors: [
            { homeAway: 'home', score: '17', team: { id: '20', abbreviation: 'NYJ' } },
            { homeAway: 'away', score: '10', team: { id: '28', abbreviation: 'WSH' } },
          ],
          situation: {
            possession: '28',
            down: 2,
            distance: 7,
            possessionText: 'WSH 35',
            homeTimeouts: 1,
            awayTimeouts: 2,
          },
        },
      ],
    });
    assert.deepEqual([g.away, g.hs, g.as, g.left, g.halfLeft], ['WAS', 17, 10, 1422, 1422]);
    assert.deepEqual([g.ball, g.yards, g.togo, g.timeouts.home, g.date], ['away', 65, 7, 1, '2026-12-27']);
  });
  test('after a score, the other team is about to get the ball', () => {
    const feed = (situation, name = 'STATUS_IN_PROGRESS') =>
      LIVE.read({
        date: '2026-12-27T18:00Z',
        competitions: [
          {
            status: { period: 1, clock: 438, type: { state: 'in', completed: false, name } },
            competitors: [
              { homeAway: 'home', score: '0', team: { id: '1', abbreviation: 'ATL' } },
              { homeAway: 'away', score: '7', team: { id: '27', abbreviation: 'TB' } },
            ],
            situation,
          },
        ],
      });
    // as ESPN sent them on December 27
    const td = {
        down: -1,
        distance: 10,
        yardLine: 0,
        lastPlay: { type: { text: 'Passing Touchdown' }, team: { id: '27' } },
      },
      kick = {
        possession: '27',
        down: -1,
        distance: 0,
        yardLine: 65,
        lastPlay: { type: { text: 'Official Timeout' } },
      };
    for (const s of [td, kick]) {
      const g = feed(s);
      assert.deepEqual([g.ball, g.gets], [null, 'home']);
      const p = LIVE.chance(M, g, 0.5);
      assert(p > LIVE.chance(M, { ...g, gets: null }, 0.5) && p < 0.5);
    }
    const back = feed({
      down: 1,
      distance: 10,
      yardLine: 26,
      possessionText: 'ATL 26',
      lastPlay: { type: { text: 'Kickoff' }, team: { id: '1' } },
    });
    assert.deepEqual([back.ball, back.yards], ['home', 74]);
    assert.equal(feed({ down: -1, yardLine: 0 }).gets, null);
    assert.equal(feed(kick, 'STATUS_HALFTIME').gets, null);
    assert.equal(feed(undefined).ball, null);
  });
  test('injuries during a game: any position, back when announced or seen, trick plays ignored', () => {
    let later = ''; // a play 15 minutes on
    const teams = {
        NYJ: {
          qbs: { 'Geno Smith': -0.016, 'Cade Klubnik': -0.056 },
          regulars: [
            { name: 'Geno Smith', pos: 'QB', off: 1, def: 0, on_team: true },
            { name: 'Mason Taylor', pos: 'TE', off: 0.8, def: 0, on_team: true },
            { name: 'Joe Tippmann', pos: 'C', off: 1, def: 0, on_team: true },
          ],
        },
        BAL: {
          qbs: { 'Jacoby Brissett': 0 },
          regulars: [
            { name: 'Kyle Hamilton Jr.', pos: 'S', off: 0, def: 1, on_team: true },
            { name: 'Roquan Smith', pos: 'LB', off: 0, def: 1, on_team: true },
          ],
        },
      },
      p = {
        home: 'NYJ',
        away: 'BAL',
        home_qb: 'Geno Smith',
        away_qb: 'Jacoby Brissett',
        lineup: { home: { qb: -0.016 }, away: { qb: 0 } },
      },
      weights = { qb_change: 4, avail_off: 1, avail_def: 1.4 },
      play = (...texts) =>
        LIVE.injuries(
          {
            header: {
              competitions: [
                {
                  competitors: [
                    { homeAway: 'home', team: { id: '20' } },
                    { homeAway: 'away', team: { id: '33' } },
                  ],
                },
              ],
            },
            drives: {
              previous: [
                {
                  plays: [...texts, later].filter(Boolean).map((text, id) => ({
                    id,
                    text,
                    start: { team: { id: '20' } },
                    period: { number: text === later ? 2 : 1 },
                    clock: { displayValue: '9:00' },
                  })),
                },
              ],
            },
          },
          p,
          teams,
          weights,
        );
    const hurtQb =
      '(Shotgun) G.Smith pass incomplete short right to M.Taylor. NYJ-G.Smith was injured during the play.  PENALTY on NE-M.Williams, Roughing the Passer, 15 yards, enforced at NYJ 7 - No Play.';
    let r = play(hurtQb);
    assert.deepEqual([r.qb.home, r.out[0].name, r.push], ['Geno Smith', 'Geno Smith', 0]); // nobody has replaced him yet
    r = play(hurtQb, '(Shotgun) C.Klubnik pass short left to M.Taylor to NYJ 30 for 8 yards (K.Hamilton).');
    assert.equal(r.qb.home, 'Cade Klubnik');
    assert(Math.abs(r.push + 0.16) < 1e-9);
    assert.equal(
      play(hurtQb, 'C.Klubnik sacked at NYJ 20 for -5 yards.', 'G.Smith pass deep left to M.Taylor.').push,
      0,
    );
    assert.equal(play('M.Taylor pass short right to G.Smith for 3 yards.').qb.home, 'Geno Smith');
    r = play('B.Hall left end for 2 yards (K.Hamilton). BLT-K.Hamilton was injured during the play.');
    assert.deepEqual([r.out[0].name, r.out[0].side], ['Kyle Hamilton Jr.', 'away']);
    assert(Math.abs(r.push) < 1e-9); // listed, but not counted yet
    later = 'END QUARTER';
    r = play('B.Hall left end for 2 yards (K.Hamilton). BLT-K.Hamilton was injured during the play.');
    assert(Math.abs(r.push - 0.7) < 1e-9); // half of his team's defensive snaps, which helps the home team
    const lineman = 'B.Hall up the middle for 1 yard. NYJ-J.Tippmann was injured during the play.';
    assert(play(lineman).push < 0);
    assert.equal(
      play(lineman, 'B.Hall left end for 2 yards. ** Injury Update: NYJ-J.Tippmann has returned to the game.')
        .out.length,
      0,
    );
    assert.equal(
      play('NYJ-M.Taylor was injured during the play.', 'C.Klubnik pass short left to M.Taylor.').out.length,
      0,
    );
    assert(LIVE.shift(0.5, -0.16) < 0.5);
  });
  test('a score only counts once the feed has both the play and the points', () => {
    const a = { state: 'in', hs: 0, as: 0, play: '1', ball: 'away' },
      td = { ...a, play: '2', scored: true, ball: null };
    assert(LIVE.lagging(a, td)); // the play, not yet the points
    assert(!LIVE.lagging(a, { ...td, as: 6 }));
    assert(LIVE.lagging(a, { ...a, as: 6 })); // the points, not yet the play
    assert(!LIVE.lagging(a, { ...a, play: '2' }));
    assert(!LIVE.lagging(undefined, td));
    assert(!LIVE.lagging(a, { ...a, state: 'post', as: 6 }));
  });
  test('the live card shows the saved pick, not a later forecast or the live number', () => {
    const real = LIVE.game,
      p = F.predictions.find((x) => x.week === F.week && x.home !== 'NYJ' && x.away !== 'NYJ'),
      card = (o) => {
        LIVE.game = (id) =>
          id === p.game_id
            ? { p: 0.93, over: false, when: '4th quarter', ball: '', home: 20, away: 10, ...o }
            : null;
        S.week = F.week;
        WR.redrawGames();
        return byId.games.innerHTML.split(`data-g="${p.game_id}"`)[1].split('</summary>')[0];
      };
    if (!p) return;
    S.team = 'NYJ';
    assert(/93%[\s\S]*My pick before kickoff: [^<]*61%/.test(card({ was: 0.39 }).replace(/<b>|<\/b>/g, '')));
    assert(card({ was: 0.61, over: true, p: 1 }).includes('✓ Right'));
    assert(card({ was: 0.39, over: true, p: 1 }).includes('✗ Wrong'));
    assert(card({ was: null }).includes('not saved in time to count'));
    LIVE.game = real;
  });
  test('live season odds follow the scores, and hold every first-round pick', () => {
    const own = D.order.filter((o) => o.round === 1),
      job = {
        fixed,
        todo,
        model: F.sim,
        sims: 400,
        owner: Object.fromEntries(own.map((o) => [o.from, o.owner])),
        either: X.either.filter((e) => e.round === 1),
      };
    const a = Z.outlook(job);
    for (const t of Z.TEAMS) assert.equal(a[t].picks.length, own.filter((o) => o.owner === t).length, t);
    if (!todo.length) return;
    const [h, w] = todo[0],
      end = (x) => Z.outlook({ ...job, todo: [[h, w, x, 0], ...todo.slice(1)] }),
      won = end(1),
      lost = end(0);
    assert(Math.abs(won[h].wins - lost[h].wins - 1) < 1e-9);
    assert(won[h].playoffs >= lost[h].playoffs && won[w].playoffs <= lost[w].playoffs);
  });
  test('the playoff bracket matches the forecast, and follows results, live scores and my saved bracket', () => {
    if (!F.bracket) return; // forecasts made before this page part existed
    const ids = (L) => L.map((g) => [g.home, g.away, g.winner].join()).sort(),
      B = F.bracket,
      keep = { ...B },
      n = [X.games.length, F.predictions.length],
      live = LIVE.game;
    LIVE.game = () => null;
    assert.deepEqual(ids(CUP.build().games), ids(B.games));
    for (const g of CUP.build().games) {
      const f = B.games.find((x) => x.home === g.home && x.away === g.away);
      assert(Math.abs(f.home_prob - g.p) < 0.002, `${g.away} at ${g.home}: ${g.p} against ${f.home_prob}`);
    }
    const page = (t, team) => {
      S.team = t;
      S.week = 'playoffs';
      WR.redrawGames();
      if (team) $c({ cup: team, r: '1' });
      const h = byId.bracket.innerHTML;
      assert(h.length > 2000 && !/undefined|NaN|\[object/.test(h), `${t} ${team}`);
      assert(!/\b([Ww]e|[Oo]ur|[Uu]s)\b/.test(h), 'says "we"');
      if (team) $c({ cup: team, r: '1' });
      return h;
    };
    const $c = (d) => byId.bracket.onclick({ target: { closest: () => ({ dataset: d }) } });
    CUP.use(null);
    for (const t of Object.keys(F.teams)) page(t, B.seeds.AFC[3]);
    if (B.games.some((g) => g.over)) return; // the made-up results below need an unplayed bracket

    // the first wild card game is an upset, and the second is being played
    const wc = CUP.build().games.filter((g) => g.round === 1 && g.conf === 'AFC'),
      lose = wc[0].winner,
      up = wc[0].home === lose ? wc[0].away : wc[0].home;
    CUP.use({
      season: F.season,
      saved_at: '2027-01-15T15:00Z',
      seeds: B.seeds,
      champion: B.champion,
      games: B.games,
    });
    B.set = true;
    X.games.push({
      id: 'x',
      type: 'WC',
      home: wc[0].home,
      away: wc[0].away,
      hs: +(up === wc[0].home),
      as: +(up === wc[0].away),
    });
    F.predictions.push({
      game_id: 'y',
      type: 'WC',
      week: 19,
      date: '2027-01-17',
      home: wc[1].home,
      away: wc[1].away,
      home_prob: 0.6,
    });
    LIVE.game = (id) =>
      id === 'y' ? { p: 0.25, over: false, when: '3rd quarter', home: 3, away: 20 } : null;
    const G = CUP.build().games;
    assert(G.some((g) => g.round === 2 && [g.home, g.away].includes(up)));
    assert(!G.some((g) => g.round > 1 && [g.home, g.away].includes(lose)));
    assert(!G.find((g) => g.round === 2 && g.conf === 'AFC').sure);
    assert.equal(CUP.path(lose, G).won[4], 0);
    assert.equal(CUP.path(up, G).won[1], 1);
    assert(Math.abs(CUP.path(wc[1].home, G).won[1] - 0.25) < 1e-9);
    for (const t of B.seeds.AFC) {
      const w = CUP.path(t, G).won;
      for (let r = 2; r < 5; r++) assert(w[r] <= w[r - 1] + 1e-9 && w[r] >= 0, `${t} ${w}`);
    }
    const h = page(up, lose);
    assert(
      h.includes('My bracket has 0 of 1 right') &&
        h.includes('✗ Missed') &&
        h.includes('Their season is over'),
    );
    Object.assign(B, keep);
    X.games.length = n[0];
    F.predictions.length = n[1];
    LIVE.game = live;
    CUP.use(null);
    S.week = F.week;
  });
  test('old addresses still lead somewhere', () => {
    for (const [a, b] of [
      ['free-agents-NYJ-DT', 'team'],
      ['order-NYJ', 'draft'],
      ['mock-NYJ', 'draft'],
      ['league-NYJ', 'cap'],
      ['matchup-NYJ-BUF', 'games'],
      ['scorecard', 'record'],
      ['players-Drew-Mestemaker', 'players'],
    ]) {
      G.location.hash = '#' + a;
      on.hashchange();
      assert.equal(WR.page, b, a);
    }
  });
  test('the coach and GM section draws for all 32 teams, and suggests names only for unsettled jobs', () => {
    const C = X.coaching;
    assert.equal(Object.keys(C.teams).length, 32);
    for (const t of Object.keys(F.teams)) {
      const h = COACHES.body(t) + COACHES.teaser(t);
      assert(!/undefined|NaN|\[object/.test(h), t);
      assert.equal(
        h.includes('If they make a change'),
        COACHES.looking(t, 'hc') || COACHES.looking(t, 'gm'),
        t,
      );
      const fits = COACHES.coachFits(t).map((c) => c.name);
      assert.equal(new Set(fits).size, 3);
      assert(!fits.includes(C.teams[t].coach));
    }
    for (const x of Object.values(COACHES.board()).slice(1))
      assert.equal(new Set(Object.values(x)).size, Object.keys(x).length, 'one person was given two jobs');
  });
  test('every team has a media claim with a source, and an answer from the numbers', () => {
    const N = X.narratives;
    if (!Object.keys(N.teams).length) return; // hidden once the claims are old
    assert.equal(Object.keys(N.teams).length, 32);
    for (const [t, x] of Object.entries(N.teams)) {
      assert(/^https:/.test(x.url) && x.outlet && /^\d{4}-\d\d-\d\d$/.test(x.date), t);
      assert(['good', 'bad', 'close'].includes(x.claim), t);
      const a = NARRATIVES.answer(t, x);
      assert(!/undefined|NaN|\[object/.test(a.v + a.say + a.picture), t);
    }
  });
  test('every past week can be rewound, and says it was worked out afterwards', () => {
    G.location.hash = '#record';
    on.hashchange();
    const T = JSON.parse(fs.readFileSync(path.join(dir, 'data/rewind.json')));
    for (const [s, Y] of Object.entries(T)) {
      assert(+s < D.season, 'only finished seasons');
      for (const [w, W] of Object.entries(Y.weeks)) {
        assert(W.games.every((g) => g[2] > 0 && g[2] < 1));
        const h = REWIND.at(T, +s, +w);
        assert(!/undefined|NaN|\[object/.test(h), `${s} week ${w}`);
        assert(h.includes('worked out afterwards') && h.includes('stays out of the record'));
        if (W.odds) {
          const sum = (k) => Object.values(W.odds).reduce((a, x) => a + x[k], 0);
          assert(Math.abs(sum(0) - 14) < 0.05 && Math.abs(sum(1) - 1) < 0.02, `${s} week ${w} odds`);
        }
      }
    }
  });
  test('a claim holds only when the ranks back it', () => {
    const { verdict } = NARRATIVES;
    assert.equal(verdict('bad', [30, 25]), 'Yes');
    assert.equal(verdict('bad', [2, 5]), 'No');
    assert.equal(verdict('good', [2, 5]), 'Yes');
    assert.equal(verdict('good', [15, 18]), 'Not really');
    assert.equal(verdict('bad', [3, 30]), 'Half right');
    assert.equal(verdict('bad', [15, 30]), 'Mostly yes');
  });
  console.log(`${ran} checks passed`);
  process.exit(0);
}, 900);
process.on('uncaughtException', (e) => {
  console.error(e.message.slice(0, 600));
  process.exit(1);
});
