// Live scorecard: this season's picks against what happened, with the betting favorite alongside as an outside check.
{
  const { S, $, esc, nm, pct, ord } = WR,
    { table, short, when } = FX;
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
    const all = tally(G);
    // most of the season was filled in afterwards, so the headline says so until real picks outnumber the replay
    if (a.n < b.n) $('rec-title').textContent = `${pct(all.w / all.n)} right in a replay of this season`;
    el.innerHTML = `<p>${all.w} of ${all.n} games. Betting favorites won ${pct(all.fw / all.fn)} of the same games. ${off.length ? `In the ${off.length} games where I went against the favorite, I was right ${offW} ${offW === 1 ? 'time' : 'times'}.` : ''}</p>
  <p style="margin-top:8px">${a.n ? `${a.n === 1 ? `<b>Only one pick was locked in before kickoff so far</b>, and it was ${a.w ? 'right' : 'wrong'}.` : `<b>${a.n < b.n ? 'Only ' : ''}${a.n} picks were locked in before kickoff so far</b>, and I got ${a.w} right.`}${a.n < 20 ? ' That’s too few to judge.' : ''}` : `I started saving picks before kickoff ${X.first_saved ? `on ${when(X.first_saved)}` : 'this week'}, and none of those games has finished yet.`} The other ${b.n} were worked out afterwards from earlier games. Those knew who started at quarterback, which is a little easier.</p>
  <div class="weeks" role="img" aria-label="Share of games picked right each week">${[...W]
    .reverse()
    .map((w) => {
      const t = tally(G.filter((g) => g.week === w));
      return `<div><span class="stack"><i style="height:${(t.w / t.n) * 100}%"></i>${t.fn ? `<u style="bottom:${(t.fw / t.fn) * 100}%"></u>` : ''}</span><b class="small">${t.w}</b><span class="small dim">${w}</span></div>`;
    })
    .join('')}</div>
  <p class="small dim">Bars are my share right, with the number right underneath. The line across each bar is the betting favorite.</p>
  <p class="small dim">Ties are left out. Betting lines never go into a prediction.</p>
  <label class="row" style="margin-top:22px">Every pick from week <select id="sc-week">${WR.opts(W, open)}</select></label>
  ${table(
    ['Game', 'My pick', 'Result', 'Favorite'],
    G.filter((g) => g.week === open).map((g) => {
      const p = g.prob >= 0.5,
        t = p ? g.home : g.away,
        win = g.margin > 0 ? g.home : g.away,
        f = g.line ? (g.line > 0 ? g.home : g.away) : null;
      return `<tr class="${[g.home, g.away].includes(S.team) ? 'mine' : ''}"><td>${short(g.away)} at ${short(g.home)}${g.saved ? ' <br><span class="small dim">locked in</span>' : ''}<td><b class="${right(g) ? 'good' : 'bad'}">${right(g) ? '✓' : '✗'}</b>&nbsp;${short(t)}<br><span class="small dim">${pct(Math.max(g.prob, 1 - g.prob))}</span><td>${short(win)}<br><span class="small dim">by ${Math.abs(g.margin)}</span><td>${f ? `<span class="${favRight(g) ? 'good' : 'bad'}">${favRight(g) ? '✓' : '✗'}</span>&nbsp;${short(f)}<br><span class="small dim">by ${Math.abs(g.line)}</span>` : '<span class="dim">Even</span>'}</tr>`;
    }),
  )}
  ${upset ? `<p style="margin-top:16px"><b>Biggest miss so far:</b> ${short(upset.prob >= 0.5 ? upset.home : upset.away)}, ${pct(Math.max(upset.prob, 1 - upset.prob))} to win in Week ${upset.week}, lost to the ${short(upset.margin > 0 ? upset.home : upset.away)} by ${Math.abs(upset.margin)}.</p>` : ''}`;
    $('sc-week').onchange = (e) => {
      open = +e.target.value;
      draw(el);
      $('sc-week').focus();
    };
  }
  // It fills the top of the track record page.
  WR.after(() => {
    if (WR.page === 'record' && FX.X) draw($('sc'));
  });

  // ---- this week's finished games, under the ones still to come ----
  function finals(week) {
    const X = FX.X,
      L = (X?.games || []).filter((g) => g.type === 'REG' && g.week === week && g.hs != null);
    if (!L.length) return '';
    const rows = new Map(X.scorecard.map((g) => [g.id, g])),
      saved = L.map((g) => rows.get(g.id)).filter((g) => g?.saved && g.margin),
      w = saved.filter(right).length;
    const game = (g) => {
      const r = rows.get(g.id),
        side = (t, k, pts, other) =>
          `<div class="side${pts > other ? ' win' : ''}">${PX.helmet(t)}<span class="who">${k}<b>${short(t)}</b></span><span class="num">${r ? pct(t === g.home ? r.prob : 1 - r.prob) : ''}</span><span class="num">${pts}</span></div>`;
      const ok = r && right(r),
        t = r && (r.prob >= 0.5 ? g.home : g.away);
      const say = !r
        ? ''
        : g.hs === g.as
          ? 'A tie, so it doesn’t count either way.'
          : `<b class="${ok ? 'good' : 'bad'}">${ok ? '✓ Right' : '✗ Wrong'}.</b> I had the ${short(t)}.${r.saved ? '' : ' <span class="dim">Not saved before kickoff.</span>'}`;
      return `<div class="game"><div>${side(g.away, '', g.as, g.hs)}${side(g.home, 'at ', g.hs, g.as)}</div><div class="say"><p>${say}</p></div></div>`;
    };
    return `<div class="slot"><div class="side"><b>Finished</b><span>I said</span><span>Final</span></div></div>${L.map(game).join('')}${saved.length ? `<p class="small dim span" style="margin-top:10px">${w} of ${saved.length} right this week, counting only picks saved before kickoff. <a href="#record">Every pick this season</a></p>` : ''}`;
  }
  self.FINALS = { html: finals };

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
    // Each row: how much it matters, what it is, before, after, better or worse.
    const swing = (k, l) => {
      if (pt(now[k]) !== pt(old[k]))
        L.push([
          Math.abs(pt(now[k]) - pt(old[k])) * (k === 'champion' ? 1.5 : 1),
          l,
          pct(old[k]),
          pct(now[k]),
          now[k] > old[k],
        ]);
    };
    const out = old.playoffs > 0 && now.playoffs === 0;
    if (!out) {
      swing('playoffs', 'Playoffs');
      swing('champion', 'Super Bowl');
      swing('division', 'Division title');
    }
    if (picks.length && JSON.stringify(picks) !== JSON.stringify(old.picks))
      L.push([
        old.picks.length !== picks.length
          ? 50
          : Math.max(...picks.map((p, i) => Math.abs(p - old.picks[i]))) * 2,
        `First-round ${picks.length > 1 ? 'picks' : 'pick'}`,
        old.picks.join(', ') || 'none',
        picks.join(', '),
        null,
      ]);
    if (Math.abs(now.wins - old.wins) >= 0.3)
      L.push([
        Math.abs(now.wins - old.wins) * 3,
        'Expected wins',
        old.wins.toFixed(1),
        now.wins.toFixed(1),
        now.wins > old.wins,
      ]);
    L.sort((a, b) => b[0] - a[0]);
    const said = ['Beat', 'Lost to', 'Tied']
      .map((v, i) => [v, res.filter((r) => (r.m > 0 ? 0 : r.m < 0 ? 1 : 2) === i)])
      .filter((x) => x[1].length)
      .map(([v, R]) => `${v} ${FX.and(R.map((r) => `the ${short(r.o)}`))}.`)
      .join(' ');
    el.innerHTML = `<div class="fx-new"><h3>Since ${when(X.before.date)}</h3><p>${said || 'No game yet.'}${out ? ` Out of the playoff race. The odds were ${pct(old.playoffs)}.` : ''}${L.length || out ? '' : ' The odds barely moved.'}</p>${
      L.length
        ? `<dl class="moves">${L.slice(0, 3)
            .map(
              ([, l, a, b, up]) =>
                `<div><dt>${l}</dt><dd><span class="dim">${a}</span> → <b class="${up == null ? '' : up ? 'good' : 'bad'}">${b}</b></dd></div>`,
            )
            .join('')}</dl>`
        : ''
    }${X.before.rebuilt ? '<p class="small dim">The older numbers were rebuilt from what was known then.</p>' : ''}</div>`;
  }
  WR.after(changed);
}
