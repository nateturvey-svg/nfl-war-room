{
  const {
    POS,
    SLOTS,
    ord,
    pct,
    a: aPct,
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
    facts,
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
    { id: 'week', label: 'This week', team: true, pages: [['games', 'This week']] },
    { id: 'season', label: 'Season', team: true, pages: [['season', 'Odds']] },
    {
      id: 'team',
      label: 'My team',
      team: true,
      pages: [
        ['plan', 'Plan'],
        ['team', 'Needs'],
        ['draft', 'Draft'],
        ['cap', 'Cap'],
      ],
    },
    {
      id: 'how',
      label: 'Track record',
      team: false,
      pages: [
        ['record', 'Results'],
        ['about', 'How it works'],
      ],
    },
    { id: 'bar', team: true, quiet: true, pages: [] }, // small links in the top bar, not a tab
    { id: 'start', team: false, quiet: true, pages: [['start', 'Pick your team']] }, // for a first visit
  ];
  // Pages that were folded into another one. Old links still work.
  const MOVED = {
    'free-agents': 'team',
    order: 'draft',
    mock: 'draft',
    league: 'cap',
    matchup: 'games',
    scorecard: 'record',
  };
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
    () => (S.picked ? S.team : ''),
    (v) => {
      if (!F.teams[v]) return;
      if (v !== S.team || !S.picked) pickTeam(v);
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
    draft: [posIn(() => S.dr, 'All')],
    games: [
      [
        () => (S.week === F.week ? '' : S.week === 'playoffs' ? S.week : 'week' + S.week),
        (v) => {
          if (v === 'playoffs' && F.bracket) return !!(S.week = v);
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
  };
  const S = {
    team: 'NYJ',
    picked: false, // true once the visitor has chosen a team, here or through a link
    pos: null,
    skill: 'auto',
    exp: 35,
    cap: null,
    week: null,
    conf: 'AFC',
    plan: 'do',
    fa: { price: 80, age: 40, hot: false, all: false, more: 6 },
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
        JSON.stringify({
          team: S.picked ? S.team : undefined,
          exp: S.exp,
          cap: S.cap === D.room.cap ? null : S.cap,
        }),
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
      ? ' <span class="tag new">Hot last 5</span>'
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
    const P = picks(t),
      plan = draftPlan(t).find((d) => d.x.name === p.name);
    if (plan) return [plan.p, plan.o.pick]; // the pick the plan uses on him
    if (!P.length) return null;
    const k = [...P].reverse().find((k) => there(p, k) >= 0.25) || P[0];
    return [there(p, k), k];
  };
  function drCard(p, score, t, label = 'Fit') {
    const r = t && chance(p, t);
    return card(
      label === 'Rank'
        ? `<span class="num rank">${score}</span>`
        : `<span class="posbox">${dt(p.pos)}</span>`,
      `<strong>${esc(p.name)}</strong><div class="small dim">${esc([label === 'Rank' && !p.spot && dt(p.pos), p.spot, p.school, p.declared && 'declared', p.big?.change >= 8 ? 'better in big games' : p.big?.change <= -12 && 'quieter in big games'].filter(Boolean).join(', '))}</div>`,
      r ? `<b class="num">${pct(r[0])}</b><span class="small dim">at pick ${r[1]}</span>` : '',
      label === 'Rank' ? null : score,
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
  // how the team ranks, as its place on a row of 32
  const strip = (n, of = 32) =>
    `<span class="strip" style="--of:${of}">${[n]
      .flat()
      .map((k) => `<u style="left:${((k - 1) / of) * 100}%"></u>`)
      .join('')}</span>`;
  // First visit: what this is, and 32 helmets to choose from.
  function welcome() {
    $('start-out').innerHTML = `<h2>Pick your team</h2>
  <p class="lede">I built a model that picks every NFL game, then used it to plan the offseason for all 32 teams.</p>
  <div class="pick32">${Object.entries(SEASON.DIVISIONS)
    .map(
      ([d, T]) =>
        `<div><h3>${d}</h3>${[...T]
          .sort((a, b) => (nm(a) < nm(b) ? -1 : 1))
          .map(
            (t) =>
              `<button type="button" data-start="${t}">${PX.helmet(t)}<span>${esc(last(t))}</span></button>`,
          )
          .join('')}</div>`,
    )
    .join('')}</div>
  <p>No team? Go straight to <a href="#games">this week’s picks</a> or the <a href="#season">Super Bowl odds</a>.</p>`;
  }
  function hero() {
    stale();
    if (page === 'start') {
      // the week's biggest game plays in the stadium
      const odds = (p) => F.teams[p.home].champion + F.teams[p.away].champion,
        g = F.predictions.filter((p) => p.week === F.week).sort((a, b) => odds(b) - odds(a))[0];
      return g ? PX.scene(g.home, g.away) : PX.scene('NYJ');
    }
    const t = F.teams[S.team],
      g = F.predictions.find((p) => p.home === S.team || p.away === S.team),
      P = D.order.filter((o) => o.round === 1 && o.owner === S.team).map((o) => o.pick),
      live = page === 'games' ? self.LIVE : null, // This week follows the scores, so the bar above it does too
      now = live?.odds(S.team) || t;
    const next =
      g &&
      (() => {
        const h = g.home === S.team,
          now = live?.game(g.game_id),
          p = now?.p ?? g.home_prob;
        nowET = new Date().toLocaleString('sv-SE', { timeZone: 'America/New_York' });
        return [
          pct(h ? p : 1 - p),
          `to win ${h ? 'vs' : 'at'} ${nm(h ? g.away : g.home)
            .split(' ')
            .pop()}${started(g) && !now ? ', before kickoff' : ''}`,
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
            [pct(now.playoffs), 'to make playoffs'],
            [pct(now.champion), 'to win Super Bowl'],
          ]),
      [m0(room(S.team)), '2027 cap room', 1],
      [
        P.length ? P.join(', ') : 'None',
        P.length > 1 ? 'likely first-round picks' : 'likely first-round pick',
        1,
      ],
    ]
      .filter(Boolean)
      .map(
        ([a, b, own]) => `<div${own ? ' class="own"' : ''}><span class="num">${esc(a)}</span>${esc(b)}</div>`,
      )
      .join('');
  }
  // Where each group lines up on the field drawing, as [left %, top %]. Defense at the top, offense at the bottom.
  const FIELD = {
    S: [50, 9],
    CB: [15, 23],
    LB: [50, 27],
    EDGE: [27, 41],
    IDL: [58, 41],
    OL: [50, 59],
    WR: [14, 62],
    TE: [84, 62],
    QB: [50, 75],
    RB: [50, 90],
  };
  const HOW = {
    QB: (T) =>
      D.qbs[T].chance < 0.5
        ? 'find a new starter'
        : Math.max(0, ...D.qbs[T].qbs.map((q) => q.chance)) < 0.5
          ? 'the job is open'
          : 'the job looks settled',
  };
  function team() {
    const T = S.team,
      N = esc(last(T)),
      list = D.positions.map((p) => [p, need(T, p)]).sort((a, b) => b[1] - a[1]);
    if (!S.pos) S.pos = list[0][0];
    const p = S.pos,
      u = D.teams[T][p],
      defs = D.skills[p],
      w = wants(T, p, S.skill),
      k = Object.keys(u.skills),
      worst = k.reduce((a, b) => (u.skills[b].z < u.skills[a].z ? b : a)),
      top = list.slice(0, 3).map(([x]) => POS[x].toLowerCase());
    $('w-exp').value = S.exp;
    $('w-exp-v').textContent = S.exp + '%';
    $('need-title').textContent = `Where the ${last(T)} need help`;
    $('need-say').innerHTML =
      `Most of all at ${top[0]}, then ${top[1]} and ${top[2]}. The number is how badly each group needs help, from 0 to 100. Tap one to see who could fix it.`;
    $('needs').innerHTML = list
      .map(
        ([x, n]) =>
          `<button class="spot" data-pos="${x}" aria-pressed="${x === p}" aria-label="${POS[x]}, need ${Math.round(n)} of 100" style="left:${FIELD[x][0]}%;top:${FIELD[x][1]}%;--n:${Math.round(n)}%"><span>${dt(x)}</span><b class="num">${Math.round(n)}</b></button>`,
      )
      .join('');
    $('hunt').innerHTML =
      `<h3 class="big">${POS[p]}: ${HOW[p] ? HOW[p](T) : u.skills[worst].z < -0.25 ? `fix the ${esc(defs[worst].label.toLowerCase())}` : u.expiring >= 0.4 ? 'replace who is leaving' : 'no weak spot'}</h3>
  <p class="dim">${ord(u.rank)} of 32 overall. ${p === 'QB' ? `There’s ${aPct(1 - D.qbs[T].chance)} chance someone new starts next year.` : `${u.expiring < 0.005 ? 'Nobody’s contract is' : `${pct(u.expiring)} of the snaps came from players whose contracts are`} about to end.`}</p>
  <div class="ranks">${k
    .map((x) => {
      const s = u.skills[x];
      return `<div><span>${esc(defs[x].label)}</span>${strip(s.rank)}<b class="num${s.rank > 21 ? ' bad' : ''}">${ord(s.rank)}</b></div>`;
    })
    .join(
      '',
    )}<div class="small dim ends"><span></span><span><span>Best of 32</span><span>Worst</span></span><span></span></div></div>
  <details data-fold="raw"${S.folds.raw ? ' open' : ''}><summary>Show the numbers behind these ranks</summary>${k.map((x) => `<p class="small"><b>${esc(defs[x].label)}:</b> ${u.skills[x].value}, league average ${D.average[p][x]}. ${esc(defs[x].how)}</p>`).join('')}</details>
  ${p === 'QB' ? qbBox(T) : ''}${p === 'OL' && D.line_rates.pass_block[T] ? `<p class="small">ESPN win rates: ${D.line_rates.pass_block[T]}% pass block (${place(D.line_rates.pass_block, T)}), ${D.line_rates.run_block[T]}% run block (${place(D.line_rates.run_block, T)}).</p>` : ''}
  <div class="row" style="margin-top:14px"><span class="small">Look for</span>${['auto', ...k].map((x) => `<button class="chip" data-skill="${x}" aria-pressed="${x === S.skill}">${x === 'auto' ? 'What’s missing' : esc(defs[x].label)}</button>`).join('')}</div>`;
    const f = S.fa,
      on = (f.price < 80) + (f.age < 40) + f.hot + f.all;
    $('fa-title').textContent = `Free agents at ${POS[p].toLowerCase()}`;
    $('fa-tools').innerHTML =
      `<details data-fold="fa"${S.folds.fa ? ' open' : ''}><summary>Filter<span id="fa-on">${on ? ` (${on} on)` : ''}</span></summary><div class="row"><label class="row small">Price up to $M <input type="number" id="fa-price" min="1" max="80" value="${f.price}" style="width:84px"></label><label class="row small">Age up to <input type="number" id="fa-age" min="22" max="45" value="${f.age}" style="width:84px"></label><label class="row small"><input type="checkbox" id="fa-hot"${f.hot ? ' checked' : ''}> New starters and hot streaks only</label><label class="row small"><input type="checkbox" id="fa-all"${f.all ? ' checked' : ''}> Include players who aren’t realistic</label></div></details>`;
    faList();
    const cw = Object.fromEntries(Object.entries(w).filter(([x]) => D.college_skills[p][x])),
      dr = D.prospects
        .filter((x) => x.pos === p)
        .map((x) => [x, drFit(x, Object.keys(cw).length ? cw : {}, S.skill !== 'auto')])
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5);
    $('fits').innerHTML = `<h3 class="sec">Draft prospects at ${POS[p].toLowerCase()}</h3>
  <p class="small dim">${p === 'OL' ? 'Ranked by consensus draft position. ' : ''}The percentage is the chance he’s still there at one of the ${N}’ picks.</p><div class="cards">${dr.map(([x, f]) => drCard(x, f, T)).join('') || '<p class="dim">None among the ranked prospects.</p>'}</div>
  <h3 class="sec">Who they have now</h3><div class="scroll"><table><thead><tr><th>Player<th class="n">Snaps<th class="n">Age next season<th class="n">Signed through${p === 'OL' ? '' : k.map((x) => `<th class="n">${esc(defs[x].label)}`).join('')}</tr></thead><tbody>${u.players.map((x) => `<tr><td>${esc(x.name)}${x.ir ? ' <span class="dim">(IR)</span>' : ''}<td class="n">${pct(x.share)}<td class="n">${x.age ? Math.floor(x.age) : ''}<td class="n">${x.end ?? ''}${p === 'OL' ? '' : k.map((y) => `<td class="n">${x.skills[y] == null ? '' : Math.round(x.skills[y])}`).join('')}</tr>`).join('')}</tbody></table></div>
  ${changes(T)}
  <p class="small dim" style="margin-top:12px">Player skills are percentiles against regulars at the position. Fit scores run from 1 to 99.</p>`;
  }
  function faList() {
    const s = S.fa,
      T = S.team,
      N = esc(last(T)),
      pos = S.pos,
      w = wants(T, pos, S.skill),
      fit = (p) => faFit(p, w, T, S.skill !== 'auto'),
      pool = D.free_agents.filter(
        (p) =>
          p.pos === pos &&
          p.team !== T &&
          real(p, T) <= s.price &&
          (!s.hot || p.role === 'new' || p.run >= 20) &&
          (p.age || 0) < s.age + 1,
      ),
      own = D.free_agents.filter((p) => p.pos === pos && p.team === T).sort((a, b) => b.real - a.real),
      L = pool.filter((p) => s.all || verdict(p, T)[0]).sort((a, b) => fit(b) - fit(a)),
      set = !openings(T, pos),
      q = starterQB(T),
      left = L.length - s.more;
    $('fa-list').innerHTML =
      `<p style="margin:4px 0 8px">${pos === 'QB' && set ? `The ${N} are set. ${esc(q.name)} has ${aPct(q.chance)} chance to start Week 1, so nobody here is a real target.` : set ? `The ${N} already have their ${POS[pos].toLowerCase()} starters signed for 2027, so this isn’t a place to spend.${need(T, pos) >= 45 ? ' The need is for better play, which the draft can bring.' : ''}` : `${SLOTS[pos] > 1 ? `${openings(T, pos)} of ${SLOTS[pos]} starting spots ${openings(T, pos) === 1 ? 'is' : 'are'}` : 'The starting job is'} open for 2027. ${room(T) < 0 ? `The ${N} are ${m0(-room(T))} over the cap, so these assume they rework some contracts first.` : `The ${N} have about ${m0(room(T))} to spend.`}`}</p>${pos === 'OL' ? '<p class="small dim">Linemen are ranked mostly by snaps, market value and age, because public stats say little about them.</p>' : ''}<div class="cards">${
        L.slice(0, s.more)
          .map((p) => faCard(p, fit(p)))
          .join('') ||
        (pool.length
          ? '<p class="dim">No realistic targets. Open the filter and include everyone to see the rest.</p>'
          : '<p class="dim">Nobody matches those limits.</p>')
      }</div>${left > 0 ? `<button class="chip" id="fa-more" style="margin-top:14px">Show ${Math.min(15, left)} more</button>` : ''}${
        own.length
          ? `<h3 class="sec">The ${N}’ own free agents</h3><div class="cards">${own
              .map((p) => {
                const o = ownCall(p);
                return faCard(
                  p,
                  fit(p),
                  o ? `<p class="small"><b>${esc(o.call)}.</b> ${esc(o.why)}</p>` : '',
                );
              })
              .join('')}</div>`
          : ''
      }`;
  }
  const md = (x) => new Date(x + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const place = (o, t) => ord(1 + Object.values(o).filter((v) => v > o[t]).length);
  function qbBox(t) {
    const Q = D.qbs[t],
      rest =
        1 - Q.qbs.filter((q) => q.chance >= 0.03).reduce((a, q) => a + Math.round(q.chance * 100), 0) / 100;
    return `<h3>Who starts in Week 1 of 2027?</h3><div class="odds" style="margin:10px 0 8px">${Q.qbs
      .filter((q) => q.chance >= 0.03)
      .map(
        (q) =>
          `<div><span>${esc(q.name)}</span><span class="meter"><i style="width:${q.chance * 100}%"></i></span><b>${pct(q.chance)}</b></div>`,
      )
      .join(
        '',
      )}<div><span>Someone else</span><span class="meter"><i style="width:${rest * 100}%"></i></span><b>${pct(rest)}</b></div></div><p class="small dim" style="margin-bottom:18px">Learned from who kept the job each year since 2013: age, contract, draft position, starts and how they played.${F.teams[t] ? ` ${esc(F.teams[t].qb)} is the current starter.` : ''}</p>`;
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
  function draft() {
    $('mock-fold').open = !!S.folds.mock;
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
    $('dr-list').innerHTML =
      `<p class="small dim" style="margin-bottom:6px">The percentage is the chance he’s still there at that ${esc(last(S.team))} pick.</p><div class="cards${s.skill === 'rank' ? ' ranked' : ''}">${L.slice(
        0,
        S.more,
      )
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
      official = D.order.length > 224,
      size = Math.ceil(Math.max(...D.order.map((o) => o.pick - firstPick(o.round))) + 1);
    $('draft-title').textContent = `The ${last(S.team)}’ 2027 draft`;
    $('order').innerHTML = mine.length
      ? `<div class="rounds">${[1, 2, 3, 4, 5, 6, 7]
          .map((r) => {
            const P = mine.filter((o) => o.round === r);
            return `<div><span>Round ${r}</span>${strip(
              P.map((o) => o.pick - firstPick(r) + 1),
              size,
            )}<b>${P.map((o) => o.pick).join(', ') || '<span class="dim">None</span>'}</b></div>`;
          })
          .join('')}</div>
  <h3 class="sec">Who I have them taking</h3><div class="scroll"><table class="tight taking"><thead><tr><th class="n">Pick<th>Player<th class="n">Still there<th>From</tr></thead><tbody>${draftPlan(
    S.team,
  )
    .map(
      ({ o, x, p }) =>
        `<tr><td class="n">${o.pick}<td><b>${esc(x.name)}</b>, ${dt(x.pos)}<td class="n">${pct(p)}<td${o.from === S.team ? ' class="own"' : ''}>${o.from === S.team ? 'Own pick' : esc(nm(o.from))} <span class="dim small">${esc(spelled(o.note))}</span></tr>`,
    )
    .join('')}</tbody></table></div>`
      : '<p>No picks this year.</p>';
    $('order').innerHTML +=
      `<p class="small dim" style="margin-top:8px">${official ? '' : 'Rounds 5 to 7 are approximate until the league adds compensatory picks.'}</p>`;
  }
  // pick notes come with team codes
  const spelled = (x) =>
    x
      .replace(/\b([A-Z]{2,3}) gets\b/g, (m, k) => (D.teams[k] ? `the ${last(k)} get` : m))
      .replace(/\b([A-Z]{2,3})'s\b/g, (m, k) => (D.teams[k] ? `the ${last(k)}’` : m))
      .replace(/\b[A-Z]{2,3}\b/g, (k) => (D.teams[k] ? `the ${last(k)}` : k))
      .replaceAll("'", '’')
      .replace(/(^|\. )the /g, '$1The ');
  const firstPick = (r) => Math.min(...D.order.filter((o) => o.round === r).map((o) => o.pick));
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
    const firstTwo = (L) =>
      `${L.slice(0, 2)
        .map((p) => esc(p.name))
        .join(', ')}${L.length > 2 ? ` and ${L.length - 2} more` : ''}`;
    const r = room(T),
      worse = N.filter((x) => x[1] < r).length,
      spent = S.cap - r,
      full = Math.max(S.cap, spent),
      rest = spent - t.big.reduce((a, p) => a + p.cap, 0),
      seg = (v, cls, label, tip) =>
        `<i class="${cls}" style="width:${(v / full) * 100}%" title="${esc(tip)}">${v / full >= 0.065 ? `<span>${label}</span>` : ''}</i>`;
    $('p-cap').innerHTML =
      `<h2>The ${esc(last(T))} ${r < 0 ? `are ${m0(-r)} over the 2027 cap` : `have ${m0(r)} to spend in 2027`}</h2>
  <p>${r < 0 ? (worse ? `${worse === 1 ? 'Only one team is' : `${worse} teams are`} further over` : 'No team is further over') : `That’s ${worse === 31 ? 'the most' : `${ord(32 - worse)} most`} in the league`}, with ${t.signed} players signed. ${m0(t.committed_after)} is already spoken for in 2028, against a cap near ${m0(R.cap_after)}. ${g.years ? `${esc(g.gm)} has run the team since ${g.since}.` : `${esc(g.gm)} is the GM. ${esc(g.note)}.`}</p>
  <div class="capbar" role="img" aria-label="${m0(spent)} committed of a ${m0(S.cap)} cap">${t.big
    .map((p) =>
      seg(
        p.cap,
        'p',
        esc(
          p.name
            .replace(/ (Jr\.|Sr\.|I+V?)$/, '')
            .split(' ')
            .pop(),
        ),
        `${p.name}, ${m1(p.cap)}`,
      ),
    )
    .join(
      '',
    )}${seg(rest, 'e', 'Everyone else', `Everyone else and dead money, ${m1(rest)}`)}${r > 0 ? seg(r, 'r', `${m0(r)} open`, `Open, ${m1(r)}`) : ''}${r < 0 ? `<u style="left:${(S.cap / full) * 100}%"></u>` : ''}</div>
  <p class="small dim">${r < 0 ? 'The line is the cap. Everything past it has to go.' : 'Blue, left to right: the biggest cap hits, in the order listed below. The green end is open.'}</p>
  <div class="two"><div><label class="small" for="cap-in">2027 salary cap: <b id="cap-v">${m0(S.cap)}</b></label><input type="range" id="cap-in" min="${Math.round(R.cap) - 15}" max="${Math.round(R.cap) + 10}" step="1" value="${S.cap}"></div><p class="small dim">${esc(R.cap_note.replaceAll("'", '’'))} Moving this changes cap room and realistic prices across the site.</p></div>
  <h3 class="sec">Biggest 2027 cap hits</h3>${tab(
    ['Player', 'Pos', 'Cap hit', 'Through'],
    t.big.map((p) => [esc(p.name), dt(p.pos), m1(p.cap), p.end ?? '']),
    'None listed.',
  )}
  ${fold(
    'cap-own',
    'Own free agents',
    own.length ? firstTwo(own) : 'None',
    `${tab(
      ['Player', 'Pos', 'Realistic price', 'Tag'],
      own.map((p) => [
        esc(p.name),
        dt(p.pos),
        p.type === 'Restricted' ? 'Restricted' : realish(p, T),
        m1(R.tags[p.pos]),
      ]),
      'None on the list.',
    )}`,
  )}
  ${fold(
    'cap-cut',
    'Could be cut for savings',
    t.cuts.length ? firstTwo(t.cuts) : 'Nobody stands out',
    `${tab(
      ['Player', 'Pos', 'Saves', 'Dead money'],
      t.cuts.map((p) => [esc(p.name), dt(p.pos), m1(p.save), m1(p.dead)]),
      'Nobody stands out as paid well above their value.',
    )}`,
  )}
  ${fold(
    'cap-next',
    'Contracts to settle next',
    t.last_year.length ? firstTwo(t.last_year) : 'None after 2027',
    `${tab(
      ['Player', 'Pos', 'Worth', '2027 cap hit'],
      t.last_year.map((p) => [esc(p.name), dt(p.pos), m1(p.worth), m1(p.cap)]),
      'No major contracts end after 2027.',
    )}${t.options.length ? `<p class="small" style="margin-top:8px">Fifth-year option decisions due this spring: ${t.options.map((o) => `${esc(o.name)} at ${m1(o.option)}`).join(', ')}.</p>` : ''}`,
  )}
  ${t.void.length ? `<p style="margin-top:14px">Charges left by contracts that end or void: ${t.void.map((v) => `${esc(v.name)}, ${m1(v.cap)} on the 2027 cap`).join('; ')}.</p>` : ''}
  <h3 class="sec">Deadlines</h3><ul class="tl">${R.dates.map(([a, b]) => `<li${a < today ? ' class="dim"' : ''}><b>${d(a)}</b><span>${esc(b.replaceAll("'", '’'))}</span></li>`).join('')}</ul>
  <h3 class="sec">Around the league</h3>${league()}<div style="margin:10px 0 18px">${checked(D.league_status, 'Cap, GM and win rate sources')}</div>`;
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
    return `${fold(
      'c-room',
      'Cap room for all 32 teams',
      `${esc(last(N[0][0]))} have the most, ${esc(last(N.at(-1)[0]))} the least`,
      `<div class="odds rel">${N.map(([k, v]) => `<div class="${k === T ? 'mine' : ''}">${PX.helmet(k)}<span>${esc(nm(k))}</span><span class="meter"><i style="width:${(Math.abs(v) / top) * 100}%${v < 0 ? ';background:var(--bad)' : ''}"></i></span><b class="${v < 0 ? 'bad' : ''}">${m0(v)}</b></div>`).join('')}</div>
  <p class="small dim" style="margin-top:10px">Red means over the cap today. Teams can create room by cutting, trading or restructuring players. Baseline from Over The Cap, ${d(R.space_date)}, adjusted as new contracts appear.</p>`,
    )}${fold(
      'c-gms',
      'What each GM tends to do',
      'Free agents, extensions, trades and prices',
      `<div class="scroll"><table><thead><tr><th>GM<th class="n">Outside free agents<th class="n">Big extensions a year<th class="n">Player trades a year<th class="n">Pays vs estimate</tr></thead><tbody>${Object.entries(
        D.gms,
      )
        .sort((a, b) => b[1].outside - a[1].outside)
        .map(
          ([k, x]) =>
            `<tr class="${k === T ? 'mine' : ''}"><td>${PX.helmet(k)}${esc(x.gm)}${x.years ? '' : ' <span class="small dim">(no record yet)</span>'}<td class="n">${x.outside.toFixed(0)}%<td class="n">${x.extensions.toFixed(1)}<td class="n">${x.trades.toFixed(1)}<td class="n">${x.premium >= 0 ? '+' : '−'}${Math.abs(100 * (Math.exp(x.premium) - 1)).toFixed(0)}%`,
        )
        .join(
          '',
        )}</tbody></table></div><p class="small dim" style="margin-top:10px">Outside free agents is yearly pay handed to players from other teams, as a share of the cap. Habits only partly repeat, so each number is pulled toward league average, more so for newer GMs.</p>`,
    )}`;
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
      `<h2 id="rec-title">${pct(G.this_season.accuracy)} of games right this season</h2><div id="sc"></div>
  <div id="rewind" style="margin-top:34px"></div>
  <div class="two" style="margin-top:34px"><div><h3>Are the percentages honest?</h3>
  <p style="margin-top:8px">When I say 70%, teams should win about 7 times in 10. The closer each bar ends to its yellow marker, the more you can trust the number.</p>
  <p style="margin-top:12px">Across ${G.all.games.toLocaleString()} games in seasons the model hadn’t seen, it got ${pct(G.all.accuracy)}. Always taking the home team gets ${pct(G.home_always)}.</p>${O ? `<p style="margin-top:12px">Since ${O.since} it’s at ${pct(O.model, 1)}, and betting favorites won ${pct(O.favorite, 1)} of the same ${O.games.toLocaleString()} games. Betting lines are only this outside check and never go into the model.</p>` : ''}</div>
  <div class="cal"><div class="small dim"><span>I said</span><span></span><span>They won</span><span>Games</span></div>${cal.map((b) => `<div><b>${pct(b.said)}</b><span class="track"><i style="width:${b.happened * 100}%"></i><u style="left:${b.said * 100}%"></u></span><b>${pct(b.happened)}</b><span class="dim">${b.games}</span></div>`).join('')}</div></div>
  <div style="margin-top:30px">${W ? fold('r-win', 'What I tested in the win model', 'Distant games, title odds and scores', W) : ''}
  <div id="live-tests"></div>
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
  ${fold('r-other', 'Also tested', 'Ideas tried along the way', R.other.map(([a, b]) => `<p style="margin-bottom:12px"><b>${esc(a)}${a.endsWith('?') ? '' : '.'}</b> ${esc(b).replaceAll('&#39;', '’').replaceAll("'", '’')}</p>`).join(''))}</div>`;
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
        : add(
            'Offensive coordinator',
            'Keep',
            'Fine. One more third-and-long draw play and it’s time for a talk.',
          );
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
          `${dry === null ? 'No playoff win since at least 1999' : `Last playoff win: the ${h.playoff_win} season`}, and ${h.coaches} head ${h.coaches === 1 ? 'coach' : 'coaches'} in 10 years. ${h.coaches > 2 ? 'I think I’ve found the common factor.' : 'Patience is a virtue, up to a point.'}`,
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
      ['will', 'What I think they’ll do'],
    ]
      .map(([k, l]) => `<button class="chip" data-plan="${k}" aria-pressed="${S.plan === k}">${l}</button>`)
      .join('');
    $('plan-out').innerHTML =
      S.plan === 'do' ? should(T, N, P, w, g) : `<h2>The ${N}’ likely offseason</h2>${will(T, N, P, w, g)}`;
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
      // the headline already says this much about the quarterback
      steps = A.steps
        .filter(
          (x) =>
            !(/quarterback/.test(w.name) && /^(Find a|Sort out) quarterback/.test(x)) &&
            !(A.steps.length > 2 && x.endsWith('Quarterback is settled.')),
        )
        .map(esc),
      trim = ['tear', 'retool'].includes(w.key) || room(T) < 15;
    const names = (L) => L.map((x) => esc(x.name)).join(', ');
    return `<div class="two lead"><div><h2>${esc(w.name)}</h2><p>${esc(w.why)} ${esc(facts(T))}</p>
  <h3 style="margin-top:20px">First moves</h3>${ul(steps)}</div>
  <div><div id="changed"></div></div></div>
  ${NARRATIVES.section(T)}
  ${fold(
    'p-draft',
    'Draft',
    dp.length
      ? dp
          .slice(0, 2)
          .map(({ o, x }) => `${esc(x.name)} at ${o.pick}`)
          .join(', ')
      : 'No early picks',
    `<div class="scroll"><table><thead><tr><th class="n">Pick<th>Take<th class="n">There at the pick<th>If he’s gone</tr></thead><tbody>${dp.map(({ o, x, p, alt }) => `<tr><td class="n">${o.pick}<td><b>${esc(x.name)}</b>, ${dt(x.pos)} <span class="dim small">${esc(x.school)}</span><td class="n">${pct(p)}<td>${alt.map((a) => `${esc(a.name)}, ${dt(a.pos)}`).join('; ')}</tr>`).join('') || '<tr><td colspan="4">No picks in the first three rounds.</tr>'}</tbody></table></div>
  <p style="margin-top:12px"><b>Trade up?</b> ${up ? `Only for a quarterback, and this is the case for it. ${esc(up.q.name)} has ${aPct(up.p)} chance to last to pick ${up.from}. Getting to about pick ${up.k} would cost roughly ${up.pay ? `pick ${up.pay.pick} on top of pick ${up.from}` : 'another first-round pick'}.` : `No. Teams that moved up into the top 40 since 2006 got about a quarter less career value than they gave away.${first && first.x.pos !== 'QB' && first.o.pick <= 22 && there(first.x, first.o.pick + 7) > 0.5 ? ` If someone calls about pick ${first.o.pick}, listen. ${esc(first.x.name)} would probably still be there seven picks later.` : ''}`}</p>`,
  )}
  ${fold('p-trade', 'Trades', buy.length ? `Buy ${names(buy.slice(0, 1))}` : sell.length ? `${A.hard ? 'Sell' : 'Listen on'} ${names(sell.slice(0, 2))}` : 'Hold', `${A.trade ? `<p>${esc(A.trade)}</p>` : ''}${sell.length ? `<div class="scroll" style="margin-top:12px"><table><thead><tr><th>${A.hard ? 'Sell' : 'Listen on'}<th class="n">Age<th class="n">Price<th>Usual return<th>Who should call</tr></thead><tbody>${sell.map((v) => `<tr><td><b>${esc(v.name)}</b>, ${dt(v.pos)}<td class="n">${Math.floor(v.age)}<td class="n">${m0(v.worth)}<td>${costPick(v.back)}<td>${v.calls.map((x) => esc(last(x))).join(', ') || 'No clear buyer'}</tr>`).join('')}</tbody></table></div>` : ''}${buy.length ? ul(buy.map((v) => `Ask about <b>${esc(v.name)}</b>, ${dt(v.pos)}, from the ${esc(last(v.team))}. ${costPick(v.back)[0].toUpperCase() + costPick(v.back).slice(1)} is the usual price. He’s signed through ${v.end} and would cost about ${m0(v.worth)} a year on a new deal. Don’t pay more: teams that traded for veterans since 2019 didn’t get measurably better.`)) : ''}`)}
  ${fold('p-fa', 'Free agency', fa.length ? names(fa.slice(0, 3)) : 'Sit out the first wave', `${fa.length ? `<div class="cards">${fa.map((p) => faCard(p, faFit(p, wants(T, p.pos, 'auto'), T))).join('')}</div>` : `<p>Sit out the first wave. ${usable(T) < 15 ? 'There’s no cap room for it.' : 'Nobody fits the plan at a fair price.'} Look for one-year deals in April.</p>`}<p class="small dim" style="margin-top:8px">Teams that spent more on outside free agents since 2012 didn’t get measurably better, so the plan keeps this list short. All 32 teams shop in one market here, so each player goes to one team. <a href="#team">See every realistic target</a></p>`)}
  ${
    own.length || (cuts.length && trim)
      ? fold(
          'p-own',
          'Their own players',
          own.length
            ? `${own.length} expiring ${own.length === 1 ? 'contract' : 'contracts'} worth $3M or more`
            : 'Cuts to consider',
          `${own.length ? `<h3>Their own free agents</h3><div class="scroll"><table class="calls"><tbody>${own.map(([p, v, y]) => `<tr><td><b>${esc(p.name)}</b>, ${dt(p.pos)}<td><span class="tag ${v === 'Let him go' ? 'cold' : 'new'}">${v}</span><td class="dim">${esc(y[0].toUpperCase() + y.slice(1))}</tr>`).join('')}</tbody></table></div>` : ''}
  ${cuts.length && trim ? `<h3 style="margin-top:24px">Cut or restructure</h3>${ul(cuts.slice(0, 3).map((c) => `<b>${esc(c.name)}</b>${c.pos ? `, ${dt(c.pos)}` : ''}: a cut saves ${m1(c.save)} and leaves ${m1(c.dead)} in dead money`))}` : ''}`,
        )
      : ''
  }
  ${fold(
    'p-why',
    'How the directions were scored',
    `This one won ${pct(P.sure[P.best])} of 300 test runs`,
    `<h3 style="margin:4px 0 8px">Chance of a title within five years</h3><div class="odds rel">${W.sort(
      (a, b) =>
        out.includes(a[0]) - out.includes(b[0]) ||
        (b[0] === w.key) - (a[0] === w.key) ||
        b[1].points - a[1].points,
    )
      .map(
        ([k, v]) =>
          `<div class="${k === w.key ? 'mine' : out.includes(k) ? 'dim' : ''}"><span>${esc(nameOf(k))}${out.includes(k) ? '<br><span class="small">ruled out</span>' : ''}</span><span class="meter"><i style="width:${(v.title / top) * 100}%"></i></span><b>${pct(v.title, 1)}</b></div>`,
      )
      .join(
        '',
      )}</div><p style="margin-top:16px">${esc(A.confidence)}</p><p style="margin-top:10px">A title counts 1,000,000 points, losing the Super Bowl 100,000 and a playoff trip 10,000. The gaps between directions are usually small. They come from how teams since 1999 did in the five years after a similar season, how many picks they had, who their quarterback was, and what followed when teams sold or bought veterans.${A.ruled.map((x) => ' ' + esc(x)).join('')}</p><p style="margin-top:10px"><b>Should they tank?</b> ${esc(A.tank)}</p>`,
  )}
  ${fold('p-hc', 'Head coach and GM', COACHES.teaser(T), COACHES.body(T))}
  ${fold(
    'p-fire',
    'Who should be fired?',
    'Just for fun',
    `<p class="small dim">The numbers are real, the judgment isn’t.</p><div class="scroll"><table class="calls"><tbody>${fired(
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
        .slice(0, 8)
        .sort((a, b) => b.stay - a.stay),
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
        differ.push(`I’d sell veterans. ${esc(g.gm)} trades less than most GMs.`);
      if (P.strength < 0 && g.outside > avg('outside') * 1.05)
        differ.push(`I’d keep the checkbook closed. ${esc(g.gm)} usually spends on outside players.`);
      if (w.key === 'allin' && g.outside < avg('outside'))
        differ.push(`I’d push in the chips. ${esc(g.gm)} usually shops quietly.`);
    }
    if (!moveUp(T))
      differ.push(
        'I’d stay put in the draft. Any team has about a 1 in 6 chance of trading up in the first round.',
      );
    return `<p class="small dim">This is a prediction, not advice. It comes from ${g.years ? `what ${esc(g.gm)} has done since ${g.since}${g.years < 3 ? ', which is a short record, so it leans on league averages' : ''}` : `league averages, because ${gmName(g)} hasn’t run an offseason here yet`}, and from what teams in this spot have done.</p>
  <h3 style="margin:14px 0 8px">${g.years ? `How ${esc(g.gm)} works` : 'What an average GM does'}</h3>${g.years ? '' : `<p class="small dim">${esc(g.note)}.</p>`}${ul([`Outside free agents: about ${m0(budget)} a year at next year’s cap, ${more('outside')}.`, `Player trades: about ${g.trades.toFixed(1)} a year, ${more('trades')}.`, `Big extensions: about ${g.extensions.toFixed(1)} a year, ${more('extensions')}.`, `Prices: ${Math.abs(g.premium) < 0.02 ? 'pays close to the going rate' : `pays about ${pct(Math.abs(Math.exp(g.premium) - 1))} ${g.premium > 0 ? 'over' : 'under'} the going rate`}.`, 'Trading up in the first round: about a 17% chance, the same for every team. It hasn’t been a habit that repeats.'])}
  <h3 style="margin-top:24px">Head coach and quarterback</h3>${ul([`${esc(P.coach.name)} has ${P.coach.p < 0.01 ? 'almost no' : aPct(P.coach.p)} chance of being replaced, judging by record and years on the job.`, q.name ? `${esc(q.name)} has ${aPct(q.chance)} chance to start Week 1 of 2027.` : 'The next starting quarterback probably isn’t on the roster.'])}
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
  ${differ.length ? `${H2('Where this differs from my plan')}${ul(differ)}` : ''}`;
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
    qb_change: 'quarterback',
    locked: 'an opponent that may rest its starters',
    avail_off: 'a healthier offense',
    avail_def: 'a healthier defense',
    rest: 'extra rest',
    home: 'home field',
  };
  function reason(push, fav, home, qb) {
    const s = fav === home ? 1 : -1,
      E = Object.entries(push)
        .filter(([, v]) => v * s > 0.02)
        .sort((x, y) => y[1] * s - x[1] * s)
        .slice(0, 2)
        .map(([f]) => EDGE[f] || (FACT[f] || f).toLowerCase());
    const against = Object.entries(push).sort((x, y) => x[1] * s - y[1] * s)[0],
      best = Math.max(...Object.values(push).map((v) => v * s));
    // the quarterback can count against the pick by more than anything counts for it
    if (E.length && against[0] === 'qb_change' && -against[1] * s > best)
      return `Why: ${esc(E[0])}, despite ${esc(cut(qb))} at quarterback`;
    return E.length ? `Why: ${esc(E.join(' and '))}` : 'Why it’s close';
  }
  // full name where there's room, last name on a phone
  const cut = (n) => n.split(' ').slice(1).join(' ') || n;
  const starter = (n) => {
    const [a, ...b] = n.split(' ');
    return b.length ? `<span class="wide">${esc(a)} </span>${esc(b.join(' '))}` : esc(n);
  };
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
          )}). Newly out: ${outText(g).replaceAll(': ', ' ')}.${g.note ? ` ${esc(g.note)}` : ''}</p>`
      : '';
  }
  function listTable() {
    const G = C?.games || [];
    return fold(
      'lists',
      'Before and after the inactive lists',
      G.length ? `${G.length} ${G.length === 1 ? 'game' : 'games'} so far` : 'Filled in on game day',
      `${G.length ? `<div class="scroll"><table><thead><tr><th>Game<th>Before<th>After<th>Change<th>Newly out<th>Playoff odds<th>Title odds</tr></thead><tbody>${G.map((g) => `<tr class="${[g.home, g.away].includes(S.team) ? 'mine' : ''}"><td>${esc(last(g.away))} at ${esc(last(g.home))}<br><span class="small dim">Week ${g.week}</span><td>${call(g.before, g)}<td>${call(g, g)}<td>${swung(g)}<td class="small">${outText(g)}${g.note ? `. <span class="dim">${esc(g.note)}</span>` : ''}<td class="small">${oddsText(g, 'playoffs')}<td class="small">${oddsText(g, 'champion')}</tr>`).join('')}</tbody></table></div><p class="small dim">“Before” is the last forecast made before either team posted its list. Season odds also move with other games decided or updated in between, and by a fraction of a point by chance.</p>` : '<p class="small dim">Once teams post their lists on game day, each game’s numbers from before and after are kept here.</p>'}`,
    );
  }
  const windy = (p) => {
    const n = Math.round(p.wind_cost || 0);
    return n
      ? `<p class="small"><b>Windy.</b> The forecast is ${Math.round(p.wind)} mph, which takes about ${n} ${n === 1 ? 'point' : 'points'} off the expected total. It doesn’t change the pick.</p>`
      : '';
  };
  function argue(p, h, mine) {
    const f = O?.favorites?.[p.game_id],
      t = esc(last(h >= 0.5 ? p.home : p.away)),
      close = Math.abs(h - 0.5) < 0.04;
    return f && f !== (h >= 0.5 ? p.home : p.away)
      ? `<p class="small"><b>I have the ${t}${close ? ', barely' : ', but it’s shaky'}.</b> Bettors lean ${esc(last(f))}. When the two have disagreed since ${O.since}, this model was right ${pct(O.apart.model)} of the time (${O.apart.games} games).</p>`
      : mine && close
        ? `<p class="small"><b>I have the ${t}, barely.</b></p>`
        : '';
  }
  // My pick from before kickoff, which stays put while the live number moves. It's the one that counts on Track record.
  function pregame(p, now) {
    const h = now.was ?? p.home_prob,
      t = `${esc(last(h >= 0.5 ? p.home : p.away))} ${pct(Math.max(h, 1 - h))}`,
      ok = h >= 0.5 === now.home > now.away;
    if (now.was === null) return `Before kickoff: ${t}, not saved in time to count`;
    if (!now.over || now.home === now.away) return `My pick before kickoff: ${t}`;
    return `<span class="${ok ? 'good' : 'bad'}">${ok ? '✓ Right' : '✗ Wrong'}</span> My pick before kickoff: ${t}`;
  }
  const ROUND = { WC: 'Wild card', DIV: 'Divisional', CON: 'Title games', SB: 'Super Bowl' };
  function games() {
    const W = [...new Set(F.predictions.map((p) => p.week))],
      cup = !!F.bracket && (S.week === 'playoffs' || !W.length); // with no games left to predict, the bracket is the page
    S.week = cup ? 'playoffs' : W.includes(+S.week) ? +S.week : W[0];
    $('week').innerHTML = opts([...W, ...(F.bracket ? ['playoffs'] : [])], S.week, (w) =>
      w === 'playoffs' ? 'Playoffs' : ROUND[F.predictions.find((p) => p.week === w).type] || w,
    );
    $('games-title').textContent = cup ? 'Playoffs' : 'This week’s picks';
    for (const i of ['games-note', 'games', 'lists', 'mu']) $(i).hidden = cup;
    $('bracket').hidden = !cup;
    if (cup) {
      self.CUP?.show($('bracket'));
      return;
    }
    nowET = new Date().toLocaleString('sv-SE', { timeZone: 'America/New_York' });
    const my = (p) => S.picked && (p.home === S.team || p.away === S.team);
    const playing = (p) => {
      const g = self.LIVE?.game(p.game_id);
      return !!g && !g.over;
    };
    const list = F.predictions
      .filter((p) => p.week === S.week)
      .sort(
        (x, y) =>
          my(y) - my(x) ||
          playing(y) - playing(x) ||
          started(x) - started(y) ||
          (x.date + (x.time || '99') < y.date + (y.time || '99') ? -1 : 1),
      );
    let slot = '';
    const rooting =
        (S.week === F.week ? self.LIVE?.panel() || '' : '') + (self.ROOTING?.html(S.team, S.week) || ''), // goes under your team's game, or first when it has none left
      mine = list.some(my);
    $('games').innerHTML =
      (mine ? '' : rooting) +
      (list
        .map((p) => {
          const now = self.LIVE?.game(p.game_id), // the score and win chance as it's played
            q = now ? p.push : current(p),
            z = sum(q),
            h = now ? now.p : sig(z),
            fav = h >= 0.5 ? p.home : p.away,
            L = S.lines[p.game_id] || start(p),
            edit = p.week === F.week && !now,
            o = S.open[p.game_id] || '',
            pts = now ? [now.away, now.home] : points(p, z),
            when = now ? now.when : `${day(p.date)}, ${clock(p.time)}`,
            name = my(p)
              ? `Your team: ${started(p) && !now ? `kicked off ${clock(p.time)}` : when}`
              : now
                ? now.over
                  ? 'Just finished'
                  : 'Playing now'
                : started(p)
                  ? 'Already kicked off'
                  : new Date(p.date + 'T12:00').toLocaleDateString('en-US', {
                      weekday: 'long',
                      month: 'long',
                      day: 'numeric',
                    });
          const head =
            name === slot
              ? ''
              : `<div class="slot"><div class="side"><b>${name}</b>${my(p) ? '' : '<span>To win</span><span>Score</span>'}</div></div>`;
          slot = name;
          const side = (t, k, v, n) =>
              `<div class="side${t === fav ? ' win' : ''}">${PX.helmet(t)}<span class="who">${k === 'home' ? 'at ' : ''}<b>${esc(last(t))}</b> <span class="small dim">${rec(t)}<span class="qb">, ${starter(now?.qb?.[k] || (L.on ? L[k].qb : p[k + '_qb']))}</span></span></span><span class="num">${v}%</span><span class="num">${n}</span></div>`,
            hp = Math.round(h * 100);
          const [ca, ch] = PX.pair(p.away, p.home),
            split = `<div class="split" aria-hidden="true"><i style="width:${100 - hp}%;background:${ca}"></i><i style="width:${hp}%;background:${ch}"></i></div>`,
            face = (t, k, v, n) =>
              `<div class="${k}">${PX.helmet(t, k === 'home')}<span class="num">${now ? n : v + '%'}</span><b>${esc(last(t))}${now ? ` ${v}%` : ''}</b><span class="small">${rec(t)}, ${esc(cut(now?.qb?.[k] || (L.on ? L[k].qb : p[k + '_qb'])))}${n === '' || now ? '' : `<br>about ${n} points`}</span></div>`;
          return `${head}<div class="game${my(p) ? ' my' : ''}${started(p) && !now ? ' past' : ''}" data-g="${p.game_id}"><div>${my(p) ? `<div class="kick">${face(p.away, 'away', 100 - hp, pts[0])}${face(p.home, 'home', hp, pts[1])}</div>` : side(p.away, 'away', 100 - hp, pts[0]) + side(p.home, 'home', hp, pts[1])}${split}</div>
  <div class="say">${now ? `<p>${my(p) ? '' : `<b>${now.when}.</b> `}${esc(now.ball)}</p>${now.hurt ? `<p>${esc(now.hurt)}</p>` : ''}` : ''}${!started(p) && p.inactives ? '<span class="tag new">Inactives are in</span>' : ''}${L.on ? `<p class="dim">Your lineups. It was ${esc(last(p.home))} ${pct(p.home_prob)}.</p>` : ''}${p.locked.map((t) => `<p>The ${esc(last(t))} may rest starters.</p>`).join('')}${now ? '' : argue(p, h, my(p)) + windy(p)}<details data-d="why"${o.includes('why') ? ' open' : ''}><summary>${now ? pregame(p, now) : reason(q, fav, p.home, L.on ? L[fav === p.home ? 'home' : 'away'].qb : p[(fav === p.home ? 'home' : 'away') + '_qb'])}${my(p) || started(p) || now ? '' : `<span class="at">${clock(p.time).replace(' ET', '')}</span>`}</summary>${pushes(q, p.home, p.away)}${moved(p)}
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
  }</details></div></div>${my(p) ? rooting : ''}`;
        })
        .join('') || '<p class="dim">No games left to predict.</p>') +
      (self.FINALS?.html(S.week) || '');
    $('lists').innerHTML = listTable();
    $('mu').open = !!S.folds.mu;
    matchup();
  }
  function season() {
    const T = Object.entries(F.teams).sort((a, b) => b[1].champion - a[1].champion),
      m = T[0][1].champion;
    $('season-note').textContent =
      `The rest of the season, played out ${F.sims.toLocaleString()} times. Updated ${new Date(F.updated).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.`;
    $('sb').innerHTML = T.filter(
      (x, i) => (i < 12 && x[1].champion >= 0.003) || (S.picked && x[0] === S.team && !isOut(x[1])),
    )
      .map(
        ([k, t]) =>
          `<div class="${k === S.team ? 'mine' : ''}">${PX.helmet(k)}<span>${esc(t.name)}</span><span class="meter"><i style="width:${(t.champion / m) * 100}%;background:${PX.color(k)}"></i></span><b>${pct(t.champion, t.champion < 0.1 ? 1 : 0)}</b></div>`,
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
      `<div class="scroll"><table><thead><tr><th>Team<th class="n">Playoffs<th class="n">Super Bowl<th class="n">Record<th class="n more">Wins<th class="n more">Division<th class="n">Top seed</tr></thead><tbody>${R.filter(
        (x) => !isOut(x[1]),
      )
        .sort((a, b) => b[1].playoffs - a[1].playoffs || b[1].wins - a[1].wins)
        .map(
          ([k, t]) =>
            `<tr class="${k === S.team ? 'mine' : ''}"><td>${PX.helmet(k)}<span class="wide">${esc(t.name)}</span><span class="thin">${esc(last(k))}</span>${['playoffs', 'champion', 0, 'division', 'seed1'].map((c) => (c ? `<td class="n${c === 'division' ? ' more' : ''}">${t[c] ? pct(t[c]) : '<span class="dim">0%</span>'}` : `<td class="n">${rec(k)}<td class="n more">${t.wins.toFixed(1)}`)).join('')}</tr>`,
        )
        .join('')}</tbody></table></div>
  ${gone.length ? `<details data-fold="gone"${S.folds.gone ? ' open' : ''}><summary>${known ? 'Eliminated' : 'Out of the race'}: ${gone.length} teams${S.picked && gone.some((x) => x[0] === S.team) ? `, including the ${esc(last(S.team))}` : ''}</summary>${known ? '' : `<p class="small dim">These teams missed the playoffs in all ${F.sims.toLocaleString()} runs.</p>`}<ul class="gone">${gone.map(([k]) => `<li class="${k === S.team ? 'mine' : ''}">${PX.helmet(k)}${esc(nm(k))} <span class="dim">${rec(k)}</span></li>`).join('')}</ul></details>` : ''}`;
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
<div class="why"><h3>Why I built this</h3><p>I wanted to play around with Claude Projects, and to try building and improving a model myself, including how the weights inside one work. It seemed like a very cool side project in stat analysis.</p><p>I don’t have an extensive computer science background, so Claude did most of the coding and website building. The creative decisions and overall choices were mine.</p></div>
<p><b>Win chances.</b> Each game compares two teams on ${Object.keys(F.weights).length} factors. A model trained on ${F.training_games.toLocaleString()} games weighs each gap and adds them up. No betting data is used. Tested on seasons it hadn’t seen, it picked ${pct(a.all.accuracy)} of games; always taking the home team gets ${pct(a.home_always)}.</p>
<div><h3 class="sec">Games and odds</h3>${
      F.sim
        ? `<details class="fold" data-fold="h-seasonodds"${S.folds['h-seasonodds'] ? ' open' : ''}><summary><b>Season odds</b></summary><div><p>The rest of the season is played out ${F.sims.toLocaleString()} times. Ratings go stale, so the strength gap shrinks about ${Math.round((F.tests?.fade.all ?? 0.053) * 100)}% for each week ahead. Each run also makes every team a little better or worse than it looks, because some always turn out that way.</p></div></details>
<details class="fold" data-fold="h-expectedscores"${S.folds['h-expectedscores'] ? ' open' : ''}><summary><b>Expected scores</b></summary><div><p>The margin comes straight from the win chance. Total points come from how much both teams score and allow. Within three days of an outdoor game, a forecast of more than 10 mph of wind lowers the total. A typical miss is about 10 points, so treat a score as a rough guide.</p></div></details>`
        : ''
    }
<details class="fold" data-fold="h-livegames"${S.folds['h-livegames'] ? ' open' : ''}><summary><b>Live games</b></summary><div><p>While games are on, This week reads the score, clock and field position from ESPN every 30 seconds. A second model, trained on every play since 2007, turns those and the chance before kickoff into a live one. Then the rest of the season is played out again with the scores as they stand.</p><p style="margin-top:8px">Players hurt during the game are listed right away, until they’re announced back or show up in a later play. A new quarterback moves the number once he has thrown. Other players do after missing 10 minutes of game time. None of this changes my pick from before kickoff.</p></div></details>
<h3 class="sec">Players and prices</h3>
<details class="fold" data-fold="h-freeagentfit"${S.folds['h-freeagentfit'] ? ' open' : ''}><summary><b>Free agent fit</b></summary><div><p>65% is how much the player should produce next year, from snaps, pay, age and grades. 35% is how well they do the skills this team lacks, counting steadier skills more. Choosing one skill makes it an even split. Players who don’t fit under the team’s cap lose up to 20 points.</p></div></details>
<details class="fold" data-fold="h-realistictargets"${S.folds['h-realistictargets'] ? ' open' : ''}><summary><b>Who counts as realistic</b></summary><div><p>A free agent counts as realistic when he has played well enough, the team has a starting spot open, the price fits its cap room and he’s likely to leave his current team. Skill numbers from only a few snaps are pulled toward average, and an injury costs 8 points of fit.</p></div></details>
<details class="fold" data-fold="h-onemarket"${S.folds['h-onemarket'] ? ' open' : ''}><summary><b>How free agents get split up</b></summary><div><p>Each team first decides on its own free agents. Then all 32 bid for the players they want most, each player takes the best offer, and teams that lose out move to their next choice.</p></div></details>
<details class="fold" data-fold="h-twoprices"${S.folds['h-twoprices'] ? ' open' : ''}><summary><b>Why there are two prices</b></summary><div><p>The basic price is learned from past contracts, using age, snaps, production and draft position. The realistic price adds what stars get in extensions, next year’s cap and how your team’s GM tends to pay. Each range is where the middle half of similar deals landed.</p></div></details>
<h3 class="sec">Needs, the draft and plans</h3>
<details class="fold" data-fold="h-teamneeds"${S.folds['h-teamneeds'] ? ' open' : ''}><summary><b>Team needs</b></summary><div><p>Every position group is measured on the skills that define it, such as pressures per pass snap and run stops per run snap for defensive tackles, then compared with the other 31 teams. Expiring contracts raise the need, and you set how much.</p></div></details>
<details class="fold" data-fold="h-quarterbackneed"${S.folds['h-quarterbackneed'] ? ' open' : ''}><summary><b>Quarterback need</b></summary><div><p>This mostly uses the chance that the 2027 starter isn’t on the roster yet, learned from who kept the job in past years.</p></div></details>
<details class="fold" data-fold="h-draftfit"${S.folds['h-draftfit'] ? ' open' : ''}><summary><b>Draft forecast</b></summary><div><p>I play the draft out 200 times. Boards move before each one, about as much as they have since 2011, and each team weighs the consensus rank first and its needs second. The chance a player is still there, the mock and the draft part of each plan all come from those runs. Top quarterbacks go earlier than they rank, as they have in real drafts.</p></div></details>
<details class="fold" data-fold="h-fit"${S.folds['h-fit'] ? ' open' : ''}><summary><b>Draft fit</b></summary><div><p>85% is consensus rank and 15% is college production, adjusted for opponents. Choosing one skill raises production to 40%. Games against that season’s top 30 teams count extra.</p></div></details>
<details class="fold" data-fold="h-gameplan"${S.folds['h-gameplan'] ? ' open' : ''}><summary><b>How a plan is picked</b></summary><div><p>The recommendation picks the direction with the best shot at a title over five years, based on how every team since 1999 turned out. The other tab uses the GM’s record instead.</p></div></details>
<details class="fold" data-fold="h-whattokeepinmind"${S.folds['h-whattokeepinmind'] ? ' open' : ''}><summary><b>What to keep in mind</b></summary><div><p>Coverage and run-stop numbers depend on teammates and scheme. No free source grades every offensive lineman. PFF does, but it’s paid. ESPN publishes win rates for the leaders only, and those show on cards. Contract end dates come from OverTheCap and can lag a new deal. Stars coming off an injury or a short season can land well above both prices.</p></div></details>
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
    draft,
    cap,
    record,
    games,
    season,
    about,
    start: welcome,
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
    S.picked = true;
    S.pos = null;
    S.fa.more = 6;
    S.skill = 'auto';
    S.mu = {};
  };
  const section = () => NAV.find((g) => g.pages.some((p) => p[0] === page));
  const params = () => [...(section().team ? [TEAM] : []), ...(PARAMS[page] || [])];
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
    $('extra').innerHTML = NAV.find((x) => x.id === 'bar')
      .pages.map(([h, l]) => link(h, l, h === page))
      .join('');
    $('tabs').innerHTML = NAV.filter((x) => !x.quiet)
      .map((x) => link(x.pages[0][0], x.label, x === g))
      .join('');
    document.querySelector('.sub').hidden = g.pages.length < 2;
    $('subtabs').innerHTML = g.pages.map(([h, l]) => link(h, l, h === page)).join('');
    document.title =
      page === 'start' ? 'NFL war room' : `${g.pages.find((p) => p[0] === page)[1]} | NFL war room`;
    document.body.dataset.section = g.id;
    document.body.classList.toggle('front', page === 'plan' || page === 'start');
    document.body.classList.toggle('unpicked', !S.picked);
    document.body.classList.toggle('no-team', !g.team);
    const s = $('subtabs'),
      c = s.querySelector('[aria-current]');
    s.scrollLeft = c.offsetLeft - s.clientWidth / 2 + c.offsetWidth / 2;
  }
  function route() {
    let h = (routed = location.hash).slice(1);
    const was = page,
      old = Object.keys(MOVED).find((p) => h === p || h.startsWith(p + '-'));
    if (old) {
      if (old === 'matchup') S.folds.mu = true;
      if (old === 'mock' || old === 'order') S.folds.mock = true;
      h = MOVED[old] + (old === 'matchup' ? '' : h.slice(old.length));
    }
    page =
      PAGES.filter((p) => h === p || h.startsWith(p + '-')).sort((x, y) => y.length - x.length)[0] ||
      (S.picked ? 'plan' : 'start');
    const words = h.startsWith(page + '-')
      ? h
          .slice(page.length + 1)
          .split('-')
          .filter(Boolean)
      : [];
    let left = params();
    if (words.length) for (const [, set] of left.slice(section().team ? 1 : 0)) set();
    for (const w of words) {
      const hit = left.find(([, set]) => set(w));
      left = left.filter((x) => x !== hit);
    }
    // a page about one team needs a team: ask, then come back
    if (!S.picked && ['plan', 'team', 'draft', 'cap', 'gm', 'what-if'].includes(page)) {
      S.next = page;
      page = 'start';
    }
    for (const p of PAGES) $('p-' + p).hidden = p !== page;
    menu();
    draw();
    sync();
    if (page !== was) {
      const y = document.body.classList.contains('front') ? 0 : $('hero').offsetTop - $('bar').offsetHeight;
      if (scrollY > y) scrollTo(0, Math.max(0, y));
    }
  }
  // ---- events ----
  for (const i of ['team-pick', 'bar-pick'])
    $(i).onchange = (e) => {
      pickTeam(e.target.value);
      save();
      menu();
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
  $('start-out').onclick = (e) => {
    const b = e.target.closest('[data-start]');
    if (!b) return;
    pickTeam(b.dataset.start);
    save();
    location.hash = `${S.next || 'plan'}-${S.team}`;
    S.next = null;
  };
  $('needs').onclick = (e) => {
    const b = e.target.closest('[data-pos]');
    if (b) {
      S.pos = b.dataset.pos;
      S.skill = 'auto';
      S.fa.more = 6;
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
      draw();
      $('plan-tabs').querySelector('[aria-pressed=true]').focus();
    }
  };
  $('fa-tools').oninput = (e) => {
    const i = e.target.id,
      f = S.fa;
    if (i === 'fa-hot') f.hot = e.target.checked;
    if (i === 'fa-all') f.all = e.target.checked;
    if (i === 'fa-price') f.price = +e.target.value || 80;
    if (i === 'fa-age') f.age = +e.target.value || 45;
    const on = (f.price < 80) + (f.age < 40) + f.hot + f.all;
    $('fa-on').textContent = on ? ` (${on} on)` : '';
    faList();
  };
  $('fa-list').onclick = (e) => {
    if (e.target.id !== 'fa-more') return;
    const n = S.fa.more;
    S.fa.more += 15;
    faList();
    $('fa-list').querySelectorAll('summary')[n]?.focus();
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
    S.week = e.target.value;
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
    let stored = {};
    try {
      stored = JSON.parse(localStorage.getItem('war-room') || '{}');
      Object.assign(S, stored);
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
    S.picked = !!F.teams[S.team] && (S.picked || !!stored.team);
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
  // WR.addPage('gm',{group:'team',label:'Be the GM',draw,after,params}) makes <section id="p-gm">, its menu entry and its address.
  // group: week, season, team, how or bar (a small link in the top bar). params: like PARAMS above. Works before or after the numbers load.
  function addPage(id, { group, label, draw: fn, after, params: p }) {
    const g = NAV.find((x) => x.id === group);
    if (!$('p-' + id)) {
      const s = document.createElement('section');
      s.id = 'p-' + id;
      s.hidden = true;
      document.querySelector('main .in').append(s);
    }
    const at = after ? g.pages.findIndex((x) => x[0] === after) + 1 : g.pages.length;
    g.pages.splice(at, 0, [id, label]);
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
    aPct,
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
    redrawGames() {
      hero();
      games();
    },
    fold,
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
