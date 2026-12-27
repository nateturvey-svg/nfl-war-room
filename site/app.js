{
  const {
    POS,
    SLOTS,
    ord,
    pct,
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
    faFit,
    scoreName,
    thin,
    drFit,
    picks,
    starterQB,
    openings,
    ranked,
    top4,
    verdict,
    there,
    costPick,
    mv,
    draftPlan,
    moveUp,
    likely,
    pickOdds,
    way,
    market,
    landing,
    landText,
    signings,
    arrivals,
    ownCall,
    ownCalls,
    trades,
    advise,
  } = Advice; // the advice lives in advice.js, where it can be tested
  const $ = (i) => document.getElementById(i),
    esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const FACT = {
    elo: 'Overall strength',
    pass_off: 'Passing offense',
    pass_def: 'Pass defense',
    rush_off: 'Rushing offense',
    rush_def: 'Run defense',
    turnovers: 'Turnovers',
    qb_change: 'QB change',
    avail_off: 'Offense health',
    avail_def: 'Defense health',
    rest: 'Rest',
    locked: 'Seed locked up',
    home: 'Home field',
  };
  // The menu. Each section lists its pages as [address, label]. To add a page: add it here, add <section id="p-address"> to index.html and its function to DRAW.
  const NAV = [
    {
      id: 'team',
      label: 'My team',
      team: true,
      pages: [
        ['plan', 'Plan'],
        ['team', 'Needs'],
        ['free-agents', 'Free agents'],
        ['draft', 'Draft'],
        ['cap', 'Cap'],
      ],
    },
    {
      id: 'league',
      label: 'League',
      team: true,
      pages: [
        ['league', 'Cap and GMs'],
        ['order', 'Draft order'],
      ],
    },
    {
      id: 'pred',
      label: 'Predictions',
      team: true,
      pages: [
        ['games', 'This week'],
        ['season', 'Season odds'],
        ['matchup', 'Matchup'],
      ],
    },
    {
      id: 'how',
      label: 'How good is it?',
      team: false,
      pages: [
        ['record', 'Track record'],
        ['about', 'How it works'],
      ],
    },
    { id: 'bar', team: true, pages: [] },
  ]; // small links in the top bar, not a tab
  let PAGES;
  const listPages = () => {
    PAGES = NAV.flatMap((g) => g.pages.map((p) => p[0]));
  };
  listPages();
  // What each page keeps in its address, so a view can be shared or bookmarked, such as #free-agents-NYJ-DT. claude.ai only passes letters, digits and hyphens.
  // Each entry is [read, write]. read gives '' for the default. write takes one word of the address and returns true if it was meant for it; with no word it goes back to the default.
  const up = (p) => (p === 'IDL' ? 'DT' : p),
    down = (p) => (p === 'DT' ? 'IDL' : p),
    isPos = (p) => D.positions.includes(down(p)),
    plain = (s) => s.replace(/[^a-z0-9]/gi, '');
  const posIn = (o, none) => [
    () => (o().pos === none ? '' : up(o().pos)),
    (v) => {
      if (v && !isPos(v)) return;
      o().pos = v ? down(v) : none;
      return !!v;
    },
  ];
  const TEAM = [
    () => S.team,
    (v) => {
      if (!F.teams[v]) return;
      if (v !== S.team) pickTeam(v);
      return true;
    },
  ];
  const PARAMS = {
    plan: [
      [
        () => (S.plan === 'will' ? 'will' : ''),
        (v) => {
          S.plan = v === 'will' ? v : 'do';
          return v === 'will';
        },
      ],
    ],
    team: [
      posIn(() => S, null),
      [
        () => (S.skill === 'auto' ? '' : plain(S.skill)),
        (v) => {
          S.skill = (v && Object.keys(D.skills[S.pos] || {}).find((k) => plain(k) === v)) || 'auto';
          return S.skill !== 'auto';
        },
      ],
    ],
    'free-agents': [posIn(() => S.fa, null)],
    draft: [posIn(() => S.dr, 'All')],
    games: [
      [
        () => (S.week === F.week ? '' : 'week' + S.week),
        (v) => {
          const w = v ? +v.replace('week', '') : F.week;
          if (!F.predictions.some((p) => p.week === w)) return;
          S.week = w;
          return !!v;
        },
      ],
    ],
    season: [
      [
        () => (S.conf === 'NFC' ? 'NFC' : ''),
        (v) => {
          S.conf = v === 'NFC' ? v : 'AFC';
          return v === 'NFC';
        },
      ],
    ],
    matchup: ['home', 'away'].map((k) => [
      () => S.mu[k],
      (v) => {
        if (v && !F.teams[v]) return;
        if (v) S.mu[k] = v;
        return !!v;
      },
    ]),
  };
  const S = {
    team: 'NYJ',
    pos: null,
    skill: 'auto',
    exp: 35,
    cap: null,
    week: null,
    conf: 'AFC',
    plan: 'do',
    fa: { pos: null, skill: 'fit', price: 80, age: 40, hot: false, all: false },
    dr: { pos: 'All', skill: 'rank' },
    lines: {},
    mu: {},
    neutral: true,
    open: {},
    folds: {},
    more: 15,
  };
  let F,
    D,
    O,
    C = null; // O: the betting-favorite check, C: before and after the inactive lists. The site can do without either
  const save = () => {
    try {
      localStorage.setItem(
        'war-room',
        JSON.stringify({ team: S.team, exp: S.exp, cap: S.cap === D.room.cap ? null : S.cap }),
      );
    } catch {}
  };
  const clock = (t) => {
    if (!t) return 'time TBD';
    const [h, m] = t.split(':');
    return `${h % 12 || 12}:${m} ${h > 11 ? 'PM' : 'AM'} ET`;
  };
  const opts = (a, v, f = (x) => x) =>
    a.map((x) => `<option value="${esc(x)}"${x === v ? ' selected' : ''}>${esc(f(x))}</option>`).join('');
  const SPREAD = [
    [4, 0.52, 1.18],
    [8, 0.51, 1.52],
    [14, 0.6, 1.36],
    [99, 0.79, 1.32],
  ]; // middle half of real 2024-26 deals, by estimate size
  const money = (p) => {
    if (p < 2.2) return 'Around the minimum';
    const [, a, b] = SPREAD.find((x) => p <= x[0]);
    return `$${Math.max(1, Math.round(p * a))}–${Math.round(p * b)}M a year`;
  };
  const REAL = [
    [4, 0.83, 1.01],
    [8, 0.42, 1.28],
    [16, 0.48, 1.26],
    [99, 0.7, 1.18],
  ]; // the same for the realistic price, 2022-26 deals
  const realText = (x) => {
    if (x < 2.2) return 'Around the minimum';
    const [, a, b] = REAL.find((y) => x <= y[0]);
    return `About ${m0(x)} <span class="dim">(${m0(Math.max(1, x * a))}–${Math.round(x * b)}M)</span>`;
  };
  const prices = (p, t) =>
    `<div class="price2 small"><div><span class="dim">Basic</span><br>${money(p.pay)}</div><div><span class="dim">${p.team === t ? 'To keep him' : `If the ${esc(last(t))} sign him`}</span><br>${realText(real(p, t))}</div></div>`;
  const RATE = {
    pass_block: 'pass block',
    run_block: 'run block',
    pass_rush: 'pass rush',
    run_stop: 'run stop',
  };
  const rates = (p) =>
    p.rates
      ? `<div class="small">ESPN win rate: ${Object.entries(p.rates)
          .map(([k, v]) => `${v}% ${RATE[k]}`)
          .join(', ')}</div>`
      : '';
  const tags = (p) =>
    (p.role === 'new'
      ? ' <span class="tag new">New starter</span>'
      : p.role === 'lost' && !p.ir
        ? ' <span class="tag cold">Lost snaps</span>'
        : '') +
    (p.run >= 20
      ? ' <span class="tag hot">Hot last 5</span>'
      : p.run <= -20
        ? ' <span class="tag cold">Cold last 5</span>'
        : '');
  const bars = (sk, defs) =>
    `<div class="bars">${Object.entries(defs)
      .map(([k, d]) =>
        sk[k] == null
          ? `<div class="dim"><span>${esc(d.label)}</span><span>Too few plays</span></div>`
          : `<div><span>${esc(d.label)}</span><span class="meter"><i style="width:${sk[k]}%"></i></span><b>${Math.round(sk[k])}</b></div>`,
      )
      .join('')}</div>`;
  // ---- needs and fits ----
  const line = (p) =>
    [p.pos === 'OL' && p.spot, p.team && nm(p.team), p.age && `age ${Math.floor(p.age)} next season`]
      .filter(Boolean)
      .join(', ');
  // ---- who is really in play ----
  const vtag = (p, t) => {
    const [n, why] = verdict(p, t);
    return p.team === t
      ? ''
      : `<div class="small"><span class="tag ${n === 2 ? 'new' : n === 1 ? '' : 'cold'}">${['Not realistic', 'Possible', 'Realistic'][n]}</span> ${esc(why[0].toUpperCase() + why.slice(1))}</div>`;
  };
  // chance a prospect is still there at a pick, from how far players have landed from their rank since 2011
  const scoreLabel = (p) => scoreName(p.pos);
  const card = (pic, head, mid, score, label, body) =>
    `<details class="player"><summary>${pic}<div class="who">${head}</div><div class="mid">${mid}</div><div class="score2"><span class="num">${score ?? ''}</span><span class="small dim">${score == null ? '' : esc(label)}</span></div></summary><div class="more">${body}</div></details>`;
  function faCard(p, fit, extra = '', label = scoreLabel(p)) {
    const own = p.team === S.team,
      r = real(p, S.team),
      market = landText(p);
    return card(
      PX.helmet(p.team),
      `<strong>${esc(p.name)}</strong> ${own ? '<span class="tag">Your own</span>' : ''}${p.type === 'Restricted' ? ' <span class="tag">Restricted</span>' : ''}${taggable(p) ? ' <span class="tag warn">Tag candidate</span>' : ''}${tags(p)}<div class="small dim">${esc(line(p))}${p.ir ? ', on injured reserve' : ''}</div>`,
      `<b class="num">${r < 2.2 ? 'Minimum' : m0(r)}</b><span class="small dim">${r < 2.2 ? 'salary' : 'a year'}</span>`,
      fit,
      label,
      `<div>${vtag(p, S.team)}${market ? `<p class="small">${esc(market)}</p>` : ''}${prices(p, S.team)}${rates(p)}${extra}</div><div>${p.pos === 'OL' ? `<div class="small dim">Played ${pct(p.share)} of offensive snaps</div>${bars(p.skills, D.line_skills)}` : bars(p.skills, D.skills[p.pos])}</div>`,
    );
  }
  // the pick worth asking about: your latest one he could reach, or your first if he'll be gone by all of them
  const chance = (p, t) => {
    const P = picks(t);
    if (!P.length) return null;
    const k = [...P].reverse().find((k) => there(p, k) >= 0.25) || P[0];
    return [there(p, k), k];
  };
  function drCard(p, score, t, label = 'Fit') {
    const r = t && chance(p, t);
    return card(
      PX.helmet('prospect'),
      `<span class="tag pos">${dt(p.pos)}</span> <strong>${esc(p.name)}</strong>${p.declared ? ' <span class="tag">Declared</span>' : ''}${p.big?.change >= 8 ? ' <span class="tag hot">Big-game player</span>' : p.big?.change <= -12 ? ' <span class="tag cold">Quieter in big games</span>' : ''}<div class="small dim">${esc([p.spot, p.school].filter(Boolean).join(', '))}</div>`,
      r ? `<b class="num">${pct(r[0])}</b><span class="small dim">there at pick ${r[1]}</span>` : '',
      score,
      label,
      `<div><p class="small">Consensus rank ${p.rank}. ${esc([p.ht && `${Math.floor(p.ht / 12)}'${p.ht % 12}"`, p.wt && p.wt + ' lb'].filter(Boolean).join(', '))}</p>${p.line ? `<p class="small">${esc(p.line)}</p>` : ''}${p.big?.line ? `<p class="small">Against top-30 teams, ${p.big.games} ${p.big.games === 1 ? 'game' : 'games'}: ${esc(p.big.line)}</p>` : ''}</div><div>${p.pos === 'OL' ? '<div class="small dim">No public stats for linemen</div>' : bars(p.skills, D.college_skills[p.pos])}</div>`,
    );
  }
  const isOut = (t) => t.eliminated ?? t.playoffs === 0;
  // ---- pages ----
  function stale(now = new Date()) {
    // says so when nobody has refreshed the numbers for a while
    const old = Math.min(new Date(F.updated), new Date(D.updated + 'T12:00Z')),
      days = Math.floor((now - old) / 864e5),
      m = now.getMonth(),
      e = $('stale');
    e.hidden = days < (m > 3 && m < 8 ? 5 : 2); // refreshed twice a week in summer, daily the rest of the year
    e.innerHTML = `<b>These numbers are ${days} days old.</b> They were last updated ${new Date(old).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}, so newer scores, injuries and moves aren’t included.`;
  }
  function hero() {
    stale();
    const t = F.teams[S.team],
      g = F.predictions.find((p) => p.home === S.team || p.away === S.team),
      P = D.order.filter((o) => o.round === 1 && o.owner === S.team).map((o) => o.pick);
    const next =
      g &&
      (() => {
        const h = g.home === S.team;
        return [
          pct(h ? g.home_prob : 1 - g.home_prob),
          `to win ${h ? 'vs' : 'at'} ${nm(h ? g.away : g.home)
            .split(' ')
            .pop()}`,
        ];
      })();
    $('pick-helm').innerHTML = $('bar-helm').innerHTML = PX.helmet(S.team);
    $('team-pick').value = $('bar-pick').value = S.team;
    PX.scene(S.team, g && (g.home === S.team ? g.away : g.home));
    $('stats').innerHTML = [
      [rec(S.team), 'record'],
      next,
      ...(isOut(t)
        ? [['Out', 'of the playoff race']]
        : [
            [pct(t.playoffs), 'to make playoffs'],
            [pct(t.champion), 'to win Super Bowl'],
          ]),
      [m0(room(S.team)), 'projected 2027 cap room', 1],
      [
        P.length ? P.join(', ') : 'None',
        P.length > 1 ? 'projected first-round picks' : 'projected first-round pick',
        1,
      ],
    ]
      .filter(Boolean)
      .map(
        ([a, b, own]) => `<div${own ? ' class="own"' : ''}><span class="num">${esc(a)}</span>${esc(b)}</div>`,
      )
      .join('');
  }
  function team() {
    const T = S.team,
      list = D.positions.map((p) => [p, need(T, p)]).sort((a, b) => b[1] - a[1]);
    if (!S.pos) S.pos = list[0][0];
    $('w-exp').value = S.exp;
    $('w-exp-v').textContent = S.exp + '%';
    $('needs').innerHTML = list
      .map(([p, n]) => {
        const u = D.teams[T][p];
        return `<button class="need" data-pos="${p}" aria-pressed="${p === S.pos}"><strong>${POS[p]}</strong><span class="num">${Math.round(n)}</span><span class="small">${ord(u.rank)}, ${p === 'QB' ? `${pct(1 - D.qbs[T].chance)} chance of a new starter` : `${pct(u.expiring)} expiring`}</span><span class="meter"><i style="width:${n}%"></i></span></button>`;
      })
      .join('');
    $('plan-link').innerHTML =
      `Direction: <b>${esc(way(T).name)}${way(T).close ? `, leaning toward “${esc(way(T).lean[0].toLowerCase() + way(T).lean.slice(1))}”` : ''}</b>. <a href="#plan">See the plan</a>`;
    const p = S.pos,
      u = D.teams[T][p],
      defs = D.skills[p],
      w = wants(T, p, S.skill),
      k = Object.keys(u.skills),
      worst = k.reduce((a, b) => (u.skills[b].z < u.skills[a].z ? b : a));
    const lead = S.skill === 'auto' ? worst : S.skill,
      fa = D.free_agents
        .filter((x) => x.pos === p && verdict(x, T)[0])
        .map((x) => [x, faFit(x, w, T, S.skill !== 'auto')])
        .sort((a, b) => b[1] - a[1])
        .filter(([x]) => x.team !== T)
        .slice(0, 6);
    const cw = Object.fromEntries(Object.entries(w).filter(([x]) => D.college_skills[p][x])),
      dr = D.prospects
        .filter((x) => x.pos === p)
        .map((x) => [x, drFit(x, Object.keys(cw).length ? cw : {}, S.skill !== 'auto')])
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6);
    $('hunt').innerHTML =
      `<h3 class="big">${POS[p]}: ${p === 'QB' ? (D.qbs[T].chance < 0.5 ? 'find a new starter' : Math.max(0, ...D.qbs[T].qbs.map((q) => q.chance)) < 0.5 ? 'the job is open' : 'the job looks settled') : u.skills[worst].z < -0.25 ? `fix the ${esc(defs[worst].label.toLowerCase())}` : u.expiring >= 0.4 ? 'replace who is leaving' : 'no weak spot'}</h3>
  <div class="skillset">${k
    .map((x) => {
      const s = u.skills[x];
      return `<div><div class="small">${esc(defs[x].label)}</div><span class="num${s.rank > 21 ? ' low' : ''}">${ord(s.rank)}</span><div class="small dim">of 32</div></div>`;
    })
    .join('')}</div>
  <details data-fold="raw"${S.folds.raw ? ' open' : ''}><summary>Show the numbers behind these ranks</summary>${k.map((x) => `<p class="small"><b>${esc(defs[x].label)}:</b> ${u.skills[x].value}, league average ${D.average[p][x]}. ${esc(defs[x].how)}</p>`).join('')}</details>
  ${p === 'QB' ? qbBox(T) : ''}${p === 'OL' && D.line_rates.pass_block[T] ? `<p class="small">ESPN win rates: ${D.line_rates.pass_block[T]}% pass block (${place(D.line_rates.pass_block, T)}), ${D.line_rates.run_block[T]}% run block (${place(D.line_rates.run_block, T)}).</p>` : ''}
  <div class="row"><span class="small">Hunt for</span>${['auto', ...k].map((x) => `<button class="chip" data-skill="${x}" aria-pressed="${x === S.skill}">${x === 'auto' ? 'What’s missing' : esc(defs[x].label)}</button>`).join('')}</div>
  <h3 style="margin-top:28px">Best free agent fits</h3><p class="small dim">The ${esc(last(T))} ${room(T) < 0 ? `are about ${m0(-room(T))} over the projected 2027 cap` : `project to have about ${m0(room(T))} in 2027 cap room`}. <a href="#cap">See the cap page</a></p>${p === 'OL' ? '<p class="small dim">Ranked mostly by snaps, market value and age, with a small part for penalties. ESPN win rates show where a lineman made its leader lists.</p>' : ''}<div class="cards">${fa.map(([x, f]) => faCard(x, f)).join('') || `<p class="dim">${p === 'QB' && !openings(T, 'QB') ? `The ${esc(last(T))} don’t need one. ${esc(starterQB(T).name)} has a ${pct(starterQB(T).chance)} chance to start Week 1.` : 'No realistic targets here. The starting spots are filled or the prices don’t fit.'}</p>`}</div>
  <h3 style="margin-top:32px">Best draft fits</h3>${p === 'OL' ? '<p class="small dim">Ranked by consensus draft position.</p>' : ''}<div class="cards">${dr.map(([x, f]) => drCard(x, f, T)).join('') || '<p class="dim">None among the ranked prospects.</p>'}</div>
  <h3 style="margin-top:32px">Current group</h3><div class="scroll"><table><thead><tr><th>Player<th class="n">Snaps<th class="n">Age next season<th class="n">Signed through${p === 'OL' ? '' : k.map((x) => `<th class="n">${esc(defs[x].label)}`).join('')}</tr></thead><tbody>${u.players.map((x) => `<tr><td>${esc(x.name)}${x.ir ? ' <span class="dim">(IR)</span>' : ''}<td class="n">${pct(x.share)}<td class="n">${x.age ? Math.floor(x.age) : ''}<td class="n">${x.end ?? ''}${p === 'OL' ? '' : k.map((y) => `<td class="n">${x.skills[y] == null ? '' : Math.round(x.skills[y])}`).join('')}</tr>`).join('')}</tbody></table></div>
  ${changes(T)}
  <p class="small dim" style="margin-top:12px">Player skills are percentiles against regulars at the position. Fit scores run from 1 to 99.</p>`;
  }
  const md = (x) => new Date(x + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const place = (o, t) => ord(1 + Object.values(o).filter((v) => v > o[t]).length);
  function qbBox(t) {
    const Q = D.qbs[t],
      cur = Q.qbs.find((q) => q.current),
      rest = 1 - Q.chance;
    return `<h3>Who starts in Week 1 of 2027?</h3><div class="odds" style="margin:10px 0 8px">${Q.qbs
      .filter((q) => q.chance >= 0.03)
      .map(
        (q) =>
          `<div><span>${esc(q.name)}</span><span class="meter"><i style="width:${q.chance * 100}%"></i></span><b>${pct(q.chance)}</b></div>`,
      )
      .join(
        '',
      )}<div><span>Someone else</span><span class="meter"><i style="width:${rest * 100}%"></i></span><b>${pct(rest)}</b></div></div><p class="small dim" style="margin-bottom:18px">Learned from who kept the job each year since 2013: age, contract, draft position, starts and how they played.${cur ? ` ${esc(cur.name)} is the current starter.` : ''}</p>`;
  }
  function changes(t) {
    const L = D.movers
      .filter((m) => m.team === t && (m.role || Math.abs(m.run || 0) >= 20))
      .sort((a, b) => !!b.role - !!a.role || b.pay - a.pay)
      .slice(0, 10);
    if (!L.length) return '';
    return `<h3 style="margin-top:32px">What changed during the season</h3><div class="scroll"><table><thead><tr><th>Player<th>Pos<th>Change<th class="n">Snaps before<th class="n">Snaps now</tr></thead><tbody>${L.map((m) => `<tr><td>${esc(m.name)}<td>${dt(m.pos)}<td>${m.ir ? 'Injured reserve' : tags(m)}<td class="n">${pct(m.before)}<td class="n">${pct(m.now)}</tr>`).join('')}</tbody></table></div><p class="small dim" style="margin-top:8px">Hot and cold compare the last five weeks with the rest of the season.</p>`;
  }
  const posBtns = (a, v) =>
    a
      .map(
        (p) =>
          `<button class="chip" data-p="${p}" aria-pressed="${p === v}">${p === 'All' ? 'All' : dt(p)}</button>`,
      )
      .join('');
  function freeAgents() {
    const s = S.fa,
      T = S.team,
      t4 = top4(T),
      rest = D.positions.filter((p) => !t4.includes(p));
    if (!s.pos) s.pos = t4[0];
    const defs = D.skills[s.pos];
    if ((!['fit', 'price'].includes(s.skill) && !defs[s.skill]) || (s.pos === 'OL' && s.skill !== 'price'))
      s.skill = 'fit';
    $('fa-title').textContent = `${last(T)} free agent targets`;
    const on = (s.skill !== 'fit') + (s.price < 80) + (s.age < 40) + s.hot + s.all;
    $('fa-tools').innerHTML =
      `<div class="row"><b class="small">Top needs</b>${posBtns(t4, s.pos)}<select id="fa-pos" aria-label="Other positions"><option value="">Other positions</option>${rest.map((p) => `<option value="${p}"${p === s.pos ? ' selected' : ''}>${POS[p]}</option>`).join('')}</select></div><details data-fold="fa"${S.folds.fa ? ' open' : ''}><summary>Filter and sort<span id="fa-on">${on ? ` (${on} on)` : ''}</span></summary><div class="row"><label class="row small">Rank by <select id="fa-skill">${[['fit', `Fit for the ${last(T)}`], ['price', 'Price'], ...(s.pos === 'OL' ? [] : Object.entries(defs).map(([k, d]) => [k, d.label]))].map(([k, l]) => `<option value="${k}"${k === s.skill ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label><label class="row small">Price up to $M <input type="number" id="fa-price" min="1" max="80" value="${s.price}" style="width:84px"></label><label class="row small">Age up to <input type="number" id="fa-age" min="22" max="45" value="${s.age}" style="width:84px"></label><label class="row small"><input type="checkbox" id="fa-hot"${s.hot ? ' checked' : ''}> New starters and hot streaks only</label><label class="row small"><input type="checkbox" id="fa-all"${s.all ? ' checked' : ''}> Show players who aren’t realistic</label></div></details>`;
    faList();
  }
  function faList() {
    const s = S.fa,
      T = S.team,
      w = wants(T, s.pos, 'auto'),
      fit = (p) =>
        s.skill === 'fit' || s.skill === 'price' ? faFit(p, w, T) : Math.round(p.skills[s.skill]);
    const pool = D.free_agents.filter(
        (p) =>
          p.pos === s.pos &&
          real(p, T) <= s.price &&
          (!s.hot || p.role === 'new' || p.run >= 20) &&
          (p.age || 0) < s.age + 1 &&
          (['fit', 'price'].includes(s.skill) || p.skills[s.skill] != null),
      ),
      ownList = D.free_agents.filter((p) => p.pos === s.pos && p.team === T).sort((a, b) => b.real - a.real),
      L = pool
        .filter((p) => p.team !== T && (s.all || verdict(p, T)[0]))
        .sort((a, b) => (s.skill === 'price' ? b.real - a.real : fit(b) - fit(a)))
        .slice(0, 40);
    const set = !openings(T, s.pos),
      q = starterQB(T),
      n = ranked(T).indexOf(s.pos) + 1;
    $('fa-list').innerHTML =
      `<p style="margin:4px 0 8px">${s.pos === 'QB' && set ? `The ${esc(last(T))} are set at quarterback. ${esc(q.name)} has a ${pct(q.chance)} chance to start Week 1, so nobody here is a real target.` : set ? `The ${esc(last(T))} have their ${POS[s.pos].toLowerCase()} starters signed for 2027, so this isn’t a place to spend.` : `${room(T) < 0 ? `The ${esc(last(T))} are over the cap, so these assume they rework some contracts first. ` : ''}${POS[s.pos]} is the ${esc(last(T))}’ ${n === 1 ? 'biggest need' : n ? ord(n) + ' biggest need' : 'lowest priority'}, with ${openings(T, s.pos)} of ${SLOTS[s.pos]} starting ${SLOTS[s.pos] > 1 ? 'spots' : 'spot'} open for 2027.`}</p><div class="cards">${L.map((p) => faCard(p, fit(p), '', ['fit', 'price'].includes(s.skill) ? scoreLabel(p) : D.skills[s.pos][s.skill].label)).join('') || (pool.length ? '<p class="dim">No realistic targets. Tick “Show players who aren’t realistic” to see the rest.</p>' : '<p class="dim">Nobody matches those limits.</p>')}</div>${
        ownList.length
          ? `<h3 class="sec">Their own free agents</h3><div class="cards">${ownList
              .map((p) => {
                const o = ownCall(p);
                return faCard(
                  p,
                  fit(p),
                  o ? `<p class="small"><b>${esc(o.call)}.</b> ${esc(o.why)}</p>` : '',
                  ['fit', 'price'].includes(s.skill) ? scoreLabel(p) : D.skills[s.pos][s.skill].label,
                );
              })
              .join('')}</div>`
          : ''
      }`;
  }
  function draft() {
    const s = S.dr,
      defs = s.pos === 'All' ? {} : D.college_skills[s.pos];
    if (s.skill !== 'rank' && !defs[s.skill]) s.skill = 'rank';
    $('draft-note').textContent =
      `Consensus rank is the average of ${D.board_sources.length} public boards: ${D.board_sources.map((b) => b.name.replace('Drafttek', 'DraftTek').replace('Espn', 'ESPN').replace('To The', 'to the')).join(', ')}. Skill numbers are percentiles against college regulars, adjusted for the strength of each opponent. Players who said they’re returning to school are left out.`;
    const st = D.board_status;
    $('dr-status').innerHTML = checked(st, 'Draft sources');
    $('dr-tools').innerHTML =
      posBtns(['All', ...D.positions], s.pos) +
      (Object.keys(defs).length
        ? `<label class="row small">Rank by <select id="dr-skill"><option value="rank">Consensus</option>${Object.entries(
            defs,
          )
            .map(
              ([k, d]) => `<option value="${k}"${k === s.skill ? ' selected' : ''}>${esc(d.label)}</option>`,
            )
            .join('')}</select></label>`
        : '');
    const L = D.prospects
      .filter((p) => s.pos === 'All' || p.pos === s.pos)
      .filter((p) => s.skill === 'rank' || p.skills[s.skill] != null)
      .sort((a, b) => (s.skill === 'rank' ? a.rank - b.rank : b.skills[s.skill] - a.skills[s.skill]));
    $('dr-list').innerHTML = `<div class="cards">${L.slice(0, S.more)
      .map((p) =>
        drCard(
          p,
          s.skill === 'rank' ? p.rank : Math.round(p.skills[s.skill]),
          S.team,
          s.skill === 'rank' ? 'Rank' : defs[s.skill].label,
        ),
      )
      .join(
        '',
      )}</div>${L.length > S.more ? `<button class="chip" id="dr-more" style="margin-top:18px">Show ${Math.min(25, L.length - S.more)} more</button>` : ''}`;
    const mine = D.order.filter((o) => o.owner === S.team),
      official = D.order.length > 224;
    $('order').innerHTML =
      `${mine.length ? `<div class="scroll" style="margin:8px 0 12px"><table class="tight"><thead><tr><th>Round<th class="n">Pick<th>From</tr></thead><tbody>${mine.map((o) => `<tr><td>${o.round}<td class="n">${o.round > 4 && !official ? 'about ' : ''}${o.pick}<td>${o.from === S.team ? 'Own pick' : esc(nm(o.from))} <span class="dim small">${esc(o.note)}</span></tr>`).join('')}</tbody></table></div>` : '<p>No picks this year.</p>'}${official ? '' : '<p class="small dim">Rounds 5 to 7 are approximate until the league sets the official order, which adds compensatory picks.</p>'}<p><a href="#order">See the whole first round</a></p>`;
  }
  function order() {
    $('order-out').innerHTML =
      `<div class="scroll"><table><thead><tr><th class="n">Pick<th>Team<th>Top needs<th>Best value at a need</tr></thead><tbody>${D.order
        .filter((o) => o.round === 1)
        .map((o) => {
          const N = D.positions
              .map((p) => [p, need(o.owner, p)])
              .sort((a, b) => b[1] - a[1])
              .slice(0, 4)
              .map((x) => x[0]),
            c = D.prospects.filter((p) => N.includes(p.pos) && p.rank >= o.pick - 3).slice(0, 2);
          return `<tr class="${o.owner === S.team ? 'mine' : ''}"><td class="n">${o.pick}<td>${PX.helmet(o.owner)}${esc(nm(o.owner))}${o.owner !== o.from ? ` <span class="dim">(from ${esc(nm(o.from).split(' ').pop())})</span>` : ''}<td>${N.map((x) => (x === 'IDL' ? 'DT' : x)).join(', ')}<td>${c.map((p) => `${esc(p.name)}, ${p.pos === 'IDL' ? 'DT' : p.pos}`).join('; ')}</tr>`;
        })
        .join('')}</tbody></table></div>`;
  }
  const checked = (st, label) => {
    if (!st) return '';
    const bad = st.sources.filter((x) => !x.ok).length;
    return `<details><summary>${label} last checked ${md(st.updated)}${bad ? `. ${bad} couldn’t be read, so older copies are in use` : ''}</summary><div class="scroll"><table><tbody>${st.sources.map((x) => `<tr><td>${esc(x.name)}<td class="n">${x.updated ? md(x.updated) : ''}<td class="${x.ok ? 'dim' : 'bad'} small">${esc(x.note)}</tr>`).join('')}</tbody></table></div></details>`;
  };
  const gmOpen = (g) => g.gm === 'Position open',
    gmName = (g) => (gmOpen(g) ? 'the next GM' : esc(g.gm)); // a GM with 0 years hasn't run an offseason here yet
  function cap() {
    const T = S.team,
      R = D.room,
      t = R.teams[T],
      g = D.gms[T],
      N = Object.keys(R.teams)
        .map((k) => [k, room(k)])
        .sort((a, b) => b[1] - a[1]),
      top = Math.max(...N.map((x) => Math.abs(x[1])));
    const own = D.free_agents
        .filter((p) => p.team === T)
        .sort((a, b) => b.real - a.real)
        .slice(0, 8),
      d = (x) => new Date(x + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      today = new Date().toISOString().slice(0, 10);
    const tab = (head, rows, none) =>
      rows.length
        ? `<div class="scroll"><table><thead><tr>${head.map((h, i) => `<th${i > 1 ? ' class="n"' : ''}>${h}`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td${i > 1 ? ' class="n"' : ''}>${c}`).join('')}</tr>`).join('')}</tbody></table></div>`
        : `<p class="dim">${none}</p>`;
    $('p-cap').innerHTML = `<h2>${esc(nm(T))}: 2027 cap room</h2>
  <div class="skillset"><div><div class="small">Projected room</div><span class="num${room(T) < 0 ? ' low' : ''}">${m1(room(T))}</span><div class="small dim">${ord(N.findIndex((x) => x[0] === T) + 1)} most, with ${t.signed} players signed</div></div><div><div class="small">Already committed for 2028</div><span class="num">${m0(t.committed_after)}</span><div class="small dim">against a cap near ${m0(R.cap_after)}</div></div><div><div class="small">General manager</div><span class="num" style="font-size:32px">${esc(g.gm)}</span><div class="small dim">${g.years ? `since ${g.since}${g.note ? `. ${esc(g.note)}` : ''}` : esc(g.note)}</div></div></div>
  <div style="margin-bottom:18px">${checked(D.league_status, 'Cap, GM and win rate sources')}</div>
  <div class="two"><div><label class="small" for="cap-in">2027 salary cap: <b id="cap-v">${m0(S.cap)}</b></label><input type="range" id="cap-in" min="${Math.round(R.cap) - 15}" max="${Math.round(R.cap) + 10}" step="1" value="${S.cap}"></div><p class="small dim">${esc(R.cap_note)} Moving this changes cap room and realistic prices across the site.</p></div>
  <div class="two" style="margin-top:28px"><div><h3>Biggest 2027 cap hits</h3>${tab(
    ['Player', 'Pos', 'Cap hit', 'Through'],
    t.big.map((p) => [esc(p.name), dt(p.pos), m1(p.cap), p.end ?? '']),
    'None listed.',
  )}</div>
  <div><h3>Own free agents</h3>${tab(
    ['Player', 'Pos', 'Realistic price', 'Tag'],
    own.map((p) => [
      esc(p.name),
      dt(p.pos),
      p.type === 'Restricted' ? 'Restricted' : realish(p, T),
      m1(R.tags[p.pos]),
    ]),
    'None on the list.',
  )}</div>
  <div><h3>Could be cut for savings</h3>${tab(
    ['Player', 'Pos', 'Saves', 'Dead money'],
    t.cuts.map((p) => [esc(p.name), dt(p.pos), m1(p.save), m1(p.dead)]),
    'Nobody stands out as paid well above their value.',
  )}</div>
  <div><h3>Contracts to settle next</h3>${tab(
    ['Player', 'Pos', 'Worth', '2027 cap hit'],
    t.last_year.map((p) => [esc(p.name), dt(p.pos), m1(p.worth), m1(p.cap)]),
    'No major contracts end after 2027.',
  )}${t.options.length ? `<p class="small" style="margin-top:8px">Fifth-year option decisions due this spring: ${t.options.map((o) => `${esc(o.name)} at ${m1(o.option)}`).join(', ')}.</p>` : ''}</div></div>
  ${t.void.length ? `<p style="margin-top:14px">Charges left by contracts that end or void: ${t.void.map((v) => `${esc(v.name)}, ${m1(v.cap)} on the 2027 cap`).join('; ')}.</p>` : ''}
  <h3 class="sec">Deadlines</h3><ul class="tl">${R.dates.map(([a, b]) => `<li${a < today ? ' class="dim"' : ''}><b>${d(a)}</b><span>${esc(b)}</span></li>`).join('')}</ul>
  <p style="margin-top:22px"><a href="#league">Compare all 32 teams</a></p>`;
    $('cap-in').oninput = (e) => {
      S.cap = +e.target.value;
      $('cap-v').textContent = m0(S.cap);
    };
    $('cap-in').onchange = () => {
      save();
      draw();
      $('cap-in').focus();
    };
  }
  function league() {
    const T = S.team,
      R = D.room,
      N = Object.keys(R.teams)
        .map((k) => [k, room(k)])
        .sort((a, b) => b[1] - a[1]),
      top = Math.max(...N.map((x) => Math.abs(x[1]))),
      d = md;
    $('p-league').innerHTML =
      `<h2>2027 cap room by team</h2><div class="odds rel">${N.map(([k, v]) => `<div class="${k === T ? 'mine' : ''}">${PX.helmet(k)}<span>${esc(nm(k))}</span><span class="meter"><i style="width:${(Math.abs(v) / top) * 100}%${v < 0 ? ';background:var(--bad)' : ''}"></i></span><b class="${v < 0 ? 'bad' : ''}">${m0(v)}</b></div>`).join('')}</div>
  <p class="small dim" style="margin-top:10px">Red means over the cap today. Teams can create room by cutting, trading or restructuring players. Baseline from Over The Cap, ${d(R.space_date)}, adjusted as new contracts appear.</p>
  <h3 class="sec">What each GM tends to do</h3><div class="scroll"><table><thead><tr><th>GM<th class="n">Outside free agents<th class="n">Big extensions a year<th class="n">Player trades a year<th class="n">Pays vs estimate</tr></thead><tbody>${Object.entries(
    D.gms,
  )
    .sort((a, b) => b[1].outside - a[1].outside)
    .map(
      ([k, x]) =>
        `<tr class="${k === T ? 'mine' : ''}"><td>${PX.helmet(k)}${esc(x.gm)}${x.years ? '' : ' <span class="small dim">(no record yet)</span>'}<td class="n">${x.outside.toFixed(0)}%<td class="n">${x.extensions.toFixed(1)}<td class="n">${x.trades.toFixed(1)}<td class="n">${x.premium >= 0 ? '+' : '−'}${Math.abs(100 * (Math.exp(x.premium) - 1)).toFixed(0)}%`,
    )
    .join(
      '',
    )}</tbody></table></div><p class="small dim" style="margin-top:10px">Outside free agents is yearly pay handed to players from other teams, as a share of the cap. Habits only partly repeat, so each number is pulled toward league average, more so for newer GMs.</p>`;
  }
  const realish = (p, t) => m1(real(p, t));
  function winTests() {
    const W = F.tests;
    if (!W) return '';
    const far = (a) =>
        a.to === 0 ? 'This week' : a.to > 18 ? `${a.from}+ weeks` : `${a.from} to ${a.to} weeks`,
      o = W.odds,
      s = W.score;
    return `<p style="margin-top:12px">The results above use who really started. Working from what’s known on a Tuesday, it picked ${pct(W.timing.tuesday, 1)} instead of ${pct(W.timing.kickoff, 1)} (${W.timing.games.toLocaleString()} games).</p>
  <h3 style="margin:26px 0 8px">Is it too sure about distant games?</h3><p>It was. The strength gap is now trimmed by about ${Math.round(W.fade.all * 100)}% for each week ahead. This covers favorites given 70% or more, with each season judged by a trim learned from the others.</p>
  <div class="scroll" style="margin-top:12px"><table><thead><tr><th>Game is<th class="n">Old: said<th class="n">Old: won<th class="n">New: said<th class="n">New: won</tr></thead><tbody>${W.ahead.map((a) => `<tr><td>${far(a)}${a.to === 0 ? '' : ' off'}${[a.before, a.after].map((x) => `<td class="n">${pct(x.said)}<td class="n">${pct(x.won)}`).join('')}</tr>`).join('')}</tbody></table></div>
  <h3 style="margin:26px 0 8px">Did that fix the title odds?</h3><p>Replaying ${o.seasons} past seasons from weeks ${o.weeks.slice(0, -1).join(', ')} and ${o.weeks.at(-1)}, the average title favorite fell from ${pct(o.before.favorite_said)} to ${pct(o.after.favorite_said)}. Playoff odds missed by ${Math.round((1 - o.after.playoff_loss / o.before.playoff_loss) * 100)}% less. ${o.seasons === 6 ? 'Six' : o.seasons} champions are too few to prove the title odds right.</p>
  <h3 style="margin:26px 0 8px">How close are the scores?</h3><p>The predicted margin misses by ${s.margin_miss.toFixed(1)} points on average, and lands within 7 points ${pct(s.within_7)} of the time. Total points miss by ${s.total_miss.toFixed(1)}, against ${s.total_miss_if_average.toFixed(1)} for guessing an average game.</p>
  <details style="margin-top:22px"><summary>Win model ideas that didn’t help</summary><div class="scroll"><table><thead><tr><th>Idea<th>What was tried<th>Result</tr></thead><tbody>${W.rejected.map((r) => `<tr><td>${esc(r.idea)}<td>${esc(r.tried)}<td>${esc(r.result)}</tr>`).join('')}</tbody></table></div></details>`;
  }
  function record() {
    const R = D.record,
      M = R.moves,
      P = R.prices,
      d = R.draft,
      A = M.signing_all,
      L = M.signing_latest,
      TR = M.trade_all;
    const third = (n, z) =>
      `<tr><td>${n}<td class="n">${z.moves.toLocaleString()}${[0, 1, 2].map((i) => `<td class="n">${pct(z.new.thirds[i])}`).join('')}<td class="n">${z.old.fit.toFixed(2)}<td class="n">${z.new.fit.toFixed(2)}</tr>`;
    const list = (h, a, c) =>
      `<div><h3>${h}</h3><div class="scroll"><table><thead><tr><th>Player<th>Move<th class="n">Score<th class="n">Snaps<th class="n">${R.season} grade</tr></thead><tbody>${a.map((x) => `<tr><td>${esc(x.name)}, ${dt(x.pos)}<td>${esc(x.from)} to ${esc(x.to)}<td class="n">${x.score}<td class="n">${pct(x.share)}<td class="n ${c}">${x.grade == null ? 'None' : x.grade}`).join('')}</tbody></table></div></div>`;
    const G = F.accuracy,
      cal = F.calibration,
      W = winTests();
    $('p-record').innerHTML =
      `<h2>Track record</h2><div class="two"><div><h3>Picking games</h3><div class="sure"><span class="num">${pct(G.this_season.accuracy)}</span><p><b>right this season,</b> over ${G.this_season.games} games, which is partly luck. Across ${G.all.games.toLocaleString()} games in seasons it hadn’t seen, it got ${pct(G.all.accuracy)}. Always taking the home team gets ${pct(G.home_always)}.</p></div>
  <p style="margin-top:14px">When it says 70%, teams should win about 7 times in 10. The chart checks that. The closer each bar ends to its marker, the more you can trust the percentages.</p>${O ? `<p style="margin-top:10px">Since ${O.since} it’s at ${pct(O.model, 1)}, and betting favorites won ${pct(O.favorite, 1)} of the same ${O.games.toLocaleString()} games. Betting lines are only this outside check and never go into the model.</p>` : ''}</div>
  <div><h3>Odds given against games won</h3><div class="cal"><div class="small dim"><span>We said</span><span></span><span>They won</span><span>Games</span></div>${cal.map((b) => `<div><b>${pct(b.said)}</b><span class="track"><i style="width:${b.happened * 100}%"></i><u style="left:${b.said * 100}%"></u></span><b>${pct(b.happened)}</b><span class="dim">${b.games}</span></div>`).join('')}</div><p class="small dim" style="margin-top:8px">Blue bars show how often the favorite won. Yellow markers show the odds we gave.</p></div></div>
  <div style="margin-top:30px">${W ? fold('r-win', 'What we tested in the win model', 'Distant games, title odds and scores', W) : ''}
  ${fold(
    'r-moves',
    'Would the moves have worked?',
    'Past signings and trades, graded',
    `<p style="margin:8px 0 18px">Every score below was worked out using only what was known before the move, then checked against the next season. ${R.season} is graded on games through ${new Date(D.updated + 'T12:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}.</p>
  <h3>Free agents and trades</h3><div class="scroll"><table><thead><tr><th>Moves since 2022<th class="n">Players<th class="n">Low scores<th class="n">Middle<th class="n">High scores<th class="n">Old fit<th class="n">New fit</tr></thead><tbody>${third('Signings', A)}${third(`Signings, ${R.season} only`, L)}${third('Trades', TR)}</tbody></table></div>
  <p class="small dim" style="margin:8px 0 6px">Percentages are how many became good starters. Fit runs from 0, no better than guessing, to 1, a perfect ranking of next-year production.</p>
  <p>The first version of the fit score trusted last year’s skill numbers too much. Snaps, pay and age say more, so they now count for most of it. Ranking of all signings improved from ${A.old.fit} to ${A.new.fit}. Even so, about two in three high scorers do not become good starters, so use the board as a shortlist.</p>
  <div class="two" style="margin-top:22px">${list(`${R.season} calls it got right`, M.hits, 'good')}${list(`${R.season} calls it got wrong`, M.misses, 'bad')}</div>
  <p class="small dim" style="margin-top:8px">Scores are percentiles at the position. Injuries count as misses. It also rated ${M.passed
    .slice(0, 4)
    .map((x) => esc(x.name))
    .join(', ')} low, and they played well.</p>`,
  )}
  ${fold('r-prices', 'Prices', 'How far off the estimates were', `<div class="scroll"><table><thead><tr><th>Deals worth 5% of the cap or more<th class="n">Basic<th class="n">Realistic</tr></thead><tbody><tr><td>Typical miss, share of the cap<td class="n">${P.first.miss.toFixed(1)} pts<td class="n">${P.second.miss.toFixed(1)} pts</tr><tr><td>Real price against estimate, extensions<td class="n">${pct(P.first.extension_total)}<td class="n">${pct(P.second.extension_total)}</tr><tr><td>Real price against estimate, open market<td class="n">${pct(P.first.open_total)}<td class="n">${pct(P.second.open_total)}</tr></tbody></table></div><p style="margin-top:8px">The basic price runs low on star extensions. The realistic one gets closer there, but still misses by a lot on single players and runs high for stars who reach the open market.</p>`)}
  ${fold(
    'r-draft',
    'Draft',
    'Boards against real playing time',
    `<p>Last spring’s consensus boards ranked this year’s rookies by playing time as well as the real draft did (${d.rank_snaps} and ${d.pick_snaps}, where 1 is perfect). College stats added almost nothing on top, so draft fit is now 85% consensus rank instead of 50%.</p>
  <div class="scroll" style="margin-top:12px"><table><thead><tr><th>Busiest rookies of ${R.season}<th class="n">Board rank<th class="n">Real pick<th class="n">Snaps</tr></thead><tbody>${d.best.map((x) => `<tr><td>${PX.helmet(x.team)}${esc(x.name)}<td class="n">${x.rank}<td class="n">${x.pick}<td class="n">${pct(x.share)}`).join('')}</tbody></table></div>`,
  )}
  ${fold('r-qb', 'Quarterback jobs', 'Who kept the job', `<p>For ${R.qb.teams} team seasons since 2018, it called whether the likeliest quarterback would keep the job right ${pct(R.qb.right)} of the time. The odds matched what happened.</p><div class="scroll"><table><thead><tr><th>Odds it gave<th class="n">Kept the job<th class="n">Cases</tr></thead><tbody>${R.qb.bands.map((b) => `<tr><td>${pct(b.said)}<td class="n">${pct(b.happened)}<td class="n">${b.n}`).join('')}</tbody></table></div>`)}
  ${fold('r-other', 'Also tested', 'Ideas tried along the way', R.other.map(([a, b]) => `<p style="margin-bottom:12px"><b>${esc(a)}.</b> ${esc(b)}</p>`).join(''))}</div>`;
  }
  // ---- the game plan ----
  function fired(t) {
    const P = D.plans.teams[t],
      U = D.teams[t],
      c = P.coach,
      g = D.gms[t],
      h = P.history,
      rk = (p) => U[p].rank,
      off = (rk('QB') * 2 + rk('OL') + rk('WR') + rk('RB') + rk('TE') * 0.5) / 5.5,
      def = (rk('EDGE') + rk('IDL') + rk('LB') * 0.7 + rk('CB') + rk('S') * 0.7) / 4.4,
      ps = D.positions.filter((p) => p !== 'QB').sort((a, b) => rk(b) - rk(a)),
      w = ps[0],
      b = ps.at(-1),
      dry = h.playoff_win ? D.season - h.playoff_win : null,
      rec = pct(c.win);
    const ROOM = {
        RB: 'running backs',
        WR: 'receivers',
        TE: 'tight ends',
        OL: 'offensive line',
        IDL: 'defensive line',
        EDGE: 'edge rushers',
        LB: 'linebackers',
        CB: 'cornerbacks',
        S: 'safeties',
      },
      L = [];
    const add = (who, v, why) => L.push([who, v, why]);
    c.years === 1 && c.win < 0.5
      ? add(
          'Head coach',
          'Probation',
          `${c.name} is winning ${rec} of the time in year one. Hide the good parking spot, keep the coach.`,
        )
      : c.win < 0.4
        ? add(
            'Head coach',
            'Fire',
            `${c.name} is winning ${rec} of the time in year ${c.years}. Somebody has to wear it.`,
          )
        : c.win < 0.55
          ? add('Head coach', 'Warm seat', `${c.name} is winning ${rec} of the time. No long-term leases.`)
          : add('Head coach', 'Keep', `${c.name} is winning ${rec} of the time. Touch nothing.`);
    off >= 20
      ? add(
          'Offensive coordinator',
          'Fire',
          `The offense’s position groups average ${ord(Math.round(off))}. The playbook can stay in the recycling.`,
        )
      : off <= 11
        ? add(
            'Offensive coordinator',
            'Lock the door',
            'Three teams are already calling about the head coach job.',
          )
        : add('Offensive coordinator', 'Keep', 'Fine. One more third-and-long draw play and we talk again.');
    def >= 20
      ? add(
          'Defensive coordinator',
          'Fire',
          `The defense’s position groups average ${ord(Math.round(def))}. “Bend but don’t break” was half right.`,
        )
      : def <= 11
        ? add('Defensive coordinator', 'Lock the door', 'Change the phone number before January.')
        : add(
            'Defensive coordinator',
            'Keep',
            'Nobody is scared of this defense, but nobody is laughing either.',
          );
    rk(w) >= 22
      ? add(
          `Coach of the ${ROOM[w]}`,
          'Fire',
          `${ord(rk(w))} in the league. Technically only ${32 - rk(w) || 'zero'} ${32 - rk(w) === 1 ? 'group is' : 'groups are'} worse.`,
        )
      : add(
          `Coach of the ${ROOM[w]}`,
          'Extra homework',
          `The weakest group on the team is ${ord(rk(w))}. That’s a good problem.`,
        );
    if (rk(b) <= 8)
      add(
        `Coach of the ${ROOM[b]}`,
        'Raise',
        `${ord(rk(b))} in the league. Give this person the coordinator’s office.`,
      );
    !g.years
      ? add(
          'General manager',
          gmOpen(g) ? 'Hire one' : 'Learn the name first',
          gmOpen(g)
            ? 'The chair is empty. It has yet to make a bad pick.'
            : `${g.gm} hasn’t run an offseason here, so there’s nothing to fire anyone for yet.`,
        )
      : g.years >= 4 && P.strength < -2
        ? add(
            'General manager',
            'Fire',
            `${g.gm} has had ${D.season - g.since + 1} years, and this is what it looks like.`,
          )
        : P.strength < 0
          ? add(
              'General manager',
              'Take away the phone',
              `${g.gm} may keep the title. Trades now need a second signature.`,
            )
          : add('General manager', 'Keep', `${g.gm} gets one free victory lap.`);
    dry === null || dry >= 9
      ? add(
          'Owner',
          'Sell the team',
          `${dry === null ? 'No playoff win since at least 1999' : `Last playoff win: the ${h.playoff_win} season`}, and ${h.coaches} head ${h.coaches === 1 ? 'coach' : 'coaches'} in 10 years. ${h.coaches > 2 ? 'We’ve found the common factor.' : 'Patience is a virtue, up to a point.'}`,
        )
      : h.coaches >= 4
        ? add('Owner', 'Hands off', `${h.coaches} head coaches in 10 years. Try a hobby.`)
        : add('Owner', 'May stay', 'Permitted to stay, sign checks and wave from the suite.');
    return L;
  }
  const ul = (a) => `<ul class="todo">${a.map((x) => `<li>${x}</li>`).join('')}</ul>`,
    H2 = (x) => `<h3 class="sec">${x}</h3>`;
  // a section that stays closed until tapped, with a short summary beside its title; S.folds remembers which are open
  const fold = (id, title, teaser, body) =>
    `<details class="fold" data-fold="${id}"${S.folds[id] ? ' open' : ''}><summary><b>${title}</b><span class="dim small">${teaser}</span></summary><div>${body}</div></details>`;
  function plan() {
    const T = S.team,
      N = esc(last(T)),
      P = D.plans.teams[T],
      w = way(T),
      g = D.gms[T];
    $('plan-tabs').innerHTML = [
      ['do', 'What they should do'],
      ['will', 'What they’ll probably do'],
    ]
      .map(([k, l]) => `<button class="chip" data-plan="${k}" aria-pressed="${S.plan === k}">${l}</button>`)
      .join('');
    $('plan-out').innerHTML = S.plan === 'do' ? should(T, N, P, w, g) : will(T, N, P, w, g);
  }
  function should(T, N, P, w, g) {
    const dp = draftPlan(T),
      first = dp[0],
      up = moveUp(T),
      fa = signings(T),
      own = ownCalls(T),
      out = P.ruled_out,
      W = Object.entries(P.ways),
      top = Math.max(...W.map((x) => x[1].title)),
      A = advise(T),
      { sell, buy, cuts, nameOf } = A,
      steps = A.steps.map(esc),
      trim = ['tear', 'retool'].includes(w.key) || room(T) < 15;
    const lead = steps.slice(0, 3),
      rest = steps.slice(3),
      names = (L) => L.map((x) => esc(x.name)).join(', ');
    return `<div class="two lead"><div><h3 class="big">${esc(w.name)}</h3>${w.close ? `<p><b>Our lean: ${esc(w.lean[0].toLowerCase() + w.lean.slice(1))}.</b></p>` : ''}<p>${esc(w.why)}</p>
  <h3 style="margin-top:22px">Top three moves</h3>${ul(lead)}</div>
  <div><div class="sure"><span class="num">${pct(P.sure[P.best])}</span><p><b>How sure we are.</b> ${esc(A.confidence)}</p></div>
  <h3 style="margin:18px 0 8px">Chance of a title within five years</h3><div class="odds rel">${W.sort(
    (a, b) =>
      out.includes(a[0]) - out.includes(b[0]) ||
      (b[0] === w.key) - (a[0] === w.key) ||
      b[1].points - a[1].points,
  )
    .map(
      ([k, v]) =>
        `<div class="${k === w.key ? 'mine' : out.includes(k) ? 'dim' : ''}"><span>${esc(nameOf(k))}${out.includes(k) ? '<br><span class="small">ruled out</span>' : ''}</span><span class="meter"><i style="width:${(v.title / top) * 100}%"></i></span><b>${pct(v.title, 1)}</b></div>`,
    )
    .join('')}</div></div></div>
  ${rest.length ? fold('steps', 'What comes after that', `${rest.length} more ${rest.length === 1 ? 'step' : 'steps'}`, ul(rest)) : ''}
  ${fold(
    'p-draft',
    'Draft',
    dp.length
      ? dp
          .slice(0, 2)
          .map(({ o, x }) => `${esc(x.name)} at ${o.pick}`)
          .join(', ')
      : 'No early picks',
    `<div class="scroll"><table><thead><tr><th class="n">Pick<th>Take<th class="n">There at the pick<th>If he’s gone</tr></thead><tbody>${dp.map(({ o, x, p, alt }) => `<tr><td class="n">${o.pick}<td><b>${esc(x.name)}</b>, ${dt(x.pos)} <span class="dim small">${esc(x.school)}</span><td class="n">${pct(p)}<td>${alt.map((a) => `${esc(a[0].name)}, ${dt(a[0].pos)}`).join('; ')}</tr>`).join('') || '<tr><td colspan="4">No picks in the first three rounds.</tr>'}</tbody></table></div>
  <p style="margin-top:12px"><b>Trade up?</b> ${up ? `Only for a quarterback, and this is the case for it. ${esc(up.q.name)} has a ${pct(up.p)} chance to last to pick ${up.from}. Getting to about pick ${up.k} would cost roughly ${up.pay ? `pick ${up.pay.pick} on top of pick ${up.from}` : 'another first-round pick'}.` : `No. Teams that moved up into the top 40 since 2006 got about a quarter less career value than they gave away.${first && first.x.pos !== 'QB' && first.o.pick <= 22 && there(first.x, first.o.pick + 7) > 0.5 ? ` If someone calls about pick ${first.o.pick}, listen. ${esc(first.x.name)} would probably still be there seven picks later.` : ''}`}</p>`,
  )}
  ${fold('p-trade', 'Trades', buy.length ? `Buy ${names(buy.slice(0, 1))}` : sell.length ? `${A.hard ? 'Sell' : 'Listen on'} ${names(sell.slice(0, 2))}` : 'Hold', `${A.trade ? `<p>${esc(A.trade)}</p>` : ''}${sell.length ? `<div class="scroll" style="margin-top:12px"><table><thead><tr><th>${A.hard ? 'Sell' : 'Listen on'}<th class="n">Age<th class="n">Price<th>Usual return<th>Who should call</tr></thead><tbody>${sell.map((v) => `<tr><td><b>${esc(v.name)}</b>, ${dt(v.pos)}<td class="n">${Math.floor(v.age)}<td class="n">${m0(v.worth)}<td>${costPick(v.back)}<td>${v.calls.map((x) => esc(last(x))).join(', ') || 'No clear buyer'}</tr>`).join('')}</tbody></table></div>` : ''}${buy.length ? ul(buy.map((v) => `Ask about <b>${esc(v.name)}</b>, ${dt(v.pos)}, from the ${esc(last(v.team))}. ${costPick(v.back)[0].toUpperCase() + costPick(v.back).slice(1)} is the usual price. He’s signed through ${v.end} and would cost about ${m0(v.worth)} a year on a new deal. Don’t pay more: teams that traded for veterans since 2019 didn’t get measurably better.`)) : ''}`)}
  ${fold('p-fa', 'Free agency', fa.length ? names(fa.slice(0, 3)) : 'Sit out the first wave', `${fa.length ? `<div class="cards">${fa.map((p) => faCard(p, faFit(p, wants(T, p.pos, 'auto'), T))).join('')}</div>` : `<p>Sit out the first wave. ${usable(T) < 15 ? 'There’s no cap room for it.' : 'Nobody fits the plan at a fair price.'} Look for one-year deals in April.</p>`}<p class="small dim" style="margin-top:8px">Teams that spent more on outside free agents since 2012 didn’t get measurably better, so the plan keeps this list short. All 32 teams shop in one market here, so each player goes to one team. <a href="#free-agents">See every realistic target</a></p>`)}
  ${
    own.length || (cuts.length && trim)
      ? fold(
          'p-own',
          'Their own players',
          own.length
            ? `${own.length} expiring ${own.length === 1 ? 'contract' : 'contracts'} to decide on`
            : 'Cuts to consider',
          `${own.length ? `<h3>Their own free agents</h3><div class="scroll"><table><tbody>${own.map(([p, v, y]) => `<tr><td><b>${esc(p.name)}</b>, ${dt(p.pos)}<td><span class="tag ${v === 'Let him go' ? 'cold' : 'new'}">${v}</span><td class="dim">${esc(y[0].toUpperCase() + y.slice(1))}</tr>`).join('')}</tbody></table></div>` : ''}
  ${cuts.length && trim ? `<h3 style="margin-top:24px">Cut or restructure</h3>${ul(cuts.slice(0, 3).map((c) => `<b>${esc(c.name)}</b>, ${dt(c.pos)}: a cut saves ${m1(c.save)} and leaves ${m1(c.dead)} in dead money`))}` : ''}`,
        )
      : ''
  }
  ${fold('p-why', 'How the directions were scored', `The ${N} rank ${ord(P.place)} this year, adjusted for schedule`, `<p>A title counts 1,000,000 points, losing the Super Bowl 100,000 and a playoff trip 10,000. The gaps between directions are usually small. They come from how teams since 1999 did in the five years after a similar season, how many picks they had, who their quarterback was, and what followed when teams sold or bought veterans.${A.ruled.map((x) => ' ' + esc(x)).join('')}</p><p style="margin-top:10px"><b>Should they tank?</b> ${esc(A.tank)}</p>`)}
  ${fold(
    'p-fire',
    'Who should be fired?',
    'Just for fun',
    `<p class="small dim">Just for fun. The numbers are real, the judgment isn’t.</p><div class="scroll"><table><tbody>${fired(
      T,
    )
      .map(
        ([a, v, y]) =>
          `<tr><td><b>${esc(a)}</b><td><span class="tag ${/Fire|Sell/.test(v) ? 'hot' : /Keep|Raise|Lock|stay/.test(v) ? 'new' : ''}">${v}</span><td>${esc(y)}</tr>`,
      )
      .join('')}</tbody></table></div>`,
  )}`;
  }
  function will(T, N, P, w, g) {
    const avg = (k) => Object.values(D.gms).reduce((a, x) => a + x[k], 0) / 32,
      L = D.positions.map((p) => [p, likely(T, p)]).sort((a, b) => b[1] - a[1]),
      q = starterQB(T),
      own = D.free_agents
        .filter((p) => p.team === T && p.stay != null)
        .sort((a, b) => b.real - a.real)
        .slice(0, 8),
      f = D.order.filter((o) => o.owner === T && o.round === 1),
      more = (k, d = 0.12) =>
        g[k] > avg(k) * (1 + d)
          ? 'more than most'
          : g[k] < avg(k) * (1 - d)
            ? 'less than most'
            : 'about average';
    const budget = (g.outside / 100) * S.cap,
      shop = arrivals(T).slice(0, 5);
    const differ = [];
    if (g.years) {
      if (['tear', 'retool'].includes(w.key) && g.trades < avg('trades'))
        differ.push(`We’d sell veterans. ${esc(g.gm)} trades less than most GMs.`);
      if (P.strength < 0 && g.outside > avg('outside') * 1.05)
        differ.push(`We’d keep the checkbook closed. ${esc(g.gm)} usually spends on outside players.`);
      if (w.key === 'allin' && g.outside < avg('outside'))
        differ.push(`We’d push in the chips. ${esc(g.gm)} usually shops quietly.`);
    }
    if (!moveUp(T))
      differ.push(
        'We’d stay put in the draft. Any team has about a 1 in 6 chance of trading up in the first round.',
      );
    return `<p class="small dim">This is a prediction, not advice. It comes from ${g.years ? `what ${esc(g.gm)} has done since ${g.since}${g.years < 3 ? ', which is a short record, so it leans on league averages' : ''}` : `league averages, because ${gmName(g)} hasn’t run an offseason here yet`}, and from what teams in this spot have done.</p>
  <h3 style="margin:14px 0 8px">${g.years ? `How ${esc(g.gm)} works` : 'What an average GM does'}</h3>${g.years ? '' : `<p class="small dim">${esc(g.note)}.</p>`}${ul([`Outside free agents: about ${m0(budget)} a year at next year’s cap, ${more('outside')}.`, `Player trades: about ${g.trades.toFixed(1)} a year, ${more('trades')}.`, `Big extensions: about ${g.extensions.toFixed(1)} a year, ${more('extensions')}.`, `Prices: ${Math.abs(g.premium) < 0.02 ? 'pays close to the going rate' : `pays about ${pct(Math.abs(Math.exp(g.premium) - 1))} ${g.premium > 0 ? 'over' : 'under'} the going rate`}.`, 'Trading up in the first round: about a 17% chance, the same for every team. It hasn’t been a habit that repeats.'])}
  <h3 style="margin-top:24px">Head coach and quarterback</h3>${ul([`${esc(P.coach.name)} has a ${pct(P.coach.p)} chance of being replaced, judging by record and years on the job.`, q.name ? `${esc(q.name)} has a ${pct(q.chance)} chance to start Week 1 of 2027.` : 'The next starting quarterback probably isn’t on the roster.'])}
  ${H2('Where they’ll add a real player')}<div class="odds">${L.map(([p, v]) => `<div><span>${POS[p]}</span><span class="meter"><i style="width:${v * 100}%"></i></span><b>${pct(v)}</b></div>`).join('')}</div><p class="small dim" style="margin-top:8px">Chance of signing a mid-priced or better free agent, or using a first- or second-round pick, at each spot. Quarterback is the chance of a new starter.</p>
  ${H2('First-round picks')}${
    f.length
      ? `<div class="scroll"><table><thead><tr><th class="n">Pick<th>Most likely names</tr></thead><tbody>${f
          .map(
            (o) =>
              `<tr><td class="n">${o.pick}<td>${pickOdds(T, o.pick)
                .map(([x, v]) => `${esc(x.name)}, ${dt(x.pos)} (${pct(v)})`)
                .join('; ')}</tr>`,
          )
          .join(
            '',
          )}</tbody></table></div><p class="small dim" style="margin-top:8px">Even the best guess is usually wrong this far out.</p>`
      : '<p>No first-round pick right now.</p>'
  }
  ${H2('Free agency')}<p>Outside players most likely to land here:</p>${ul(shop.map(([p, v]) => `<b>${esc(p.name)}</b>, ${dt(p.pos)}, ${esc(last(p.team))}: ${pct(v)} chance, about ${m0(real(p, T))} a year`))}<p class="small dim" style="margin-top:8px">Several teams can have a chance at the same player.</p>
  ${own.length ? `<h3 style="margin-top:24px">Chance their own free agents stay</h3><div class="odds">${own.map((p) => `<div><span>${esc(p.name)}</span><span class="meter"><i style="width:${p.stay * 100}%"></i></span><b>${pct(p.stay)}</b></div>`).join('')}</div><p class="small dim" style="margin-top:8px">These are loose. Age, pay and play explain only part of who stays.</p>` : ''}
  ${differ.length ? `${H2('Where this differs from our advice')}${ul(differ)}` : ''}`;
  }
  const sig = (x) => 1 / (1 + Math.exp(-x));
  function pushes(push, h, a) {
    const t = sum(push),
      k = Math.abs(t) > 1e-9 ? (100 * (sig(t) - 0.5)) / t : 25,
      L = Object.entries(push)
        .map(([f, v]) => [f, v * k])
        .filter((x) => Math.abs(x[1]) >= 0.05)
        .sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])),
      m = Math.max(...L.map((x) => Math.abs(x[1])), 1);
    const bar = (v, on) =>
      on
        ? `<i style="width:calc((100% - 44px)*${Math.abs(v) / m})"></i><b>${Math.abs(v).toFixed(1)}</b>`
        : '';
    return `<div class="push"><div class="dim"><span class="l">Favors ${esc(last(a))}</span><span class="c">points</span><span>Favors ${esc(last(h))}</span></div>${L.map(([f, v]) => `<div><span class="l">${bar(v, v < 0)}</span><span class="c">${esc(FACT[f] || f)}</span><span class="r">${bar(v, v > 0)}</span></div>`).join('')}</div>`;
  }
  const EDGE = {
    qb_change: 'the quarterback situation',
    locked: 'an opponent that may rest its starters',
    avail_off: 'a healthier offense',
    avail_def: 'a healthier defense',
    rest: 'extra rest',
    home: 'home field',
  };
  function reason(push, fav, home) {
    const s = fav === home ? 1 : -1,
      E = Object.entries(push)
        .filter(([, v]) => v * s > 0.02)
        .sort((x, y) => y[1] * s - x[1] * s)
        .slice(0, 2)
        .map(([f]) => EDGE[f] || (FACT[f] || f).toLowerCase());
    return E.length ? `Why: ${esc(E.join(' and '))}` : 'Nothing much separates these two.';
  }
  const started = (p) =>
    p.date < nowET.slice(0, 10) || (p.date === nowET.slice(0, 10) && p.time && p.time <= nowET.slice(11, 16));
  let nowET = '';
  function shares(regs, out) {
    const o = [0, 0],
      d = [0, 0];
    for (const r of regs) {
      const w = r.on_team && !out.includes(r.id) ? 1 : 0;
      if (r.pos !== 'QB') {
        o[0] += r.off * w;
        o[1] += r.off;
      }
      d[0] += r.def * w;
      d[1] += r.def;
    }
    return [o[1] ? o[0] / o[1] : 1, d[1] ? d[0] / d[1] : 1];
  }
  function current(p) {
    const L = S.lines[p.game_id];
    if (!L?.on) return p.push;
    const q = { ...p.push };
    for (const [side, s] of [
      ['home', 1],
      ['away', -1],
    ]) {
      const T = F.teams[p[side]],
        hidden = T.regulars.filter((r) => r.out && Math.max(r.off, r.def) < 0.15).map((r) => r.id),
        [o, d] = shares(T.regulars, [...L[side].out, ...hidden]),
        was = p.lineup[side];
      q.avail_off += s * F.weights.avail_off * (o - was.off);
      q.avail_def += s * F.weights.avail_def * (d - was.def);
      if (L[side].qb in T.qbs) q.qb_change += s * F.weights.qb_change * (T.qbs[L[side].qb] - was.qb);
    }
    return q;
  }
  const regs = (t) =>
    F.teams[t].regulars
      .filter((r) => r.on_team && r.pos !== 'QB' && Math.max(r.off, r.def) >= 0.15)
      .sort((a, b) => Math.max(b.off, b.def) - Math.max(a.off, a.def));
  const start = (p) =>
    Object.fromEntries([
      ['on', false],
      ...['home', 'away'].map((s) => [
        s,
        {
          qb: p[s + '_qb'],
          out: regs(p[s])
            .filter((r) => r.out)
            .map((r) => r.id),
        },
      ]),
    ]);
  // The expected margin and score. The margin follows the win chance, so changing a lineup moves both.
  const by = (z, h, a) =>
    `${esc(nm(z >= 0 ? h : a))} by ${Math.max(1, Math.round(Math.abs(z) * F.points_per_logodds))}`;
  function points(p, z) {
    if (!F.points_per_logodds) return ['', ''];
    const m = Math.abs(z) * F.points_per_logodds,
      t = p.home_score + p.away_score,
      f = Math.round((t + m) / 2),
      d = Math.min(Math.round((t - m) / 2), f - 1);
    return z >= 0 ? [d, f] : [f, d];
  } // away, home
  // Betting favorites are an outside check in their own file. The model never sees them.
  // What the inactive lists did to a game: C.games holds each one's numbers from before and after.
  const listed = (id) => C?.games?.find((g) => g.game_id === id),
    pick = (x, g) => (x.home_prob >= 0.5 ? g.home : g.away);
  const call = (x, g) => {
    const h = x.home_prob >= 0.5,
      [a, b] = h ? [x.home_score, x.away_score] : [x.away_score, x.home_score];
    return `${esc(last(pick(x, g)))} ${pct(Math.max(x.home_prob, 1 - x.home_prob))}${a != null ? `, ${a} to ${b}` : ''}`;
  };
  const newlyOut = (g, t) => (g.out[t] || []).filter((n) => !(g.before.out?.[t] || []).includes(n));
  const swung = (g) => {
    const d = Math.round(100 * (g.home_prob - g.before.home_prob));
    return d
      ? `${esc(last(d > 0 ? g.home : g.away))} up ${Math.abs(d)} ${Math.abs(d) === 1 ? 'point' : 'points'}${pick(g, g) !== pick(g.before, g) ? ', and the pick flipped' : ''}`
      : 'No real change';
  };
  const outText = (g) =>
    [g.away, g.home]
      .map((t) => [t, newlyOut(g, t)])
      .filter((x) => x[1].length)
      .map(([t, n]) => `${esc(last(t))}: ${n.map(esc).join(', ')}`)
      .join('. ') || 'No other regulars';
  const oddsText = (g, k) =>
    [g.away, g.home]
      .map((t) => `${esc(last(t))} ${pct(g.before.odds?.[t]?.[k] ?? 0)} → ${pct(g.odds?.[t]?.[k] ?? 0)}`)
      .join('<br>');
  function moved(p) {
    const g = listed(p.game_id);
    return g
      ? `<p class="small" style="margin:10px 0 0"><b>Before the inactive lists:</b> ${call(g.before, g)}. <b>After:</b> ${call(g, g)} (${swung(
          g,
        )
          .toLowerCase()
          .replace(
            /^\S+/,
            (m) => m[0].toUpperCase() + m.slice(1),
          )}). Newly out: ${outText(g).replaceAll(': ', ' ')}.</p>`
      : '';
  }
  function listTable() {
    const G = C?.games || [];
    return `<h3 style="margin-top:28px">Before and after the inactive lists</h3>${G.length ? `<div class="scroll"><table><thead><tr><th>Game<th>Before<th>After<th>Change<th>Newly out<th>Playoff odds<th>Title odds</tr></thead><tbody>${G.map((g) => `<tr class="${[g.home, g.away].includes(S.team) ? 'mine' : ''}"><td>${esc(last(g.away))} at ${esc(last(g.home))}<br><span class="small dim">Week ${g.week}</span><td>${call(g.before, g)}<td>${call(g, g)}<td>${swung(g)}<td class="small">${outText(g)}<td class="small">${oddsText(g, 'playoffs')}<td class="small">${oddsText(g, 'champion')}</tr>`).join('')}</tbody></table></div><p class="small dim">“Before” is the last forecast made before either team posted its list. Season odds also move with other games decided or updated in between, and by a fraction of a point by chance.</p>` : '<p class="small dim">Once teams post their lists on game day, each game’s numbers from before and after are kept here.</p>'}`;
  }
  function argue(p, h) {
    const f = O?.favorites?.[p.game_id];
    return f && f !== (h >= 0.5 ? p.home : p.away)
      ? `<p class="small" ><b>Shaky pick.</b> Betting favorites lean ${esc(nm(f))}. When the two have disagreed since ${O.since}, this model was right ${pct(O.apart.model)} of the time (${O.apart.games} games).</p>`
      : '';
  }
  function games() {
    const W = [...new Set(F.predictions.map((p) => p.week))];
    S.week = W.includes(+S.week) ? +S.week : W[0];
    $('week').innerHTML = opts(W, S.week);
    nowET = new Date().toLocaleString('sv-SE', { timeZone: 'America/New_York' });
    const my = (p) => p.home === S.team || p.away === S.team;
    const list = F.predictions
      .filter((p) => p.week === S.week)
      .sort(
        (x, y) =>
          my(y) - my(x) ||
          started(x) - started(y) ||
          (x.date + (x.time || '99') < y.date + (y.time || '99') ? -1 : 1),
      );
    let slot = '';
    $('games').innerHTML =
      list
        .map((p) => {
          const q = current(p),
            z = sum(q),
            h = sig(z),
            fav = z >= 0 ? p.home : p.away,
            L = S.lines[p.game_id] || start(p),
            edit = p.week === F.week,
            o = S.open[p.game_id] || '',
            pts = points(p, z),
            when = `${day(p.date)}, ${clock(p.time)}`,
            name = my(p) ? `Your team: ${when}` : started(p) ? 'Already kicked off' : when;
          const head =
            name === slot
              ? ''
              : `<div class="slot"><div class="side"><b>${name}</b><span>To win</span><span>Score</span></div></div>`;
          slot = name;
          const side = (t, k, v, n) =>
              `<div class="side${t === fav ? ' win' : ''}">${PX.helmet(t)}<span class="who">${k === 'home' ? 'at ' : ''}<b>${esc(last(t))}</b> <span class="small dim">${rec(t)}<span class="qb">, ${esc(L.on ? L[k].qb : p[k + '_qb'])}</span></span></span><span class="num">${v}%</span><span class="num">${n}</span></div>`,
            hp = Math.round(h * 100);
          return `${head}<div class="game${my(p) ? ' my' : ''}${started(p) ? ' past' : ''}" data-g="${p.game_id}"><div>${side(p.away, 'away', 100 - hp, pts[0])}${side(p.home, 'home', hp, pts[1])}</div>
  <div class="say">${!started(p) && p.inactives ? '<span class="tag new">Inactives are in</span>' : ''}${L.on ? `<p class="dim">Your lineups. It was ${esc(last(p.home))} ${pct(p.home_prob)}.</p>` : ''}${p.locked.map((t) => `<p>The ${esc(last(t))} may rest starters.</p>`).join('')}${argue(p, h)}${moved(p)}<div class="folds"><details data-d="why"${o.includes('why') ? ' open' : ''}><summary>${reason(q, fav, p.home)}</summary>${pushes(q, p.home, p.away)}</details>
  ${
    edit
      ? `<details data-d="line"${o.includes('line') ? ' open' : ''}><summary>Change lineups</summary><label class="row"><input type="checkbox" data-on style="width:22px;height:22px"${L.on ? ' checked' : ''}> Use these lineups</label><div class="two" style="margin-top:10px;gap:20px">${[
          'away',
          'home',
        ]
          .map(
            (s) =>
              `<div><label class="small">${esc(nm(p[s]))} quarterback<br><select data-qb="${s}" style="width:100%">${opts(Object.keys(F.teams[p[s]].qbs), L[s].qb)}</select></label><div class="small" style="margin:10px 0 4px">Tick players who are out</div><div class="outs">${regs(
                p[s],
              )
                .map(
                  (r) =>
                    `<label><input type="checkbox" data-out="${s}" value="${esc(r.id)}"${L[s].out.includes(r.id) ? ' checked' : ''}>${esc(r.name)} <span class="dim">${esc(r.pos)}, ${pct(Math.max(r.off, r.def))} of snaps</span></label>`,
                )
                .join('')}</div></div>`,
          )
          .join('')}</div></details>`
      : ''
  }</div></div></div>`;
        })
        .join('') || '<p class="dim">No games left to predict.</p>';
    $('lists').innerHTML = listTable();
  }
  function season() {
    const T = Object.entries(F.teams).sort((a, b) => b[1].champion - a[1].champion),
      m = T[0][1].champion;
    $('season-note').textContent =
      `The rest of the season, played out ${F.sims.toLocaleString()} times. Updated ${new Date(F.updated).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.`;
    $('sb').innerHTML = T.filter(
      (x, i) => (i < 12 && x[1].champion >= 0.003) || (x[0] === S.team && !isOut(x[1])),
    )
      .map(
        ([k, t]) =>
          `<div class="${k === S.team ? 'mine' : ''}">${PX.helmet(k)}<span>${esc(t.name)}</span><span class="meter"><i style="width:${(t.champion / m) * 100}%"></i></span><b>${pct(t.champion, t.champion < 0.1 ? 1 : 0)}</b></div>`,
      )
      .join('');
    $('conf').innerHTML = ['AFC', 'NFC']
      .map((c) => `<button class="chip" data-c="${c}" aria-pressed="${c === S.conf}">${c}</button>`)
      .join('');
    const A = 'BUF MIA NE NYJ BAL CIN CLE PIT HOU IND JAX TEN DEN KC LAC LV'.split(' ');
    const R = T.filter(([k]) => A.includes(k) === (S.conf === 'AFC')),
      gone = R.filter((x) => isOut(x[1])),
      known = gone.some((x) => x[1].eliminated);
    $('race').innerHTML =
      `<div class="scroll"><table><thead><tr><th>Team<th class="n">Playoffs<th class="n">Super Bowl<th class="n">Record<th class="n">Wins<th class="n">Division<th class="n">Top seed</tr></thead><tbody>${R.filter(
        (x) => !isOut(x[1]),
      )
        .sort((a, b) => b[1].playoffs - a[1].playoffs || b[1].wins - a[1].wins)
        .map(
          ([k, t]) =>
            `<tr class="${k === S.team ? 'mine' : ''}"><td>${PX.helmet(k)}${esc(t.name)}${['playoffs', 'champion', 0, 'division', 'seed1'].map((c) => (c ? `<td class="n">${t[c] ? pct(t[c]) : '<span class="dim">0%</span>'}` : `<td class="n">${rec(k)}<td class="n">${t.wins.toFixed(1)}`)).join('')}</tr>`,
        )
        .join('')}</tbody></table></div>
  ${gone.length ? `<details data-fold="gone"${S.folds.gone ? ' open' : ''}><summary>${known ? 'Eliminated' : 'Out of the race'}: ${gone.length} teams${gone.some((x) => x[0] === S.team) ? `, including the ${esc(last(S.team))}` : ''}</summary>${known ? '' : `<p class="small dim">These teams missed the playoffs in all ${F.sims.toLocaleString()} runs.</p>`}<ul class="gone">${gone.map(([k]) => `<li class="${k === S.team ? 'mine' : ''}">${PX.helmet(k)}${esc(nm(k))} <span class="dim">${rec(k)}</span></li>`).join('')}</ul></details>` : ''}`;
  }
  function matchup() {
    const top = Object.keys(F.teams).sort((a, b) => F.teams[b].champion - F.teams[a].champion),
      M = S.mu;
    M.home ??= S.team;
    M.away ??= top.find((t) => t !== M.home);
    for (const s of ['home', 'away'])
      if (!(M[s + 'q'] in F.teams[M[s]].qbs))
        M[s + 'q'] =
          F.teams[M[s]].qb in F.teams[M[s]].qbs ? F.teams[M[s]].qb : Object.keys(F.teams[M[s]].qbs)[0];
    const all = Object.keys(F.teams).sort((a, b) => (nm(a) < nm(b) ? -1 : 1));
    $('mu-pick').innerHTML = ['home', 'away']
      .map(
        (s) =>
          `<div style="display:grid;gap:10px"><label class="small">${s === 'home' ? 'Home team' : 'Away team'}<br><select data-mu="${s}" style="width:100%">${opts(all, M[s], nm)}</select></label><label class="small">Quarterback<br><select data-mu="${s}q" style="width:100%">${opts(Object.keys(F.teams[M[s]].qbs), M[s + 'q'])}</select></label></div>`,
      )
      .join('');
    $('neutral').checked = S.neutral;
    if (M.home === M.away) {
      $('mu-out').innerHTML = '<p>Choose two different teams.</p>';
      return;
    }
    const f = (s) => {
        const t = F.teams[M[s]];
        return { ...t.features, qb_change: (t.qbs[M[s + 'q']] ?? t.usual_qb_rating) - t.usual_qb_rating };
      },
      h = f('home'),
      a = f('away'),
      x = {};
    for (const k in F.weights)
      x[k] = F.weights[k] * (k === 'home' ? (S.neutral ? 0 : 1) : k in h ? h[k] - a[k] : 0);
    const p = sig(sum(x));
    $('mu-out').innerHTML = `<div class="face">${[
      [M.home, p],
      [M.away, 1 - p],
    ]
      .map(
        ([t, v], i) =>
          `<div>${PX.helmet(t, i === 1)}<span class="num">${pct(v)}</span><div>${esc(nm(t))}</div></div>`,
      )
      .join(
        '',
      )}</div>${F.points_per_logodds ? `<p style="margin:10px 0">${by(sum(x), M.home, M.away)}</p>` : ''}<div class="wide">${pushes(Object.fromEntries(Object.entries(x).map(([k, v]) => [k, -v])), M.away, M.home)}</div>`;
  }
  function about() {
    const a = F.accuracy;
    $('about').innerHTML = `<h2>How it works</h2>
<p><b>Win chances.</b> Each game compares two teams on ${Object.keys(F.weights).length} factors. A model trained on ${F.training_games.toLocaleString()} games weighs each gap and adds them up. No betting data is used. Tested on seasons it hadn’t seen, it picked ${pct(a.all.accuracy)} of games; always taking the home team gets ${pct(a.home_always)}.</p>
<div>${
      F.sim
        ? `<details class="fold" data-fold="h-seasonodds"${S.folds['h-seasonodds'] ? ' open' : ''}><summary><b>Season odds</b><span class="dim small">Thousands of replays of what’s left</span></summary><div><p>The rest of the season is played out ${F.sims.toLocaleString()} times. Ratings go stale, so the strength gap shrinks about ${Math.round((F.tests?.fade.all ?? 0.053) * 100)}% for each week ahead. Each run also makes every team a little better or worse than it looks, because some always turn out that way.</p></div></details>
<details class="fold" data-fold="h-expectedscores"${S.folds['h-expectedscores'] ? ' open' : ''}><summary><b>Expected scores</b><span class="dim small">A rough guide</span></summary><div><p>The margin comes straight from the win chance. Total points come from how much both teams score and allow. A typical miss is about 10 points, so treat a score as a rough guide.</p></div></details>`
        : ''
    }
<details class="fold" data-fold="h-teamneeds"${S.folds['h-teamneeds'] ? ' open' : ''}><summary><b>Team needs</b><span class="dim small">Skills against the other 31 teams</span></summary><div><p>Every position group is measured on the skills that define it, such as pressures per pass snap and run stops per run snap for defensive tackles, then compared with the other 31 teams. Expiring contracts raise the need, and you set how much.</p></div></details>
<details class="fold" data-fold="h-quarterbackneed"${S.folds['h-quarterbackneed'] ? ' open' : ''}><summary><b>Quarterback need</b><span class="dim small">Will someone new start?</span></summary><div><p>This mostly uses the chance that the 2027 starter isn’t on the roster yet, learned from who kept the job in past years.</p></div></details>
<details class="fold" data-fold="h-freeagentfit"${S.folds['h-freeagentfit'] ? ' open' : ''}><summary><b>Free agent fit</b><span class="dim small">Mostly future production</span></summary><div><p>65% is how much the player should produce next year, from snaps, pay, age and grades. 35% is how well they do the skills this team lacks, counting steadier skills more. Choosing one skill makes it an even split. Players who don’t fit under the team’s cap lose up to 20 points.</p></div></details>
<details class="fold" data-fold="h-draftfit"${S.folds['h-draftfit'] ? ' open' : ''}><summary><b>Draft fit</b><span class="dim small">Mostly consensus rank</span></summary><div><p>85% is consensus rank and 15% is college production, adjusted for opponents. Choosing one skill raises production to 40%. Games against that season’s top 30 teams count extra.</p></div></details>
<details class="fold" data-fold="h-realistictargets"${S.folds['h-realistictargets'] ? ' open' : ''}><summary><b>Realistic targets</b><span class="dim small">Who could really sign</span></summary><div><p>A free agent counts as realistic when he has played well enough, the team has a starting spot open, the price fits its cap room and he’s likely to leave his current team. Skill numbers from only a few snaps are pulled toward average, and an injury costs 8 points of fit.</p></div></details>
<details class="fold" data-fold="h-onemarket"${S.folds['h-onemarket'] ? ' open' : ''}><summary><b>One market</b><span class="dim small">All 32 teams bid at once</span></summary><div><p>Each team first decides on its own free agents. Then all 32 bid for the players they want most, each player takes the best offer, and teams that lose out move to their next choice.</p></div></details>
<details class="fold" data-fold="h-gameplan"${S.folds['h-gameplan'] ? ' open' : ''}><summary><b>Game plan</b><span class="dim small">The best shot at a title</span></summary><div><p>The recommendation picks the direction with the best shot at a title over five years, based on how every team since 1999 turned out. The prediction tab uses the GM’s record instead.</p></div></details>
<details class="fold" data-fold="h-twoprices"${S.folds['h-twoprices'] ? ' open' : ''}><summary><b>Two prices</b><span class="dim small">Basic and realistic</span></summary><div><p>The basic price is learned from past contracts, using age, snaps, production and draft position. The realistic price adds what stars get in extensions, next year’s cap and how your team’s GM tends to pay. Each range is where the middle half of similar deals landed.</p></div></details>
<details class="fold" data-fold="h-whattokeepinmind"${S.folds['h-whattokeepinmind'] ? ' open' : ''}><summary><b>What to keep in mind</b><span class="dim small">Weak spots in the data</span></summary><div><p>Coverage and run-stop numbers depend on teammates and scheme. No free source grades every offensive lineman. PFF does, but it’s paid. ESPN publishes win rates for the leaders only, and those show on cards. Contract end dates come from OverTheCap and can lag a new deal. Stars coming off an injury or a short season can land well above both prices.</p></div></details>
</div><p class="small dim">Data: nflverse, ESPN, Pro Football Reference, Next Gen Stats, OverTheCap, sportsdataverse. Through week ${D.week} of ${D.season}. Built on Tejas Naik’s NFL-Predictor.</p>`;
    const m = F.factors[0].share;
    $('factors').innerHTML = F.factors
      .map(
        (f) =>
          `<div><span>${esc(FACT[f.factor])}</span><span class="meter"><i style="width:${(f.share / m) * 100}%"></i></span><b>${Math.round(f.share)}%</b></div>`,
      )
      .join('');
  }
  const DRAW = {
    team,
    plan,
    'free-agents': freeAgents,
    draft,
    cap,
    league,
    order,
    record,
    games,
    season,
    matchup,
    about,
  };
  let page = 'plan';
  const AFTER = [],
    draw = () => {
      hero();
      DRAW[page]();
      AFTER.forEach((f) => f());
    }; // AFTER: extra steps from the files in features/
  const pickTeam = (t) => {
    S.team = t;
    S.pos = null;
    S.fa.pos = null;
    S.skill = 'auto';
    S.mu = {};
  };
  const section = () => NAV.find((g) => g.pages.some((p) => p[0] === page));
  const params = () => [...(section().team && page !== 'matchup' ? [TEAM] : []), ...(PARAMS[page] || [])];
  const address = () =>
    '#' +
    [
      page,
      ...params()
        .map(([get]) => get())
        .filter(Boolean),
    ].join('-');
  let routed;
  function sync() {
    if (!D || location.hash !== routed || address() === routed) return;
    try {
      history.replaceState(null, '', address());
      routed = location.hash;
    } catch {}
  }
  function menu() {
    const g = section(),
      link = (h, l, on) => `<a href="#${h}"${on ? ' aria-current="page"' : ''}>${l}</a>`;
    $('extra').innerHTML = NAV.at(-1)
      .pages.map(([h, l]) => link(h, l, h === page))
      .join('');
    $('tabs').innerHTML = NAV.slice(0, -1)
      .map((x) => link(x.pages[0][0], x.label, x === g))
      .join('');
    $('subtabs').innerHTML = g.pages.map(([h, l]) => link(h, l, h === page)).join('');
    document.title = `${g.pages.find((p) => p[0] === page)[1]} | NFL war room`;
    document.body.dataset.section = g.id;
    document.body.classList.toggle('front', page === 'plan');
    document.body.classList.toggle('no-team', !g.team);
    const s = $('subtabs'),
      c = s.querySelector('[aria-current]');
    s.scrollLeft = c.offsetLeft - s.clientWidth / 2 + c.offsetWidth / 2;
  }
  function route() {
    const h = (routed = location.hash).slice(1),
      was = page;
    page =
      PAGES.filter((p) => h === p || h.startsWith(p + '-')).sort((x, y) => y.length - x.length)[0] || 'plan';
    const words = h.startsWith(page + '-')
      ? h
          .slice(page.length + 1)
          .split('-')
          .filter(Boolean)
      : [];
    let left = params();
    if (words.length) for (const [, set] of left.slice(section().team && page !== 'matchup' ? 1 : 0)) set();
    for (const w of words) {
      const hit = left.find(([, set]) => set(w));
      left = left.filter((x) => x !== hit);
    }
    for (const p of PAGES) $('p-' + p).hidden = p !== page;
    menu();
    draw();
    sync();
    if (page !== was) {
      const y = page === 'plan' ? 0 : $('hero').offsetTop - $('bar').offsetHeight;
      if (scrollY > y) scrollTo(0, Math.max(0, y));
    }
  }
  // ---- events ----
  for (const i of ['team-pick', 'bar-pick'])
    $(i).onchange = (e) => {
      pickTeam(e.target.value);
      save();
      draw();
    };
  for (const k of ['click', 'change', 'input']) document.addEventListener(k, () => setTimeout(sync));
  new IntersectionObserver(([x]) => document.body.classList.toggle('stuck', !x.isIntersecting), {
    rootMargin: '-70px 0px 0px',
  }).observe($('team-pick'));
  $('w-exp').oninput = (e) => {
    S.exp = +e.target.value;
    save();
    team();
  };
  $('needs').onclick = (e) => {
    const b = e.target.closest('[data-pos]');
    if (b) {
      S.pos = b.dataset.pos;
      S.skill = 'auto';
      team();
      if (innerWidth < 861) $('hunt').scrollIntoView();
      else $('needs').querySelector('[aria-pressed=true]').focus();
    }
  };
  $('hunt').onclick = (e) => {
    const b = e.target.closest('[data-skill]');
    if (b) {
      S.skill = b.dataset.skill;
      team();
      $('hunt').querySelector(`[data-skill="${S.skill}"]`).focus();
    }
  };
  $('plan-tabs').onclick = (e) => {
    const b = e.target.closest('[data-plan]');
    if (b) {
      S.plan = b.dataset.plan;
      plan();
      $('plan-tabs').querySelector('[aria-pressed=true]').focus();
    }
  };
  $('fa-tools').onclick = (e) => {
    const b = e.target.closest('[data-p]');
    if (b) {
      S.fa.pos = b.dataset.p;
      freeAgents();
    }
  };
  $('fa-tools').oninput = (e) => {
    const i = e.target.id;
    if (i === 'fa-pos') {
      if (e.target.value) {
        S.fa.pos = e.target.value;
        freeAgents();
      }
      return;
    }
    if (i === 'fa-hot') S.fa.hot = e.target.checked;
    if (i === 'fa-all') S.fa.all = e.target.checked;
    if (i === 'fa-skill') S.fa.skill = e.target.value;
    if (i === 'fa-price') S.fa.price = +e.target.value || 80;
    if (i === 'fa-age') S.fa.age = +e.target.value || 45;
    const f = S.fa,
      on = (f.skill !== 'fit') + (f.price < 80) + (f.age < 40) + f.hot + f.all;
    $('fa-on').textContent = on ? ` (${on} on)` : '';
    faList();
  };
  $('dr-tools').onclick = (e) => {
    const b = e.target.closest('[data-p]');
    if (b) {
      S.dr.pos = b.dataset.p;
      S.more = 15;
      draft();
    }
  };
  $('dr-list').onclick = (e) => {
    if (e.target.id === 'dr-more') {
      const n = S.more;
      S.more += 25;
      draft();
      $('dr-list').querySelectorAll('summary')[n]?.focus();
    }
  };
  document.addEventListener(
    'toggle',
    (e) => {
      const k = e.target.dataset?.fold;
      if (k) S.folds[k] = e.target.open;
    },
    true,
  );
  $('dr-tools').onchange = (e) => {
    if (e.target.id === 'dr-skill') {
      S.dr.skill = e.target.value;
      draft();
    }
  };
  $('week').onchange = (e) => {
    S.week = +e.target.value;
    games();
  };
  $('conf').onclick = (e) => {
    const b = e.target.closest('[data-c]');
    if (b) {
      S.conf = b.dataset.c;
      season();
    }
  };
  $('games').addEventListener(
    'toggle',
    (e) => {
      const d = e.target,
        g = d.closest('[data-g]')?.dataset.g;
      if (!g || !d.dataset.d) return;
      const s = new Set((S.open[g] || '').split(' ').filter(Boolean));
      d.open ? s.add(d.dataset.d) : s.delete(d.dataset.d);
      S.open[g] = [...s].join(' ');
    },
    true,
  );
  $('games').onchange = (e) => {
    const g = e.target.closest('[data-g]').dataset.g,
      p = F.predictions.find((x) => x.game_id === g),
      L = (S.lines[g] ??= start(p)),
      t = e.target;
    if ('on' in t.dataset) L.on = t.checked;
    else {
      L.on = true;
      if (t.dataset.qb) L[t.dataset.qb].qb = t.value;
      if (t.dataset.out) {
        const o = L[t.dataset.out];
        o.out = t.checked ? [...o.out, t.value] : o.out.filter((i) => i !== t.value);
      }
    }
    const box = t.closest('.outs'),
      y = box?.scrollTop,
      side = t.dataset.out;
    games();
    if (box) {
      const n = document.querySelector(`[data-g="${g}"] [data-out="${side}"]`)?.closest('.outs');
      if (n) n.scrollTop = y;
    }
  };
  $('mu-pick').onchange = (e) => {
    S.mu[e.target.dataset.mu] = e.target.value;
    matchup();
  };
  $('neutral').onchange = (e) => {
    S.neutral = e.target.checked;
    matchup();
  };
  addEventListener('hashchange', route);
  async function boot(old) {
    try {
      Object.assign(S, JSON.parse(localStorage.getItem('war-room') || '{}'));
    } catch {}
    if (old?.team) Object.assign(S, old);
    try {
      O = await fetch('data/outside_check.json')
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null); // before F and D, which tell the other pages it's safe to draw
      C = await fetch('data/changes.json')
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
      [F, D] = await Promise.all(
        ['forecast', 'scouting'].map(async (f) => {
          const r = await fetch(`data/${f}.json`);
          if (!r.ok) throw Error(r.status);
          return r.json();
        }),
      );
    } catch (e) {
      $('status').textContent = 'The numbers didn’t load. Refresh the page to try again.';
      return;
    }
    Advice.use(F, D, S);
    if (!F.teams[S.team]) S.team = 'NYJ';
    if (!(S.cap >= D.room.cap - 15 && S.cap <= D.room.cap + 10)) S.cap = D.room.cap;
    $('team-pick').innerHTML = $('bar-pick').innerHTML = opts(
      Object.keys(F.teams).sort((a, b) => (nm(a) < nm(b) ? -1 : 1)),
      S.team,
      nm,
    );
    $('status').remove();
    route();
  }
  const hot = self.claude?.hot;
  hot?.snapshot?.(() => S);
  hot?.ready ? hot.ready(boot) : boot();
  // ---- hook for pages kept in their own files ----
  // WR.addPage('mock',{group:'team',label:'Mock draft',draw,first,params}) makes <section id="p-mock">, its menu entry and its address.
  // group: team, league, pred, proof or bar (a small link in the top bar). params: like PARAMS above. Works before or after the numbers load.
  function addPage(id, { group, label, draw: fn, first, params: p }) {
    const g = NAV.find((x) => x.id === (group === 'proof' ? 'how' : group));
    if (!$('p-' + id)) {
      const s = document.createElement('section');
      s.id = 'p-' + id;
      s.hidden = true;
      document.querySelector('main .in').append(s);
    }
    g.pages[first ? 'unshift' : 'push']([id, label]);
    listPages();
    DRAW[id] = fn;
    if (p) PARAMS[id] = p;
    if (D) location.hash.slice(1).startsWith(id) ? route() : menu();
  }
  self.WR = {
    S,
    $,
    esc,
    nm,
    last,
    pct,
    ord,
    opts,
    room,
    real,
    need,
    ranked,
    openings,
    faFit,
    wants,
    there,
    mv,
    SLOTS,
    POS,
    dt,
    m0,
    m1,
    save,
    draw,
    addPage,
    get F() {
      return F;
    },
    get D() {
      return D;
    },
    get page() {
      return page;
    },
  };
  Object.assign(self.WR, { starterQB, usable, tight, rec, cl, after: (f) => AFTER.push(f) });
}
