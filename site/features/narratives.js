// What the media is saying about each team, tested against the site's own numbers. Shown on Plan.
// The claims come from data/boards/narratives.json, kept by hand. The answers are worked out here, so they follow the numbers.
self.NARRATIVES = (() => {
  const { S, esc, last, ord, pct } = WR;
  const { when, and } = FX;
  const UNIT = {
    pass_off: 'passing offense',
    rush_off: 'running offense',
    pass_def: 'pass defense',
    rush_def: 'run defense',
  };
  const POSITION = {
    QB: 'quarterback',
    RB: 'running back',
    WR: 'receiver',
    TE: 'tight end',
    OL: 'offensive line',
    IDL: 'defensive tackle',
    EDGE: 'edge rusher',
    LB: 'linebacker',
    CB: 'cornerback',
    S: 'safety',
  };
  const SKILL = {
    'OL.pass_block': 'pass blocking',
    'OL.run_block': 'run blocking',
    'EDGE.pressure': 'pass rush off the edge',
    'IDL.pressure': 'pass rush from defensive tackle',
    'WR.production': 'receiver production',
    'WR.efficiency': 'receiver efficiency',
    'TE.production': 'tight end production',
    'TE.efficiency': 'tight end efficiency',
    'RB.rushing': 'rushing by the backs',
    'S.coverage': 'coverage at safety',
  };
  const GOOD = 11; // top third
  const BAD = 22; // bottom third

  function rank(team, key) {
    if (UNIT[key]) {
      const T = WR.F.teams;
      return 1 + Object.keys(T).filter((t) => T[t].features[key] > T[team].features[key]).length;
    }
    const [position, skill] = key.split('.');
    const unit = WR.D.teams[team][position];
    return (skill ? unit.skills[skill] : unit).rank;
  }
  const name = (key) => UNIT[key] || SKILL[key] || POSITION[key];
  const inWords = (key) =>
    key === 'OL' ? 'on the offensive line' : `${POSITION[key] ? 'at' : 'in'} ${name(key)}`;

  // Does the claim hold? Each rank backs it, goes against it, or sits in the middle third.
  function verdict(claim, ranks) {
    const points = ranks.map((r) => (r <= GOOD ? 1 : r >= BAD ? -1 : 0) * (claim === 'good' ? 1 : -1));
    const yes = points.filter((p) => p > 0).length;
    const no = points.filter((p) => p < 0).length;
    if (yes === ranks.length) return 'Yes';
    if (no === ranks.length) return 'No';
    if (yes && no) return yes > no ? 'Mostly yes' : yes < no ? 'Mostly no' : 'Half right';
    return yes ? 'Mostly yes' : no ? 'Mostly no' : 'Not really';
  }

  // If the thing people complain about isn't the weak spot, say what is.
  function realProblem(team, tested) {
    const [key, r] = [...Object.keys(UNIT), ...Object.keys(POSITION)]
      .filter((k) => !tested.some((t) => t.split('.')[0] === k))
      .map((k) => [k, rank(team, k)])
      .sort((a, b) => b[1] - a[1])[0];
    return r >= 25 ? ` Their weakest spot is ${name(key)}, where they rank ${ord(r)}.` : '';
  }

  function byRank(team, x) {
    const ranks = x.tests.map((k) => rank(team, k));
    const v = verdict(x.claim, ranks);
    const list = and(x.tests.map((k, i) => `${ord(ranks[i])} ${inWords(k)}`));
    const more = x.claim === 'bad' && /^(No|Mostly no|Not really)$/.test(v) ? realProblem(team, x.tests) : '';
    return {
      v,
      say: `The ${esc(last(team))} rank ${list}.${more}`,
      picture: `<div class="ranks">${x.tests
        .map(
          (k, i) =>
            `<div><span>${name(k)[0].toUpperCase() + name(k).slice(1)}</span><span class="scale" style="--at:${ranks[i]}"><i></i></span><b>${ord(ranks[i])}</b></div>`,
        )
        .join(
          '',
        )}<div class="small dim"><span></span><span class="ends"><span>Best</span><span>Worst</span></span><b></b></div></div>`,
    };
  }

  function record(team) {
    const margins = WR.F.results
      .filter((g) => g.home === team || g.away === team)
      .map((g) => (g.home === team ? g.margin : -g.margin));
    const count = (list) => {
      const n = (f) => list.filter(f).length;
      const [w, l, t] = [n((m) => m > 0), n((m) => m < 0), n((m) => m === 0)];
      return { w, l, t, say: `${w}–${l}${t ? `–${t}` : ''}` };
    };
    return {
      margins,
      close: count(margins.filter((m) => Math.abs(m) <= 8)),
      rest: count(margins.filter((m) => Math.abs(m) > 8)),
    };
  }

  function byCloseGames(team) {
    const { margins, close, rest } = record(team);
    const h = FX.X.narratives.close;
    const share = close.w / (close.w + close.l || 1);
    const lucky = share > 0.5;
    const past = h[lucky ? 'lucky' : 'unlucky'];
    const enough = close.w + close.l >= 6;
    const v =
      enough && (share >= 0.75 || share <= 0.35)
        ? lucky === rest.w > rest.l
          ? 'Partly'
          : 'Yes'
        : 'Not really';
    const history =
      v === 'Not really'
        ? ''
        : ` That usually doesn’t last. Since ${h.first}, the ${past.teams} teams with records like that won ${pct(past.won)} of their close games on average, then ${pct(past.next)} the next year.`;
    const most = Math.max(...margins.map(Math.abs));
    return {
      v,
      say: `The ${esc(last(team))} are ${close.say} in games decided by eight points or fewer and ${rest.say} in the others.${history}`,
      picture: `<div class="margins" role="img" aria-label="Margin of every game this season">${margins
        .map(
          (m) =>
            `<span class="${Math.abs(m) <= 8 ? 'close' : ''}"><i class="${m >= 0 ? 'won' : 'lost'}" style="height:${Math.max(4, (Math.abs(m) / most) * 50)}%"></i></span>`,
        )
        .join(
          '',
        )}</div><p class="small dim">Every game this season by final margin. Wins go up, losses go down, and the blue ones were close.</p>`,
    };
  }

  // The claim about a team, if it's still current.
  function claim(team) {
    const n = FX.X && FX.X.narratives;
    const x = n && n.teams[team];
    if (!x || new Date() > new Date(n.until + 'T23:59')) return null;
    return x.qb && x.qb !== WR.F.teams[team].qb ? null : x; // it was about a quarterback who isn't playing
  }
  const answer = (team, x = claim(team)) => (x.claim === 'close' ? byCloseGames(team) : byRank(team, x));

  function section(team = S.team) {
    const x = claim(team);
    if (!x) return '';
    const a = answer(team, x);
    return `<div class="talk"><div><h3 class="big">${esc(x.q)}</h3>
      <p class="dim">${esc(x.said)} <a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.outlet)}, ${when(x.date)}</a></p>
      <p style="margin-top:10px"><b>${a.v}.</b> ${a.say}${x.note ? ` ${esc(x.note)}` : ''}</p></div>
      <div>${a.picture}</div></div>`;
  }
  return { section, claim, answer, verdict };
})();
