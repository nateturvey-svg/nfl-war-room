// Live scorecard: this season's picks against what happened, with the betting favorite alongside as an outside check.
{
  const { S, $, esc, nm, pct, ord } = WR,
    { page, table, short, and, when } = FX;
  let open = null;
  const right = (g) => g.prob >= 0.5 === g.margin > 0,
    favRight = (g) => (g.line ? g.line > 0 === g.margin > 0 : null);
  const tally = (L) => {
    const f = L.filter((g) => g.line);
    return {
      n: L.length,
      w: L.filter(right).length,
      fn: f.length,
      fw: f.filter(favRight).length,
      mw: f.filter(right).length,
    };
  };
  const score = (w, n) => (n ? `${w}-${n - w}` : '0-0');
  function draw(el) {
    const X = FX.X,
      G = X.scorecard,
      saved = G.filter((g) => g.saved),
      after = G.filter((g) => !g.saved),
      a = tally(saved),
      b = tally(after),
      W = [...new Set(G.map((g) => g.week))].sort((x, y) => y - x);
    if (!W.includes(open)) open = W[0];
    const off = G.filter((g) => g.line && g.line > 0 !== g.prob >= 0.5),
      offW = off.filter(right).length,
      upset = G.filter((g) => !right(g)).sort((x, y) => Math.abs(y.prob - 0.5) - Math.abs(x.prob - 0.5))[0];
    const box = (l, v, s) =>
      `<div><div class="small">${l}</div><span class="num">${v}</span><div class="small dim">${s}</div></div>`;
    el.innerHTML = `<h2>Scorecard</h2>
  <p>${a.n ? '' : `No saved pick has finished yet. Saving started ${X.first_saved ? `with games on ${when(X.first_saved)}` : 'this week'}, and each result shows up here after the next update.`}</p>
  <div class="skillset">${a.n ? box('Saved before kickoff', score(a.w, a.n), `${a.n < 20 ? 'Too few to judge yet.' : `${pct(a.w / a.n)} right.`} Betting favorites went ${score(a.fw, a.fn)}.`) : ''}
  ${box('Worked out afterwards', score(b.w, b.n), `${pct(b.w / b.n)} right. Betting favorites won ${pct(b.fw / b.fn)} of the same games.`)}
  ${off.length ? box('When they disagreed', score(offW, off.length), `Our record in the ${off.length} games where we went against the betting favorite.`) : ''}</div>
  <p class="small dim">“Worked out afterwards” used only earlier games, but knew who started at quarterback, which is a little easier than a real pick. Ties are left out. Betting lines never go into a prediction.</p>
  <h3 style="margin-top:28px">Week by week</h3>
  <div class="weeks" role="img" aria-label="Share of games picked right each week">${[...W]
    .reverse()
    .map((w) => {
      const t = tally(G.filter((g) => g.week === w));
      return `<div><span class="stack"><i style="height:${(t.w / t.n) * 100}%"></i>${t.fn ? `<u style="bottom:${(t.fw / t.fn) * 100}%"></u>` : ''}</span><b class="small">${t.w}</b><span class="small dim">${w}</span></div>`;
    })
    .join('')}</div>
  <p class="small dim">Bars are our share right, with the number right underneath. The line across each bar is the betting favorite.</p>
  <label class="row" style="margin-top:22px">Week <select id="sc-week">${WR.opts(W, open)}</select></label>
  ${table(
    ['Game', 'Our pick', '#Chance', '#Result', 'Betting favorite'],
    G.filter((g) => g.week === open).map((g) => {
      const p = g.prob >= 0.5,
        t = p ? g.home : g.away,
        win = g.margin > 0 ? g.home : g.away,
        f = g.line ? (g.line > 0 ? g.home : g.away) : null;
      return `<tr class="${[g.home, g.away].includes(S.team) ? 'mine' : ''}"><td>${short(g.away)} at ${short(g.home)}${g.saved ? ' <span class="tag new">Saved</span>' : X.missed.includes(g.id) ? ' <span class="small dim">not saved in time</span>' : ''}<td><b class="${right(g) ? 'good' : 'bad'}">${right(g) ? '✓' : '✗'}</b> ${short(t)}<td class="n">${pct(Math.max(g.prob, 1 - g.prob))}<td class="n">${short(win)} by ${Math.abs(g.margin)}<td>${f ? `<span class="${favRight(g) ? 'good' : 'bad'}">${favRight(g) ? '✓' : '✗'}</span> ${short(f)} by ${Math.abs(g.line)}` : '<span class="dim">Even</span>'}</tr>`;
    }),
  )}
  ${upset ? `<p style="margin-top:16px"><b>Biggest miss so far:</b> ${short(upset.prob >= 0.5 ? upset.home : upset.away)}, ${pct(Math.max(upset.prob, 1 - upset.prob))} to win in Week ${upset.week}, lost to the ${short(upset.margin > 0 ? upset.home : upset.away)} by ${Math.abs(upset.margin)}.</p>` : ''}`;
    $('sc-week').onchange = (e) => {
      open = +e.target.value;
      draw(el);
      $('sc-week').focus();
    };
  }
  page('scorecard', { group: 'proof', label: 'Scorecard', first: true }, draw);

  // ---- what changed this week, at the top of the first page ----
  function changed() {
    const el = $('changed'),
      X = FX.X;
    if (!el || WR.page !== 'plan') return;
    const old = X && X.before?.teams[S.team];
    if (!old) {
      el.innerHTML = '';
      return;
    }
    const T = S.team,
      now = WR.F.teams[T],
      picks = WR.D.order.filter((o) => o.round === 1 && o.owner === T).map((o) => o.pick),
      L = [],
      pt = (x) => Math.round(100 * x);
    const G = X.games.filter((g) => g.hs != null && g.date >= X.before.date && [g.home, g.away].includes(T)),
      res = G.map((g) => {
        const m = (g.home === T ? 1 : -1) * (g.hs - g.as);
        return { m, o: g.home === T ? g.away : g.home };
      });
    const why = res.length
      ? ` after ${FX.and(res.map((r) => `${r.m > 0 ? 'beating' : r.m < 0 ? 'losing to' : 'tying'} the ${short(r.o)}`))}`
      : '';
    const swing = (k, l) => {
      const a = old[k],
        b = now[k],
        d = pt(b) - pt(a);
      if (d)
        L.push([
          Math.abs(d) * (k === 'champion' ? 1.5 : 1),
          `${l} ${d > 0 ? 'up' : 'down'} ${Math.abs(d)} ${Math.abs(d) === 1 ? 'point' : 'points'}, from ${pct(a)} to ${pct(b)}`,
        ]);
    };
    swing('playoffs', 'Playoff odds');
    swing('champion', 'Super Bowl odds');
    swing('division', 'Division title odds');
    if (old.playoffs > 0 && now.playoffs === 0)
      L.splice(0, 9, [99, `Out of the playoff race. The odds were ${pct(old.playoffs)} a week ago`, true]);
    const same = JSON.stringify(picks) === JSON.stringify(old.picks);
    if (!same && picks.length)
      L.push([
        old.picks.length !== picks.length
          ? 50
          : Math.max(...picks.map((p, i) => Math.abs(p - old.picks[i]))) * 2,
        old.picks.length === picks.length
          ? `First-round ${picks.length > 1 ? 'picks' : 'pick'} moved from ${FX.and(old.picks)} to ${FX.and(picks)}`
          : `First-round picks are now ${FX.and(picks)}. They were ${FX.and(old.picks) || 'none'}`,
      ]);
    const dw = now.wins - old.wins;
    if (Math.abs(dw) >= 0.3)
      L.push([
        Math.abs(dw) * 3,
        `Expected wins ${dw > 0 ? 'up' : 'down'} to ${now.wins.toFixed(1)} from ${old.wins.toFixed(1)}`,
      ]);
    L.sort((a, b) => b[0] - a[0]);
    const top = L.slice(0, 3).map((x) => x[1]),
      out = L[0]?.[2];
    const net = FX.sum(res.map((r) => Math.sign(r.m))),
      fell = now.playoffs < old.playoffs || (now.playoffs === old.playoffs && now.champion < old.champion);
    if (out)
      top[0] = top[0].replace(
        'Out of the playoff race',
        (m) => m + (net > 0 ? why.replace(' after ', ' despite ') : why),
      );
    else if (res.length && top.length)
      top[0] +=
        fell && net > 0
          ? why.replace(' after ', ', despite ')
          : !fell && net < 0
            ? why.replace(' after ', ', even after ')
            : why;
    else if (res.length)
      top.push(
        `${FX.and(res.map((r) => `${r.m > 0 ? 'Beat' : r.m < 0 ? 'Lost to' : 'Tied'} the ${short(r.o)}`))}, and the odds barely moved`,
      );
    if (same && picks.length && top.length < 3)
      top.push(`First-round ${picks.length > 1 ? 'picks are' : 'pick is'} still ${FX.and(picks)}`);
    el.innerHTML = `<div class="fx-new"><h3>What changed this week</h3><ul class="todo">${top.map((x) => `<li>${x}.</li>`).join('') || '<li>Nothing moved.</li>'}</ul><p class="small dim">Since ${when(X.before.date)}, before Week ${X.before.week}.${X.before.rebuilt ? ' Rebuilt afterwards from what was known then.' : ''}</p></div>`;
  }
  WR.after(changed);
}
