// Rewind a season: what the model would have said in any week since 2020, next to what happened. The numbers come from backtests/rewind.py.
{
  const { S, $, pct, ord } = WR,
    { table, short } = FX,
    ROUND = ['Wild card round', 'Divisional round', 'Conference title games', 'Super Bowl'];
  let R = null,
    season = null,
    week = 10;
  const right = (g) => g[2] >= 0.5 === g[3] > 0,
    decided = (L) => L.filter((g) => g[3]),
    tally = (L) => `${decided(L).filter(right).length} of ${decided(L).length}`,
    weeks = () => Object.keys(R[season].weeks).map(Number),
    last = () => (season >= 2021 ? 18 : 17), // of the regular season
    label = (w) => (w > last() ? ROUND[w - last() - 1] : `Week ${w}`),
    menu = (w) => (w > last() ? ['Wild card', 'Divisional', 'Conference', 'Super Bowl'][w - last() - 1] : w),
    record = ([w, l, t]) => `${w}-${l}${t ? `-${t}` : ''}`;

  function title(Y, O) {
    const by = Object.keys(O).sort((a, b) => O[b][1] - O[a][1]),
      c = Y.champion,
      at = by.indexOf(c),
      show = [...new Set([...by.slice(0, 4), c, ...(S.picked ? [S.team] : [])])].sort(
        (a, b) => by.indexOf(a) - by.indexOf(b),
      ),
      end = (t) =>
        `${t === c ? '<b>Won it all</b>' : Y.end[t][3] ? 'Made the playoffs' : 'Missed the playoffs'}<br><span class="small dim">${record(Y.end[t])}</span>`;
    return `<p>${
      at
        ? `My title favorite was the ${short(by[0])} at ${pct(O[by[0]][1])}. The ${short(c)} won it all, and I had them ${ord(at + 1)} at ${pct(O[c][1])}.`
        : `My title favorite was the ${short(c)} at ${pct(O[c][1])}, and they won it all.`
    }</p>
  ${table(
    ['Team', '#Playoffs', '#Title', 'How it ended'],
    show.map(
      (t) =>
        `<tr class="${t === S.team ? 'mine' : ''}"><td>${short(t)}<td class="n">${pct(O[t][0])}<td class="n">${pct(O[t][1])}<td>${end(t)}</tr>`,
    ),
  )}`;
  }
  function games(L) {
    return table(
      ['Game', 'My pick', 'Result'],
      L.map((g) => {
        const [a, h, p, m] = g,
          ok = right(g);
        return `<tr class="${[a, h].includes(S.team) ? 'mine' : ''}"><td>${short(a)} ${week === weeks().at(-1) ? 'vs.' : 'at'} ${short(h)}<td>${m ? `<b class="${ok ? 'good' : 'bad'}">${ok ? '✓' : '✗'}</b>&nbsp;` : ''}${short(p >= 0.5 ? h : a)}<br><span class="small dim">${pct(Math.max(p, 1 - p))}</span><td>${m ? `${short(m > 0 ? h : a)}<br><span class="small dim">by ${Math.abs(m)}</span>` : 'Tie'}</tr>`;
      }),
    );
  }
  function html() {
    const Y = R[season],
      W = Y.weeks[week],
      all = Object.values(Y.weeks).flatMap((w) => w.games);
    return `<h3>Rewind a season</h3>
  <p style="margin-top:8px">Pick a past week to see what I would have said then. This was all worked out afterwards, using only what was known before that week’s first game. None of it was saved at the time, so it stays out of the record above.</p>
  <div class="row" style="margin:14px 0 18px"><label class="row">Season <select id="rw-season">${WR.opts(Object.keys(R).map(Number).reverse(), season)}</select></label><label class="row">Week <select id="rw-week">${WR.opts(weeks(), week, menu)}</select></label></div>
  <p style="margin-bottom:12px" aria-live="polite"><b>${label(week)}, ${season}: ${tally(W.games)} right.</b> The whole season came to ${tally(all)}.</p>
  ${games(W.games)}
  ${W.odds ? `<h3 style="margin:24px 0 8px">The title race that week</h3>${title(Y, W.odds)}` : ''}
  <p class="small dim" style="margin-top:10px">Each season uses a model trained only on earlier ones. I did settle how the model works after seeing some of these seasons, so real picks may do a little worse.</p>`;
  }
  function draw() {
    const el = $('rewind');
    if (!el || !R) return;
    el.innerHTML = html();
    const pick = (id, set) => {
      $(id).onchange = (e) => {
        set(+e.target.value);
        draw();
        $(id).focus();
      };
    };
    pick('rw-season', (v) => {
      const round = week - last(); // stay in the same playoff round when the season's length changes
      season = v;
      if (round > 0) week = last() + round;
      if (!R[season].weeks[week]) week = last();
    });
    pick('rw-week', (v) => {
      week = v;
    });
  }
  WR.after(() => {
    if (WR.page !== 'record') return;
    if (R) return draw();
    if (R === false) return;
    R = false; // asked for once, and only when someone opens this page
    fetch('data/rewind.json')
      .then((r) => {
        if (!r.ok) throw 0;
        return r.json();
      })
      .then((x) => {
        R = x;
        season = Math.max(...Object.keys(R));
        if (WR.page === 'record') draw();
      })
      .catch(() => {
        const el = $('rewind');
        if (el) el.innerHTML = '<p class="dim">Past seasons didn’t load. Refresh to try again.</p>';
      });
  });
  self.REWIND = {
    // One week as the page shows it. The checks use this.
    at(data, s, w) {
      [R, season, week] = [data, s, w];
      return html();
    },
  };
}
