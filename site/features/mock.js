// The mock draft: every pick in order, each player taken once, with trades. MOCK.run() is also used by Be the GM.
self.MOCK = (() => {
  const { mv, need, openings, starterQB } = WR,
    { sum } = FX,
    { likes, LOOSE, drifted } = Advice;
  const NEXT = 1.18; // a pick a year away is worth about 15% less than the same pick now
  const future = (t) =>
    [1, 2, 3].map((r) => ({
      id: `${t}-n${r}`,
      future: true,
      round: r,
      from: t,
      value: mv(32 * (r - 1) + 16) / NEXT,
    }));
  const label = (x) =>
    x.future
      ? `${WR.D.season + 2} ${['first', 'second', 'third'][x.round - 1]}-round pick`
      : `pick ${x.pick}`;
  // What the team moving up adds: its own later picks closest to the gap in value, then a pick from next year.
  function price(order, up, from, to, taken = []) {
    const gap = mv(to) - mv(from),
      mine = order
        .filter((o) => o.owner === up && o.pick > from && !taken.includes(o.pick))
        .map((o) => ({ ...o, value: mv(o.pick) }));
    let best = null;
    const pool = [...mine, ...future(up)],
      sets = pool.flatMap((a, i) => [[a], ...pool.slice(i + 1).map((b) => [a, b])]);
    for (const s of sets) {
      const v = sum(s.map((x) => x.value)),
        miss = v < gap ? (gap - v) * 3 : v - gap;
      if (!best || miss + s.length * 0.02 < best.miss)
        best = { add: s, value: v, miss: miss + s.length * 0.02 };
    }
    return { gap, ...best };
  }
  function swap(order, t) {
    const at = (n) => order.find((o) => o.pick === n),
      a = at(t.to),
      b = at(t.from);
    if (!a || !b || b.owner !== t.up || a.owner !== t.down) return false;
    a.owner = t.up;
    b.owner = t.down;
    for (const x of t.add)
      if (!x.future) {
        const o = at(x.pick);
        if (o) o.owner = t.down;
      }
    return true;
  }
  /* rounds: how many to play out. seed 0 is the likeliest version, any other number a different roll of the dice.
   set: {pick: player name} chosen by the visitor. swaps: trades made by the visitor. hold: a team that never trades on its own.
   stop(pick): end the run when it returns true, for a draft where the visitor is on the clock. */
  function run({
    rounds = 1,
    seed = 0,
    set = {},
    swaps = [],
    order,
    needOf = need,
    openQB = (t) => openings(t, 'QB') > 0,
    trades = true,
    hold = null,
    stop,
  } = {}) {
    order = (order || WR.D.order).map((o) => ({ ...o }));
    const done = swaps.filter((s) => swap(order, s)),
      left = new Set(WR.D.prospects),
      byName = new Map(WR.D.prospects.map((p) => [p.name, p])),
      had = {},
      out = [],
      deals = [],
      rnd = SEASON.dice(seed * 7919 + 1),
      drift = seed ? new Map(WR.D.prospects.map((p) => [p, drifted(rnd)])) : null,
      moved = new Set(done.flatMap((s) => [s.up, s.down])),
      reserved = new Set(Object.values(set));
    const fits = (o, x) => x.pos !== 'QB' || (openQB(o.owner) && !had[o.owner + 'QB']);
    const board = (o) =>
      [...left]
        .filter((x) => fits(o, x) && (!reserved.has(x.name) || set[o.pick] === x.name))
        .slice(0, 70)
        .map((x) => [x, likes(o, x, needOf, had, drift)])
        .sort((a, b) => b[1] - a[1]);
    const choose = (L) => {
      if (!seed) return L[0];
      const T = L.slice(0, 8).map(([x, v]) => [x, v ** LOOSE]);
      let r = rnd() * sum(T.map((x) => x[1]));
      return T.find((x) => (r -= x[1]) <= 0) || T[0];
    };
    for (const o of order) {
      if (o.round > rounds) break;
      if (stop && stop(o, out, left)) return { picks: out, deals, order, left: [...left], at: o };
      let deal = null;
      if (
        trades &&
        seed &&
        o.round === 1 &&
        !set[o.pick] &&
        o.owner !== hold &&
        !moved.has(o.owner) &&
        deals.length < 4
      ) {
        const mine = board(o)[0]?.[0];
        for (const b of order.filter(
          (b) =>
            b.round === 1 &&
            b.pick > o.pick + 1 &&
            b.pick <= o.pick + 14 &&
            b.owner !== o.owner &&
            b.owner !== hold &&
            !moved.has(b.owner) &&
            !set[b.pick],
        )) {
          const want = board({ ...b, pick: o.pick })[0]?.[0];
          if (!want || want === mine || want.rank > o.pick + 4) continue;
          const rival = order.some(
            (z) => z.pick > o.pick && z.pick < b.pick && z.owner !== b.owner && board(z)[0]?.[0] === want,
          );
          const qb = want.pos === 'QB' && starterQB(b.owner).chance < 0.45;
          if (!(qb && rival) && !(seed && rnd() < (rival ? 0.09 : 0.02))) continue;
          const p = price(order, b.owner, b.pick, o.pick);
          deal = { up: b.owner, down: o.owner, from: b.pick, to: o.pick, add: p.add, name: want.name };
          break;
        }
      }
      if (deal && swap(order, deal)) {
        deals.push(deal);
        moved.add(deal.up);
        moved.add(deal.down);
      } else deal = null;
      const picked =
        set[o.pick] && left.has(byName.get(set[o.pick]))
          ? byName.get(set[o.pick])
          : deal
            ? byName.get(deal.name)
            : choose(board(o))?.[0];
      if (!picked) continue;
      left.delete(picked);
      had[o.owner + picked.pos] = 1;
      out.push({
        pick: o.pick,
        round: o.round,
        team: o.owner,
        from: o.from,
        player: picked,
        mine: !!set[o.pick],
        deal,
      });
    }
    return { picks: out, deals: [...done, ...deals], order, left: [...left] };
  }
  return { run, price, label, future, swap };
})();
{
  const { S, $, esc, ord, dt, ranked, opts } = WR,
    { short, mine, keep, and } = FX;
  let open = null,
    offer = null;
  // where the pick order comes from (order_basis in scout/build.py); the league's own order needs no note
  const ORDER = {
    today:
      ' The order is the one if the season ended today. Between equal records, the team with the easier schedule picks first.',
    forecast: ' It’s early, so the order comes from my forecast of the final standings.',
  };
  const list = (a) => and(a.map((x) => (x.future ? `a ${MOCK.label(x)}` : MOCK.label(x))));
  function draw(el) {
    const M = mine().mock,
      T = S.team,
      r = MOCK.run({ seed: M.seed, set: M.set, swaps: M.swaps }),
      me = r.picks.filter((p) => p.team === T),
      changed = Object.keys(M.set).length + M.swaps.length;
    const dealAt = (p) => r.deals.filter((d) => d.to === p.pick);
    const why = (p) => {
      const n = ranked(p.team).indexOf(p.player.pos) + 1;
      return n === 1
        ? 'Biggest need'
        : n && n <= 5
          ? `${ord(n)} biggest need`
          : p.player.pos === 'QB'
            ? 'Quarterback of the future'
            : 'Best player left';
    };
    const editor = (p) => {
      const taken = new Set(r.picks.filter((x) => x.pick < p.pick).map((x) => x.player.name)),
        L = WR.D.prospects.filter((x) => !taken.has(x.name)).slice(0, 25),
        others = r.order.filter((o) => o.round === 1 && o.owner !== p.team),
        t = others.find((o) => o.pick === offer) || others.find((o) => o.pick > p.pick) || others.at(-1);
      const hi = Math.min(p.pick, t.pick),
        lo = Math.max(p.pick, t.pick),
        up = hi === p.pick ? t.owner : p.team,
        down = hi === p.pick ? p.team : t.owner,
        c = MOCK.price(r.order, up, lo, hi);
      return `<div class="mk-edit"><label class="small">Take someone else<br><select data-take="${p.pick}">${L.map((x) => `<option value="${esc(x.name)}"${x === p.player ? ' selected' : ''}>${ord(x.rank)}. ${esc(x.name)}, ${dt(x.pos)}</option>`).join('')}</select></label>
    <div><label class="small">Or trade this pick for<br><select data-offer>${others.map((o) => `<option value="${o.pick}"${o === t ? ' selected' : ''}>Pick ${o.pick}, ${short(o.owner)}</option>`).join('')}</select></label><p class="small" style="margin:6px 4px">The ${short(up)} move up to ${hi} and add ${list(c.add)}.</p><button class="chip go" data-deal='${esc(JSON.stringify({ up, down, from: lo, to: hi, add: c.add.map(({ pick, future, round, from, value }) => ({ pick, future, round, from, value })) }))}'>Make the trade</button></div></div>`;
    };
    const needs = (t) =>
      ranked(t)
        .slice(0, 3)
        .map((p) => dt(p))
        .join(', ');
    el.innerHTML = `<p>${!M.seed && !changed ? 'My likeliest first round, and the one every team’s plan uses.' : 'Your version. The plans still use the likeliest one.'} Change any pick or trade it, and everything after it follows.${ORDER[WR.D.order_basis] || ''}</p>
  <div class="row" style="margin:12px 0"><button class="chip" data-do="likely" aria-pressed="${!M.seed}">Likeliest version</button><button class="chip" data-do="shuffle">Shuffle</button>${changed ? `<button class="chip" data-do="clear">Undo my ${changed} ${changed === 1 ? 'change' : 'changes'}</button>` : ''}</div>
  <p style="margin-bottom:14px"><b>${short(T)}:</b> ${me.length ? me.map((p) => `${esc(p.player.name)} at ${p.pick}`).join(', ') : 'no first-round pick'}.</p>
  <div class="mk">${r.picks
    .map(
      (p) =>
        `<div class="mk-row${p.team === T ? ' mine' : ''}"><span class="num">${p.pick}</span>${PX.helmet(p.team)}<div class="mk-t"><strong>${short(p.team)}</strong><span class="small dim needs3">Needs ${needs(p.team)}</span>${p.from !== p.team && !dealAt(p).length ? `<span class="small dim">from ${short(p.from)}</span>` : ''}</div><div><strong>${esc(p.player.name)}</strong> <span class="tag">${dt(p.player.pos)}</span>${p.mine ? ' <span class="tag new">Your choice</span>' : ''}<div class="small dim">${esc(p.player.school)}. ${ord(p.player.rank)} on the boards. ${why(p)}.</div>${dealAt(
          p,
        )
          .map(
            (d) =>
              `<div class="small"><span class="tag">Trade</span> The ${short(d.up)} move up from ${d.from} and send ${list(d.add)} to the ${short(d.down)}.${M.swaps.some((s) => s.to === d.to && s.up === d.up) ? ` <button class="link" data-undo="${d.to}">Undo</button>` : ''}</div>`,
          )
          .join(
            '',
          )}</div><button class="chip" data-open="${p.pick}" aria-expanded="${open === p.pick}">${open === p.pick ? 'Close' : 'Change'}</button>${open === p.pick ? editor(p) : ''}</div>`,
    )
    .join('')}</div>
  <p class="small dim" style="margin-top:14px">Teams weigh the consensus boards first, then their needs. Top quarterbacks go earlier than they rank, because since 2010 one has gone first every time the pre-draft top 10 included a quarterback. Trade prices follow what teams have paid for picks since 2006. The likeliest version has no trades, because any one of them is a long shot. Shuffle moves the boards around and lets teams trade. Even good mocks get most first-round picks wrong.</p>`;
  }
  // It fills a closed section on the Draft page. Old #mock links open it.
  WR.after(() => {
    if (WR.page === 'draft') draw($('mock-out'));
  });
  const el = $('mock-out'),
    again = (at) => {
      keep();
      WR.draw();
      at && el.querySelector(at)?.focus({ preventScroll: true });
    };
  el.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset,
      M = mine().mock;
    if (d.open) {
      open = open === +d.open ? null : +d.open;
      offer = null;
      return again(`[data-open="${d.open}"]`);
    }
    if (d.do === 'likely') M.seed = 0;
    if (d.do === 'shuffle') M.seed = 1 + Math.floor(Math.random() * 1e6);
    if (d.do === 'clear') {
      M.set = {};
      M.swaps = [];
    }
    if (d.deal) {
      const t = JSON.parse(d.deal);
      M.swaps.push(t);
      for (const k of [t.from, t.to]) delete M.set[k];
      open = null;
    }
    if (d.undo) M.swaps = M.swaps.filter((s) => s.to !== +d.undo);
    again(d.do ? `[data-do="${d.do}"]` : null);
  };
  el.onchange = (e) => {
    const d = e.target.dataset,
      M = mine().mock;
    if (d.take) {
      for (const k in M.set) if (M.set[k] === e.target.value) delete M.set[k];
      M.set[d.take] = e.target.value;
      open = null;
      again(`[data-open="${d.take}"]`);
    } else if ('offer' in d) {
      offer = +e.target.value;
      again('[data-offer]');
    }
  };
}
