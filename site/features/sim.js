// Standings, tiebreakers, bracket and draft order in the browser. Same rules as engine/season.py, and test_features.js checks they agree.
// No page code in here, so it also runs under Node.
self.SEASON = (() => {
  const DIVISIONS = {
    'AFC East': ['BUF', 'MIA', 'NE', 'NYJ'],
    'AFC North': ['BAL', 'CIN', 'CLE', 'PIT'],
    'AFC South': ['HOU', 'IND', 'JAX', 'TEN'],
    'AFC West': ['DEN', 'KC', 'LAC', 'LV'],
    'NFC East': ['DAL', 'NYG', 'PHI', 'WAS'],
    'NFC North': ['CHI', 'DET', 'GB', 'MIN'],
    'NFC South': ['ATL', 'CAR', 'NO', 'TB'],
    'NFC West': ['ARI', 'LA', 'SEA', 'SF'],
  };
  const DIV = {},
    CONF = {},
    TEAMS = [];
  for (const [d, ts] of Object.entries(DIVISIONS))
    for (const t of ts) {
      DIV[t] = d;
      CONF[t] = d.slice(0, 3);
      TEAMS.push(t);
    }
  TEAMS.sort();
  const E = 1e-9,
    mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

  // results: [[home, away, points for the home team: 1, .5 or 0]]. flip(n) picks one of n teams when every tiebreaker is level.
  function standings(results, flip = () => 0) {
    const vs = {},
      memo = new Map(),
      pct = {};
    for (const t of TEAMS) vs[t] = {};
    for (const [h, a, w] of results) {
      (vs[h][a] ??= []).push(w);
      (vs[a][h] ??= []).push(1 - w);
    }
    const against = (t, keep) => {
      let s = 0,
        n = 0;
      for (const o in vs[t])
        if (keep(o))
          for (const x of vs[t][o]) {
            s += x;
            n++;
          }
      return n ? s / n : 0;
    };
    for (const t of TEAMS) pct[t] = against(t, () => true);
    const once = (k, f) => {
      if (!memo.has(k)) memo.set(k, f());
      return memo.get(k);
    };
    const div = (t) => once('d' + t, () => against(t, (o) => DIV[o] === DIV[t])),
      conf = (t) => once('c' + t, () => against(t, (o) => CONF[o] === CONF[t]));
    const sov = (t) =>
      once('v' + t, () =>
        mean(Object.entries(vs[t]).flatMap(([o, r]) => r.filter((x) => x === 1).map(() => pct[o]))),
      ); // strength of victory
    const sos = (t) =>
      once('s' + t, () => mean(Object.entries(vs[t]).flatMap(([o, r]) => r.map(() => pct[o])))); // strength of schedule
    const each = (g, f) => new Map(g.map((t) => [t, f(t)]));
    function h2h(g, wild) {
      if (wild && g.length > 2)
        return each(g, (t) => {
          const r = g.filter((o) => o !== t).map((o) => vs[t][o]);
          return !r.every(Boolean)
            ? 0
            : r.every((x) => x.every((y) => y === 1))
              ? 1
              : r.every((x) => x.every((y) => y === 0))
                ? -1
                : 0;
        }); // only a clean sweep counts
      if (g.some((t) => g.some((o) => o !== t && !vs[t][o]))) return each(g, () => 0);
      return each(g, (t) => against(t, (o) => g.includes(o)));
    }
    function common(g, wild) {
      const shared = Object.keys(vs[g[0]]).filter((o) => g.every((t) => vs[t][o]));
      if (wild && Math.min(...g.map((t) => shared.reduce((n, o) => n + vs[t][o].length, 0))) < 4)
        return each(g, () => 0);
      return each(g, (t) => against(t, (o) => shared.includes(o)));
    }
    function best(g, wild) {
      const steps = wild
        ? [(g) => h2h(g, true), (g) => each(g, conf), (g) => common(g, true)]
        : [(g) => h2h(g, false), (g) => each(g, div), (g) => common(g, false), (g) => each(g, conf)];
      steps.push(
        (g) => each(g, sov),
        (g) => each(g, sos),
      );
      g = [...g];
      outer: while (g.length > 1) {
        for (const f of steps) {
          const v = f(g),
            top = Math.max(...v.values()),
            keep = g.filter((t) => v.get(t) > top - E);
          if (keep.length < g.length) {
            g = keep;
            continue outer;
          }
        }
        return g[flip(g.length)];
      }
      return g[0];
    }
    function top(pool, wild) {
      const hi = Math.max(...pool.map((t) => pct[t]));
      let tied = pool.filter((t) => pct[t] > hi - E);
      if (wild && tied.length > 1) {
        const by = {};
        for (const t of tied) (by[DIV[t]] ??= []).push(t);
        tied = Object.values(by).map((ts) => best(ts, false));
      }
      return tied.length === 1 ? tied[0] : best(tied, wild);
    }
    function seeds(c) {
      let win = Object.entries(DIVISIONS)
          .filter(([d]) => d.startsWith(c))
          .map(([, ts]) => top(ts, false)),
        rest = TEAMS.filter((t) => CONF[t] === c && !win.includes(t));
      const out = [];
      while (win.length) {
        const t = top(win, true);
        out.push(t);
        win = win.filter((x) => x !== t);
      }
      for (let i = 0; i < 3; i++) {
        const t = top(rest, true);
        out.push(t);
        rest = rest.filter((x) => x !== t);
      }
      return out;
    }
    return { pct, sos, seeds };
  }

  // play(home, away, neutral, bye, round) returns the winner. The top seed always hosts the lowest seed left.
  function bracket(seeds, play) {
    const games = [],
      champs = {},
      go = (round, conf, home, away, neutral = false, bye = false) => {
        const winner = play(home, away, neutral, bye, round);
        games.push({ round, conf, home, away, winner, neutral, bye });
        return winner;
      };
    for (const c of ['AFC', 'NFC']) {
      const s = seeds[c],
        by = (a, b) => s.indexOf(a) - s.indexOf(b);
      const left = [s[0], go(1, c, s[1], s[6]), go(1, c, s[2], s[5]), go(1, c, s[3], s[4])].sort(by);
      const two = [go(2, c, left[0], left[3], false, true), go(2, c, left[1], left[2])].sort(by);
      champs[c] = go(3, c, ...two);
    }
    return { games, champs, champion: go(4, '', champs.AFC, champs.NFC, true) };
  }

  // Worst record first, easier schedule breaking ties, then playoff teams by the round they lost in.
  function draftOrder(st, b) {
    const out = {};
    for (const g of b.games) out[g.winner === g.home ? g.away : g.home] = g.round;
    out[b.champion] = 5;
    return [...TEAMS].sort(
      (a, c) => (out[a] || 0) - (out[c] || 0) || st.pct[a] - st.pct[c] || st.sos(a) - st.sos(c),
    );
  }

  // Small fast random numbers, so the same picks always give the same odds.
  function dice(seed) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const sig = (x) => 1 / (1 + Math.exp(-x)),
    logit = (p) => Math.log(p / (1 - p));
  // The forecast's own settings (forecast.json "sim"): how strong each team is, and how unsure to be about that.
  const cupEdge = (m, h, a, neutral, bye, round) =>
    m.amp *
    (m.fade[['WC', 'DIV', 'CON', 'SB'][round - 1]] * (m.strength[h] - m.strength[a]) +
      (neutral ? 0 : m.home) +
      (bye ? m.bye : 0));
  const cupChance = (m, ...g) => sig(cupEdge(m, ...g));

  // fixed: finished or chosen results. todo: [[home, away, chance home wins]]. known(home, away): winner if settled.
  // Playoff games use model (see above) when there is one, otherwise prob(home, away, neutral, bye).
  // For games being played now, a fourth value in todo says how much of the hidden strength shift still counts
  // (1 at kickoff, 0 at the end), and cup(home, away) gives the home team's chance in a playoff game.
  // each(standings, bracket) is called for every season played out.
  function simulate({
    fixed,
    todo,
    prob,
    model,
    known = () => null,
    cup = () => null,
    each,
    sims = 2000,
    seed = 7,
  }) {
    let rnd;
    const flip = (n) => Math.floor(rnd() * n),
      memo = new Map(),
      n = {},
      Z = {};
    if (model)
      todo = todo.map(([h, a, q, part = 1]) => [
        h,
        a,
        (part === 1 ? model.amp : Math.sqrt(1 + (Math.PI / 4) * (part * model.wobble) ** 2)) *
          logit(Math.min(1 - 1e-9, Math.max(1e-9, q))),
        part,
      ]);
    for (const t of TEAMS)
      n[t] = { wins: 0, playoffs: 0, division: 0, seed1: 0, conf_game: 0, super_bowl: 0, champion: 0 };
    const p = (h, a, x, b) => {
      const k = h + a + (x ? 1 : 0) + (b ? 1 : 0);
      if (!memo.has(k)) memo.set(k, prob(h, a, x, b));
      return memo.get(k);
    };
    const play = (h, a, x, b, r) => {
      const u = rnd(),
        q = cup(h, a);
      return (
        known(h, a) ||
        (u < (q ?? (model ? sig(cupEdge(model, h, a, x, b, r) + Z[h] - Z[a]) : p(h, a, x, b))) ? h : a)
      );
    };
    let settled, last;
    for (let i = 0; i < sims; i++) {
      rnd = dice(seed + i); // the same luck in season i whatever changed, so two runs differ only by what changed
      let seeds = settled;
      const r = fixed.slice();
      if (model)
        for (const t of TEAMS)
          Z[t] = model.wobble * Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd()); // one draw per team, kept all season
      for (const [h, a, q, part] of todo)
        r.push([h, a, rnd() < (model ? sig(q + part * (Z[h] - Z[a])) : q) ? 1 : 0]);
      for (const [h, a, w] of r) {
        n[h].wins += w;
        n[a].wins += 1 - w;
      }
      if (!seeds) {
        last = standings(r, flip);
        seeds = { AFC: last.seeds('AFC'), NFC: last.seeds('NFC') };
        if (!todo.length) settled = seeds;
      }
      for (const c of ['AFC', 'NFC']) {
        seeds[c].forEach((t, k) => {
          n[t].playoffs++;
          if (k < 4) n[t].division++;
        });
        n[seeds[c][0]].seed1++;
      }
      const b = bracket(seeds, play);
      for (const g of b.games)
        if (g.round === 3) {
          n[g.home].conf_game++;
          n[g.away].conf_game++;
        } else if (g.round === 4) {
          n[g.home].super_bowl++;
          n[g.away].super_bowl++;
        }
      n[b.champion].champion++;
      each?.(last, b);
    }
    for (const t of TEAMS) for (const k in n[t]) n[t][k] /= sims;
    return n;
  }

  // Season odds plus every team's first-round picks, from plain data, so it can run in a background worker.
  // owner: {original team: who has the pick}. either: swapped picks, where one side takes the earlier of two.
  // settled: {"BUF-NYJ": winner} and cup: {"home-away": home team's chance} for playoff games.
  function outlook({ owner, either, settled = {}, cup = {}, ...o }) {
    const spots = {};
    let n = 0;
    const odds = simulate({
      ...o,
      known: (h, a) => settled[[h, a].sort().join('-')],
      cup: (h, a) => cup[h + '-' + a],
      each(st, b) {
        const at = {},
          got = {};
        draftOrder(st, b).forEach((t, i) => (at[t] = i + 1));
        const own = { ...owner };
        for (const e of either) {
          const [first, second] = [...e.teams].sort((a, b) => at[a] - at[b]);
          own[first] = e.take;
          own[second] = e.keep;
        }
        for (const t of TEAMS) (got[own[t]] ??= []).push(at[t]);
        for (const t in got)
          got[t].sort((a, b) => a - b).forEach((x, i) => ((spots[t] ??= [])[i] = (spots[t][i] || 0) + x));
        n++;
      },
    });
    for (const t of TEAMS) odds[t].picks = (spots[t] || []).map((x) => x / n);
    return odds;
  }
  return { outlook, DIVISIONS, DIV, CONF, TEAMS, standings, bracket, draftOrder, simulate, cupChance, dice };
})();
