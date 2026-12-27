// Parlay of the week: a small fold at the bottom of This week. scout/parlay.py picks it and freezes it at the first kickoff.
self.PARLAY = (() => {
  const { S, pct } = WR,
    { short, and } = FX;
  let P = null;
  fetch('data/parlay.json')
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .then((x) => {
      P = x;
      if (P && WR.D) WR.draw();
    });
  const all = (a) => a.reduce((x, y) => x * y, 1),
    pays = (n) => (n > 0 ? 1 + n / 100 : 1 - 100 / n), // American odds to what $1 returns
    odds = (n) => (n > 0 ? '+' : '−') + Math.abs(n),
    money = (x) => '$' + x.toFixed(2),
    MARK = { won: '<b class="good">✓ Won</b>', lost: '<b class="bad">✗ Lost</b>', push: '<b>Tied</b>' };
  // The chance that every leg wins, and what $1 returns if they do. No payout unless every leg has a price.
  function terms(w) {
    const L = w.legs;
    return {
      chance: all(L.map((x) => x.prob)),
      pay: L.every((x) => x.price) ? all(L.map((x) => pays(x.price))) : null,
    };
  }
  function bet(w) {
    const { chance, pay } = terms(w),
      need = 1 / pay;
    if (!pay) return `<p>I give all three a ${pct(chance)} chance. No betting prices are up yet.</p>`;
    const worth =
      pct(chance) === pct(need)
        ? 'That’s about a fair bet by my numbers.'
        : chance > need
          ? 'My numbers say that’s a good price, but see how much luck is in the test below.'
          : 'My numbers say it doesn’t pay enough for the risk.';
    return `<p>I give all three a <b>${pct(chance)}</b> chance. A $10 bet returns <b>${money(10 * pay)}</b>, so it has to hit ${pct(need)} of the time to break even. ${worth}</p>`;
  }
  const leg = (x) =>
    `<li>${PX.helmet(x.team)}<span><b>${short(x.team)}</b> over the ${short(x.over)}${x.result ? `<span class="small">${MARK[x.result]}</span>` : ''}</span><span class="num">${pct(x.prob)}</span><span class="num dim">${x.price ? odds(x.price) : ''}</span></li>`;
  function record() {
    const done = P.weeks.filter((w) => w.result),
      hit = done.filter((w) => w.result === 'won').length;
    return done.length ? `<p>This season it has hit ${hit} of ${done.length}.</p>` : '';
  }
  function tested() {
    const T = P.test;
    if (!T) return '';
    const cents = Math.round(Math.abs(T.profit) * 1000) / 100, // on a $10 bet
      luck = Math.abs(T.profit) < 2 * T.error;
    return `<p><b>Would it have worked?</b> I replayed it on ${T.weeks} weeks since ${T.since}. It hit ${pct(T.hits / T.weeks)} of the time, and I’d have expected ${pct(T.said)}. A $10 bet every week would have ${T.profit < 0 ? 'lost' : 'made'} about ${money(cents)} a week. ${luck ? 'That’s small enough to be luck.' : ''} With a cut the size of Fliff’s, the same bets would have ${T.fliff < 0 ? 'lost' : 'made'} about ${money(Math.abs(10 * T.fliff))} a week.</p>`;
  }
  function html(week) {
    if (!P) return '';
    const w = P.weeks.find((x) => x.week === week);
    if (!w && week !== WR.F.week) return '';
    const names = w && and(w.legs.map((x) => short(x.team))),
      state =
        w &&
        (w.result === 'won'
          ? 'it hit'
          : w.result === 'lost'
            ? 'it missed'
            : `${pct(terms(w).chance)} to hit`),
      locked = w && new Date(w.first_kickoff) <= new Date();
    const body = w
      ? `<div class="head small dim"><span>Chance</span><span>Odds</span></div><ul>${w.legs.map(leg).join('')}</ul>
  ${bet(w)}${record()}${tested()}
  <p class="small dim">These are my three surest picks among the games still to play. ${locked ? 'They locked at the first kickoff.' : 'They can change until the first of them kicks off.'} Odds are from ${P.book} and only set the payout. They never touch my picks. This is for fun, and most parlays lose money.</p>`
      : `<p>Too few games are left this week. The next one comes with next week’s picks.</p>${record()}${tested()}`;
    return `<details class="fold" data-fold="parlay"${S.folds.parlay ? ' open' : ''}><summary><b>Parlay of the week</b><span class="dim small">${w ? `${names}, ${state}` : 'Back next week'}</span></summary><div class="rooting parlay">${body}</div></details>`;
  }
  return { html, terms };
})();
