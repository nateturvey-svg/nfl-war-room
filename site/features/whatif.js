// Playoff what-ifs: choose winners, then replay the rest of the season around those choices.
{
  const { S, $, esc, nm, pct, ord, m0 } = WR,
    { page, table, sig, short, move, mine, keep } = FX,
    Z = SEASON,
    SIMS = 4000;
  let conf = null,
    week = null,
    base,
    baseFor;
  const cupKey = (a, b) => [a, b].sort().join('-');
  function prob(h, a, neutral, bye, round) {
    // the forecast's playoff settings, or without them the same sum as the Matchup page
    const F = WR.F;
    if (F.sim) return Z.cupChance(F.sim, h, a, neutral, bye, round);
    let s = 0;
    for (const k in F.weights)
      s +=
        F.weights[k] *
        (k === 'home'
          ? neutral
            ? 0
            : 1
          : k === 'rest'
            ? bye
              ? 7
              : 0
            : h in F.teams && k in F.teams[h].features
              ? F.teams[h].features[k] - F.teams[a].features[k]
              : 0);
    return sig(s);
  }
  function setup() {
    const reg = FX.X.games.filter((g) => g.type === 'REG'),
      P = new Map(WR.F.predictions.map((p) => [p.game_id, p.home_prob])),
      res = (g) => [g.home, g.away, g.hs > g.as ? 1 : g.hs < g.as ? 0 : 0.5];
    const settled = {};
    for (const g of FX.X.games)
      if (g.type !== 'REG' && g.hs != null) settled[cupKey(g.home, g.away)] = g.hs > g.as ? g.home : g.away;
    return {
      done: reg.filter((g) => g.hs != null).map(res),
      left: reg.filter((g) => g.hs == null && P.has(g.id)).map((g) => ({ ...g, p: P.get(g.id) })),
      settled,
    };
  }
  function replay(U, picks, cup) {
    const chosen = U.left.filter((g) => picks[g.id]),
      todo = U.left.filter((g) => !picks[g.id]);
    return Z.simulate({
      fixed: [...U.done, ...chosen.map((g) => [g.home, g.away, picks[g.id] === g.home ? 1 : 0])],
      todo: todo.map((g) => [g.home, g.away, g.p]),
      prob,
      model: WR.F.sim,
      known: (h, a) => U.settled[cupKey(h, a)] || cup[cupKey(h, a)],
      sims: SIMS,
    });
  }
  // One finished season: your picks where you made them, the favorite everywhere else.
  function script(U, picks, cup) {
    const st = Z.standings([
        ...U.done,
        ...U.left.map((g) => [
          g.home,
          g.away,
          (picks[g.id] || (g.p >= 0.5 ? g.home : g.away)) === g.home ? 1 : 0,
        ]),
      ]),
      seeds = { AFC: st.seeds('AFC'), NFC: st.seeds('NFC') };
    const b = Z.bracket(
      seeds,
      (h, a, n, bye, r) =>
        U.settled[cupKey(h, a)] || cup[cupKey(h, a)] || (prob(h, a, n, bye, r) >= 0.5 ? h : a),
    );
    return { st, seeds, b, order: Z.draftOrder(st, b) };
  }
  function owners(order) {
    // who holds each first-round pick once the order is known
    const o = {};
    for (const x of WR.D.order) if (x.round === 1) o[x.from] = x.owner;
    for (const e of FX.X.either)
      if (e.round === 1) {
        const t = [...e.teams].sort((a, b) => order.indexOf(a) - order.indexOf(b));
        t.forEach((x, i) => (o[x] = i ? e.keep : e.take));
      }
    return o;
  }
  function draw(el) {
    const U = setup(),
      M = mine(),
      ids = new Set(U.left.map((g) => g.id));
    for (const k in M.picks) if (!ids.has(k)) delete M.picks[k]; // games played since the last visit
    const n = Object.keys(M.picks).length + Object.keys(M.cup).length,
      T = S.team;
    conf ??= Z.CONF[T];
    if (baseFor !== WR.F) {
      base = { odds: replay(U, {}, {}), plain: script(U, {}, {}) };
      baseFor = WR.F;
    }
    const now = n ? replay(U, M.picks, M.cup) : base.odds,
      s = script(U, M.picks, M.cup),
      W = [...new Set(U.left.map((g) => g.week))];
    if (!W.includes(week)) week = W[0];
    const mineIn = (order, t) => {
      const o = owners(order);
      return order.map((x, i) => (o[x] === t ? i + 1 : 0)).filter(Boolean);
    };
    const btn = (g, t, p) =>
      `<button class="wi-t${M.picks[g.id] === t ? ' on' : ''}" data-g="${g.id}" data-t="${t}" aria-pressed="${M.picks[g.id] === t}">${PX.helmet(t)}<span>${short(t)}</span><b class="small">${pct(p)}</b></button>`;
    const slot = (g) => {
      const k = cupKey(g.home, g.away),
        fixed = U.settled[k];
      return `<div class="wi-g">${[g.away, g.home].map((t) => `<button class="wi-t${g.winner === t ? ' win' : ''}${M.cup[k] === t ? ' on' : ''}" data-cup="${k}" data-t="${t}" aria-pressed="${M.cup[k] === t}"${fixed ? ' disabled' : ''}><span class="small dim">${s.seeds[Z.CONF[t]].indexOf(t) + 1}</span>${PX.helmet(t)}<span>${short(t)}</span></button>`).join('')}</div>`;
    };
    const R = s.b.games,
      own = owners(s.order),
      was = base.plain.order,
      a = base.odds[T],
      b = now[T],
      p0 = mineIn(was, T),
      p1 = mineIn(s.order, T);
    const tile = (l, k) =>
      `<div><div class="small">${l}</div><span class="num">${pct(b[k])}</span><div class="small dim">${Math.round(100 * a[k]) === Math.round(100 * b[k]) ? 'No change' : `was ${pct(a[k])}`}</div></div>`;
    const movers = Z.TEAMS.filter((t) => t !== T)
      .map((t) => [t, now[t].playoffs - base.odds[t].playoffs])
      .filter((x) => Math.abs(x[1]) >= 0.03)
      .sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]))
      .slice(0, 5);
    const L = Z.TEAMS.filter((t) => Z.CONF[t] === conf).sort(
      (x, y) =>
        now[y].playoffs - now[x].playoffs || now[y].champion - now[x].champion || now[y].wins - now[x].wins,
    );
    const usual = WR.D.order
      .filter((o) => o.round === 1 && o.owner === T)
      .map((o) => o.pick)
      .sort((a, b) => a - b)
      .join(', ');
    el.innerHTML = `<h2>What if?</h2><p>Tap a winner. The odds, the bracket and the draft order all follow.</p>
  <div class="row" style="margin:12px 0">${U.left.length ? `<button class="chip" data-do="win">${short(T)} win out</button><button class="chip" data-do="lose">${short(T)} lose out</button><button class="chip" data-do="fav">All favorites win</button>` : ''}<button class="chip" data-do="clear"${n ? '' : ' disabled'}>Clear${n ? ` ${n} ${n === 1 ? 'pick' : 'picks'}` : ''}</button></div>
  <div class="skillset">${tile(`${short(T)} make the playoffs`, 'playoffs')}${tile('Win the division', 'division')}${tile('Win the Super Bowl', 'champion')}<div><div class="small">First-round ${p1.length === 1 ? 'pick' : 'picks'}</div><span class="num">${p1.join(', ') || 'None'}</span><div class="small dim">If favorites win the rest${String(p0) === String(p1) ? '' : `, was ${p0.join(', ') || 'none'}`}. ${usual && usual !== p1.join(', ') ? `Going by each team’s average wins, as at the top of the page, it’s ${usual}.` : ''}</div></div></div>
  ${movers.length ? `<p><b>Who else it moves:</b> ${movers.map(([t, d]) => `${short(t)} ${d > 0 ? 'up' : 'down'} ${Math.abs(Math.round(100 * d))}`).join(', ')} points of playoff odds.</p>` : ''}
  ${
    U.left.length
      ? `<h3 style="margin-top:26px">Games left</h3><div class="row" style="margin:8px 0">${W.map((w) => `<button class="chip" data-w="${w}" aria-pressed="${w === week}">Week ${w}</button>`).join('')}</div>
  <div class="wi-games">${U.left
    .filter((g) => g.week === week)
    .sort((x, y) => [y.home, y.away].includes(T) - [x.home, x.away].includes(T))
    .map(
      (g) =>
        `<div class="wi-g${M.picks[g.id] ? ' set' : ''}">${btn(g, g.away, 1 - g.p)}${btn(g, g.home, g.p)}</div>`,
    )
    .join('')}</div>`
      : ''
  }
  <h3 style="margin-top:30px">Bracket</h3><p class="small dim">Favorites win wherever you haven’t chosen. Tap a team to send it through.</p>
  <div class="wi-cup">${[
    ['AFC', 1],
    ['AFC', 2],
    ['AFC', 3],
    ['', 4],
    ['NFC', 3],
    ['NFC', 2],
    ['NFC', 1],
  ]
    .map(
      ([c, r]) =>
        `<div class="r${r} ${c}"><div class="small dim">${r === 4 ? 'Super Bowl' : `${c} ${['wild card', 'divisional', 'title game'][r - 1]}`}</div>${R.filter(
          (g) => g.round === r && g.conf === c,
        )
          .map(slot)
          .join(
            '',
          )}${r === 1 ? `<div class="small">${short(s.seeds[c][0])} rest as the top seed</div>` : ''}${r === 4 ? `<div class="champ">${PX.helmet(s.b.champion)}<b>${short(s.b.champion)} win it all</b></div>` : ''}</div>`,
    )
    .join('')}</div>
  <div class="two" style="margin-top:30px"><div><h3>Playoff odds</h3><div class="row" style="margin:8px 0">${['AFC', 'NFC'].map((c) => `<button class="chip" data-c="${c}" aria-pressed="${c === conf}">${c}</button>`).join('')}</div>
  ${table(
    ['Team', '#Playoffs', '#Top seed', '#Super Bowl'],
    L.map(
      (t) =>
        `<tr class="${t === T ? 'mine' : ''}"><td>${PX.helmet(t)}${short(t)}<td class="n">${pct(now[t].playoffs)}${move(base.odds[t].playoffs, now[t].playoffs)}<td class="n">${pct(now[t].seed1)}<td class="n">${pct(now[t].champion)}${move(base.odds[t].champion, now[t].champion)}</tr>`,
    ),
  )}</div>
  <div><h3>Draft order</h3><p class="small dim" style="margin:8px 0">If the bracket above happens.</p>${table(
    ['#Pick', 'Team', '#Moved'],
    s.order.slice(0, 32).map((t, i) => {
      const d = was.indexOf(t) - i;
      return `<tr class="${own[t] === T ? 'mine' : ''}"><td class="n">${i + 1}<td>${PX.helmet(own[t])}${short(own[t])}${own[t] !== t ? ` <span class="small dim">from ${short(t)}</span>` : ''}<td class="n">${d ? `${d > 0 ? '▲' : '▼'} ${Math.abs(d)}` : ''}</tr>`;
    }),
    'wi-order',
  )}</div></div>
  <p class="small dim" style="margin-top:14px">Odds come from replaying the season ${SIMS.toLocaleString()} times around your picks, so they can wobble by a point. Ties are broken by NFL rules up to strength of schedule.</p>`;
  }
  page('what-if', { group: 'pred', label: 'What if' }, draw);
  $('p-what-if').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const M = mine(),
      d = b.dataset,
      T = S.team,
      L = setup().left;
    let at = null;
    if (d.g) {
      M.picks[d.g] === d.t ? delete M.picks[d.g] : (M.picks[d.g] = d.t);
      at = `[data-g="${d.g}"][data-t="${d.t}"]`;
    } else if (d.cup) {
      M.cup[d.cup] === d.t ? delete M.cup[d.cup] : (M.cup[d.cup] = d.t);
      at = `[data-cup="${d.cup}"][data-t="${d.t}"]`;
    } else if (d.w) {
      week = +d.w;
      at = `[data-w="${d.w}"]`;
    } else if (d.c) {
      conf = d.c;
      at = `[data-c="${d.c}"]`;
    } else if (d.do) {
      at = `[data-do="${d.do}"]`;
      if (d.do === 'clear') {
        M.picks = {};
        M.cup = {};
      } else
        for (const g of L) {
          const mineGame = [g.home, g.away].includes(T),
            o = g.home === T ? g.away : g.home;
          if (d.do === 'fav') M.picks[g.id] = g.p >= 0.5 ? g.home : g.away;
          else if (mineGame) M.picks[g.id] = d.do === 'win' ? T : o;
        }
    }
    keep();
    WR.draw();
    $('p-what-if').querySelector(at)?.focus({ preventScroll: true });
  };
}
