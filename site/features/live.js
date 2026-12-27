// Live game day, inside This week: win chances that follow the score, and what they do to your team's season.
// Scores come from ESPN's free scoreboard, read by the visitor's own browser. If it's out of reach, the page stays as it was before kickoff.
// The win chance comes from backtests/live_model.py. Betting lines in the feed are never read.
self.LIVE = (() => {
  const FEED = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard',
    CODES = { WSH: 'WAS', LAR: 'LA' }, // ESPN's team code -> ours
    PLAYS = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=',
    EVERY = 30e3, // while a game is on
    OTHERS = 180e3, // between looks at the injuries in games that aren't your team's, to save the visitor's data
    IDLE = 600e3, // while waiting for one
    SIMS = 4000,
    logit = (p) => Math.log(p / (1 - p)),
    sig = (x) => 1 / (1 + Math.exp(-x)),
    code = (t) => CODES[t] || t,
    et = (d) => new Date(d).toLocaleDateString('sv-SE', { timeZone: 'America/New_York' });

  // ---- the feed ----
  function read(e) {
    const c = e.competitions[0],
      s = c.status || e.status,
      at = c.situation || {},
      side = Object.fromEntries(c.competitors.map((x) => [x.homeAway, x])),
      home = code(side.home.team.abbreviation),
      away = code(side.away.team.abbreviation),
      who = (id) =>
        id == null ? null : id === side.home.team.id ? 'home' : id === side.away.team.id ? 'away' : null,
      q = s.period,
      clock = Math.max(0, s.clock || 0),
      g = {
        id: e.id,
        home,
        away,
        date: et(e.date),
        kick: +new Date(e.date),
        state: s.type.completed ? 'post' : s.type.state === 'in' ? 'in' : 'pre',
        hs: +side.home.score || 0,
        as: +side.away.score || 0,
        q,
        clock,
        half: s.type.name === 'STATUS_HALFTIME',
        said: s.type.shortDetail || '',
        left: q > 4 ? clock : (4 - q) * 900 + clock,
        halfLeft: q > 4 ? clock : (q % 2) * 900 + clock,
        timeouts: { home: at.homeTimeouts ?? 3, away: at.awayTimeouts ?? 3 },
        // right after a kickoff nobody is listed with the ball yet, but the play belongs to the team that returned it
        ball: who(at.possession ?? (at.lastPlay?.type?.text === 'Kickoff' ? at.lastPlay.team?.id : null)),
        play: at.lastPlay?.id,
        scored: /^(Passing Touchdown|Rushing Touchdown|Field Goal Good)$/.test(at.lastPlay?.type?.text),
      };
    // "NYJ 35" with the Jets on offense is 65 yards to go; with anyone else, 35.
    const m = /^([A-Z]+) (\d+)$/.exec(at.possessionText || ''),
      down = at.down >= 1 && at.down <= 4;
    if (g.ball && down && (m || at.possessionText === '50')) {
      g.down = at.down;
      g.togo = at.distance;
      g.yards = !m ? 50 : code(m[1]) === g[g.ball] ? 100 - m[2] : +m[2];
      g.spot = m ? `${code(m[1])} ${m[2]}` : 'the 50';
    } else {
      // No spot means a kickoff is next. The feed gives the ball to the team kicking, on its own 35, or names who just scored.
      const by = /^(Passing Touchdown|Rushing Touchdown|Field Goal Good|Extra Point Good)$/.test(
          at.lastPlay?.type?.text,
        )
          ? who(at.lastPlay.team?.id)
          : null,
        kicks = g.ball && at.yardLine === (g.ball === 'home' ? 35 : 65) ? g.ball : by;
      g.gets = !kicks || g.half ? null : kicks === 'home' ? 'away' : 'home';
      g.ball = null;
    }
    return g;
  }

  // The feed can name a score before adding the points, or add the points before naming the play. For those few
  // seconds the two disagree, so the last number that made sense stays up.
  function lagging(was, g) {
    if (!was || g.state !== 'in' || was.state !== 'in') return false;
    const same = was.hs === g.hs && was.as === g.as;
    return same ? g.scored && was.play !== g.play : !!g.ball && was.play === g.play;
  }

  // ---- the win chance ----
  const leaf = (t, x) => {
    let n = t[0];
    while (n.length > 1) n = t[x[n[0]] <= n[1] ? n[2] : n[3]];
    return n[0];
  };
  const run = (M, x) => sig(M.trees.reduce((s, t) => s + leaf(t, x), M.base));
  // The home team's chance, given its chance before kickoff.
  function chance(M, g, before) {
    const lead = g.hs - g.as;
    if (g.state === 'post') return lead > 0 ? 1 : lead < 0 ? 0 : 0.5;
    if (g.state !== 'in') return before;
    const pre = logit(before);
    const from = (ball, down, togo, yards) => {
      const s = ball === 'home' ? 1 : -1,
        other = ball === 'home' ? 'away' : 'home';
      let p;
      if (g.q > 4) {
        const [a, b, c, d] = M.overtime;
        p = sig(a * pre * s + b * lead * s + (c * (50 - yards)) / 50 + d);
      } else {
        const margin = lead * s,
          kill = 42 * (4 - down) - 38 * g.timeouts[other]; // seconds the offense can burn by kneeling
        if (margin > 0 && g.ball && g.left <= Math.max(0, kill)) return s > 0 ? M.kneel : 1 - M.kneel;
        const row = [
          margin,
          g.left,
          pre * s,
          yards,
          down,
          togo,
          g.timeouts[ball],
          g.timeouts[other],
          margin / Math.sqrt(g.left / 3600 + 0.0005),
          g.halfLeft,
        ];
        // averaged over nearby pregame chances, so a small change before kickoff makes a small change here
        p =
          M.steps.reduce((n, d) => {
            const x = row.slice();
            x[2] += d;
            return n + run(M, x);
          }, 0) / M.steps.length;
      }
      return s > 0 ? p : 1 - p;
    };
    // Before a kickoff, the receiving team is about to have it. If that isn't known, as at halftime, split the difference.
    if (!g.ball && g.gets) return from(g.gets, 1, 10, M.kickoff);
    if (!g.ball) return (from('home', 1, 10, M.kickoff) + from('away', 1, 10, M.kickoff)) / 2;
    return from(g.ball, g.down, g.togo, g.yards);
  }

  // ---- injuries during the game ----
  // The play descriptions name who was hurt. A player counts as out until he's announced back or shows up in a later play.
  // A new quarterback counts once he has thrown, everyone else after missing ten minutes of game time, since most come
  // back sooner. The size of each move is the pregame model's own weight: see backtests/live_injuries.py.
  const WAIT = 600,
    BOOK = { ...CODES, ARZ: 'ARI', BLT: 'BAL', CLV: 'CLE', HST: 'HOU', JAC: 'JAX', SL: 'LA' }, // codes used inside descriptions
    NAME = "([A-Z]{2,3})-(?:\\d+-)?([A-Z][A-Za-z]{0,3}\\.\\s?[A-Z][A-Za-z'-]+)",
    parts = (n) => {
      const at = n.slice(0, 4).includes('.') ? n.indexOf('.') : n.indexOf(' ');
      return [
        n.slice(0, at).toLowerCase(),
        n
          .slice(at + 1)
          .toLowerCase()
          .replace(/\b(jr|sr|ii|iii|iv)\b/g, '')
          .replace(/[^a-z]/g, ''),
      ];
    },
    same = (short, full) => {
      const a = parts(short),
        b = parts(full);
      return a[1] === b[1] && b[0].replace(/[^a-z]/g, '').startsWith(a[0]);
    };
  // seconds of game time gone by at a play
  const played = (x) => {
    const [m, s] = (x.clock?.displayValue || '15:00').split(':');
    return x.period?.number * 900 - 60 * m - s || 0;
  };
  // game: ESPN's page for one game. p: the forecast. teams, weights: from forecast.json. Returns what changed since kickoff.
  function injuries(game, p, teams, weights) {
    const plays = [...(game.drives?.previous || []), game.drives?.current].flatMap((d) => d?.plays || []),
      ids = new Map(game.header.competitions[0].competitors.map((c) => [c.team.id, c.homeAway])),
      sideOf = (c) => ['home', 'away'].find((s) => p[s] === (BOOK[c] || c)),
      qb = { home: p.home_qb, away: p.away_qb },
      out = new Map(),
      seen = new Set();
    for (const x of plays) {
      if (seen.has(x.id)) continue; // the current drive is listed twice at times
      seen.add(x.id);
      const text = x.text || '',
        said = text.split('was injured')[0];
      for (const [k, o] of out)
        if (new RegExp(`(?:^|[^A-Za-z])${o.said.replace(/[.\\]/g, '\\$&')}(?:[^A-Za-z]|$)`).test(said))
          out.delete(k);
      const side = ids.get(x.start?.team?.id),
        threw =
          /(?:^|\) |\. )(?:\d+-)?([A-Z][A-Za-z]{0,3}\.\s?[A-Z][A-Za-z'-]+)(?: (?:Jr|Sr|II|III|IV)\.?)? (?:pass|sacked|scrambles|spiked)\b/.exec(
            text,
          );
      if (side && threw) {
        const now = Object.keys(teams[p[side]].qbs).find((n) => same(threw[1], n)); // so trick plays don't count
        if (now) qb[side] = now;
      }
      for (const [, c, n] of text.matchAll(
        RegExp(NAME + '(?: (?:Jr|Sr|II|III|IV)\\b\\.?)? was injured', 'g'),
      )) {
        const s = sideOf(c),
          r = s && teams[p[s]].regulars.find((r) => r.on_team && same(n, r.name)),
          q = s && !r && Object.keys(teams[p[s]].qbs).find((q) => same(n, q));
        if (r || q)
          out.set(s + (r?.name || q), {
            said: n,
            at: played(x),
            side: s,
            name: r?.name || q,
            pos: r?.pos || 'QB',
            off: r?.off || 0,
            def: r?.def || 0,
          });
      }
      for (const [, c, n] of text.matchAll(RegExp(NAME + ' has returned', 'g'))) {
        const s = sideOf(c);
        for (const [k, o] of out) if (o.side === s && o.said === n) out.delete(k);
      }
    }
    const end = plays.length ? played(plays.at(-1)) : 0;
    let push = 0;
    for (const [s, sign] of [
      ['home', 1],
      ['away', -1],
    ]) {
      const T = teams[p[s]],
        sum = (L, k) => L.reduce((n, r) => n + (k === 'off' && r.pos === 'QB' ? 0 : r[k]), 0),
        gone = [...out.values()].filter((o) => o.side === s && end - o.at >= WAIT);
      for (const k of ['off', 'def'])
        push -= (sign * weights['avail_' + k] * sum(gone, k)) / (sum(T.regulars, k) || 1);
      if (qb[s] !== p[s + '_qb'] && p.lineup)
        push += sign * weights.qb_change * (T.qbs[qb[s]] - p.lineup[s].qb);
    }
    return { push, qb, out: [...out.values()] };
  }
  const shift = (chance, push) => sig(logit(chance) + push);
  if (!self.WR) return { read, lagging, chance, run, injuries, shift };

  // ---- the page ----
  const { S, esc, pct, last } = WR,
    v = /\?v=\d+/.exec(String(document.currentScript?.src || ''))?.[0] || '';
  let M = null,
    saved = null, // each game's last forecast from before its kickoff, the one that gets scored
    now = new Map(), // game id -> what the feed says, for games the site's numbers don't include yet
    started = -1,
    seen = 0,
    failed = false,
    timer = 0,
    busy = false,
    odds = null,
    base = null,
    asked = {};
  const hurt = new Map(); // game id -> { at, ...injuries() }
  const before = (p) => saved?.[p.game_id] ?? p.home_prob;
  const waiting = () => {
    // games the forecast still treats as unplayed that have kicked off, or will today
    const today = et(Date.now()),
      open = new Set((FX.X?.games || []).filter((g) => g.hs == null).map((g) => g.id));
    return WR.F.predictions.filter((p) => open.has(p.game_id) && p.date <= today);
  };

  // Playing out the season takes about a second, so it happens in the background where the browser allows it.
  let worker,
    serial = 0;
  const jobs = new Map();
  function playOut(job) {
    return new Promise((ok) => {
      const id = ++serial,
        here = () => setTimeout(() => ok(SEASON.outlook({ ...job, sims: 1000 })));
      if (worker === undefined)
        try {
          worker = new Worker('features/live-worker.js' + v);
          worker.onmessage = (e) => {
            jobs.get(e.data.id)?.ok(e.data.odds);
            jobs.delete(e.data.id);
          };
          worker.onerror = () => {
            worker = null;
            for (const j of jobs.values()) j.here();
            jobs.clear();
          };
        } catch {
          worker = null;
        }
      if (!worker) return here();
      jobs.set(id, { ok, here });
      worker.postMessage({ id, job });
    });
  }
  function job(live) {
    const G = FX.X.games,
      res = (g) => [g.home, g.away, g.hs > g.as ? 1 : g.hs < g.as ? 0 : 0.5],
      P = new Map(WR.F.predictions.map((p) => [p.game_id, p])),
      first = WR.D.order.filter((o) => o.round === 1),
      j = {
        fixed: G.filter((g) => g.type === 'REG' && g.hs != null).map(res),
        todo: [],
        settled: {},
        cup: {},
        model: WR.F.sim,
        sims: SIMS,
        owner: Object.fromEntries(first.map((o) => [o.from, o.owner])),
        either: FX.X.either.filter((e) => e.round === 1),
      };
    for (const g of G) {
      const x = live && now.get(g.id),
        p = P.get(g.id);
      if (g.type === 'REG') {
        if (g.hs == null && p)
          j.todo.push(
            x
              ? [g.home, g.away, x.p, x.state === 'post' ? 0 : Math.sqrt(Math.min(1, x.left / 3600))]
              : [g.home, g.away, before(p)],
          );
      } else if (g.hs != null) j.settled[[g.home, g.away].sort().join('-')] = g.hs > g.as ? g.home : g.away;
      else if (x) j.cup[g.home + '-' + g.away] = x.p;
    }
    return j;
  }
  async function replay() {
    const key = [...now].map(([id, x]) => id + x.state + Math.round(200 * x.p)).join();
    if (!now.size || asked.key === key) return;
    asked.key = key;
    const mine = (asked.n = (asked.n || 0) + 1);
    if (base?.F !== WR.F) base = { F: WR.F, odds: await playOut(job(false)) };
    const o = await playOut(job(true));
    if (mine === asked.n) odds = o;
  }

  async function tick() {
    timer = 0;
    if (busy || WR.page !== 'games' || document.hidden || !WR.F?.sim || !FX.X) return;
    const G = waiting();
    if (!G.length) return;
    busy = true;
    let wait = IDLE;
    try {
      M ??= await get('data/live_model.json');
      const all = (await get(FEED)).events.map(read);
      // the saved picks can still change until kickoff, so read them again whenever a game starts
      const begun = all.filter((g) => g.state !== 'pre').length;
      if (begun !== started) {
        saved = await get('data/saved_picks.json').catch(() => saved);
        started = begun;
        base = null;
        asked.key = null;
      }
      const next = new Map(),
        find = (p) =>
          all.find(
            (x) =>
              x.home === p.home &&
              x.away === p.away &&
              Math.abs(new Date(x.date) - new Date(p.date)) < 3 * 864e5,
          );
      await Promise.all(G.map((p) => find(p) && look(p, find(p))));
      for (const p of G) {
        const g = find(p);
        if (!g) continue;
        if (g.state === 'pre') wait = Math.min(wait, Math.max(EVERY, g.kick - Date.now()));
        else {
          const was = now.get(p.game_id);
          next.set(
            p.game_id,
            lagging(was, g)
              ? was
              : {
                  ...g,
                  p: chance(M, g, shift(before(p), hurt.get(p.game_id)?.push || 0)),
                  healthy: chance(M, g, before(p)),
                },
          );
        }
        if (g.state === 'in') wait = EVERY;
      }
      now = next;
      seen = Date.now();
      failed = false;
      show();
      await replay();
    } catch {
      failed = true;
      wait = Math.min(wait, 120e3);
    }
    busy = false;
    show();
    timer = setTimeout(tick, wait);
    timer?.unref?.(); // for the tests, which run outside a browser
  }
  // Your team's game every time, the others every few minutes. One that doesn't load keeps what it had.
  async function look(p, g) {
    const old = hurt.get(p.game_id);
    if (g.state !== 'in' || (old && ![p.home, p.away].includes(S.team) && Date.now() - old.at < OTHERS))
      return;
    try {
      const x = injuries(await get(PLAYS + g.id), p, WR.F.teams, WR.F.weights);
      hurt.set(p.game_id, { at: Date.now(), ...x });
    } catch {}
  }
  function show() {
    // not while someone is using a menu or a box in the list
    if (
      WR.page === 'games' &&
      (now.size || failed) &&
      !document.activeElement?.closest?.('#games select, #games input')
    )
      WR.redrawGames();
  }
  const wake = () => {
    if (!timer) tick();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    clearTimeout(timer);
    tick();
  });
  WR.after(wake);

  // How it did on past seasons, on the track record page.
  const get = (u) =>
    fetch(u).then((r) => {
      if (!r.ok) throw Error(r.status);
      return r.json();
    });
  async function tested() {
    const el = WR.page === 'record' && WR.$('live-tests');
    if (!el) return;
    try {
      M ??= await get('data/live_model.json');
    } catch {
      return;
    }
    const T = M.tested,
      n = (x) => pct(x);
    el.innerHTML = WR.fold(
      'r-live',
      'Live win chances',
      'Checked at four points in each game',
      `<p style="margin:8px 0 12px">I replayed ${T.games.toLocaleString()} games since ${T.seasons[0]}, each with a model trained only on earlier seasons. This is how often each way of picking was right.</p>
  <div class="scroll"><table><thead><tr><th>When<th class="n">Live model<th class="n">Team ahead<th class="n">Pick before kickoff</tr></thead><tbody>${T.moments.map((m) => `<tr><td>${m.when}<td class="n">${n(m.live)}<td class="n">${n(m.leader)}<td class="n">${n(m.before)}</tr>`).join('')}</tbody></table></div>
  <p style="margin-top:10px">Early on, it beats going with whoever is ahead. From halftime the two are about even, and the small gaps could be luck. What it adds then is how safe the lead is. When it said about ${n(T.calibration.at(-1).said)}, teams won ${n(T.calibration.at(-1).happened)}. When it said about ${n(T.calibration.at(-2).said)}, they won ${n(T.calibration.at(-2).happened)}, so it runs a little too sure of big leads.</p>${
    M.injuries
      ? `<p style="margin-top:10px"><b>Injuries during games.</b> I replayed ${M.injuries.all.games.toLocaleString()} games since 2018 with players taken out as they got hurt. The win chances came out about as accurate either way. A new quarterback moves the number by about ${Math.round(M.injuries.moved.new_quarterback)} points on average, and other injuries by less than 1.</p>`
      : ''
  }`,
    );
  }
  WR.after(tested);

  const QUARTER = ['', '1st', '2nd', '3rd', '4th'],
    clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  // Who is out since kickoff, and what it did to the win chance.
  function news(g, h, p) {
    const lines = [];
    for (const s of ['away', 'home']) {
      const was = p[s + '_qb'],
        gone = h.out.filter((o) => o.side === s && Math.max(o.off, o.def) >= 0.3 && o.name !== was);
      if (h.qb[s] !== was) lines.push(`${h.qb[s]} is in for ${was}.`);
      else if (h.out.some((o) => o.side === s && o.name === was)) lines.push(`${was} is hurt.`);
      if (gone.length)
        lines.push(`${last(p[s])} hurt: ${gone.map((o) => `${o.name} (${o.pos})`).join(', ')}.`);
    }
    const d = Math.round(100 * (g.p - g.healthy));
    if (lines.length && d)
      lines.push(
        `That’s worth ${Math.abs(d)} ${Math.abs(d) === 1 ? 'point' : 'points'} to the ${last(d > 0 ? p.home : p.away)}.`,
      );
    return lines.join(' ');
  }
  // One game as the page needs it, or nothing if it hasn't started.
  // `was` is the home team's saved chance from before kickoff, or null if none was saved in time to count.
  function game(id) {
    const g = now.get(id);
    if (!g) return null;
    const over = g.state === 'post',
      when = over
        ? 'Final'
        : g.half
          ? 'Halftime'
          : g.q > 4
            ? `Overtime, ${clock(g.clock)} left`
            : `${QUARTER[g.q]} quarter, ${clock(g.clock)} left`,
      ball =
        g.ball && !over && !g.half
          ? `${last(g[g.ball])} ball, ${QUARTER[g.down]} and ${g.yards <= g.togo ? 'goal' : g.togo} at ${g.spot.replace(' ', '\u00a0')}`
          : '';
    const h = over ? null : hurt.get(id);
    return {
      qb: h?.qb || {},
      hurt: h
        ? news(
            g,
            h,
            WR.F.predictions.find((p) => p.game_id === id),
          )
        : '',
      p: over ? g.p : Math.min(0.99, Math.max(0.01, g.p)),
      over,
      was: saved ? (saved[id] ?? null) : undefined,
      when,
      ball,
      home: g.hs,
      away: g.as,
    };
  }
  const CHANCE = { playoffs: 'Playoffs', division: 'Division', seed1: 'Top seed', champion: 'Super Bowl' };
  function panel() {
    if (
      failed &&
      !now.size &&
      waiting().some((p) => new Date(`${p.date}T${p.time || '13:00'}-05:00`) < Date.now())
    )
      return `<div class="rooting live"><p class="small dim">Live scores didn’t load, so these are the numbers from before kickoff.</p></div>`;
    if (!now.size || !odds || !base) return '';
    const t = S.picked ? S.team : null,
      a = base.odds,
      b = odds,
      on = [...now.values()].some((g) => g.state === 'in'),
      open = (x) => x > 0.005 && x < 0.995,
      row = (l, x, y, good) =>
        `<div><dt>${l}</dt><dd>${x === y ? '' : `<span class="dim">${x}</span> → `}<b class="${x === y || good == null ? '' : good ? 'good' : 'bad'}">${y}</b></dd></div>`;
    let tiles = '';
    if (t) {
      const alive = ['playoffs', 'division', 'seed1', 'champion'].filter(
        (k) => open(a[t][k]) || open(b[t][k]),
      );
      tiles = alive
        .slice(0, 3)
        .map((k) => row(CHANCE[k], pct(a[t][k]), pct(b[t][k]), b[t][k] > a[t][k]))
        .join('');
      // once a team is out, its season is about the draft
      if (a[t].playoffs < 0.05 && b[t].playoffs < 0.05)
        tiles += b[t].picks
          .map((x, i) =>
            row(
              b[t].picks.length > 1
                ? `${['First', 'Second', 'Third', 'Fourth'][i] || 'Next'} pick`
                : 'First-round pick',
              a[t].picks[i].toFixed(1),
              x.toFixed(1),
            ),
          )
          .join('');
    }
    const movers = SEASON.TEAMS.filter((x) => x !== t)
      .map((x) => [x, Math.round(100 * b[x].playoffs) - Math.round(100 * a[x].playoffs)])
      .filter((x) => Math.abs(x[1]) >= 5)
      .sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]))
      .slice(0, 4);
    if (!tiles && !movers.length) return '';
    const draft = /pick<\/dt>/.test(tiles);
    return `<div class="rooting live"><h3>${on ? 'Right now' : 'What the scores did'}</h3>
  <p>${tiles ? `The ${esc(last(t))}’ season before these games, and with the scores ${on ? 'right now' : 'in'}.` : 'Playoff odds with the scores so far.'}</p>
  ${tiles ? `<dl class="moves">${tiles}</dl>` : ''}
  ${draft ? '<p class="small dim">Average spot in the first round. Lower is earlier.</p>' : ''}
  ${movers.length ? `<p><b>${tiles ? 'Playoff odds elsewhere' : 'Biggest moves'}:</b> ${movers.map(([x, d]) => `${esc(last(x))} ${d > 0 ? 'up' : 'down'} ${Math.abs(d)}`).join(', ')}.</p>` : ''}
  <p class="small dim">${failed ? 'Scores stopped loading. Last update' : 'Scores as of'} ${new Date(seen).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' })} ET.</p></div>`;
  }
  return {
    read,
    lagging,
    injuries,
    shift,
    chance,
    run,
    game,
    odds: (t) => (now.size && odds ? odds[t] : null),
    panel,
    get on() {
      return now.size > 0;
    },
  };
})();
