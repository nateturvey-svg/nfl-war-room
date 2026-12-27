// The playoff bracket, under "Playoffs" in This week's list of weeks. Real results where there are some, my favorite everywhere else.
// The field and each team's odds come from the forecast (engine/bracket.py). Live scores move it along between updates.
self.CUP = (() => {
  const { S, $, esc, pct, last } = WR,
    Z = SEASON,
    KEYS = ['WC', 'DIV', 'CON', 'SB'],
    NAMES = ['Wild card', 'Divisional', 'Title game', 'Super Bowl'],
    REACH = ['playoffs', 'divisional', 'conf_game', 'super_bowl', 'champion'], // REACH[r] is winning round r
    key = (a, b) => [a, b].sort().join('-'),
    the = (t) => `the ${esc(last(t))}`;
  let pick = null, // the team whose path is open, and the round it opens under
    saved, // my bracket from before the first playoff game. undefined: not loaded yet, null: there isn't one
    asked = false;

  // Every game of the bracket: { round, conf, home, away, p (home team's chance), winner, over, live, pts, sure }
  function build() {
    const F = WR.F,
      booked = new Map(F.predictions.filter((p) => p.type !== 'REG').map((p) => [key(p.home, p.away), p])),
      done = new Map(F.bracket.games.filter((g) => g.over).map((g) => [key(g.home, g.away), g])),
      info = new Map();
    for (const g of (FX.X && FX.X.games) || [])
      if (g.type !== 'REG' && g.hs != null)
        done.set(key(g.home, g.away), {
          home: g.home,
          away: g.away,
          winner: g.hs > g.as ? g.home : g.away,
          pts: { [g.home]: g.hs, [g.away]: g.as },
        });
    const b = Z.bracket(F.bracket.seeds, (h, a, neutral, bye, round) => {
      const k = key(h, a),
        d = done.get(k),
        m = booked.get(k),
        now = !d && m ? self.LIVE?.game(m.game_id) : null,
        home = d?.home || m?.home || h, // the league decides who is listed as home in the Super Bowl
        away = home === h ? a : h;
      let p = now ? now.p : m?.home_prob;
      // cupChance is for a season where each team's hidden strength is already drawn. This takes that stretch back out.
      if (p == null) {
        const q = Z.cupChance(F.sim, home, away, neutral, bye, round);
        p = FX.sig(Math.log(q / (1 - q)) / F.sim.amp);
      }
      const winner = d?.winner || (p >= 0.5 ? home : away);
      info.set(k, {
        home,
        away,
        p,
        winner,
        over: !!d || !!now?.over,
        pts: d?.pts || (now ? { [home]: now.home, [away]: now.away } : null),
        when: d || now?.over ? 'Final' : now ? now.when : m ? FX.when(m.date) : '',
        live: !!now && !now.over,
      });
      return winner;
    });
    const games = b.games.map((g) => ({ ...g, ...info.get(key(g.home, g.away)) }));
    for (const g of games)
      // is this matchup certain, or only what I expect?
      g.sure =
        F.bracket.set && games.every((x) => x.over || x.round >= g.round || (g.conf && x.conf !== g.conf));
    return { games, champion: b.champion };
  }

  // A team's chance to win each round, by round number, following results the forecast hasn't seen yet.
  function path(t, games) {
    const T = WR.F.teams[t],
      won = REACH.map((k) => T[k]), // won[0]: in the playoffs
      mine = games.filter((g) => g.home === t || g.away === t);
    if (WR.F.bracket.seeds[Z.CONF[t]][0] === t && WR.F.bracket.set) won[1] = 1; // the week off
    let next = null;
    for (const g of mine) {
      if (!g.over && !g.sure) break;
      const p = g.over ? +(g.winner === t) : g.home === t ? g.p : 1 - g.p,
        was = won[g.round];
      for (let r = g.round; r < 5; r++) won[r] = was ? (won[r] / was) * p : 0;
      if (!g.over) {
        next = g.round;
        break;
      }
    }
    const out = mine.some((g) => g.over && g.winner !== t);
    const bye = WR.F.bracket.seeds[Z.CONF[t]][0] === t;
    if (!out)
      next ??= [1, 2, 3, 4].find((r) => !(bye && r === 1) && !mine.some((g) => g.over && g.round === r));
    return { won, next, out, bye, mine, T };
  }

  const right = (round, winner) =>
    saved.games.some((g) => g.round === KEYS[round - 1] && g.winner === winner);

  function panel(t, games) {
    const { won, next, out, bye, mine, T } = path(t, games),
      set = WR.F.bracket.set,
      champ = !out && !next,
      gone = new Set(games.filter((g) => g.over).map((g) => (g.winner === g.home ? g.away : g.home)));
    const now = mine.find((g) => g.sure && !g.over);
    if (now) gone.add(now.home === t ? now.away : now.home); // they can't meet again later
    const rows = [1, 2, 3, 4].map((r) => {
      const g = mine.find((x) => x.round === r),
        o = g && (g.home === t ? g.away : g.home);
      if (bye && r === 1) return `<tr><td>${NAMES[0]}<td colspan="3" class="dim">Bye for the top seed</tr>`;
      if (g?.over)
        return `<tr><td>${NAMES[r - 1]}<td colspan="3">${g.winner === t ? 'Beat' : 'Lost to'} ${the(o)}${g.pts ? ` ${Math.max(...Object.values(g.pts))}-${Math.min(...Object.values(g.pts))}` : ''}</tr>`;
      if (out) return '';
      const foes = g?.sure
        ? esc(last(o))
        : (T.meets?.[KEYS[r - 1]] || [])
            .filter(([x]) => !gone.has(x))
            .map(([x, n]) => `${esc(last(x))} <span class="dim">${pct(n)}</span>`)
            .join('<br>');
      return `<tr><td>${NAMES[r - 1]}<td>${foes}<td class="n"><b>${pct(won[r])}</b><td class="n">${r === next ? '<span class="dim">Won</span>' : pct(won[next] ? won[r] / won[next] : 0)}</tr>`;
    });
    const say = champ
      ? 'They won it all.'
      : out
        ? 'Their season is over.'
        : `${set || won[0] >= 0.995 ? '' : `They make the playoffs ${pct(won[0])} of the time. `}Here’s their chance to win each round, now and if they win ${next === 4 ? 'the Super Bowl' : `their ${NAMES[next - 1].toLowerCase()}${next < 3 ? ' game' : ''}`}.`;
    return `<div class="cup-path" id="cup-path"><h3>${PX.helmet(t)}${esc(last(t))}</h3><p>${say}</p>
  <table><thead><tr><th>Round<th>${out || champ ? '' : 'Likely opponent'}<th class="n">${out || champ ? '' : 'Now'}<th class="n">${out || champ ? '' : 'With that win'}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  }

  // One set of games as a bracket. Teams are buttons on the main one and plain text on my saved one.
  function draw(games, seeds, champion, live) {
    const team = (g, t) => {
      const home = Math.round(100 * g.p),
        n = g.pts ? g.pts[t] : `${t === g.home ? home : 100 - home}%`,
        cls = `cup-t${g.winner === t ? ' win' : ''}${g.over && g.winner !== t ? ' lost' : ''}`,
        body = `<span class="small seed">${seeds[Z.CONF[t]].indexOf(t) + 1}</span>${PX.helmet(t)}<span class="nm">${esc(last(t))}</span><span class="num">${n}</span>`;
      return live
        ? `<button type="button" class="${cls}" data-cup="${t}" data-r="${g.round}" aria-pressed="${pick?.t === t}">${body}</button>`
        : `<div class="${cls}">${body}</div>`;
    };
    const mark = (g) => {
      // once a round's game is over, was my saved bracket right about who won it?
      const ok = live && g.over && saved ? right(g.round, g.winner) : null,
        t = ok === null ? '' : ok ? '<b class="good">✓ Had it</b>' : '<b class="bad">✗ Missed</b>',
        w =
          g.when && live
            ? `${g.when}${g.live ? `, ${esc(last(g.winner))} ${pct(Math.max(g.p, 1 - g.p))}` : ''}`
            : '';
      return t || w ? `<p class="small">${[w, t].filter(Boolean).join(' ')}</p>` : '';
    };
    const box = (g) => `<div class="cup-g">${team(g, g.away)}${team(g, g.home)}</div>${mark(g)}`;
    const rest = (c) => {
      const t = seeds[c][0],
        body = `<span class="small seed">1</span>${PX.helmet(t)}<span class="nm">${esc(last(t))}</span><span class="small dim">bye</span>`;
      return `<div class="cup-g">${live ? `<button type="button" class="cup-t" data-cup="${t}" data-r="1" aria-pressed="${pick?.t === t}">${body}</button>` : `<div class="cup-t">${body}</div>`}</div>`;
    };
    const open = (r) => (live && pick?.r === r ? panel(pick.t, live) : '');
    return `<div class="cup">${[1, 2, 3]
      .map(
        (r) =>
          `${['AFC', 'NFC']
            .map(
              (c) =>
                `<div class="${c} r${r}"><h4>${c} ${NAMES[r - 1].toLowerCase()}</h4>${r === 1 ? rest(c) : ''}${games
                  .filter((g) => g.round === r && g.conf === c)
                  .map(box)
                  .join('')}</div>`,
            )
            .join('')}${open(r)}`,
      )
      .join('')}<div class="r4"><h4>Super Bowl</h4>${games
      .filter((g) => g.round === 4)
      .map(box)
      .join(
        '',
      )}<div class="champ">${PX.helmet(champion)}<b>${esc(last(champion))}</b></div></div>${open(4)}</div>`;
  }

  function html() {
    const F = WR.F,
      { games, champion } = build(),
      end = games.at(-1),
      loser = end.winner === end.home ? end.away : end.home,
      over = games.filter((g) => g.over),
      begun = games.some((g) => g.over || g.live),
      field = [...F.bracket.seeds.AFC, ...F.bracket.seeds.NFC],
      t = S.picked && !field.includes(S.team) ? S.team : null,
      odds = t && F.teams[t].playoffs;
    if (pick && !field.includes(pick.t) && pick.t !== t) pick = null;
    const mine = saved
      ? over.length
        ? `<b>My bracket has ${over.filter((g) => right(g.round, g.winner)).length} of ${over.length} right.</b> It locked before the first playoff game, with ${the(saved.champion)} winning it all.`
        : `My bracket is saved, with ${the(saved.champion)} winning it all.${begun ? '' : ' It can still change until the first playoff game kicks off.'}`
      : F.bracket.set
        ? begun && saved === null
          ? 'My bracket wasn’t saved before the first game, so it doesn’t get a score.'
          : ''
        : 'This is the field if the favorites win from here. My bracket locks when the first playoff game kicks off, and gets scored here.';
    const path = t && odds >= 0.005 && !F.bracket.set;
    return `<p class="cup-say">${end.over ? `The ${esc(last(champion))} beat ${the(loser)} in the Super Bowl.` : `I have ${the(champion)} beating ${the(loser)} in the Super Bowl.`}</p>
  <p>${mine}${t ? ` ${path ? `The ${esc(last(t))} aren’t in it, but they still have a ${pct(odds)} chance. <button type="button" class="chip" style="display:block;margin-top:10px" data-cup="${t}" data-r="0" aria-pressed="${pick?.t === t}">See their path</button>` : `The ${esc(last(t))} ${F.bracket.set ? 'didn’t make it' : 'are out of the race'}.`}` : ''}</p>
  ${pick?.r === 0 ? panel(pick.t, games) : ''}
  <p class="small dim" style="margin-top:8px">Tap a team to see its path.${end.over ? '' : ' Percentages are for that game alone.'}</p>
  ${draw(games, F.bracket.seeds, champion, games)}
  ${
    saved && over.length
      ? WR.fold(
          'cup-saved',
          'My bracket from before the playoffs',
          `Saved ${FX.when(saved.saved_at)}`,
          draw(
            saved.games.map((g) => ({ ...g, round: KEYS.indexOf(g.round) + 1, p: g.home_prob })),
            saved.seeds,
            saved.champion,
            null,
          ),
        )
      : ''
  }
  ${end.over ? '' : '<p class="small dim">After the wild card round, the top seed plays the lowest seed left.</p><p style="margin-top:18px"><a href="#what-if">Try your own results in What if</a></p>'}`;
  }

  function show(el) {
    if (!asked) {
      asked = true;
      fetch('data/saved_bracket.json')
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
        .then((x) => {
          saved = x?.season === WR.F.season ? x : null;
          if (WR.page === 'games' && S.week === 'playoffs') show(el);
        });
    }
    const at = document.activeElement?.dataset, // live scores redraw this, so keep the keyboard's place
      was = at?.cup && at.r ? `[data-cup="${at.cup}"][data-r="${at.r}"]` : null;
    el.innerHTML = html();
    if (was) el.querySelector(was)?.focus({ preventScroll: true });
  }
  $('bracket').onclick = (e) => {
    const b = e.target.closest('[data-cup]');
    if (!b) return;
    const t = b.dataset.cup,
      r = +b.dataset.r;
    pick = pick?.t === t && pick.r === r ? null : { t, r };
    show($('bracket'));
    $('bracket').querySelector(`[data-cup="${t}"][data-r="${r}"]`)?.focus({ preventScroll: true });
    if (pick) $('cup-path')?.scrollIntoView({ block: 'nearest' });
  };
  return {
    show,
    build,
    path,
    // for the tests
    use(x) {
      saved = x;
      asked = true;
    },
  };
})();
