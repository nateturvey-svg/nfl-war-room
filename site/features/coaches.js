// Head coach and GM market: the section on Plan that says what's reported about each job and who would fit it.
// Reports come from data/boards/coach_market.json. The fits are worked out here from the site's own ratings.
self.COACHES = (() => {
  const { S, esc, last, pct, ord } = WR;
  const { table, when, and } = FX;
  const STATUS = {
    open: 'Open',
    likely: 'Change expected',
    doubt: 'In doubt',
    watch: 'Worth watching',
    stays: 'Expected to stay',
    hired: 'New hire',
    none: 'No reports',
  };
  const LOOKING = ['open', 'likely', 'doubt', 'watch']; // jobs that get suggested names
  const ORDER = Object.keys(STATUS);
  const market = () => FX.X && FX.X.coaching;
  const short = (t) => esc(last(t));
  const link = (url, text) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(text)}</a>`;
  const tag = (k) => (k === 'none' ? '<span class="small dim">No reports of a change</span>' : label(k));
  const label = (k) =>
    `<span class="tag ${{ open: 'hot', likely: 'hot', stays: 'new', hired: 'new' }[k] || ''}">${STATUS[k]}</span>`;

  // Where a team's offense or defense ranks, using the win model's ratings and weights.
  function rank(team, side) {
    const { teams, weights } = WR.F;
    const score = (t) =>
      ['pass', 'rush'].reduce((a, k) => a + weights[`${k}_${side}`] * teams[t].features[`${k}_${side}`], 0);
    const mine = score(team);
    return 1 + Object.keys(teams).filter((t) => score(t) > mine).length;
  }

  const winRate = (r) => (r[0] + r[2] / 2) / (r[0] + r[1] + r[2]);
  const SIDE = { off: 'offense', def: 'defense' };

  // Fit, from 0 to 1: how badly the team needs that side of the ball, then how good the coach's own work looks.
  // These shares are my judgment. Past seasons show no edge for any one type of hire.
  function coachFit(c, team) {
    const need = rank(team, c.side) / 32;
    const unit = c.team ? (33 - rank(c.team, c.side)) / 32 : null;
    const record = c.record ? Math.max(0, Math.min(1, (winRate(c.record) - 0.35) / 0.3)) : null;
    const work = Math.max(unit ?? 0, record ?? 0);
    const newQB = c.side === 'off' && WR.starterQB(team).chance < 0.6 ? 0.1 : 0;
    const linked = c.links?.some((l) => l[0] === team) ? 0.1 : 0;
    return (0.5 * need + 0.4 * work + newQB + linked) * c.ease;
  }

  function teamNeed(team) {
    const [off, def] = [rank(team, 'off'), rank(team, 'def')];
    const qb =
      WR.starterQB(team).chance < 0.6
        ? ' Their quarterback job is unsettled, which favors an offensive coach.'
        : '';
    return `The ${short(team)} rank ${ord(off)} on offense and ${ord(def)} on defense in my ratings.${qb}`;
  }

  function coachWhy(c) {
    const why = [];
    if (c.team)
      why.push(`The ${short(c.team)} ${SIDE[c.side]} ranks ${ord(rank(c.team, c.side))} in my ratings.`);
    else why.push(`Comes from the ${SIDE[c.side].replace('nse', 'nsive')} side.`);
    if (c.record) {
      const [w, l, t] = c.record;
      why.push(`Went ${w}-${l}${t ? `-${t}` : ''} as an NFL head coach.`);
    }
    if (c.note) why.push(c.note);
    return why;
  }

  // says so when the first name goes against what the quarterback job calls for
  const firstName = (team) => {
    const c = coachFits(team, 1)[0];
    return c && c.side === 'def' && WR.starterQB(team).chance < 0.6
      ? ` ${esc(c.name)} coaches defense, and is still my best fit${c.record ? ` with a ${c.record.slice(0, c.record[2] ? 3 : 2).join('-')} record as a head coach` : ''}.`
      : '';
  };

  const roomRank = (team) => {
    const all = Object.keys(WR.D.room.teams);
    return 1 + all.filter((t) => WR.room(t) > WR.room(team)).length;
  };
  const earlyPicks = (team) => WR.D.order.filter((o) => o.owner === team && o.round <= 3).length;

  function gmFit(g, team) {
    const tight = roomRank(team) > 20;
    return (
      (g.top ? 0.4 : 0.15) +
      (g.does.includes('cap') && tight ? 0.3 : 0) +
      (g.does.includes('scouting') ? 0.06 * Math.min(5, earlyPicks(team)) : 0) +
      (g.knows?.includes(team) ? 0.15 : 0)
    );
  }

  function gmWhy(g, team) {
    const why = [];
    const k = earlyPicks(team);
    if (g.does.includes('cap') && roomRank(team) > 20) {
      why.push(
        `The ${short(team)} rank ${ord(roomRank(team))} in cap room, and this is someone with contract experience.`,
      );
    }
    if (g.does.includes('scouting') && k) {
      why.push(
        `Has a scouting background, for a team with ${k} ${k === 1 ? 'pick' : 'picks'} in the first three rounds.`,
      );
    }
    if (g.note) why.push(g.note);
    return why;
  }

  const best = (list, fit, team, n) => [...list].sort((a, b) => fit(b, team) - fit(a, team)).slice(0, n);
  // The name this team gets when every team hires at once comes first, then the next best fits.
  const lead = (pick, rest) => [
    ...rest.filter((p) => p.name === pick),
    ...rest.filter((p) => p.name !== pick),
  ];
  const coachFits = (team, n = 3) =>
    lead(board().coach[team], best(market().coaches, coachFit, team, 99)).slice(0, n);
  const gmFits = (team, n = 3) => lead(board().gm[team], best(market().gms, gmFit, team, 99)).slice(0, n);
  const looking = (team, job) => LOOKING.includes(market().teams[team]?.[job]);

  const people = (list, why, team) =>
    `<ul>${list
      .map((p) => {
        const seen = (p.links || []).find((l) => l[0] === team);
        const linked = seen ? ` ${link(seen[1], 'Linked to this job in reports')}.` : '';
        return `<li><b>${esc(p.name)}</b>, ${esc(p.job)}. ${why(p, team)
          .map((x) => esc(x))
          .join(' ')}${linked}</li>`;
      })
      .join('')}</ul>`;

  // Someone reports tie to the job who isn't one of the best fits.
  function alsoLinked(team) {
    const fits = coachFits(team);
    const others = market().coaches.filter((c) => !fits.includes(c) && c.links?.some((l) => l[0] === team));
    return others.length
      ? `<p style="margin-top:10px"><b>Not a top fit here, but in the reports</b></p>${people(others, coachWhy, team)}`
      : '';
  }

  function reports(x) {
    if (x.hc === 'hired' || x.gm === 'hired')
      return '<p>This job has changed hands since I last read the reports.</p>';
    if (!x.news.length) return '<p>I haven’t seen a report that either job is in doubt.</p>';
    return `<ul>${x.news.map(([text, name, url, day]) => `<li>${esc(text)} <span class="small">${link(url, name)}, ${when(day)}</span></li>`).join('')}</ul>`;
  }

  function history() {
    const t = market().tests;
    if (!t) return '';
    const { kept, replaced } = t.slow;
    return `<h3 style="margin-top:22px">Does a new coach help?</h3>
      <p>Usually not by itself. Since ${t.first}, losing teams that changed coaches did about as well over the next three years as equally bad teams that didn’t. Coaches with head coaching experience did no better than first-timers.</p>
      <p style="margin-top:8px">Patience after a very bad start rarely lasts, though. Of ${kept.n} coaches who won 36% or less over their first two years and were kept, ${kept.gone_in_two} were gone within two more seasons. ${kept.playoffs} of those ${kept.n} teams made the playoffs within three years, against ${replaced.playoffs} of the ${replaced.n} that moved on right away. That’s too few teams to rule out luck.</p>`;
  }

  // Gives each team one person so that the fits add up to as much as possible: start anywhere, then trade until no trade helps.
  function assign(teams, list, fit) {
    const seats = teams.map((t, i) => list[i]);
    const free = list.slice(teams.length);
    for (let better = true; better;) {
      better = false;
      for (let i = 0; i < teams.length; i++) {
        for (let j = 0; j < free.length; j++) {
          if (fit(free[j], teams[i]) > fit(seats[i], teams[i]) + 1e-9) {
            [seats[i], free[j]] = [free[j], seats[i]];
            better = true;
          }
        }
        for (let j = i + 1; j < teams.length; j++) {
          const now = fit(seats[i], teams[i]) + fit(seats[j], teams[j]);
          if (fit(seats[j], teams[i]) + fit(seats[i], teams[j]) > now + 1e-9) {
            [seats[i], seats[j]] = [seats[j], seats[i]];
            better = true;
          }
        }
      }
    }
    return Object.fromEntries(teams.map((t, i) => [t, seats[i]?.name]));
  }

  // Every unsettled job, one name each, so the same coach isn't promised to two teams.
  function board() {
    const { teams } = market();
    const jobs = Object.keys(teams).filter((t) => looking(t, 'hc') || looking(t, 'gm'));
    jobs.sort(
      (a, b) => ORDER.indexOf(teams[a].hc) - ORDER.indexOf(teams[b].hc) || (last(a) < last(b) ? -1 : 1),
    );
    const share = (job, list, fit) =>
      assign(
        jobs.filter((t) => looking(t, job)),
        list,
        fit,
      );
    const coach = share('hc', market().coaches, coachFit);
    const gm = share('gm', market().gms, gmFit);
    return { jobs, coach, gm };
  }

  function boardTable() {
    const { teams } = market();
    const { jobs, coach, gm } = board();
    const cell = (t, job, name) => `<td>${tag(teams[t][job])}${name ? `<br>${esc(name)}` : ''}`;
    const rows = jobs.map(
      (t) =>
        `<tr class="${t === S.team ? 'mine' : ''}"><td><b>${short(t)}</b>${cell(t, 'hc', coach[t])}${cell(t, 'gm', gm[t])}</tr>`,
    );
    return `<details><summary>All ${jobs.length} teams that could be hiring</summary>
      ${table(['Team', 'Head coach, my pick', 'GM, my pick'], rows)}
      <p class="small dim" style="margin-top:8px">Each person goes to only one team, the same way free agents do on this site.</p></details>`;
  }

  const teaser = (team) => {
    const m = market();
    if (!m) return 'Who has the jobs now';
    const x = m.teams[team];
    if (looking(team, 'hc'))
      return `Coach: ${STATUS[x.hc].toLowerCase()}. Suggested: ${esc(coachFits(team, 1)[0].name)}`;
    if (looking(team, 'gm'))
      return `GM: ${STATUS[x.gm].toLowerCase()}. Suggested: ${esc(gmFits(team, 1)[0].name)}`;
    return x.hc === 'hired' ? `${esc(x.coach)} is new` : `${esc(x.coach)}: ${STATUS[x.hc].toLowerCase()}`;
  };

  function body(team) {
    const m = market();
    if (!m)
      return `<p>${FX.X === null ? 'Loading…' : 'The coach market didn’t load. Refresh to try again.'}</p>`;
    const x = m.teams[team];
    const odds = WR.D.plans.teams[team].coach;
    const both = looking(team, 'hc') && looking(team, 'gm') && x.hc !== 'watch';
    const src = (k) => link(m.sources[k][1], m.sources[k][0]);
    const chance =
      odds.name === x.coach && x.hc !== 'open'
        ? `<p style="margin-top:10px">Going only by record and years on the job, coaches like ${esc(x.coach)} are replaced ${pct(odds.p)} of the time. That number doesn’t read the news.</p>`
        : '';
    const fits =
      looking(team, 'hc') || looking(team, 'gm')
        ? `<h3 style="margin-top:22px">If they make a change</h3>
          <p class="small dim">These names are my suggestions, not reports of who will be hired.</p>
          ${looking(team, 'hc') ? `<p style="margin-top:10px"><b>Head coach.</b> ${teamNeed(team)}${firstName(team)}</p>${people(coachFits(team), coachWhy, team)}${alsoLinked(team)}` : ''}
          ${looking(team, 'gm') ? `<p style="margin-top:10px"><b>General manager</b></p>${people(gmFits(team), gmWhy, team)}` : ''}`
        : '';
    return `<p><b>Head coach:</b> ${x.coach ? esc(x.coach) : 'Nobody right now'}${x.interim ? ' (interim)' : ''} ${tag(x.hc)}</p>
      <p style="margin-top:6px"><b>General manager:</b> ${x.gm_name ? esc(x.gm_name) : 'Nobody right now'}${x.gm_name && x.gm === 'open' ? ' (interim)' : ''} ${tag(x.gm)}</p>
      ${both ? '<p style="margin-top:10px">Both jobs are unsettled, so this could be a full restart.</p>' : ''}
      <h3 style="margin-top:22px">What’s been reported</h3>${reports(x)}${chance}${fits}${history()}
      <div style="margin-top:14px">${boardTable()}</div>
      <p class="small dim" style="margin-top:10px">Reports last read ${when(m.checked)}. Job changes are checked daily in season. The first name is who’s left for this team if every unsettled team hired at once. Coaching names come from ${and([src('SI'), src('ESPN'), src('PFR')])}, and GM names from ${and([src('ESPN'), src('GM')])}. A fit weighs what the team is worst at, how good the coach’s current unit or past record is, how likely they are to be available, and whether reports link them to the job. I chose those weights by judgment, so treat the order as a starting point.</p>`;
  }

  return { teaser, body, coachFits, gmFits, board, rank, looking };
})();
