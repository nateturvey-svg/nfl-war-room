// The advice: who fits, who is realistic, where each free agent lands and what each team should do.
// Nothing here touches the page, so test_advice.mjs can run it on the real data. app.js calls Advice.use(F,D,S) once the numbers load.
globalThis.Advice = (() => {
  let F,
    D,
    S,
    cache = {};
  const use = (f, d, s) => {
    F = f;
    D = d;
    S = s;
    cache = {};
  };
  const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  const POS = {
    QB: 'Quarterback',
    RB: 'Running back',
    WR: 'Wide receiver',
    TE: 'Tight end',
    OL: 'Offensive line',
    IDL: 'Defensive tackle',
    EDGE: 'Edge rusher',
    LB: 'Linebacker',
    CB: 'Cornerback',
    S: 'Safety',
  };
  const ord = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'),
    pct = (p, d = 0) =>
      p > 0 && p < 0.005 ? '<1%' : p < 1 && p > 0.995 ? '>99%' : (100 * p).toFixed(d) + '%',
    a = (p) => (/^(8|11%|18%)/.test(pct(p)) ? 'an ' : 'a ') + pct(p), // a 22%, an 83%
    cl = (x, a, b) => Math.min(b, Math.max(a, x));
  const nm = (t) => F.teams[t].name,
    rec = (t) => {
      const r = F.teams[t].record;
      return r[2] ? r.join('-') : r[0] + '-' + r[1];
    },
    day = (d) =>
      new Date(d + 'T12:00').toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });
  const last = (t) => nm(t).split(' ').pop(),
    m1 = (x) => (x < 0 ? '−$' : '$') + Math.abs(x).toFixed(1) + 'M',
    m0 = (x) => (x < 0 ? '−$' : '$') + Math.abs(Math.round(x)) + 'M',
    dt = (p) => (p === 'IDL' ? 'DT' : p);
  const room = (t) => D.room.teams[t].space + S.cap - D.room.cap;
  const real = (p, t) => (p.real * Math.exp(D.gms[t].premium) * S.cap) / D.room.cap; // what this team's GM would likely pay under the chosen cap
  const usable = (t) => Math.max(room(t), Math.min(room(t) + 60, 20)); // teams over the cap usually free up money by reworking contracts
  const tight = (p, t) => cl(1 - Math.max(0, usable(t)) / Math.max(1, 0.5 * real(p, t)), 0, 1); // a first-year cap hit is roughly half the yearly price
  const taggable = (p) => p.type === 'Unrestricted' && p.real >= 0.85 * D.room.tags[p.pos];
  const need = (t, p) => {
    const u = D.teams[t][p],
      bad = 100 / (1 + Math.exp(1.7 * u.z));
    if (p === 'QB') {
      const gone = 100 * (1 - D.qbs[t].chance);
      return (1 - S.exp / 100) * (0.4 * bad + 0.6 * gone) + (S.exp / 100) * gone;
    }
    return (1 - S.exp / 100) * bad + S.exp * Math.min(1, u.expiring);
  };
  function wants(t, p, skill) {
    // how much each skill matters for this team
    const u = D.teams[t][p].skills,
      k = Object.keys(u);
    if (skill !== 'auto' && k.includes(skill))
      return Object.fromEntries(k.map((x) => [x, x === skill ? 0.85 : 0.15 / (k.length - 1)]));
    const w = k.map((x) => Math.max(0.15, 0.6 - u[x].z)),
      s = w.reduce((a, b) => a + b, 0);
    return Object.fromEntries(k.map((x, i) => [x, w[i] / s]));
  }
  function skillFit(sk, w) {
    let a = 0,
      b = 0;
    for (const k in w)
      if (sk[k] != null) {
        a += w[k] * sk[k];
        b += w[k];
      }
    return b >= 0.3 ? (a / b) * b + 40 * (1 - b) : null;
  }
  const steady = (w, p) =>
    Object.fromEntries(Object.entries(w).map(([k, v]) => [k, v * (D.carry[p]?.[k] ?? 0.3)])); // trust a skill as much as it has carried over from year to year
  const drFit = (p, w, hunting) => {
    const k = hunting ? 0.4 : 0.15;
    const b = cl(100 - (p.rank - 1) * 0.5, 5, 100),
      s = skillFit(p.skills, w);
    return Math.round(s == null ? b : k * s + (1 - k) * b);
  };
  const picks = (t) =>
    D.order
      .filter((o) => o.owner === t)
      .map((o) => o.pick)
      .sort((a, b) => a - b);
  const SLOTS = { QB: 1, RB: 1, WR: 3, TE: 1, OL: 5, IDL: 2, EDGE: 2, LB: 2, CB: 3, S: 2 };
  const starterQB = (t) => D.qbs[t].qbs.reduce((a, b) => (b.chance > a.chance ? b : a), { chance: 0 });
  const openings = (t, p) =>
    p === 'QB'
      ? starterQB(t).chance >= 0.6
        ? 0
        : 1
      : Math.max(
          0,
          SLOTS[p] -
            D.teams[t][p].players.filter((x) => (x.end || 0) > D.season && (x.impact ?? 0) >= 60).length,
        );
  const ranked = (t) =>
    D.positions
      .map((p) => [p, need(t, p)])
      .sort((a, b) => b[1] - a[1])
      .filter(([p]) => p !== 'QB' || openings(t, p))
      .map((x) => x[0]);
  const top4 = (t) => ranked(t).slice(0, 4);
  const phi = (x) => {
    const t = 1 / (1 + 0.2316419 * Math.abs(x)),
      d =
        0.3989423 *
        Math.exp((-x * x) / 2) *
        t *
        (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
    return x > 0 ? 1 - d : d;
  };
  // Quarterbacks go earlier than they rank. In the 2010-2026 drafts, those ranked in ESPN's top 10 went at a median pick of 2, 11th to 20th at about 10, and lower ones got no lift.
  const lift = (p) => (p.pos === 'QB' ? Math.exp(-((p.rank / 11) ** 2)) : 0),
    slot = (p) => p.rank / (1 + 2.2 * lift(p));
  // How much a need counts. For a top quarterback it counts more, set by hand so a team that needs one takes him first overall, as in all 13 drafts since 2010 with a top-10 quarterback.
  const pull = (p) => 0.86 + 1.5 * lift(p);
  const slide = (p, k) => 1 - phi((Math.log(k - 0.5) - Math.log(Math.max(1, slot(p)) * 1.1)) / 0.5); // how far players have landed from their rank since 2011
  // ---- one draft forecast, used on every page ----
  // How much a team likes a player at a pick. Reaching costs a lot, a player who slid costs nothing, and need breaks near-ties.
  const likes = (o, x, needOf, had, drift) => {
    const at = slot(x) * (drift?.get(x) ?? 1),
      reach = Math.min(0, (Math.log(o.pick) - Math.log(at * 1.1)) / 0.5);
    return (
      (Math.exp((-reach * reach) / 2) / at) *
      Math.exp((pull(x) * needOf(o.owner, x.pos)) / 100) *
      (had[o.owner + x.pos] ? 0.4 : 1)
    );
  };
  const LOOSE = 1.6, // how often teams pass on the player they should like best; higher means less often
    DRIFT = 0.45, // how far boards move before the draft. Set so players land as far from their rank as they have since 2011
    RUNS = 200;
  function dice(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // A player's stock in one run of the draft: 1 is where the boards have him today.
  const drifted = (rnd) =>
    Math.exp(DRIFT * Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd()));
  // Plays the draft out 200 times. gone[name][k] is how often he went before pick k, took[pick][name] how often he went there.
  // likeliest is the version where every team takes the player it likes best.
  let drafts = {};
  function draftOdds() {
    const key = S.exp;
    if (drafts.data === D && drafts.key === key) return drafts.out;
    const L = [...D.prospects].sort((a, b) => slot(a) - slot(b)),
      n = L.length,
      last = D.order.length,
      base = L.map(slot),
      now = Float64Array.from(base), // where the boards have each player in this run
      at = now.map((x) => Math.log(x * 1.1)),
      row = L.map((x, i) => i),
      T = {},
      took = {},
      gone = L.map(() => new Float64Array(last + 2)),
      likeliest = [];
    const spot = L.map((x) => D.positions.indexOf(x.pos)),
      QB = D.positions.indexOf('QB');
    for (const t in D.teams)
      T[t] = {
        had: new Uint8Array(D.positions.length),
        qb: openings(t, 'QB') > 0,
        v: L.map((x) => Math.exp((pull(x) * need(t, x.pos)) / 100)),
      };
    const rnd = dice(11),
      left = new Uint8Array(n),
      top = new Int32Array(8),
      val = new Float64Array(8);
    for (let r = 0; r <= RUNS; r++) {
      left.fill(1);
      if (r) {
        for (let i = 0; i < n; i++) at[i] = Math.log((now[i] = base[i] * drifted(rnd)) * 1.1);
        row.sort((a, b) => now[a] - now[b]);
      }
      for (const t in T) T[t].had.fill(0);
      let from = 0;
      for (const o of D.order) {
        const team = T[o.owner],
          k = Math.log(o.pick);
        while (from < n && !left[row[from]]) from++;
        let m = 0,
          seen = 0;
        for (let q = from; q < n && seen < 45; q++) {
          const i = row[q];
          if (!left[i]) continue;
          seen++;
          const before = team.had[spot[i]];
          if (spot[i] === QB && (!team.qb || before)) continue;
          const z = Math.min(0, (k - at[i]) / 0.5),
            v = (team.v[i] / now[i]) * Math.exp((-z * z) / 2) * (before ? 0.4 : 1);
          let j = m < 8 ? m++ : v > val[7] ? 7 : -1;
          if (j < 0) continue;
          for (; j > 0 && val[j - 1] < v; j--) {
            val[j] = val[j - 1];
            top[j] = top[j - 1];
          }
          val[j] = v;
          top[j] = i;
        }
        if (!m) break;
        let c = 0;
        if (r) {
          let all = 0;
          for (let j = 0; j < m; j++) all += val[j] ** LOOSE;
          let x = rnd() * all;
          while (c < m - 1 && (x -= val[c] ** LOOSE) > 0) c++;
        }
        const i = top[c];
        left[i] = 0;
        team.had[spot[i]] = 1;
        if (r) {
          gone[i][o.pick + 1]++;
          (took[o.pick] ??= {})[L[i].name] = (took[o.pick][L[i].name] || 0) + 1 / RUNS;
        } else likeliest.push({ o, x: L[i], next: [...top.slice(1, m)].map((j) => L[j]) });
      }
    }
    for (const g of gone) for (let k = 1; k < g.length; k++) g[k] += g[k - 1];
    drafts = {
      data: D,
      key,
      out: { gone: new Map(L.map((x, i) => [x.name, gone[i].map((v) => v / RUNS)])), took, likeliest },
    };
    return drafts.out;
  }
  const there = (p, k) => 1 - (draftOdds().gone.get(p.name)?.[k] ?? 0);
  const mv = (k) => Math.exp(-0.0658 * Math.pow(k - 1, 0.8146)); // what teams have paid for picks in 422 trades since 2006
  // The plan takes the same player the likeliest draft gives this team, so the plan and the mock draft never disagree.
  const draftPlan = (t) =>
    draftOdds()
      .likeliest.filter(({ o }) => o.owner === t && o.round <= 3)
      .map(({ o, x, next }) => ({ o, x, p: there(x, o.pick), alt: next.slice(0, 2) }));
  function moveUp(t) {
    const P = D.order.filter((o) => o.owner === t).sort((a, b) => a.pick - b.pick),
      f = P[0];
    if (!f || openings(t, 'QB') === 0 || starterQB(t).chance >= 0.45) return null;
    const q = D.prospects
      .filter((x) => x.pos === 'QB' && x.rank <= 12 && there(x, f.pick) < 0.5)
      .sort((a, b) => a.rank - b.rank)[0];
    if (!q || f.pick > 14) return null;
    let k = f.pick;
    while (k > 1 && there(q, k) < 0.6) k--;
    const seller = D.order.find((o) => o.pick === k).owner;
    if (openings(seller, 'QB') && starterQB(seller).chance < 0.45) return null; // a team that needs him itself won't sell the pick
    const gap = mv(k) - mv(f.pick),
      pay = P.slice(1)
        .filter((o) => mv(o.pick) >= gap * 0.75 && mv(o.pick) <= gap * 1.6)
        .sort((a, b) => Math.abs(mv(a.pick) - gap) - Math.abs(mv(b.pick) - gap))[0];
    return k < f.pick ? { q, k, from: f.pick, p: there(q, f.pick), pay } : null;
  }
  const MOVE = {
    CB: -1.61,
    EDGE: -1.35,
    IDL: -1.5,
    LB: -2.25,
    OL: -1.12,
    RB: -2.6,
    S: -1.98,
    TE: -2.65,
    WR: -1.46,
  }; // learned from 2,560 team and position offseasons, 2019-2026
  const likely = (t, p) => {
    const u = D.teams[t][p];
    if (p === 'QB') return 1 - starterQB(t).chance;
    return (
      1 /
      (1 + Math.exp(-(MOVE[p] + 2.18 * (0.65 / (1 + Math.exp(1.7 * u.z)) + 0.35 * Math.min(1, u.expiring)))))
    );
  };
  const pickOdds = (t, k) =>
    Object.entries(draftOdds().took[k] || {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([n, v]) => [D.prospects.find((x) => x.name === n), v]);
  // ---- how good a player is ----
  const USUAL = {
    QB: 0.84,
    RB: 0.42,
    WR: 0.61,
    TE: 0.5,
    IDL: 0.49,
    EDGE: 0.54,
    LB: 0.68,
    CB: 0.66,
    S: 0.79,
    OL: 0.9,
  }; // snap share of a typical starter, 2019-2025
  // Few snaps say little, so pull those skill numbers toward average. This ranked 7,981 player seasons slightly better, most of all part-time players.
  const trust = (p) => {
    const r = Math.min(1, (p.share || 0) / USUAL[p.pos]);
    return (r / (r + 0.8)) * 1.8;
  };
  const thin = (p) => (p.share || 0) < 0.4 * USUAL[p.pos];
  const HURT = 8;
  function faFit(p, w, t, hunting) {
    const c = steady(w, p.pos),
      n = sum(c) || 1,
      z = trust(p),
      sk = Object.fromEntries(
        Object.entries(p.skills).map(([k, v]) => [k, v == null ? v : 45 + (v - 45) * z]),
      ),
      s =
        p.pos === 'OL'
          ? (sk.discipline ?? null)
          : skillFit(sk, Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v / n]))),
      k = p.pos === 'OL' ? 0.1 : hunting ? 0.5 : 0.35,
      v = p.impact ?? p.pay_pct ?? 0;
    return Math.round(
      cl(
        (s == null ? v : (1 - k) * v + k * s) - (p.ir ? HURT : 0) - (t === p.team ? 0 : 20 * tight(p, t)),
        1,
        99,
      ),
    );
  }
  const scoreName = (p) => (p === 'OL' ? 'Player quality' : 'Fit'); // public stats can't tell one line's needs from another's
  const quality = (p) =>
    faFit(
      p,
      Object.fromEntries(Object.keys(D.teams[p.team || 'NYJ'][p.pos].skills).map((k) => [k, 1])),
      p.team,
    );
  const poorPasser = (p) => p.pos === 'QB' && (p.skills.passing ?? 50) < 20 && !thin(p);
  // ---- who is really in play ----
  function verdict(p, t) {
    // [2 realistic, 1 possible, 0 no; why]
    if (p.team === t) return [2, 'Your own free agent'];
    if (p.pos === 'QB' && !openings(t, 'QB')) return [0, `${starterQB(t).name} has the job`];
    if (!openings(t, p.pos)) return [0, `no starting spot open at ${POS[p.pos].toLowerCase()}`];
    if (tight(p, t) > 0.5) return [0, 'too expensive for the cap room'];
    const q = quality(p);
    if (poorPasser(p)) return [0, 'one of the least productive passers in the league this year'];
    if (q < 40) return [0, 'hasn’t played well enough to start'];
    const go = 1 - (p.stay ?? 0.4),
      why = [];
    if (q < 60 || (p.impact ?? 0) < 45) why.push('more of a stopgap than an answer');
    if (p.ir) why.push('on injured reserve');
    if (thin(p)) why.push('barely played this year');
    if (p.type === 'Restricted') why.push(`the ${last(p.team)} can match any offer`);
    if (taggable(p)) why.push('may be tagged first');
    if (go < 0.5) why.push(`${pct(1 - go)} chance he stays with the ${last(p.team)}`);
    if (tight(p, t) > 0) why.push('tight under the cap');
    if (!ranked(t).slice(0, 6).includes(p.pos)) why.push('not a top need');
    return why.length
      ? [1, why.join(', ')]
      : [2, `${pct(go)} chance he leaves the ${last(p.team)}, and the ${last(t)} have a spot and the money`];
  }
  // ---- the direction ----
  const SHORT = {
    allin: 'going all in',
    build: 'keeping the core and the picks',
    retool: 'selling a veteran for picks',
    tear: 'tearing it down',
  };
  const GROUP = {
    QB: 'quarterback',
    RB: 'running backs',
    WR: 'receivers',
    TE: 'tight ends',
    OL: 'offensive line',
    IDL: 'defensive tackles',
    EDGE: 'edge rushers',
    LB: 'linebackers',
    CB: 'cornerbacks',
    S: 'safeties',
  };
  // The direction, as [headline, reason], in terms of this team's own quarterback, holes and odds.
  function stance(k, P, t) {
    const q = P.qb,
      set = q.chance >= 0.6,
      star = set && q.rating >= 0.5,
      hole = GROUP[ranked(t).find((p) => p !== 'QB')],
      place = `They rank ${ord(P.place)} once the schedule is counted`,
      odds = P.playoffs > 0 && P.playoffs < 1 ? ` and have ${a(P.playoffs)} chance to make the playoffs` : '',
      vet = P.sell[0]?.name;
    if (k === 'allin')
      return [
        `Go all in, starting with the ${hole}`,
        `${place}${odds}. This is the group’s best shot, so trade for help now.`,
      ];
    if (k === 'tear')
      return [
        'Tear it down',
        `${place}, and the help they need is years away.${vet ? ` Trade ${vet} and the other older stars, and take the picks.` : ''}`,
      ];
    if (k === 'retool')
      return [
        star || P.next >= 0
          ? `Sell ${vet || 'one veteran'} and stay in the race`
          : `Sell ${vet || 'a veteran'} for picks`,
        `${place}${odds}. ${vet || 'An older starter'} still brings back a pick today, and that money can go to the ${hole}.`,
      ];
    if (P.next >= 2)
      return set
        ? [
            `Keep the core and fix the ${hole}`,
            `${place}${odds}. ${q.name} is back next year, so the ${hole} ${hole === GROUP.OL ? 'matters' : 'matter'} more than a big trade. Don’t give up picks for one.`,
          ]
        : [
            'Keep the core and find a quarterback',
            `${place}${odds}, and the one thing missing for next year is a sure starter at quarterback.`,
          ];
    if (star)
      return [
        `Reload around ${q.name}`,
        `${place}, but the hardest piece is in place. Spend the picks on the players around him, ${hole} first.`,
      ];
    if (!set && P.playoffs >= 0.5)
      return [
        'Stay in the race and find a quarterback',
        `${place}${odds}, with no sure starter for next year. Keep the picks that can fix that.`,
      ];
    if (!set)
      return [
        'Find a quarterback and keep every pick',
        `${place}, and ${q.name ? `${q.name} has ${q.chance < 0.5 ? 'only ' : ''}${a(q.chance)} chance to start next year` : 'next year’s starter probably isn’t here yet'}. Use the picks on that search instead of trading them away.`,
      ];
    return P.next >= 0
      ? [
          `Keep the picks and fix the ${hole}`,
          `${place}${odds}. That’s good enough to be in it and not good enough to buy a title, so let the draft close the gap.`,
        ]
      : (D.teams[t].QB.players.find((p) => p.name === q.name)?.age ?? 30) < 27
        ? [
            `Give ${q.name} a real chance`,
            `${place}, but ${q.name} is young and probably keeps the job (${pct(q.chance)}). Fix the ${hole} around him before judging him.`,
          ]
        : [
            `Build around ${q.name}`,
            `${place}, but ${q.name} probably keeps the job (${pct(q.chance)}). Keep every pick and start with the ${hole}.`,
          ];
  }
  function way(t) {
    const P = D.plans.teams[t],
      [name, why] = stance(P.best, P, t);
    return { key: P.best, close: !!P.close, other: P.other && SHORT[P.other], name, why };
  }
  // The first thing the plan says about a team: what it does best, what it does worst, and the odd fact about its money, picks or past.
  function facts(t) {
    const SAY = {
        QB: { passing: 'passing value', accuracy: 'passing accuracy' },
        RB: {
          rushing: 'rushing',
          power: 'yards after contact',
          receiving: 'catching passes out of the backfield',
        },
        WR: {
          production: 'receiver production',
          efficiency: 'receiver efficiency',
          separation: 'receivers getting open',
        },
        TE: { production: 'tight end production', efficiency: 'tight end efficiency' },
        OL: { pass_block: 'pass protection', run_block: 'run blocking' },
        IDL: { run_stop: 'run stopping at defensive tackle', pressure: 'pass rush from defensive tackle' },
        EDGE: { pressure: 'pass rush off the edge', run_stop: 'run stopping off the edge' },
        LB: {
          run_stop: 'run stopping at linebacker',
          coverage: 'coverage at linebacker',
          tackling: 'tackling at linebacker',
        },
        CB: {
          coverage: 'coverage at cornerback',
          ball: 'ball skills at cornerback',
          tackling: 'tackling at cornerback',
        },
        S: {
          coverage: 'coverage at safety',
          ball: 'ball skills at safety',
          run_stop: 'run support at safety',
          tackling: 'tackling at safety',
        },
      },
      WEIGHT = { QB: 3, OL: 2, EDGE: 2, CB: 2, WR: 2, IDL: 1.5 },
      L = D.positions.flatMap((p) =>
        Object.entries(D.teams[t][p].skills).map(([k, v]) => ({
          rank: v.rank,
          w: WEIGHT[p] || 1,
          say: `${ord(v.rank)} in ${SAY[p][k] || D.skills[p][k].label.toLowerCase()}`,
        })),
      ),
      best = [...L].sort((a, b) => a.rank - a.w - (b.rank - b.w))[0],
      worst = [...L].sort((a, b) => b.rank + b.w - (a.rank + a.w))[0];
    const P = D.plans.teams[t],
      r = room(t),
      place = 1 + Object.keys(D.teams).filter((x) => room(x) > r).length,
      top = D.order.filter((o) => o.owner === t && o.pick <= 100).length,
      dry = P.history.playoff_win ? D.season - P.history.playoff_win : 99,
      c = [
        [r < 0 ? 40 - r : 0, `They’re also ${m0(-r)} over next year’s cap.`],
        [
          place <= 5 ? 40 - place * 3 : 0,
          `They have ${m0(r)} in cap room, ${place === 1 ? 'the most' : `${ord(place)} most`} in the league.`,
        ],
        [top >= 5 ? 20 + top * 2 : 0, `They have ${top} picks in the top 100.`],
        [
          top <= 2 ? 34 : 0,
          `They have only ${top || 'no'} ${top === 1 ? 'pick' : 'picks'} in the top 100.`.replace(
            'only no',
            'no',
          ),
        ],
        [
          dry >= 9 ? 20 + Math.min(dry, 30) / 2 : 0,
          `They haven’t won a playoff game since ${dry === 99 ? 'before 1999' : `the ${P.history.playoff_win} season`}.`,
        ],
        [P.history.coaches >= 4 ? 27 : 0, `They’ve had ${P.history.coaches} head coaches in 10 years.`],
        [5, `They have ${m0(r)} in cap room and ${top} picks in the top 100.`],
      ].sort((a, b) => b[0] - a[0])[0][1];
    return `The ${last(t)} are ${best.say} and ${worst.say}. ${c}`;
  }
  const contending = (t) =>
    D.plans.teams[t].next >= 2 || (D.plans.teams[t].playoffs >= 0.5 && D.plans.teams[t].next >= 0);
  const style = (t) =>
    ({
      allin: { age: 32, spend: 0.9, n: 4 },
      retool: { age: 28, spend: 0.5, n: 3 },
      tear: { age: 26, spend: 0.25, n: 2 },
    })[way(t).key] ||
    (contending(t)
      ? { age: 33, spend: 0.6, n: usable(t) > 50 ? 4 : 3 }
      : { age: 29, spend: 0.5, n: usable(t) > 50 ? 5 : 3 });
  const bridge = (p, t) =>
    faFit(p, wants(t, 'QB', 'auto'), t) -
    0.6 * real(p, t) -
    (contending(t) ? 0 : 3 * Math.max(0, (p.age || 27) - 33)); // same rule for a team's own quarterback and everyone else's
  // ---- one market for all 32 teams ----
  // First each team decides on its own free agents. Then every team bids for the players it wants most, a player takes his best offer,
  // and a team that loses out moves to its next choice. So each player lands once. opts: skip (teams that don't bid), taken (ids off the market), cut (extra players).
  function market(opts = {}) {
    const key = JSON.stringify([S.cap, S.exp, opts]);
    if (cache.key !== key) cache = { key, out: run(opts) };
    return cache.out;
  }
  function run({ skip = [], taken = [], cut = [] }) {
    const gone = new Set(taken),
      pool = [...D.free_agents, ...cut].filter((p) => !gone.has(p.id)),
      bids = Object.keys(D.teams).filter((t) => !skip.includes(t)),
      land = {},
      T = {},
      cost = (p, t) => 0.5 * real(p, t);
    const set = (p, team, others = []) =>
      (land[p.id] = { team, stays: team === p.team, price: team ? real(p, team) : null, others });
    for (const t of bids) {
      const s = style(t);
      let left = usable(t) * 0.75,
        tagged = false;
      const own = [];
      for (const p of pool.filter((p) => p.team === t).sort((a, b) => b.real - a.real)) {
        const c = real(p, t),
          age = Math.floor(p.age || 27),
          v = quality(p),
          limit = s.age + (s.age < 30 ? 1 : 0),
          say = (call, why) => {
            own.push({ p, call, why });
            if (call !== 'Let him go') {
              left -= call.startsWith('Tag') ? D.room.tags[p.pos] : 0.5 * c;
              set(p, t);
            }
          };
        if (p.pos === 'QB') continue; // settled in the bidding below, by the same rules as any other quarterback
        if (p.type === 'Restricted' && v >= 50)
          say('Keep on a tender', 'a one-year tender is cheap and lets them match any offer');
        else if (v < 60)
          say(
            'Let him go',
            p.ir ? 'too much to pay for a player coming off an injury' : 'replaceable at the price',
          );
        else if (age > limit) say('Let him go', `age ${age} doesn’t fit the plan`);
        else if (!tagged && taggable(p) && v >= 70 && left > D.room.tags[p.pos]) {
          tagged = true;
          say('Tag or extend', `the tag costs ${m1(D.room.tags[p.pos])} and buys time for a long deal`);
        } else if (taggable(p) && v < 70)
          say('Let him go', `${m0(c)} a year is star money, and he hasn’t played like one`);
        else if (0.5 * c <= left) say('Re-sign', `${m0(c)} a year is fair for age ${age}`);
        else say('Let him go', 'the money runs out before his turn');
      }
      T[t] = { own, sign: [], money: Math.max(0, (left + usable(t) * 0.25) * s.spend), s };
    }
    // what each team would like, best first
    const open = pool.filter((p) => !land[p.id]),
      wish = {};
    for (const t of bids) {
      const s = T[t].s,
        tops = ranked(t).slice(0, usable(t) > 50 ? 8 : 6),
        L = [];
      const wantsQB = openings(t, 'QB') && starterQB(t).chance < 0.45;
      for (const p of open) {
        if (!verdict(p, t)[0] || p.ir || thin(p)) continue;
        if (p.pos === 'QB') {
          if (wantsQB && real(p, t) <= 30 && quality(p) >= 45) L.push([p, 200 + bridge(p, t)]);
          continue;
        }
        if (
          p.team === t ||
          p.type !== 'Unrestricted' ||
          (p.age || 27) >= s.age + 1 ||
          !tops.includes(p.pos) ||
          quality(p) < 50
        )
          continue;
        L.push([p, faFit(p, wants(t, p.pos, 'auto'), t) * (0.45 + (0.55 * need(t, p.pos)) / 100)]);
      }
      wish[t] = L.sort((a, b) => b[1] - a[1]).map((x) => x[0]);
    }
    const offer = (p, t) =>
      real(p, t) *
      (1 + (0.3 * need(t, p.pos)) / 100) *
      (1 + 0.015 * cl(D.plans.teams[t].next, -5, 6)) *
      (p.team === t ? 1.1 : 1); // money first, then a job that's open and a team that wins
    const no = Object.fromEntries(bids.map((t) => [t, new Set()])),
      held = {},
      tried = {};
    let moved = true;
    while (moved) {
      moved = false;
      for (const t of bids) {
        const mine = open.filter((p) => held[p.id] === t);
        let money = T[t].money - mine.reduce((a, p) => a + cost(p, t), 0);
        for (const p of wish[t]) {
          if (
            no[t].has(p.id) ||
            mine.includes(p) ||
            mine.length >= T[t].s.n ||
            mine.some((x) => x.pos === p.pos) ||
            (cost(p, t) > money && p.pos !== 'QB')
          )
            continue;
          (tried[p.id] ??= []).push(t);
          const was = held[p.id];
          if (was && offer(p, was) >= offer(p, t)) {
            no[t].add(p.id);
            continue;
          }
          if (was) no[was].add(p.id);
          held[p.id] = t;
          mine.push(p);
          money -= cost(p, t);
          moved = true;
        }
      }
    }
    const suitors = (p, win) =>
      [
        ...new Set([
          ...(tried[p.id] || []).sort((a, b) => offer(p, b) - offer(p, a)),
          ...bids.filter((t) => wish[t].slice(0, 12).includes(p)).sort((a, b) => offer(p, b) - offer(p, a)),
        ]),
      ]
        .filter((t) => t !== win && t !== p.team)
        .slice(0, 3);
    for (const p of open) {
      const t = held[p.id];
      if (t) {
        set(p, t, suitors(p, t));
        if (t !== p.team) T[t].sign.push(p);
      } else if (
        bids.includes(p.team) &&
        p.pos !== 'QB' &&
        openings(p.team, p.pos) &&
        quality(p) >= 50 &&
        (p.age || 27) < 33
      )
        set(p, p.team, suitors(p, p.team)); // nobody bid enough, so he goes back
      else set(p, null, suitors(p, null));
    }
    for (const t of bids) {
      T[t].sign = wish[t].filter((p) => T[t].sign.includes(p));
      for (const p of pool.filter((p) => p.team === t && p.pos === 'QB').sort((a, b) => b.real - a.real)) {
        const age = Math.floor(p.age || 27),
          l = land[p.id];
        T[t].own.push({
          p,
          call: l.stays ? 'Re-sign' : 'Let him go',
          why: l.stays
            ? `the best bridge they can get, at about ${m0(l.price)} a year`
            : !openings(t, 'QB')
              ? `${starterQB(t).name} has the job`
              : poorPasser(p)
                ? 'one of the least productive passers in the league'
                : T[t].sign.some((x) => x.pos === 'QB')
                  ? `${T[t].sign.find((x) => x.pos === 'QB').name} is the better buy`
                  : l.team
                    ? `the ${last(l.team)} can offer more`
                    : p.ir || thin(p)
                      ? 'too little to go on this year'
                      : 'not good enough to start',
        });
      }
      T[t].own.sort((a, b) => b.p.real - a.p.real);
    }
    return { land, teams: Object.fromEntries(bids.map((t) => [t, { sign: T[t].sign, own: T[t].own }])) };
  }
  const landing = (p) => market().land[p.id] || null,
    signings = (t) => market().teams[t].sign,
    ownCall = (p) => market().teams[p.team]?.own.find((x) => x.p.id === p.id) || null;
  const ownCalls = (t) =>
    market()
      .teams[t].own.filter((x) => real(x.p, t) >= 3)
      .slice(0, 8)
      .map((x) => [x.p, x.call, x.why]);
  // The prediction: chance each outside free agent ends up here, from who needs him, who can pay and who usually spends.
  function arrivals(t) {
    if (!cache.go || cache.gokey !== S.cap + ' ' + S.exp) {
      const avg = sum(Object.fromEntries(Object.entries(D.gms).map(([k, g]) => [k, g.outside]))) / 32;
      cache.gokey = S.cap + ' ' + S.exp;
      cache.go = D.free_agents.map((p) => {
        const w = Object.keys(D.teams)
            .filter((x) => x !== p.team)
            .map((x) => [
              x,
              openings(x, p.pos)
                ? likely(x, p.pos) * (1 - tight(p, x)) * Math.sqrt(D.gms[x].outside / avg)
                : 0,
            ]),
          n = w.reduce((a, x) => a + x[1], 0) || 1;
        return [p, Object.fromEntries(w.map(([x, v]) => [x, ((1 - (p.stay ?? 0.4)) * v) / n]))];
      });
    }
    return cache.go
      .map(([p, w]) => [p, w[t] || 0])
      .filter(([p, v]) => v > 0 && p.real >= 5)
      .sort((a, b) => b[1] * b[0].real - a[1] * a[0].real)
      .filter(([p], i, L) => L.findIndex((x) => x[0].pos === p.pos) === i);
  }
  const list = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1));
  function landText(p) {
    const l = landing(p);
    if (!l) return '';
    const o = l.others.map((t) => 'the ' + last(t)),
      also = o.length ? ` Also in on him: ${list(o)}.` : '';
    return l.stays
      ? `I have him staying with the ${last(p.team)}.${also}`
      : l.team
        ? `I have him signing with the ${last(l.team)} for about ${m0(l.price)} a year.${also}`
        : `I don’t have anyone signing him as a starter in the first wave.${also}`;
  }
  // ---- trades: each veteran goes to one team ----
  const AVPICK = [
      [40, 'a first-round pick'],
      [16, 'about a fourth-round pick'],
      [11, 'about a fifth-round pick'],
      [0, 'a sixth- or seventh-round pick'],
    ],
    costPick = (b) => AVPICK.find(([v]) => b >= v)[1];
  const sells = (t) => ['tear', 'retool'].includes(way(t).key),
    listens = (t) =>
      !sells(t) &&
      D.plans.teams[t].next < 0 &&
      D.plans.teams[t].playoffs < 0.5 &&
      !(D.plans.teams[t].qb.chance >= 0.6 && D.plans.teams[t].qb.rating >= 0.5);
  function trades() {
    if (cache.trades && cache.tkey === S.cap + ' ' + S.exp) return cache.trades;
    const out = Object.fromEntries(Object.keys(D.teams).map((t) => [t, { sell: [], buy: [] }]));
    const deals = [];
    for (const t in out) {
      if (!sells(t) && !listens(t)) continue;
      const P = D.plans.teams[t];
      for (const v of P.sell.slice(0, way(t).key === 'tear' ? 3 : 1)) {
        const row = { ...v, team: t, to: null, calls: [] };
        out[t].sell.push(row);
        deals.push(row);
      }
    }
    const ask = (v, t) =>
      t !== v.team &&
      contending(t) &&
      openings(t, v.pos) &&
      ranked(t).slice(0, 5).includes(v.pos) &&
      v.age < 33 &&
      usable(t) > 0.5 * v.worth;
    for (const v of deals.sort((a, b) => b.worth - a.worth)) {
      v.calls = Object.keys(out)
        .filter((t) => ask(v, t))
        .sort((a, b) => need(b, v.pos) - need(a, v.pos))
        .slice(0, 3);
      v.to = v.calls.find((t) => !out[t].buy.length) || null;
      if (v.to) out[v.to].buy.push(v);
    }
    cache.trades = out;
    cache.tkey = S.cap + ' ' + S.exp;
    return out;
  }
  // ---- the plan in words ----
  function advise(t) {
    const P = D.plans.teams[t],
      w = way(t),
      N = last(t),
      q = starterQB(t),
      fa = signings(t),
      first = draftPlan(t)[0],
      tr = trades()[t],
      R = D.room.teams[t],
      hard = sells(t),
      dot = (n) => n + (n.endsWith('.') ? '' : '.');
    const cuts = R.cuts.filter((c) => !tr.sell.some((v) => v.id === c.id) && c.name !== q.name),
      steps = [];
    if (room(t) < 0)
      steps.push(
        `Get under the cap first. The ${N} are ${m0(-room(t))} over a ${m0(S.cap)} cap.${cuts.length ? ` Cutting ${cuts[0].name} saves ${m1(cuts[0].save)}.` : ' That means reworking big contracts.'}`,
      );
    steps.push(
      openings(t, 'QB')
        ? q.chance >= 0.4
          ? `Decide on ${dot(q.name)} The odds say ${pct(q.chance)} to start next year, so bring in real competition.`
          : contending(t)
            ? 'Sort out quarterback first. The rest of the team is ready.'
            : 'Find a quarterback. Nothing else on this list matters as much.'
        : `Build around ${dot(q.name)} Quarterback is settled.`,
    );
    const own = market().teams[t].own.find((x) => x.p.pos === 'QB' && x.call === 'Re-sign');
    if (own && openings(t, 'QB'))
      steps.push(`Bring ${own.p.name} back as the bridge, unless something better turns up.`);
    if (hard && tr.sell.length)
      steps.push(`Shop ${list(tr.sell.slice(0, 2).map((v) => v.name))} before the draft.`);
    const take = () =>
      first &&
      steps.push(
        first.o.pick === 1
          ? `Take ${first.x.name} with the first pick.`
          : `Take ${first.x.name} at pick ${first.o.pick} if he’s there. There’s ${a(first.p)} chance he is.`,
      );
    const early = first && first.o.pick <= 15;
    if (early) take();
    if (fa.length)
      steps.push(
        fa[0].pos === 'QB'
          ? `Sign ${fa[0].name} to start until the long-term answer is ready.`
          : `Make ${fa[0].name} the first call in free agency.`,
      );
    if (!early) take();
    const other = P.other && P.ways[P.other],
      gap = other ? 100 * (P.ways[P.best].title - other.title) : null;
    const rival = Object.keys(P.sure)
      .filter((k) => k !== P.best)
      .sort((a, b) => P.sure[b] - P.sure[a])[0];
    const why = {
      tear:
        P.playoffs >= 0.5
          ? P.playoffs > 0.995
            ? 'they’re all but in the playoffs'
            : `they have ${a(P.playoffs)} chance to make the playoffs`
          : 'there are too few veterans worth selling',
      retool: 'there’s no veteran who would bring back a real pick',
    };
    return {
      name: w.name,
      why: w.why,
      close: w.close,
      steps,
      cuts,
      sell: tr.sell,
      buy: tr.buy,
      hard,
      confidence: w.close
        ? `This one is close. I ran it 300 times with different assumptions, and ${SHORT[P.best]} came out on top in ${pct(P.sure[P.best])} of them. ${SHORT[rival][0].toUpperCase() + SHORT[rival].slice(1)} did in ${pct(P.sure[rival])}${P.sure[rival] > P.sure[P.best] ? ', but trading players or picks away needs a clearer lead than that' : ''}.`
        : `I ran it 300 times with different assumptions, and this came out on top in ${pct(P.sure[P.best])} of them.${other ? ` Next best was ${SHORT[P.other]}, ${gap < 0.05 ? 'about even in title odds' : `${gap.toFixed(1)} points of title odds behind`}.` : ''}`,
      ruled: P.ruled_out.map((k) => `I ruled out ${SHORT[k]} because ${why[k]}.`),
      nameOf: (k) => SHORT[k][0].toUpperCase() + SHORT[k].slice(1),
      tank: `No. Since 1999, the worst teams won a title within five years 9% of the time, about the same as mediocre teams. Teams that were already good did it 27% of the time.`,
      trade: hard
        ? ''
        : tr.buy.length
          ? ''
          : tr.sell.length
            ? `Don’t shop anyone, but listen on ${dot(tr.sell[0].name)} Since 2019, teams that sold a veteran got worse for about three years, and the usual return was only ${costPick(tr.sell[0].back)}.`
            : 'Hold the veterans. Since 2019, teams that sold one got worse for about three years, and the picks they got back rarely made up for it.',
    };
  }
  return {
    use,
    POS,
    SLOTS,
    ord,
    pct,
    a,
    cl,
    nm,
    rec,
    day,
    last,
    m0,
    m1,
    dt,
    sum,
    room,
    real,
    usable,
    tight,
    taggable,
    need,
    wants,
    skillFit,
    steady,
    faFit,
    scoreName,
    quality,
    thin,
    drFit,
    picks,
    starterQB,
    openings,
    ranked,
    top4,
    verdict,
    phi,
    slot,
    pull,
    slide,
    there,
    likes,
    draftOdds,
    LOOSE,
    drifted,
    costPick,
    mv,
    draftPlan,
    moveUp,
    likely,
    pickOdds,
    way,
    stance,
    facts,
    GROUP,
    style,
    contending,
    market,
    landing,
    landText,
    signings,
    arrivals,
    ownCall,
    ownCalls,
    trades,
    advise,
  };
})();
