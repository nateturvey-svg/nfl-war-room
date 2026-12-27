// Who to root for: the other games this week that matter most to your team. It sits under your team's game on This week.
// The numbers come from engine/rooting.py, which splits the simulated seasons by who won each game.
self.ROOTING = (() => {
  const { S, pct, aPct } = WR,
    { short, and } = FX,
    LEAST = { playoffs: 0.02, division: 0.02, seed1: 0.02, picks: 0.3 }, // smaller swings aren't worth a fan's time
    MOST = 4,
    CHANCE = { playoffs: 'make the playoffs', division: 'win the division', seed1: 'get the top seed' };
  const mine = (t) => WR.D.order.filter((o) => o.round === 1 && o.owner === t);
  const spots = (x) => `${x.toFixed(1)} ${x.toFixed(1) === '1.0' ? 'spot' : 'spots'}`;
  // Every game that week that moves `what` for the team, biggest first.
  function swings(t, week, what) {
    return WR.F.predictions
      .filter((p) => p.week === week)
      .map((p) => {
        const v = WR.F.rooting?.[p.game_id]?.[t]?.[what];
        if (!v) return null;
        const home = what === 'picks' ? v[0] < v[1] : v[0] > v[1]; // an earlier pick is a smaller number
        return {
          p,
          root: home ? p.home : p.away,
          over: home ? p.away : p.home,
          win: v[home ? 0 : 1],
          lose: v[home ? 1 : 0],
          size: Math.abs(v[0] - v[1]),
          own: p.home === t || p.away === t,
        };
      })
      .filter((x) => x && x.size >= LEAST[what])
      .sort((a, b) => b.size - a.size);
  }
  // What the team still has to play for: the playoffs, then its seed, and once it's out, its draft picks.
  function goal(t, week) {
    const f = WR.F.teams[t];
    if (f.playoffs < 0.005) return mine(t).length ? 'picks' : null;
    if (f.playoffs < 0.995) return 'playoffs';
    const top = (k) => swings(t, week, k)[0]?.size || 0;
    return top('division') >= top('seed1') ? 'division' : 'seed1';
  }
  function html(t, week) {
    if (!S.picked || !WR.F.rooting) return '';
    const what = goal(t, week);
    if (!what) return '';
    const all = swings(t, week, what).filter((x) => !globalThis.LIVE?.game(x.p.game_id)?.over), // finished games are settled
      others = all.filter((x) => !x.own).slice(0, MOST),
      own = all.find((x) => x.own),
      T = short(t),
      draft = what === 'picks',
      picks = mine(t).map((o) => o.pick),
      one = picks.length === 1;
    if (!others.length) return ''; // nothing worth watching for this team
    const was = globalThis.LIVE?.on; // once games are on, these are the numbers from before them
    const why = draft
      ? `The ${T} are out of the race, so this is about the draft. ${one ? `Their first-round pick projects to ${picks[0]}.` : `Their first-round picks project to ${and(picks)}.`}`
      : `${was ? 'Before these games, the' : 'The'} ${T} ${was ? 'had' : 'have'} ${aPct(WR.F.teams[t][what])} chance to ${CHANCE[what]}. These games move it most.`;
    const note = (x) => {
      const o = draft && mine(t).find((o) => o.from !== t && (o.from === x.over || o.from === x.root));
      return o ? `<span class="small dim">The ${T} own the ${short(o.from)}’ first-round pick</span>` : '';
    };
    const row = (x) =>
      `<li>${PX.helmet(x.root)}<span><b>${short(x.root)}</b> over the ${short(x.over)}${note(x)}</span>${draft ? `<span class="num">${x.size.toFixed(1)}</span>` : `<span class="num">${pct(x.win)}</span><span class="num dim">${pct(x.lose)}</span>`}</li>`;
    const foe = own && (own.p.home === t ? own.p.away : own.p.home);
    const self = !own
      ? ''
      : draft
        ? own.root === t
          ? ''
          : `<p class="small dim">A ${T} loss to the ${short(foe)} would be worth ${spots(own.size)}.</p>`
        : `<p class="small dim">Their own game: ${pct(own.root === t ? own.win : own.lose)} if they beat the ${short(foe)}, ${pct(own.root === t ? own.lose : own.win)} if they don’t.</p>`;
    return `<div class="rooting${draft ? ' draft' : ''}"><h3>Who to root for</h3><p>${why}</p>
  <div class="head small dim">${draft ? `<span>Spots ${one ? 'the pick moves' : 'the picks move'} up, ${one ? 'on average' : 'added together'}</span>` : '<span>Win</span><span>Lose</span>'}</div>
  <ul>${others.map(row).join('')}</ul>${self}</div>`;
  }
  return { html, swings, goal };
})();
