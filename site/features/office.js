// The sums behind Be the GM: cap room, trade value and how each move changes a position's need. No page code in here.
self.OFFICE = (() => {
  const { need, room, real, SLOTS, starterQB, mv, cl } = WR,
    { sum } = FX;
  const KIND = {
    ED: 'EDGE',
    LT: 'OL',
    LG: 'OL',
    C: 'OL',
    RG: 'OL',
    RT: 'OL',
    G: 'OL',
    T: 'OL',
    DT: 'IDL',
    NT: 'IDL',
    FS: 'S',
    SS: 'S',
    HB: 'RB',
    ILB: 'LB',
    OLB: 'LB',
    FB: 'RB',
  };
  const fresh = () => ({ cut: [], resign: [], tag: null, sign: [], trades: [], draft: {} });
  const FIRST = 0.5; // a new deal's first-year cap hit is about half its yearly price, the same rule the free agent page uses
  const rookieImpact = (k, pos) => cl(105.5 - 14.2 * Math.log(k) - (pos === 'QB' ? 22 : 0), 12, 90); // average first-year grade by pick, 1,709 rookies since 2018
  let cards, cardsOf;
  function card(id) {
    if (cardsOf !== WR.D) {
      cards = new Map();
      for (const t in WR.D.teams)
        for (const p of WR.D.positions) for (const x of WR.D.teams[t][p].players) cards.set(x.id, x);
      for (const x of WR.D.free_agents) cards.set(x.id, x);
      cardsOf = WR.D;
    }
    return cards.get(id);
  }
  // Everyone a team has signed for next season.
  const roster = (t) =>
    (FX.X.contracts[t] || []).map(([id, name, pos, cap, dead, left]) => {
      const c = card(id);
      return {
        id,
        name,
        team: t,
        pos: c?.pos || KIND[pos] || pos,
        cap,
        dead,
        left,
        age: c?.age,
        end: c?.end,
        impact: c?.impact ?? null,
        worth: c?.real ?? null,
        share: c?.share ?? 0,
      };
    });
  // Trade value on the pick scale, where the first pick is 1. Set by hand from past deals, so it is rough: age and pay, plus a cheap contract.
  const AGE = [
    [26, 2.6],
    [27, 2],
    [28, 1.5],
    [29, 1.2],
    [30, 1],
    [31, 0.7],
    [32, 0.5],
    [99, 0.3],
  ];
  function value(p) {
    if (!p.worth || p.worth < 1.5) return 0.003;
    const a = AGE.find((x) => Math.floor((p.age || 28) - 0.7) <= x[0])[1],
      pay = p.cap - p.left,
      deal = cl((p.worth - pay) / p.worth, -1, 1);
    return cl(
      0.1 * Math.pow(p.worth / 24, 1.3) * a * (1 + 0.4 * deal) * (p.pos === 'QB' && p.worth >= 25 ? 3 : 1),
      0.003,
      2.4,
    );
  }
  const untouchable = (p) =>
    p.pos === 'QB' && starterQB(p.team).name === p.name && starterQB(p.team).chance >= 0.6;
  const itemValue = (x) => (x.kind === 'player' ? value(x) : x.future ? x.value : mv(x.pick));

  // Everything about a team after the visitor's moves.
  function state(t, g) {
    const base = roster(t),
      out = new Set([
        ...g.cut,
        ...g.trades.flatMap((d) => d.give.filter((x) => x.kind === 'player').map((x) => x.id)),
      ]),
      got = g.trades.flatMap((d) => d.get.filter((x) => x.kind === 'player'));
    const order = WR.D.order.map((o) => ({ ...o }));
    for (const d of g.trades) {
      for (const x of d.give) if (x.pick) own(order, x.pick, d.with);
      for (const x of d.get) if (x.pick) own(order, x.pick, t);
    }
    const fa = (id) => WR.D.free_agents.find((p) => p.id === id),
      signs = g.sign.map(fa).filter(Boolean),
      keeps = g.resign.map(fa).filter(Boolean),
      tagged = g.tag && fa(g.tag);
    const lines = [];
    const add = (why, x) => lines.push([why, x]);
    for (const p of base) {
      if (g.cut.includes(p.id)) add(`Cut ${p.name}`, p.cap - p.dead);
      else if (out.has(p.id)) add(`Traded ${p.name}`, p.cap - p.left);
    }
    for (const p of got) add(`Traded for ${p.name}`, -(p.cap - p.left));
    for (const p of keeps) add(`Re-signed ${p.name}`, -FIRST * real(p, t));
    if (tagged) add(`Tagged ${tagged.name}`, -WR.D.room.tags[tagged.pos]);
    for (const p of signs) add(`Signed ${p.name}`, -FIRST * real(p, t));
    const mine = order.filter((o) => o.owner === t),
      rookies = mine
        .filter((o) => g.draft[o.pick])
        .map((o) => ({ o, p: WR.D.prospects.find((x) => x.name === g.draft[o.pick]) }))
        .filter((x) => x.p);
    const drafted = sum(rookies.map((x) => FX.X.rookie_cap[x.o.pick - 1] || 0.9));
    if (drafted) add(`${rookies.length} drafted ${rookies.length === 1 ? 'player' : 'players'}`, -drafted);
    return {
      t,
      g,
      roster: base.filter((p) => !out.has(p.id)),
      gone: base.filter((p) => out.has(p.id)),
      got,
      signs,
      keeps,
      tagged,
      rookies,
      order,
      picks: mine,
      lines,
      start: room(t),
      room: room(t) + sum(lines.map((x) => x[1])),
    };
  }
  function own(order, k, t) {
    const o = order.find((o) => o.pick === k);
    if (o) o.owner = t;
  }

  const quality = (list, pos) => {
    const n = SLOTS[pos],
      v = list
        .map((p) => p.impact ?? 25)
        .sort((a, b) => b - a)
        .slice(0, n);
    while (v.length < n) v.push(25);
    return sum(v) / n;
  };
  let spread = {},
    spreadOf;
  function sd(pos) {
    if (spreadOf !== WR.D) {
      spread = {};
      spreadOf = WR.D;
    }
    return (spread[pos] ??= (() => {
      const q = Object.keys(WR.D.teams).map((t) => quality(WR.D.teams[t][pos].players, pos)),
        m = sum(q) / q.length;
      return Math.max(6, Math.sqrt(sum(q.map((x) => (x - m) ** 2)) / q.length));
    })());
  }
  // The need score after the moves, on the same scale as the Needs page. Better players lift the group's grade; filled spots stop counting as expiring.
  function after(st, pos) {
    const { t } = st,
      u = WR.D.teams[t][pos],
      now = u.players,
      gone = new Set(st.gone.map((p) => p.id)),
      kept = [...st.keeps, ...(st.tagged ? [st.tagged] : [])].filter((p) => p.pos === pos);
    const add = [
      ...st.got.filter((p) => p.pos === pos),
      ...st.signs.filter((p) => p.pos === pos),
      ...st.rookies
        .filter((x) => x.p.pos === pos)
        .map((x) => ({ impact: rookieImpact(x.o.pick, pos), rookie: x.o.pick })),
    ];
    if (!add.length && !kept.length && !now.some((p) => gone.has(p.id))) return need(t, pos);
    const z =
        u.z +
        (0.8 * (quality([...now.filter((p) => !gone.has(p.id)), ...add], pos) - quality(now, pos))) / sd(pos),
      bad = 100 / (1 + Math.exp(1.7 * z)),
      w = WR.S.exp / 100;
    if (pos === 'QB') {
      let c = WR.D.qbs[t].chance;
      const mineQB = WR.D.qbs[t].qbs.filter((q) => gone.has(q.id));
      c -= sum(mineQB.map((q) => q.chance));
      for (const p of kept) c = Math.max(c, 0.15 + (0.7 * (p.impact ?? 30)) / 100);
      for (const p of add)
        c = Math.max(
          c,
          p.rookie
            ? p.rookie <= 12
              ? 0.65
              : p.rookie <= 40
                ? 0.4
                : 0.12
            : 0.1 + (0.75 * (p.impact ?? 30)) / 100,
        );
      const left = 100 * (1 - cl(c, 0, Math.max(0.95, WR.D.qbs[t].chance)));
      return (1 - w) * (0.4 * bad + 0.6 * left) + w * left;
    }
    const all = sum(now.map((p) => p.share)) || 1;
    let e = Math.min(1, u.expiring);
    e +=
      sum(now.filter((p) => gone.has(p.id) && (p.end || 0) > WR.D.season).map((p) => p.share)) / all -
      sum(kept.map((p) => p.share)) / all -
      sum(add.map((p) => cl(((p.impact ?? 30) - 30) / 30, 0, 1))) / SLOTS[pos];
    return (1 - w) * bad + 100 * w * cl(e, 0, 1);
  }
  // Starting spots with nobody good enough signed for next year, as on the free agent page.
  function open(st, pos) {
    if (pos === 'QB') {
      const had = starterQB(st.t),
        lost = st.gone.some((p) => p.name === had.name);
      return (had.chance >= 0.6 && !lost) ||
        [...st.got, ...st.signs, ...st.keeps].some((p) => p.pos === 'QB' && (p.impact ?? 0) >= 45) ||
        st.rookies.some((x) => x.p.pos === 'QB' && x.o.pick <= 40) ||
        st.tagged?.pos === 'QB'
        ? 0
        : 1;
    }
    const gone = new Set(st.gone.map((p) => p.id)),
      n =
        WR.D.teams[st.t][pos].players.filter(
          (p) => (p.end || 0) > WR.D.season && (p.impact ?? 0) >= 60 && !gone.has(p.id),
        ).length +
        [...st.got, ...st.signs, ...st.keeps, ...(st.tagged ? [st.tagged] : [])].filter(
          (p) => p.pos === pos && (p.impact ?? 0) >= 60,
        ).length +
        st.rookies.filter((x) => x.p.pos === pos && rookieImpact(x.o.pick, pos) >= 60).length;
    return Math.max(0, SLOTS[pos] - n);
  }
  // Would the other team agree? They want a little more than they give up.
  function deal(give, get) {
    const a = sum(give.map(itemValue)),
      b = sum(get.map(itemValue)),
      block = get.find((x) => x.kind === 'player' && untouchable(x));
    return {
      give: a,
      get: b,
      block,
      ok: !block && give.length > 0 && get.length > 0 && a >= b * 1.02,
      close: !block && a >= b * 0.8,
    };
  }
  return {
    fresh,
    roster,
    card,
    value,
    itemValue,
    untouchable,
    state,
    after,
    open,
    deal,
    rookieImpact,
    FIRST,
  };
})();
